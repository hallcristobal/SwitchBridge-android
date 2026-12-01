import { useState } from 'react';
import { FlatList, Text, View } from 'react-native';

import Bridge, { LogCat } from '../modules/bridge';
import { t } from './i18n';
import { Chip, Entry, errMsg, LogLine, s as ui, time } from './ui';

const CATS: LogCat[] = ['app', 'http', 'dns', 'relay'];

export default function LogsScreen({ log, clear }: { log: Entry[]; clear: () => void }) {
  const [show, setShow] = useState<Record<LogCat, boolean>>({ app: true, http: true, dns: true, relay: true });
  const [saved, setSaved] = useState('');
  const shown = log.filter((e) => show[e.cat]);

  // Saves what's on screen (current filters), oldest first.
  async function save() {
    const cats = CATS.filter((c) => show[c]).join(',');
    const lines = [...shown].reverse().map((e) => `${time(e.t)} ${e.cat.padEnd(5)} ${e.msg}`);
    const text = `${t.logs.fileHeader(new Date().toString(), cats)}\n\n${lines.join('\n')}\n`;
    try {
      setSaved(t.logs.saved(await Bridge.saveLog(text, lines.length)));
    } catch (e) {
      setSaved(t.logs.saveFailed(errMsg(e)));
    }
  }
  return (
    <View style={{ flex: 1, gap: 10, paddingBottom: 8 }}>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {CATS.map((c) => (
          <Chip key={c} label={t.logs.cat[c]} on={show[c]} onPress={() => setShow((v) => ({ ...v, [c]: !v[c] }))} />
        ))}
        <View style={{ flex: 1 }} />
        <Chip label={t.logs.save} onPress={save} />
        <Chip label={t.logs.clear} onPress={clear} />
      </View>
      {!!saved && <Text style={ui.hint}>{saved}</Text>}
      <FlatList
        style={[ui.log, { flex: 1 }]}
        data={shown}
        keyExtractor={(e) => String(e.id)}
        renderItem={({ item }) => <LogLine item={item} />}
      />
    </View>
  );
}
