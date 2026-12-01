import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import Bridge, { Status } from '../modules/bridge';
import { t } from './i18n';
import { addPayload, loadRecents, loadTarget, markUsed, Payload, removePayload, saveTarget } from './payloads';
import { Button, color, Entry, errMsg, font, Icon, Input, LogList, s as ui, Section } from './ui';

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
    <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
      <Section title={t.payloads.target} />
      <View style={s.targetRow}>
        <Input
          style={{ flex: 3 }}
          value={ip}
          onChangeText={setIp}
          placeholder={status.ap.lastClientIp ? t.payloads.ipDetected(status.ap.lastClientIp) : t.payloads.ipPlaceholder}
          keyboardType="numeric"
          accessibilityLabel={t.payloads.ipA11y}
        />
        <Input
          style={{ flex: 1 }}
          value={port}
          onChangeText={setPort}
          placeholder={t.payloads.portPlaceholder}
          keyboardType="number-pad"
          accessibilityLabel={t.payloads.portA11y}
        />
      </View>

      <Section title={t.payloads.payload} />
      <Button icon="folder-open" title={t.payloads.choose} onPress={pick} />
      {recents.length === 0 ? (
        <Text style={ui.hint}>{t.payloads.empty}</Text>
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
                <Icon name="file-o" tint={on ? color.turquoise : color.textDim} />
                <View style={{ flex: 1 }}>
                  <Text style={[s.itemName, on && { color: color.turquoise }]} numberOfLines={1}>{p.name}</Text>
                  <Text style={s.itemMeta}>
                    {t.size(p.size)} · {p.lastUsed ? t.payloads.sent(new Date(p.lastUsed).toLocaleString()) : t.payloads.neverSent}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.payloads.remove(p.name)}
                  hitSlop={12}
                  onPress={() => {
                    setRecents(removePayload(p.name));
                    if (on) setSelected(null);
                  }}
                >
                  <Icon name="times" tint={color.inactive} />
                </Pressable>
              </Pressable>
            );
          })}
        </View>
      )}

      <Button
        icon="paper-plane"
        title={busy ? t.payloads.sending : payload ? t.payloads.sendNamed(payload.name) : t.payloads.send}
        disabled={!canSend}
        onPress={send}
      />
      {!status.ap.running && <Text style={ui.hint}>{t.payloads.startFirst}</Text>}
      {!!error && <Text style={ui.error}>{error}</Text>}

      <Section title={t.payloads.log} />
      <LogList entries={log.filter((e) => e.cat === 'relay')} empty={t.payloads.logEmpty} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  targetRow: { flexDirection: 'row', gap: 8 },
  list: { gap: 6 },
  item: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12,
    borderRadius: 6, backgroundColor: color.bgLight, borderWidth: 3, borderColor: color.bgLight,
  },
  itemOn: { borderColor: color.tealLighter },
  itemName: { fontFamily: font.mono, fontSize: 16, color: color.text },
  itemMeta: { fontFamily: font.regular, fontSize: 12, color: color.textDim },
});
