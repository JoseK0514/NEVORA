import type { BreakType } from './break-types';
import { OFFLINE_CAPTURE_MS, parseOfflineInput, type OfflinePunchCommand } from './offline-contract';
import type { PunchAction, PunchSnapshot } from './punch-types';
import { parsePunchSnapshot } from './punch-client';
import { journalCompleted, journalRequest, openClockerJournalDatabase } from './recovery-journal.browser';

export type OfflineCaptureGrant = {
  state: 'ready'; grant: string; subject: string; serverNow: string; expiresAt: string;
  snapshot: PunchSnapshot; allowedActions: PunchAction[]; breakTypes: BreakType[];
};

type Keys = { encryption: CryptoKey; verifier: CryptoKey };
type Envelope = { version: string; iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };
export type OfflinePickerEntry = { displayName: string; selection: string };
export const offlinePickerPrincipal = (selection: string) => 'picker:' + selection;
type Admission = {
  principal: string; verifier: Uint8Array<ArrayBuffer>; capture: OfflineCaptureGrant;
  localAnchor: number; latestTabletAt: number; tail: string | null;
  picker?: OfflinePickerEntry; verifierVersion?: 2;
  settledThrough?: string; needsVerification?: true;
};
export type OfflineTabletSettings = { timeZone: string; locationLabel: string; locale: 'en' | 'es' };
type Queued = { grant: string; command: OfflinePunchCommand };
type Vault = { attempts: number; latestAttempt: string | null; admissions: Admission[]; queue: Queued[]; settings?: OfflineTabletSettings; pickerMode?: boolean };
type StoredVault = Omit<Vault, 'admissions'> & { admissions: (Omit<Admission, 'verifier'> & { verifier: number[] })[] };

type Verification =
  | { state: 'verified'; subject: string; capture: OfflineCaptureGrant; pending: OfflinePunchCommand[] }
  | { state: 'denied' | 'locked' | 'expired' | 'identity_required' | 'reconnect_required' };
type OfflineFetch = typeof fetch;

const lockoutLimit = 5;
const encoder = new TextEncoder();
const ignored = () => {};
function failure() { return Error('Offline Clocker storage is unavailable.'); }
function emptyVault(): Vault { return { attempts: 0, latestAttempt: null, admissions: [], queue: [] }; }

async function keysFor(db: IDBDatabase, location: string): Promise<Keys> {
  const name = 'keys:' + location;
  const read = db.transaction('offline', 'readonly'), reading = journalCompleted(read);
  void reading.catch(ignored);
  const previous: Keys | undefined = await journalRequest(read.objectStore('offline').get(name));
  await reading;
  if (previous) return previous;
  const [encryption, verifier] = await Promise.all([
    crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']),
  ]);
  const write = db.transaction('offline', 'readwrite', { durability: 'strict' }), writing = journalCompleted(write);
  void writing.catch(ignored);
  const store = write.objectStore('offline');
  const concurrent: Keys | undefined = await journalRequest(store.get(name));
  const keys = concurrent ?? { encryption, verifier };
  if (!concurrent) await journalRequest(store.add(keys, name));
  await writing;
  return keys;
}

function decodeVault(buffer: ArrayBuffer): Vault {
  const value = JSON.parse(new TextDecoder().decode(buffer)) as StoredVault;
  return { ...value, admissions: value.admissions.map(admission => ({ ...admission, verifier: new Uint8Array(admission.verifier) })) };
}

function encodeVault(vault: Vault) {
  const value: StoredVault = { ...vault, admissions: vault.admissions.map(admission => ({ ...admission, verifier: [...admission.verifier] })) };
  return encoder.encode(JSON.stringify(value));
}

function verifyInput(principal: string, pin: string) {
  if (!principal || principal.length > 128 || /[\u0000-\u001f\u007f]/.test(principal) || !/^\d{4}$/.test(pin)) throw failure();
}
function pinProof(location: string, principal: string, subject: string, pin: string) {
  return encoder.encode(JSON.stringify(['nevora-offline-pin-v1', location, principal, subject, pin]));
}

