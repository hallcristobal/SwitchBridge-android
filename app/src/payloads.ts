import { Directory, File, Paths } from 'expo-file-system';

// Picked payloads are copied into app storage: a picked document's URI can lose its
// read permission after a restart, so "recent payloads" must point at our own copies.

export type Payload = { name: string; uri: string; size: number; addedAt: number; lastUsed: number | null };

const DIR = new Directory(Paths.document, 'payloads');
const INDEX = new File(Paths.document, 'recent-payloads.json');
const MAX_RECENT = 10;

/** Most recent first; drops entries whose copy has gone missing. */
export function loadRecents(): Payload[] {
  try {
    if (!INDEX.exists) return [];
    return (JSON.parse(INDEX.textSync()) as Payload[]).filter((p) => new File(p.uri).exists);
  } catch {
    return [];
  }
}

function save(list: Payload[]) {
  INDEX.writeSync(JSON.stringify(list));
}

/** Copies a picked file into app storage and puts it at the top of the recents. Same name replaces. */
export function addPayload(pickedUri: string, name: string): Payload[] {
  DIR.create({ idempotent: true, intermediates: true });
  const copy = new File(DIR, name);
  new File(pickedUri).copySync(copy, { overwrite: true });
  const entry: Payload = { name, uri: copy.uri, size: copy.size, addedAt: Date.now(), lastUsed: null };
  const rest = loadRecents().filter((p) => p.name !== name);
  const list = [entry, ...rest];
  // Delete the copies that fall off the end so storage doesn't grow forever.
  list.slice(MAX_RECENT).forEach((p) => new File(p.uri).delete());
  save(list.slice(0, MAX_RECENT));
  return list.slice(0, MAX_RECENT);
}

export function markUsed(name: string): Payload[] {
  const list = loadRecents();
  const hit = list.find((p) => p.name === name);
  if (!hit) return list;
  const next = [{ ...hit, lastUsed: Date.now() }, ...list.filter((p) => p !== hit)];
  save(next);
  return next;
}

export function removePayload(name: string): Payload[] {
  const list = loadRecents();
  list.filter((p) => p.name === name).forEach((p) => new File(p.uri).delete());
  const next = list.filter((p) => p.name !== name);
  save(next);
  return next;
}

// Last target typed on the Payloads tab.
export type Target = { ip: string; port: string };
const TARGET = new File(Paths.document, 'target.json');

export function loadTarget(): Target {
  try {
    if (TARGET.exists) return { ip: '', port: '', ...JSON.parse(TARGET.textSync()) };
  } catch {
    // corrupt file: fall through to empty
  }
  return { ip: '', port: '' };
}

export function saveTarget(t: Target) {
  try {
    TARGET.writeSync(JSON.stringify(t));
  } catch {
    // best effort; losing the remembered target is harmless
  }
}

export const formatSize = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
