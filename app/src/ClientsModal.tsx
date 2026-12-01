import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import Bridge, { ClientList } from '../modules/bridge';
import { t } from './i18n';
import { color, errMsg, font, Icon, Row, s as ui, Section } from './ui';

const REFRESH_MS = 2000;

/** Nyx-style info window listing AP clients (MAC always; IP + hostname with the DUMP grant). */
export default function ClientsModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [data, setData] = useState<ClientList | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const load = () =>
      Bridge.getClients().then(
        (d) => alive && (setData(d), setError('')),
        (e) => alive && setError(errMsg(e)),
      );
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.scrim}>
        <View style={s.panel}>
          <View style={s.head}>
            <Icon name="sitemap" />
            <Text style={s.title}>{t.clients.title}</Text>
            <Pressable accessibilityRole="button" onPress={onClose} hitSlop={12} style={s.close}>
              <Icon name="times" />
              <Text style={s.closeText}>{t.clients.close}</Text>
            </Pressable>
          </View>
          <View style={ui.divider} />
          <ScrollView contentContainerStyle={{ gap: 12, paddingVertical: 8 }}>
            {!!error && <Text style={ui.error}>{error}</Text>}
            {data && data.clients.length === 0 && <Text style={ui.hint}>{t.clients.none}</Text>}
            {data?.clients.map((c, i) => (
              <View key={c.mac}>
                <Section title={c.isSwitch ? t.clients.switch : (c.hostname ?? t.clients.client(i + 1))} />
                <Row k={t.clients.hostname} v={c.hostname ?? (data.dumpAccess ? t.clients.noHostname : t.clients.na)} />
                <Row k={t.clients.ip} v={c.ip ?? (data.dumpAccess ? t.clients.noLease : t.clients.na)} highlight={!!c.ip} />
                <Row k={t.clients.mac} v={c.mac} />
              </View>
            ))}
            {data && !data.dumpAccess && (
              <Text style={ui.hint}>
                {t.clients.grantDump}{'\n'}
                <Text style={{ fontFamily: font.mono, color: color.greenish }}>
                  adb shell pm grant dev.switchbridge.app android.permission.DUMP
                </Text>
              </Text>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 16 },
  panel: {
    backgroundColor: color.bg, borderRadius: 6, borderWidth: 1, borderColor: color.line,
    paddingHorizontal: 16, paddingVertical: 10, maxHeight: '80%', elevation: 12,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 10 },
  title: { flex: 1, fontFamily: font.regular, fontSize: 19, color: color.text },
  close: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  closeText: { fontFamily: font.regular, fontSize: 17, color: color.text },
});
