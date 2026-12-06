BEGIN;

ALTER TABLE workspaces ADD COLUMN calendar_serial integer, ADD COLUMN calendar_modified_at timestamptz;

-- Calendar clients receive timestamps at second precision. A zone change must
-- stamp the event after its previous publication or location update.
CREATE FUNCTION nevora_calendar_workspace_zone_stamp() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE calendar_clock SET serial=serial+1,
    modified_at=GREATEST(clock_timestamp(),date_trunc('second',modified_at)+interval '1 second')
  WHERE singleton RETURNING serial,modified_at INTO NEW.calendar_serial,NEW.calendar_modified_at;
  RETURN NEW;
END $$;

CREATE TRIGGER calendar_workspace_zone_stamp BEFORE UPDATE OF time_zone ON workspaces
FOR EACH ROW WHEN (OLD.time_zone IS DISTINCT FROM NEW.time_zone) EXECUTE FUNCTION nevora_calendar_workspace_zone_stamp();

-- Refresh existing feeds whose zone changed before the workspace was a calendar
-- source. Fresh installations have only the baseline history row.
WITH changed AS (
  SELECT id FROM workspaces w WHERE singleton AND EXISTS (
    SELECT 1 FROM workspace_time_zone_history h WHERE h.workspace_id=w.id AND h.effective_at>'-infinity'
  )
), stamp AS (
  UPDATE calendar_clock SET serial=serial+1,
    modified_at=GREATEST(clock_timestamp(),date_trunc('second',modified_at)+interval '1 second')
  WHERE singleton AND EXISTS (SELECT 1 FROM changed) RETURNING serial,modified_at
)
UPDATE workspaces SET calendar_serial=stamp.serial,calendar_modified_at=stamp.modified_at
FROM stamp,changed WHERE workspaces.id=changed.id;

-- A cancellation describes the event as previously published. It stays in
-- that zone even if the same local time later falls into a DST gap or fold.
ALTER TABLE calendar_removals ADD COLUMN time_zone text;
UPDATE calendar_removals m SET time_zone=COALESCE(
  (SELECT h.time_zone FROM workspace_time_zone_history h WHERE h.workspace_id=m.workspace_id
    AND h.effective_at<=m.removed_at ORDER BY h.effective_at DESC LIMIT 1),
  w.time_zone
) FROM workspaces w WHERE w.id=m.workspace_id;
ALTER TABLE calendar_removals ALTER COLUMN time_zone SET NOT NULL;

CREATE FUNCTION nevora_calendar_removal_zone_stamp() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT time_zone INTO NEW.time_zone FROM workspaces WHERE id=NEW.workspace_id;
  RETURN NEW;
END $$;
CREATE TRIGGER calendar_removal_zone_stamp BEFORE INSERT ON calendar_removals
FOR EACH ROW EXECUTE FUNCTION nevora_calendar_removal_zone_stamp();

-- PostgreSQL chooses one interpretation for a local timestamp. A round trip
-- detects a gap. Try the surrounding offsets to detect a second valid instant
-- in a fold, including offset changes other than one hour.
CREATE FUNCTION nevora_calendar_unique_local_time(wall timestamp, zone text) RETURNS boolean
LANGUAGE sql STABLE STRICT SET search_path=pg_catalog AS $$
  WITH chosen AS (SELECT wall AT TIME ZONE zone AS instant)
  SELECT (instant AT TIME ZONE zone)=wall AND NOT EXISTS (
    SELECT 1
    FROM (VALUES (instant-interval '24 hours'),(instant+interval '24 hours')) AS probes(at)
    CROSS JOIN LATERAL (
      SELECT (wall - ((at AT TIME ZONE zone)-(at AT TIME ZONE 'UTC'))) AT TIME ZONE 'UTC' AS alternate
    ) AS other
    WHERE alternate<>instant AND (alternate AT TIME ZONE zone)=wall
  ) FROM chosen
$$;

COMMIT;
