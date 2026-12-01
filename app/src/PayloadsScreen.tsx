import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import Bridge, { Status } from '../modules/bridge';
import { addPayload, formatSize, loadRecents, loadTarget, markUsed, Payload, removePayload, saveTarget } from './payloads';
import { Button, color, Entry, errMsg, LogList, s as ui } from './ui';

export default function PayloadsScreen({ status, log }: { status: Status; log: Entry[] }) {
  const [recents, setRecents] = useState<Payload[]>(loadRecents);
  const [selected, setSelected] = useState<string | null>(() => loadRecents()[0]?.name ?? null);
  const [ip, setIp] = useState(() => loadTarget().ip);
  const [port, setPort] = useState(() => loadTarget().port);
  useEffect(() => saveTarget({ ip, port }), [ip, port]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const payload = recents.find((p) => p.name === selected) ?? null;
  // Until the user types one, target the Switch as seen by the proxy responder.
  const targetIp = ip.trim() || status.ap.lastClientIp || '';
  const portNum = Number(port);
  const canSend = !!payload && !!targetIp && Number.isInteger(portNum) && portNum > 0 && status.ap.running && !busy;

  async function pick() {
    setError('');
    try {
      const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (r.canceled) return;
      const a = r.assets[0];
      setRecents(addPayload(a.uri, a.name));
      setSelected(a.name);
    } catch (e) {
      setError(errMsg(e));
    }
  }

  async function send() {
    if (!payload) return;
    setBusy(true);
    setError('');
    try {
      await Bridge.sendPayload(payload.uri, targetIp, portNum);
      setRecents(markUsed(payload.name)); // only after a send that actually went through
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
      <Text style={ui.h}>Target</Text>
      <View style={s.targetRow}>
        <TextInput
          style={[s.input, { flex: 3 }]}
          value={ip}
          onChangeText={setIp}
          placeholder={status.ap.lastClientIp ? `${status.ap.lastClientIp} (detected)` : 'Switch IP (192.168.49.x)'}
          placeholderTextColor={color.idle}
          keyboardType="numeric"
          accessibilityLabel="Switch IP address"
        />
        <TextInput
          style={[s.input, { flex: 1 }]}
          value={port}
          onChangeText={setPort}
          placeholder="Port"
          placeholderTextColor={color.idle}
          keyboardType="number-pad"
          accessibilityLabel="Switch port"
        />
      </View>

      <Text style={ui.h}>Payload</Text>
      <Button title="Choose file…" tone="neutral" onPress={pick} />
      {recents.length === 0 ? (
        <Text style={ui.hint}>No payloads yet. Chosen files are copied into the app and listed here.</Text>
      ) : (
        <View style={s.list}>
          {recents.map((p) => {
            const on = p.name === selected;
            return (
              <Pressable
                key={p.name}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => setSelected(p.name)}
                style={[s.item, on && s.itemOn]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={s.itemName} numberOfLines={1}>{p.name}</Text>
                  <Text style={s.itemMeta}>
                    {formatSize(p.size)} · {p.lastUsed ? `sent ${new Date(p.lastUsed).toLocaleString()}` : 'never sent'}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${p.name}`}
                  hitSlop={12}
                  onPress={() => {
                    setRecents(removePayload(p.name));
                    if (on) setSelected(null);
                  }}
                >
                  <Text style={s.remove}>✕</Text>
                </Pressable>
              </Pressable>
            );
          })}
        </View>
      )}

      <Button
        title={busy ? 'Sending…' : payload ? `Send ${payload.name}` : 'Send'}
        disabled={!canSend}
        onPress={send}
      />
      {!status.ap.running && <Text style={ui.hint}>Start the AP to send.</Text>}
      {!!error && <Text style={ui.error}>{error}</Text>}

      <Text style={ui.h}>Payload log</Text>
      <LogList entries={log.filter((e) => e.cat === 'relay')} empty="Nothing sent yet." />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  targetRow: { flexDirection: 'row', gap: 6 },
  input: {
    borderWidth: 1, borderColor: color.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8,
    fontFamily: 'monospace', fontSize: 15, color: color.text,
  },
  list: { gap: 4 },
  item: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 8,
    backgroundColor: color.panel, borderWidth: 2, borderColor: 'transparent',
  },
  itemOn: { borderColor: color.ok, backgroundColor: color.okBg },
  itemName: { fontFamily: 'monospace', fontSize: 14, color: color.text },
  itemMeta: { fontSize: 12, color: color.muted },
  remove: { fontSize: 16, color: color.muted, paddingHorizontal: 6 },
});
