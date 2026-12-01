import { useEventListener } from 'expo';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { FlatList, PermissionsAndroid, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import Bridge, { LogCat, LogEntry, NetKind, Status } from './modules/bridge';

type Tone = 'ok' | 'warn' | 'bad' | 'idle';
type Tile = { label: string; value: string; tone: Tone };

const CATS: LogCat[] = ['app', 'http', 'dns'];
const MAX_LOG = 1000;
// ponytail: status is polled (1 s), not pushed; restricted networks like Wi-Fi Calling
// don't reach app network callbacks, but they do show up in the poll.
const POLL_MS = 1000;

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
      ? { label: 'AP DNS upstream', value: '—', tone: 'idle' }
      : !s.dns.logAccess
        ? { label: 'AP DNS upstream', value: 'Unknown (no log access)', tone: 'idle' }
        : s.dns.upstream === 'none'
          ? { label: 'AP DNS upstream', value: 'None', tone: 'ok' }
          : s.dns.upstream === null
            ? { label: 'AP DNS upstream', value: 'Waiting…', tone: 'idle' }
            : { label: 'AP DNS upstream', value: s.dns.upstream, tone: 'bad' },
    s.ap.running
      ? { label: 'Bridge AP', value: `Up · ${s.ap.clients.length} client${s.ap.clients.length === 1 ? '' : 's'}`, tone: 'ok' }
      : { label: 'Bridge AP', value: 'Stopped', tone: 'idle' },
  ];
}

function gapProblems(s: Status): string[] {
  const p = s.airplane ? [] : ['airplane mode is off'];
  const names: Record<NetKind, string> = {
    ims: 'Wi-Fi Calling', vpn: 'VPN', cellular: 'mobile data', wifi: 'Wi-Fi connection',
    ethernet: 'Ethernet', bluetooth: 'Bluetooth tethering', other: 'unknown network',
  };
  return p.concat(s.networks.map((n) => names[n.kind] + (n.suspended ? ' (shutting down)' : '')));
}

const time = (t: number) => new Date(t).toTimeString().slice(0, 8) + '.' + String(t % 1000).padStart(3, '0');

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  // Real system bar / cutout insets; they change when the Fold folds or unfolds.
  const inset = useSafeAreaInsets();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [log, setLog] = useState<(LogEntry & { id: number })[]>([]);
  const [show, setShow] = useState<Record<LogCat, boolean>>({ app: true, http: true, dns: true });
  const nextId = useRef(0);

  useEventListener(Bridge, 'onLog', (e) =>
    setLog((l) => [{ ...e, id: nextId.current++ }, ...l].slice(0, MAX_LOG)),
  );

  useEffect(() => {
    // Lines logged before this screen subscribed (e.g. at app start).
    setLog((l) => [...l, ...Bridge.getLogs().reverse().map((e) => ({ ...e, id: nextId.current++ }))].slice(0, MAX_LOG));
  }, []);

  useEffect(() => {
    let alive = true;
    let inFlight = false;
    const tick = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const s = await Bridge.getStatus();
        if (alive) setStatus(s);
      } catch {
        // next tick retries
      } finally {
        inFlight = false;
      }
    };
    tick();
    const id = setInterval(tick, POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const running = status?.ap.running ?? false;

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      if (running) {
        await Bridge.stopAp();
      } else {
        if (!(await askPermission())) throw new Error('Permission denied');
        await Bridge.startAp();
      }
      setStatus(await Bridge.getStatus());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const problems = status ? gapProblems(status) : [];
  const shown = log.filter((e) => show[e.cat]);

  return (
    <View
      style={[
        s.root,
        { paddingTop: inset.top + 8, paddingBottom: inset.bottom + 8, paddingLeft: inset.left + 12, paddingRight: inset.right + 12 },
      ]}
    >
      {status && (
        <View style={[s.banner, problems.length ? s.bannerBad : s.bannerOk]}>
          <Text style={s.bannerText}>
            {problems.length ? `Not air-gapped: ${problems.join(', ')}` : 'Air-gapped ✓'}
          </Text>
        </View>
      )}

      {status && (
        <View style={s.grid}>
          {tiles(status).map((t) => (
            <View key={t.label} style={[s.tile, tone[t.tone]]}>
              <Text style={s.tileLabel}>{t.label}</Text>
              <Text style={s.tileValue} numberOfLines={1}>{t.value}</Text>
            </View>
          ))}
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        disabled={busy || !status}
        onPress={toggle}
        style={[s.button, running && s.stop, (busy || !status) && s.dim]}
      >
        <Text style={s.buttonText}>{busy ? '…' : running ? 'Stop AP' : 'Start AP'}</Text>
      </Pressable>

      {!!error && <Text style={s.error}>{error}</Text>}
      {!running && status?.ap.stopReason && <Text style={s.error}>AP stopped: {status.ap.stopReason}</Text>}

      {status && (
        <View style={s.card}>
          <Row k="Network" v={status.ap.ssid} />
          <Row k="Password" v={status.ap.passphrase} />
          <Row k="Security" v="WPA2-PSK" />
          <Row k="Proxy" v={`${status.ap.gateway ?? '192.168.49.1'} : ${status.ap.proxyPort}${running ? (status.ap.proxyListening ? '  ✓ listening' : '  ✗ not listening') : ''}`} />
          {running && (
            <>
              <Row k="Conn. test" v={status.ap.conntestOk ? '✓ Switch passed' : 'Waiting for the Switch…'} />
              <Row k="Clients" v={status.ap.clients.join(', ') || 'none'} />
            </>
          )}
          {!running && (
            <Text style={s.hint}>
              Turn on airplane mode, then turn Wi-Fi back on without joining a network. Switch setup (once): Manual
              Setup with the network and password above, security WPA2-PSK, proxy on.
            </Text>
          )}
        </View>
      )}

      <View style={s.logBar}>
        {CATS.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="switch"
            accessibilityState={{ checked: show[c] }}
            onPress={() => setShow((v) => ({ ...v, [c]: !v[c] }))}
            style={[s.chip, show[c] && s.chipOn]}
          >
            <Text style={[s.chipText, show[c] && s.chipTextOn]}>{c.toUpperCase()}</Text>
          </Pressable>
        ))}
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" onPress={() => setLog([])} style={s.chip}>
          <Text style={s.chipText}>CLEAR</Text>
        </Pressable>
      </View>

      <FlatList
        style={s.log}
        data={shown}
        keyExtractor={(e) => String(e.id)}
        renderItem={({ item }) => (
          <Text style={s.logLine} selectable>
            <Text style={s.logTime}>{time(item.t)} </Text>
            <Text style={catColor[item.cat]}>{item.cat.padEnd(4)} </Text>
            {item.msg}
          </Text>
        )}
      />
      <StatusBar style="auto" />
    </View>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={s.row}>
      <Text style={s.rowKey}>{k}</Text>
      <Text style={s.rowVal} selectable>{v}</Text>
    </View>
  );
}

