import { useState } from 'react';
import { PermissionsAndroid, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import Bridge, { NetKind, Status } from '../modules/bridge';
import { startBlockers } from './airgap';
import ClientsModal from './ClientsModal';
import { stopReasonText, t } from './i18n';
import { Button, color, errMsg, font, Icon, IconName, Row, s as ui, Section, Tone, toneColor } from './ui';

const GAP = 20;
const DEFAULT_GATEWAY = '192.168.49.1'; // Wi-Fi Direct group owner address

type Tile = { icon: IconName; label: string; value: string; tone: Tone; note?: string; clients?: boolean };

const ago = (at: number) => t.ago(Math.max(0, Math.round((Date.now() - at) / 1000)));

async function askPermission() {
  const p =
    Number(Platform.Version) >= 33
      ? PermissionsAndroid.PERMISSIONS.NEARBY_WIFI_DEVICES
      : PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
  return (await PermissionsAndroid.request(p)) === PermissionsAndroid.RESULTS.GRANTED;
}

function netTile(s: Status, icon: IconName, label: string, kinds: NetKind[], offText = t.value.off, activeText = t.value.on): Tile {
  const ns = s.networks.filter((n) => kinds.includes(n.kind));
  if (!ns.length) return { icon, label, value: offText, tone: 'ok' };
  if (ns.every((n) => n.suspended)) return { icon, label, value: t.value.ending, tone: 'warn', note: t.note.shuttingDown };
  return { icon, label, value: activeText, tone: 'bad', note: t.note.breaksGap };
}

function tiles(s: Status): Tile[] {
  const wifi = netTile(s, 'wifi', t.tile.wifi, ['wifi'], '', t.value.connected);
  const dns = (value: string, tone: Tone, note?: string): Tile => ({ icon: 'server', label: t.tile.dns, value, tone, note });
  const n = s.ap.clients.length;
  return [
    { icon: 'plane', label: t.tile.airplane, value: s.airplane ? t.value.on : t.value.off, tone: s.airplane ? 'ok' : 'bad' },
    wifi.value
      ? wifi
      : s.wifiRadio
        ? { icon: 'wifi', label: t.tile.wifi, value: t.value.on, tone: 'ok', note: t.note.wifiReady }
        : { icon: 'wifi', label: t.tile.wifi, value: t.value.off, tone: 'warn', note: t.note.wifiOff },
    netTile(s, 'signal', t.tile.mobile, ['cellular']),
    netTile(s, 'phone', t.tile.wifiCalling, ['ims']),
    netTile(s, 'shield', t.tile.vpn, ['vpn']),
    netTile(s, 'sitemap', t.tile.other, ['ethernet', 'bluetooth', 'other'], t.value.none, t.value.found),
    !s.ap.running
      ? dns(t.value.na, 'idle', t.note.apStopped)
      : !s.dns.logAccess
        ? dns(t.value.unknown, 'idle', t.note.grantLogs)
        : s.dns.upstream === 'none'
          ? dns(t.value.none, 'ok')
          : s.dns.upstream === null
            ? dns(t.value.pending, 'idle')
            : dns(t.value.set, 'bad', s.dns.upstream),
    s.ap.running
      ? { icon: 'feed', label: t.tile.ap, value: t.value.up, tone: 'ok', note: t.note.clients(n), clients: true }
      : { icon: 'feed', label: t.tile.ap, value: t.value.off, tone: 'idle' },
  ];
}

export default function ApScreen({ status, refresh }: { status: Status; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { ap } = status;
  // Unfolded inner screen (~1000 dp) → 2 columns; folded cover screen (~450–520 dp) → 1.
  // 600 dp is Android's compact/medium window-size breakpoint. useWindowDimensions updates on fold.
  const cols = useWindowDimensions().width >= 600 ? 2 : 1;
  // Explicit widths from the measured grid: percentage flex-basis was resolved once and
  // went stale across fold/unfold (4 columns after unfolding, 1 after folding).
  const [gridW, setGridW] = useState(0);
  const [showClients, setShowClients] = useState(false);
  // Start is locked until every prerequisite is met; Stop is never locked.
  const blockers = ap.running ? [] : startBlockers(status);
  const locked = blockers.length > 0;
  const cellW = gridW ? Math.floor((gridW - GAP * (cols - 1)) / cols) : undefined;
  const proxyAddr = `${ap.gateway ?? DEFAULT_GATEWAY}:${ap.proxyPort}`;

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      if (ap.running) {
        await Bridge.stopAp();
      } else {
        if (!(await askPermission())) throw new Error(t.ap.permissionDenied);
        await Bridge.startAp();
      }
      refresh();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>
      <View style={s.grid} onLayout={(e) => setGridW(e.nativeEvent.layout.width)}>
        {tiles(status).map((tile) => (
          <Pressable
            key={tile.label}
            disabled={!tile.clients}
            onPress={() => setShowClients(true)}
            accessibilityRole={tile.clients ? 'button' : undefined}
            accessibilityHint={tile.clients ? t.ap.clientsHint : undefined}
            style={[s.cell, { width: cellW ?? '100%' }]}
          >
            <View style={s.cellTop}>
              <Icon name={tile.icon} size={17} />
              <Text style={s.cellLabel} numberOfLines={1}>{tile.label}</Text>
              <Text style={[s.cellValue, { color: toneColor[tile.tone] }]}>{tile.value}</Text>
              {/* ✓ = as it should be, ✗ = breaks/blocks the air gap, ⚠ = transient (resolves itself). */}
              <View style={s.mark}>
                {tile.tone === 'ok' && <Icon name="check" size={17} tint={color.green} />}
                {tile.tone === 'bad' && <Icon name="times" size={17} tint={color.red} />}
                {tile.tone === 'warn' && <Icon name="exclamation-triangle" size={15} tint={color.yellow} />}
              </View>
            </View>
            <Text style={[s.cellNote, tile.clients && { color: color.turquoise }]} numberOfLines={1}>
              {tile.note ?? ' '}
            </Text>
            <View style={ui.divider} />
          </Pressable>
        ))}
      </View>

      <Button
        icon={ap.running ? 'power-off' : locked ? 'lock' : 'feed'}
        title={busy ? t.ap.busy : ap.running ? t.ap.stop : t.ap.start}
        danger={ap.running}
        disabled={busy || locked}
        onPress={toggle}
      />
      {locked && (
        <View style={{ gap: 6 }} accessibilityLabel={t.ap.lockedA11y(blockers.map((b) => b.text).join('. '))}>
          {blockers.map((b) => (
            <View key={b.text} style={s.blocker}>
              <Icon name={b.wait ? 'clock-o' : 'times'} size={16} tint={b.wait ? color.yellow : color.red} />
              <Text style={[s.blockerText, { color: b.wait ? color.yellow : color.text }]}>{b.text}</Text>
            </View>
          ))}
        </View>
      )}
      {!!error && <Text style={ui.error}>{error}</Text>}
      {!ap.running && ap.stopReason && <Text style={ui.error}>{t.ap.stoppedBecause(stopReasonText(ap.stopReason))}</Text>}

      {/* Live details only while running; when stopped, the stable credentials are shown as setup info. */}
      <View>
        <Section title={t.ap.accessPoint} />
        <View style={s.status}>
          <Text style={s.statusKey}>{t.ap.status}</Text>
          <Text style={[s.statusVal, { color: ap.running ? color.turquoise : color.inactive }]}>
            {ap.running ? t.ap.running : t.ap.stopped}
          </Text>
        </View>
        {ap.running && (
          <>
            <Row k={t.ap.network} v={ap.ssid} />
            <Row k={t.ap.password} v={ap.passphrase} highlight />
            <Row k={t.ap.security} v="WPA2-PSK" />
            <Row k={t.ap.proxy} v={t.ap.proxyValue(proxyAddr, ap.proxyListening)} />
          </>
        )}
      </View>

      {ap.running ? (
        <View>
          <Section title={t.ap.switch} />
          <Pressable accessibilityRole="button" accessibilityHint={t.ap.clientsHint} onPress={() => setShowClients(true)}>
            <Row k={t.ap.clients} v={t.ap.clientsValue(ap.clients.length)} />
          </Pressable>
          <Row
            k={t.ap.address}
            v={ap.lastRequestAt && ap.lastClientIp ? t.ap.addressValue(ap.lastClientIp, ago(ap.lastRequestAt)) : t.ap.noRequests}
          />
          {ap.lastRequest && <Row k={t.ap.lastRequest} v={ap.lastRequest} />}
          {/* The Switch may only use its HTTPS check (CONNECT …:443), which can't be faked
              and is refused; it still reports connected. Only plain HTTP checks get a 200. */}
          <Row k={t.ap.httpCheck} v={ap.conntestOk ? t.ap.httpOk : ap.lastRequestAt ? t.ap.httpUnused : t.ap.waiting} />
        </View>
      ) : (
        <View>
          <Section title={t.ap.setup} />
          <Row k={t.ap.network} v={ap.ssid} />
          <Row k={t.ap.password} v={ap.passphrase} highlight />
          <Row k={t.ap.security} v="WPA2-PSK" />
          <Row k={t.ap.proxy} v={proxyAddr} />
          <Text style={[ui.hint, { marginTop: 6 }]}>{t.ap.setupHint}</Text>
        </View>
      )}
      <ClientsModal visible={showClients} onClose={() => setShowClients(false)} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP },
  cell: { paddingTop: 10, gap: 2 },
  cellTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cellLabel: { flex: 1, fontFamily: font.regular, fontSize: 16, color: color.text },
  cellValue: { fontFamily: font.regular, fontSize: 16, letterSpacing: 0.5 },
  mark: { width: 18, alignItems: 'center' },
  cellNote: { fontFamily: font.regular, fontSize: 12, color: color.textDim, marginLeft: 27, marginBottom: 8 },
  blocker: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  blockerText: { flex: 1, fontFamily: font.regular, fontSize: 15 },
  status: { flexDirection: 'row', gap: 8, paddingVertical: 1 },
  statusKey: { width: 96, fontFamily: font.regular, color: color.text, fontSize: 14 },
  statusVal: { flex: 1, fontFamily: font.regular, fontSize: 15 },
});
