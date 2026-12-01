import { useState } from 'react';
import { FlatList, View } from 'react-native';

import { LogCat } from '../modules/bridge';
import { Chip, Entry, LogLine, s as ui } from './ui';

const CATS: LogCat[] = ['app', 'http', 'dns', 'relay'];

export default function LogsScreen({ log, clear }: { log: Entry[]; clear: () => void }) {
  const [show, setShow] = useState<Record<LogCat, boolean>>({ app: true, http: true, dns: true, relay: true });
  return (
    <View style={{ flex: 1, gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {CATS.map((c) => (
          <Chip key={c} label={c.toUpperCase()} on={show[c]} onPress={() => setShow((v) => ({ ...v, [c]: !v[c] }))} />
        ))}
        <View style={{ flex: 1 }} />
        <Chip label="CLEAR" onPress={clear} />
      </View>
      <FlatList
        style={[ui.log, { flex: 1 }]}
        data={log.filter((e) => show[e.cat])}
        keyExtractor={(e) => String(e.id)}
        renderItem={({ item }) => <LogLine item={item} />}
      />
    </View>
  );
}