export async function openOfflineClockerJournal(location: string, fetcher: OfflineFetch = fetch, factory: IDBFactory = indexedDB) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(location) || location.length > 64) throw failure();
  const db = await openClockerJournalDatabase(factory);
  let keys: Keys;
  try { keys = await keysFor(db, location); }
  catch (error) { db.close(); throw error; }
  const slot = 'vault:' + location;
  const scope = encoder.encode('nevora-clocker-offline:' + location);
  const anchors = new Map<string, number>();
  const verified = new WeakMap<Verification, string>();

  async function read() {
    const tx = db.transaction('offline', 'readonly');
    const done = journalCompleted(tx);
    void done.catch(ignored);
    const data: Envelope | undefined = await journalRequest(tx.objectStore('offline').get(slot));
    await done;
    const vault = data ? decodeVault(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: data.iv, additionalData: scope }, keys.encryption, data.ciphertext,
    )) : emptyVault();
    return { vault, version: data?.version };
  }

  // Encryption runs outside the IndexedDB transaction. The version check in
  // the strict transaction prevents a second tab from overwriting a newer save.
  async function mutate<T>(change: (vault: Vault) => T): Promise<T> {
    for (let attempt = 0; attempt < 6; attempt++) {
      const { vault, version } = await read();
      const result = change(vault);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: scope }, keys.encryption, encodeVault(vault));
      const tx = db.transaction('offline', 'readwrite', { durability: 'strict' });
      const done = journalCompleted(tx);
      void done.catch(ignored);
      const store = tx.objectStore('offline');
      const latest: Envelope | undefined = await journalRequest(store.get(slot));
      if (latest?.version !== version) { await done; continue; }
      await journalRequest(store.put({ version: crypto.randomUUID(), iv, ciphertext } satisfies Envelope, slot));
      await done;
      return result;
    }
    throw failure();
  }

  const send = (body: object) => fetcher('/api/clocker/' + location + '/offline', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-Nevora-Clocker': '1' }, body: JSON.stringify(body),
  });

  return {
    async tabletSettings() {
      return (await read()).vault.settings ?? null;
    },
    async rememberTabletSettings(settings: OfflineTabletSettings) {
      new Intl.DateTimeFormat('en', { timeZone: settings.timeZone });
      await mutate(vault => { vault.settings = settings; });
    },
    async rememberPickerMode(pickerMode: boolean) {
      await mutate(vault => { vault.pickerMode = pickerMode; });
    },
    async pickerEntries() {
      const { vault } = await read();
      if (vault.pickerMode === false) return [];
      return vault.admissions.flatMap(entry => entry.picker && elapsed(entry) !== null && !entry.needsVerification
        ? [entry.picker] : []);
    },

    async rememberVerifiedPin(principal: string, pin: string, expectedSubject: string, picker?: OfflinePickerEntry) {
      verifyInput(principal, pin);
      if (picker && (!/^[a-f0-9]{64}$/.test(picker.selection) || principal !== offlinePickerPrincipal(picker.selection)
        || !picker.displayName.trim() || picker.displayName.length > 160 || /[\u0000-\u001f\u007f]/.test(picker.displayName))) throw failure();
      const before = performance.now();
      const response = await send({ operation: 'grant' });
      if (!response.ok) throw failure();
      const capture = await response.json() as OfflineCaptureGrant;
      if (capture.state !== 'ready' || !/^[a-f0-9]{64}$/.test(expectedSubject) ||
          capture.subject !== expectedSubject || typeof capture.grant !== 'string' || !capture.grant ||
          !(Date.parse(capture.expiresAt) > Date.parse(capture.serverNow)) ||
          Date.parse(capture.expiresAt) - Date.parse(capture.serverNow) > OFFLINE_CAPTURE_MS) throw failure();
      capture.snapshot = parsePunchSnapshot(capture.snapshot);
      const localAnchor = Date.now();
      const verifier = new Uint8Array(await crypto.subtle.sign('HMAC', keys.verifier,
        pinProof(location, capture.subject, capture.subject, pin)));
      await mutate(vault => {
        // An older grant remains inside any already-saved command. Refreshing
        // the verifier must not discard or rebind that command.
        const prior = vault.admissions.find(entry => entry.capture.subject === capture.subject);
        if (prior && vault.queue.some(entry => entry.grant === prior.capture.grant)) throw failure();
        vault.admissions = vault.admissions.filter(entry => entry.principal !== principal && entry.capture.subject !== capture.subject
          && entry.localAnchor + OFFLINE_CAPTURE_MS > localAnchor);
        const typedPrincipal = picker && prior && !prior.principal.startsWith('picker:') ? prior.principal : principal;
        const pickerEntry = picker ?? prior?.picker;
        vault.admissions.push({ principal: typedPrincipal, capture, verifier, verifierVersion: 2,
          localAnchor, latestTabletAt: localAnchor, tail: null, ...(pickerEntry ? { picker: pickerEntry } : {}) });
        vault.attempts = 0;
        vault.latestAttempt = null;
      });
      anchors.set(capture.grant, before);
      return capture;
    },

    async verify(principal: string, pin: string): Promise<Verification> {
      verifyInput(principal, pin);
      const attemptId = crypto.randomUUID();
      const observation = await mutate(vault => {
        if (vault.attempts >= lockoutLimit) return { state: 'locked' } as const;
        vault.attempts++;
        vault.latestAttempt = attemptId;
        return { state: 'testing', admission: vault.admissions.find(entry => entry.principal === principal ||
          (entry.picker && offlinePickerPrincipal(entry.picker.selection) === principal)) } as const;
      });
      if (observation.state === 'locked') return observation;
      const admission = observation.admission;
      if (!admission) return { state: 'identity_required' };
      const okay = await crypto.subtle.verify('HMAC', keys.verifier, admission.verifier,
        pinProof(location, admission.verifierVersion === 2 ? admission.capture.subject : principal, admission.capture.subject, pin));
      if (!okay) return { state: 'denied' };
      const result = await mutate<Verification>(vault => {
        if (vault.latestAttempt !== attemptId) return { state: 'denied' };
        const current = vault.admissions.find(entry => entry.capture.grant === admission.capture.grant);
        if (!current || elapsed(current) === null) return { state: 'expired' };
        current.latestTabletAt = Date.now();
        vault.attempts = 0;
        vault.latestAttempt = null;
        const pending = vault.queue.filter(entry => entry.grant === current.capture.grant).map(entry => entry.command);
        if (current.needsVerification || (pending[0] && pending[0].expected.revision !== current.capture.snapshot.revision)
          || (!pending.length && current.tail && current.settledThrough !== current.tail)) {
          return { state: 'reconnect_required' };
        }
        return { state: 'verified', subject: current.capture.subject, capture: current.capture, pending };
      });
      if (result.state === 'verified') verified.set(result, admission.capture.grant);
      return result;
    },

    async save(proof: Verification, action: Omit<OfflinePunchCommand, 'tabletRecordedAt' | 'elapsedSinceGrantMs' | 'previousCommandId'>) {
      const grant = verified.get(proof);
      if (grant === undefined) throw failure();
      return mutate(vault => {
        const admission = vault.admissions.find(entry => entry.capture.grant === grant);
        const passed = admission ? elapsed(admission) : null;
        if (!admission || passed === null || admission.needsVerification || vault.attempts >= lockoutLimit || vault.queue.length >= 600) throw failure();
        const duplicate = vault.queue.find(entry => entry.command.commandId === action.commandId);
        if (duplicate) {
          const parsed = parseOfflineInput({ operation: 'sync', grant, command: { ...action,
            tabletRecordedAt: duplicate.command.tabletRecordedAt, elapsedSinceGrantMs: duplicate.command.elapsedSinceGrantMs,
            previousCommandId: duplicate.command.previousCommandId } });
          if (duplicate.grant !== grant || parsed?.operation !== 'sync' ||
              JSON.stringify(parsed.command) !== JSON.stringify(duplicate.command)) throw failure();
          return { state: 'saved_on_tablet' as const, command: duplicate.command };
        }
        const pendingCount = vault.queue.filter(entry => entry.grant === grant).length;
        if (action.expected.revision !== admission.capture.snapshot.revision + pendingCount) throw failure();
        const command = { ...action, previousCommandId: admission.tail, tabletRecordedAt: new Date().toISOString(),
          elapsedSinceGrantMs: anchors.has(grant) ? passed : null };
        const parsed = parseOfflineInput({ operation: 'sync', grant, command });
        if (parsed?.operation !== 'sync') throw failure();
        vault.queue.push({ grant, command: parsed.command });
        admission.tail = parsed.command.commandId;
        admission.latestTabletAt = Date.now();
        return { state: 'saved_on_tablet' as const, command: parsed.command };
      });
    },

    async sync() {
      const { vault } = await read();
      const paused = new Set<string>();
      const acknowledged: { commandId: string; state: 'recorded' | 'review_required' }[] = [];
      for (const entry of vault.queue) {
        if (paused.has(entry.grant)) continue;
        const reply = await send({ operation: 'sync', ...entry }).catch(() => null);
        const value = reply?.ok ? await reply.json().catch(() => null) : null;
        if (!value || (value.state !== 'recorded' && value.state !== 'review_required') ||
            value.receipt?.commandId !== entry.command.commandId || value.receipt?.recordedOffline !== true) {
          paused.add(entry.grant);
          continue;
        }
        let snapshot: PunchSnapshot | null = null;
        if (value.state === 'recorded') {
          try {
            snapshot = parsePunchSnapshot(value.receipt.snapshot);
            if (snapshot.revision !== entry.command.expected.revision + 1) throw failure();
          } catch { paused.add(entry.grant); continue; }
        }
        await mutate(current => {
          if (!current.queue.some(candidate => candidate.grant === entry.grant &&
            candidate.command.commandId === entry.command.commandId)) return;
          const admission = current.admissions.find(item => item.capture.grant === entry.grant);
          if (admission && !admission.needsVerification) {
            if (snapshot && entry.command.expected.revision === admission.capture.snapshot.revision) {
              admission.capture.snapshot = snapshot;
              admission.settledThrough = entry.command.commandId;
            } else admission.needsVerification = true;
          }
          current.queue = current.queue.filter(candidate => candidate.grant !== entry.grant ||
            candidate.command.commandId !== entry.command.commandId);
        });
        acknowledged.push({ commandId: entry.command.commandId, state: value.state });
      }
      return { acknowledged, remaining: (await read()).vault.queue.length };
    },

    close() { db.close(); },
  };

  function elapsed(admission: Admission) {
    const origin = anchors.get(admission.capture.grant), tabletNow = Date.now();
    if (tabletNow < admission.latestTabletAt) return null;
    const milliseconds = origin === undefined ? tabletNow - admission.localAnchor : Math.floor(performance.now() - origin);
    return milliseconds >= 0 && milliseconds < Date.parse(admission.capture.expiresAt) - Date.parse(admission.capture.serverNow)
      ? milliseconds : null;
  }
}
