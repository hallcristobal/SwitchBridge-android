import { Status } from '../modules/bridge';
import { t } from './i18n';

// UI view of the air-gap rules. Native startAp() enforces the same rules and stays the
// authority; this only explains them up front (header banner, locked Start button).

/** Why the phone isn't air-gapped right now (header banner). */
export function gapProblems(s: Status): string[] {
  const p = s.airplane ? [] : [t.gap.airplaneOff];
  return p.concat(s.networks.map((n) => (n.suspended ? t.gap.shuttingDown(t.net[n.kind]) : t.net[n.kind])));
}

/** What the user must do before Start AP can work. `wait` = resolves by itself. */
export function startBlockers(s: Status): { text: string; wait: boolean }[] {
  const b: { text: string; wait: boolean }[] = [];
  if (!s.airplane) b.push({ text: t.fix.airplane, wait: false });
  if (!s.wifiRadio) b.push({ text: t.fix.wifiOn, wait: false });
  for (const n of s.networks) {
    b.push(n.suspended ? { text: t.fix.wait(t.net[n.kind]), wait: true } : { text: t.fix.net[n.kind], wait: false });
  }
  return b.filter((x, i) => b.findIndex((y) => y.text === x.text) === i);
}
