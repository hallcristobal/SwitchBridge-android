import { useState } from 'react';
import { PermissionsAndroid, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import Bridge, { NetKind, Status } from '../modules/bridge';
import { Button, color, errMsg, Row, s as ui } from './ui';

type Tone = 'ok' | 'warn' | 'bad' | 'idle';
type Tile = { label: string; value: string; tone: Tone };

const ago = (t: number) => {
  const sec = Math.max(0, Math.round((Date.now() - t) / 1000));
  return sec < 60 ? `${sec}s` : `${Math.round(sec / 60)}m`;
};

async function askPermission() {
  const p =
    Number(Platform.Version) >= 33
      ? PermissionsAndroid.PERMISSIONS.NEARBY_WIFI_DEVICES
      : PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
  return (await PermissionsAndroid.request(p)) === PermissionsAndroid.RESULTS.GRANTED;
}

function netTile(s: Status, label: string, kinds: NetKind[], offText: string, activeText = 'Active'): Tile {
  const ns = s.networks.filter((n) => kinds.includes(n.kind));
  if (!ns.length) return { label, value: offText, tone: 'ok' };
  if (ns.every((n) => n.suspended)) return { label, value: 'Shutting down…', tone: 'warn' };
  return { label, value: activeText, tone: 'bad' };
}

function tiles(s: Status): Tile[] {
  const wifi = netTile(s, 'Wi-Fi', ['wifi'], '', 'Connected');
  const dns = 'AP DNS upstream';
  return [
    { label: 'Airplane mode', value: s.airplane ? 'On' : 'Off', tone: s.airplane ? 'ok' : 'bad' },
    wifi.value
      ? wifi
      : s.wifiRadio
        ? { label: 'Wi-Fi', value: 'On · not connected', tone: 'ok' }
        : { label: 'Wi-Fi', value: 'Off (AP needs it on)', tone: 'warn' },
    netTile(s, 'Mobile data', ['cellular'], 'Off'),
    netTile(s, 'Wi-Fi Calling', ['ims'], 'Off'),
    netTile(s, 'VPN', ['vpn'], 'Off'),
    netTile(s, 'Other networks', ['ethernet', 'bluetooth', 'other'], 'None'),
    !s.ap.running
      ? { label: dns, value: '—', tone: 'idle' }
      : !s.dns.logAccess
        ? { label: dns, value: 'Unknown (no log access)', tone: 'idle' }
        : s.dns.upstream === 'none'
          ? { label: dns, value: 'None', tone: 'ok' }
          : s.dns.upstream === null
            ? { label: dns, value: 'Waiting…', tone: 'idle' }
            : { label: dns, value: s.dns.upstream, tone: 'bad' },
    s.ap.running
      ? { label: 'Bridge AP', value: `Up · ${s.ap.clients.length} client${s.ap.clients.length === 1 ? '' : 's'}`, tone: 'ok' }
      : { label: 'Bridge AP', value: 'Stopped', tone: 'idle' },
  ];
}

export default function ApScreen({ status, refresh }: { status: Status; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { ap } = status;

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      if (ap.running) {
        await Bridge.stopAp();
      } else {
        if (!(await askPermission())) throw new Error('Permission denied');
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
    <ScrollView contentContainerStyle={{ gap: 8 }}>
      <View style={s.grid}>
        {tiles(status).map((t) => (
          <View key={t.label} style={[s.tile, tone[t.tone]]}>
            <Text style={s.tileLabel}>{t.label}</Text>
            <Text style={s.tileValue} numberOfLines={1}>{t.value}</Text>
          </View>
        ))}
      </View>

      <Button
        title={busy ? '…' : ap.running ? 'Stop AP' : 'Start AP'}
        tone={ap.running ? 'bad' : 'ok'}
        disabled={busy}
        onPress={toggle}
      />
      {!!error && <Text style={ui.error}>{error}</Text>}
      {!ap.running && ap.stopReason && <Text style={ui.error}>AP stopped: {ap.stopReason}</Text>}

      <View style={ui.card}>
        <Row k="Network" v={ap.ssid} />
        <Row k="Password" v={ap.passphrase} />
        <Row k="Security" v="WPA2-PSK" />
        <Row
          k="Proxy"
          v={`${ap.gateway ?? '192.168.49.1'} : ${ap.proxyPort}${ap.running ? (ap.proxyListening ? '  ✓ listening' : '  ✗ not listening') : ''}`}
        />
        {ap.running && (
          <>
            <Row k="Clients" v={ap.clients.join(', ') || 'none'} />
            <Row
              k="Switch"
              v={ap.lastRequestAt ? `${ap.lastClientIp} · seen ${ago(ap.lastRequestAt)} ago` : 'no requests yet'}
            />
            {ap.lastRequest && <Row k="Last req." v={ap.lastRequest} />}
            {/* The Switch may only use its HTTPS check (CONNECT …:443), which can't be faked
                and is refused; it still reports connected. Only plain HTTP checks get a 200. */}
            <Row
              k="HTTP check"
              v={ap.conntestOk ? '✓ answered 200' : ap.lastRequestAt ? 'not used (Switch checks over HTTPS)' : 'waiting…'}
            />
          </>
        )}
        {!ap.running && (
          <Text style={ui.hint}>
            Turn on airplane mode, then turn Wi-Fi back on without joining a network. Switch setup (once): Manual
            Setup with the network and password above, security WPA2-PSK, proxy on.
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

const tone = StyleSheet.create({
  ok: { borderLeftColor: color.ok, backgroundColor: color.okBg },
  warn: { borderLeftColor: color.warn, backgroundColor: color.warnBg },
  bad: { borderLeftColor: color.bad, backgroundColor: color.badBg },
  idle: { borderLeftColor: color.idle, backgroundColor: color.panel },
});

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: { flexGrow: 1, flexBasis: '40%', borderLeftWidth: 4, borderRadius: 6, paddingVertical: 6, paddingHorizontal: 8 },
  tileLabel: { fontSize: 11, color: color.muted },
  tileValue: { fontSize: 14, fontWeight: '600', color: color.text },
});
