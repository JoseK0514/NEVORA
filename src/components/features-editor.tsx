"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MODULES, MODULE_IDS, type ModuleBlockers, type ModuleId } from "@/lib/workspace-presentation/modules";
import { WORD_PRESETS, type WordPresetId } from "@/lib/workspace-presentation/words";
import { BBusyLabel } from "./owner-b/b-kit";
import { CorpSection } from "@/components/corp/corp";
import { RadioRowB, ResultB, SwitchRowB } from "@/app/app/settings/settings-b-form";
import { usePortalLang } from "@/lib/i18n/portal-lang";
import { FEATURES_EDITOR_COPY, featuresBusyText } from "./features-editor-copy";

/** Owner editor for company words and modules (B2), Settings in Direction B. The server re-checks
 * the session and expected revision. Closing intake preserves existing requests. */
type Command = { operationId: string; expectedRevision: number } & ({ section: "words"; preset: WordPresetId } | { section: "modules"; disabled: ModuleId[]; payToolsEnabled?: boolean });

export function FeaturesEditor({ revision, preset, disabled, blockers, updatesHeld = false }: {
  revision: number; preset: WordPresetId; disabled: ModuleId[]; blockers: ModuleBlockers;
  /** Release 1: Updates' live activation is held on this database, so Updates is off whatever the switch says. */
  updatesHeld?: boolean;
}) {
  const router = useRouter();
  const lang = usePortalLang(), t = FEATURES_EDITOR_COPY[lang];
  const [words, setWords] = useState<WordPresetId>(preset);
  const [off, setOff] = useState<ModuleId[]>(disabled);
  const [busy, setBusy] = useState(false);
  const [savedHere, setSavedHere] = useState(false);
  const [notice, setNotice] = useState<{ tone: "info" | "error" | "success"; text: string; reviewTimeOff?: boolean } | null>(null);
  const pending = useRef<Command[] | null>(null);
  // Rendering reads these state copies; save() reads the refs so a retry in the same turn sees the latest values.
  const [held, setHeld] = useState(false);
  const sending = useRef(false);
  const committed = useRef({ revision, preset, disabled });
  const [saved, setSaved] = useState({ revision, preset, disabled });
  const hold = (commands: Command[] | null) => { pending.current = commands; setHeld(!!commands); };
  const commit = (next: typeof committed.current) => { committed.current = next; setSaved(next); };
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => { if (notice?.tone === "error") feedback.current?.focus(); }, [notice]);

  const wordsChanged = words !== saved.preset;
  const sameOff = (a: ModuleId[], b: ModuleId[]) => a.length === b.length && a.every(id => b.includes(id));
  const modulesChanged = !sameOff(off, saved.disabled);
  useEffect(() => {
    if (revision <= committed.current.revision || busy || held) return;
    const externalChange = wordsChanged || modulesChanged;
    if (externalChange && notice?.text !== t.changedElsewhere) return;
    const next = { revision, preset, disabled };
    committed.current = next;
    setSaved(next);
    setWords(preset);
    setOff(disabled);
    setNotice(null);
  }, [revision, preset, disabled, busy, held, wordsChanged, modulesChanged, notice, t.changedElsewhere]);
  const toggle = (id: ModuleId) => { hold(null); setNotice(null); setOff(list => list.includes(id) ? list.filter(x => x !== id) : MODULE_IDS.filter(x => x === id || list.includes(x))); };

  async function save() {
    if (sending.current || busy || (!wordsChanged && !modulesChanged)) return;
    sending.current = true;
    // Retries resend the same operations, so a lost response never applies twice.
    let commands = pending.current;
    if (!commands) {
      commands = [];
      let expected = committed.current.revision;
      if (wordsChanged) commands.push({ operationId: crypto.randomUUID(), expectedRevision: expected++, section: "words", preset: words });
      if (modulesChanged) {
        const payChanged = off.includes("payStatements") !== committed.current.disabled.includes("payStatements");
        commands.push({ operationId: crypto.randomUUID(), expectedRevision: expected, section: "modules",
          disabled: MODULE_IDS.filter(id => off.includes(id)), ...(payChanged ? { payToolsEnabled: !off.includes("payStatements") } : {}) });
      }
      hold(commands);
    }
    setBusy(true); setNotice(null); setSavedHere(false);
    try {
      for (const [index, command] of commands.entries()) {
        const response = await fetch("/api/workspace-presentation", { method: "POST", keepalive: true, cache: "no-store", headers: { "content-type": "application/json", "x-nevora-presentation": "1" }, body: JSON.stringify(command) });
        const body = await response.json().catch(() => null) as { state?: string; message?: string; module?: string; count?: number; result?: {operationId?: string; revision?: number} } | null;
        if (response.status === 401 || response.status === 403) { hold(null); setWords(committed.current.preset); setOff(committed.current.disabled); setNotice({ tone: "error", text: t.signInAgain }); return; }
        // Branch audit, Nov 26, 2026: nothing was saved, so the switches go back to the saved modules (QA saw Time off left
        // drawn off beside "Not saved"). The server writes its busy sentence in English, so the person's language comes from the
        // reply's module and count (FEATURES_EDITOR_COPY.blocker), with the server's sentence only as a fallback.
        if (response.status === 409 && body?.state === "busy") { hold(null); setOff(committed.current.disabled); setNotice({ tone: "error", reviewTimeOff: body.module === "timeOff", text: `${index ? t.wordsSaved : ""}${featuresBusyText(lang, body) ?? body.message ?? t.stillWaiting}` }); if (index) router.refresh(); return; }
        if (response.status === 409) { hold(null); setWords(committed.current.preset); setOff(committed.current.disabled); setNotice({ tone: "error", text: t.changedElsewhere }); return; }
        if (!response.ok || body?.state !== "saved" || body.result?.operationId !== command.operationId || body.result.revision !== command.expectedRevision + 1) throw Error();
        commit({ ...committed.current, revision: body.result.revision,
          ...(command.section === "words" ? { preset: command.preset } : { disabled: command.disabled }) });
      }
      hold(null);
      // Update the shell vocabulary and navigation while keeping this editor and its focus mounted.
      setNotice(null);
      setSavedHere(true);
      router.refresh();
    } catch {
      setNotice({ tone: "error", text: t.mayNotHaveSaved });
    } finally { sending.current = false; setBusy(false); }
  }

  const changed = wordsChanged || modulesChanged;
  const editingUnavailable = busy || held || notice?.text === t.changedElsewhere || notice?.text === t.signInAgain;
  // Start the write on the committed change so leaving Settings cannot cancel a debounce timer.
  useEffect(() => {
    if (!changed || busy || notice?.tone === "error") return;
    queueMicrotask(() => { void save(); });
  });
  // Settings in Direction B (Nov 23, 2026): two Settings sections, each one white card of rows (a radio row per word set, a
  // switch row per feature), as on Settings itself.
  return <>
    <p className="c-note features-save-status" role="status"><BBusyLabel busy={busy} busyLabel={t.saving} indicator="dots">{savedHere && !changed && !notice ? t.savedLine : ""}</BBusyLabel></p>
    <CorpSection id="features-words" label={t.wordsLabel}>
      {/* Codex B-03: the group wraps the list, so the list keeps its items and the radios keep their group name. */}
      <div className="c-card" role="radiogroup" aria-labelledby="features-words-label" data-revision={saved.revision}><ul className="c-rows">
        {WORD_PRESETS.map(p => <li key={p.id}><RadioRowB name="word-preset" value={p.id} checked={words === p.id} disabled={editingUnavailable}
          onChange={() => { hold(null); setNotice(null); setWords(p.id); }} title={t.presets?.[p.id] ?? p.name} detail={`${p[lang].people}, ${p[lang].locations.toLowerCase()}`} /></li>)}
      </ul></div>
    </CorpSection>

    <CorpSection id="features" label={t.features}>
      <div className="c-card"><ul className="c-rows">
        {MODULES.map(m => {
          const on = !off.includes(m.id), waiting = blockers[m.id] ?? 0;
          const held = m.id === "updates" && updatesHeld;
          // Fuel review (Dec 2, 2026): the one switch covers Updates and Team messages, so it says so, and what turning it off does.
          const note = held ? t.comingLater : m.id === "payStatements" ? t.payToolsDescription : m.id === "updates" ? (on ? t.updatesDescription : t.updatesOffNote) : waiting > 0 ? t.waiting(waiting) : null;
          return <li key={m.id} data-on={on && !held}>
            <SwitchRowB id={`module-${m.id}`} label={t.modules?.[m.id] ?? m.name} description={note ?? undefined} checked={on && !held}
              disabled={editingUnavailable || held} onChange={() => toggle(m.id)} />
          </li>;
        })}
      </ul></div>
    </CorpSection>

    {(blockers.timeOff || blockers.marketplace || off.includes("marketplace")) ? <div className="c-btns">
      {blockers.timeOff ? <Link className="c-btn c-btn--secondary" href="/app/requests?tab=pending">{t.reviewTimeOff}</Link> : null}
      {blockers.marketplace ? <Link className="c-btn c-btn--secondary" href="/app/exchange?tab=pending">{t.reviewShifts}</Link> : null}
      {off.includes("marketplace") ? <Link className="c-btn c-btn--secondary" href="/app/exchange/open-shifts">{t.reviewPosts}</Link> : null}
    </div> : null}
    {notice ? <ResultB innerRef={feedback} tone={notice.tone === "error" ? "urgent" : notice.tone === "success" ? "done" : "info"} title={notice.tone === "error" ? (notice.text === t.signInAgain ? t.sessionEnded : notice.text === t.mayNotHaveSaved ? t.notSavedYet : t.notSaved) : undefined}
      action={notice.reviewTimeOff ? <Link className="c-btn c-btn--secondary" href="/app/requests">{t.reviewTimeOff}</Link> : notice.text === t.changedElsewhere ? <button className="c-btn c-btn--secondary" type="button" onClick={() => router.refresh()}>{t.reload}</button> : notice.text === t.signInAgain ? <Link className="c-btn c-btn--secondary" href="/login">{t.signIn}</Link> : <button type="button" className="c-btn c-btn--secondary" onClick={() => { setNotice(null); void save(); }}>{t.tryAgain}</button>}>{notice.text}</ResultB> : null}
  </>;
}