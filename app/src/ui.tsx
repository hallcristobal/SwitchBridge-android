import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LogCat, LogEntry } from '../modules/bridge';

export type Entry = LogEntry & { id: number };

export const color = {
  ok: '#1a7f37',
  okBg: '#dafbe1',
  warn: '#9a6700',
  warnBg: '#fff8c5',
  bad: '#cf222e',
  badBg: '#ffebe9',
  idle: '#8c959f',
  text: '#1f2328',
  muted: '#57606a',
  panel: '#f6f8fa',
  border: '#d0d7de',
};

/** Error text without Expo's "Call to function … has been rejected. → Caused by:" wrapper. */
export const errMsg = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  return m.includes('Caused by: ') ? m.slice(m.lastIndexOf('Caused by: ') + 11) : m;
};

export function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={s.row}>
      <Text style={s.rowKey}>{k}</Text>
      <Text style={s.rowVal} selectable>{v}</Text>
    </View>
  );
}

export function Button({ title, onPress, disabled, tone = 'ok' }: {
  title: string; onPress: () => void; disabled?: boolean; tone?: 'ok' | 'bad' | 'neutral';
}) {
  const bg = tone === 'ok' ? color.ok : tone === 'bad' ? color.bad : color.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[s.button, { backgroundColor: bg }, disabled && s.dim]}
    >
      <Text style={s.buttonText}>{title}</Text>
    </Pressable>
  );
}

export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: !!on }}
      onPress={onPress}
      style={[s.chip, on && s.chipOn]}
    >
      <Text style={[s.chipText, on && s.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const catColor: Record<LogCat, { color: string }> = {
  app: { color: '#0969da' },
  http: { color: '#8250df' },
  dns: { color: '#bc4c00' },
  relay: { color: '#1a7f37' },
};

const time = (t: number) => new Date(t).toTimeString().slice(0, 8) + '.' + String(t % 1000).padStart(3, '0');

export function LogLine({ item }: { item: Entry }) {
  return (
    <Text style={s.logLine} selectable>
      <Text style={s.logTime}>{time(item.t)} </Text>
      <Text style={catColor[item.cat]}>{item.cat.padEnd(6)}</Text>
      {item.msg}
    </Text>
  );
}

/** Short, non-virtualized log (for use inside a ScrollView). The Logs tab uses a FlatList. */
export function LogList({ entries, empty }: { entries: Entry[]; empty: string }) {
  return (
    <View style={s.log}>
      {entries.length === 0 ? <Text style={s.empty}>{empty}</Text> : entries.map((e) => <LogLine key={e.id} item={e} />)}
    </View>
  );
}

export const s = StyleSheet.create({
  card: { gap: 2, padding: 10, borderRadius: 8, backgroundColor: color.panel },
  h: { fontSize: 13, fontWeight: '700', color: color.muted, textTransform: 'uppercase', marginTop: 4 },
  hint: { color: color.muted, fontSize: 12, marginTop: 4 },
  error: { color: color.bad },
  row: { flexDirection: 'row', gap: 8 },
  rowKey: { width: 84, color: color.muted, fontSize: 13 },
  rowVal: { flex: 1, fontFamily: 'monospace', fontSize: 13, color: color.text },
  button: { padding: 14, borderRadius: 8, alignItems: 'center' },
  dim: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  chip: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: color.border },
  chipOn: { backgroundColor: color.text, borderColor: color.text },
  chipText: { fontSize: 12, fontWeight: '600', color: color.muted },
  chipTextOn: { color: '#fff' },
  log: { backgroundColor: color.panel, borderRadius: 8, padding: 6, gap: 2 },
  logLine: { fontFamily: 'monospace', fontSize: 11, color: color.text },
  logTime: { color: color.idle },
  empty: { color: color.idle, fontSize: 12, padding: 4 },
});