const tone = StyleSheet.create({
  ok: { borderLeftColor: '#1a7f37', backgroundColor: '#dafbe1' },
  warn: { borderLeftColor: '#9a6700', backgroundColor: '#fff8c5' },
  bad: { borderLeftColor: '#cf222e', backgroundColor: '#ffebe9' },
  idle: { borderLeftColor: '#8c959f', backgroundColor: '#f6f8fa' },
});

const catColor = StyleSheet.create({
  app: { color: '#0969da' },
  http: { color: '#8250df' },
  dns: { color: '#bc4c00' },
});

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff', gap: 8 },
  banner: { padding: 10, borderRadius: 8 },
  bannerOk: { backgroundColor: '#1a7f37' },
  bannerBad: { backgroundColor: '#cf222e' },
  bannerText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: { flexGrow: 1, flexBasis: '40%', borderLeftWidth: 4, borderRadius: 6, paddingVertical: 6, paddingHorizontal: 8 },
  tileLabel: { fontSize: 11, color: '#57606a' },
  tileValue: { fontSize: 14, fontWeight: '600', color: '#1f2328' },
  button: { backgroundColor: '#1a7f37', padding: 14, borderRadius: 8, alignItems: 'center' },
  stop: { backgroundColor: '#cf222e' },
  dim: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  error: { color: '#cf222e' },
  card: { gap: 2, padding: 10, borderRadius: 8, backgroundColor: '#f6f8fa' },
  row: { flexDirection: 'row', gap: 8 },
  rowKey: { width: 84, color: '#57606a', fontSize: 13 },
  rowVal: { flex: 1, fontFamily: 'monospace', fontSize: 13, color: '#1f2328' },
  hint: { color: '#57606a', fontSize: 12, marginTop: 4 },
  logBar: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  chip: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: '#d0d7de' },
  chipOn: { backgroundColor: '#1f2328', borderColor: '#1f2328' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#57606a' },
  chipTextOn: { color: '#fff' },
  log: { flex: 1, backgroundColor: '#f6f8fa', borderRadius: 8, padding: 6 },
  logLine: { fontFamily: 'monospace', fontSize: 11, color: '#1f2328', marginBottom: 2 },
  logTime: { color: '#8c959f' },
});
