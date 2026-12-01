import { useEventListener } from 'expo';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import Bridge, { NetKind, Status } from './modules/bridge';
import ApScreen from './src/ApScreen';
import LogsScreen from './src/LogsScreen';
import PayloadsScreen from './src/PayloadsScreen';
import { color, Entry } from './src/ui';

const MAX_LOG = 1000;
// ponytail: status is polled (1 s), not pushed; restricted networks like Wi-Fi Calling
// don't reach app network callbacks, but they do show up in the poll.
const POLL_MS = 1000;

const TABS = ['AP', 'Payloads', 'Logs'] as const;
type Tab = (typeof TABS)[number];

function gapProblems(s: Status): string[] {
  const p = s.airplane ? [] : ['airplane mode is off'];
  const names: Record<NetKind, string> = {
    ims: 'Wi-Fi Calling', vpn: 'VPN', cellular: 'mobile data', wifi: 'Wi-Fi connection',
    ethernet: 'Ethernet', bluetooth: 'Bluetooth tethering', other: 'unknown network',
  };
  return p.concat(s.networks.map((n) => names[n.kind] + (n.suspended ? ' (shutting down)' : '')));
}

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
  const [tab, setTab] = useState<Tab>('AP');
  const [status, setStatus] = useState<Status | null>(null);
  const [log, setLog] = useState<Entry[]>([]);
  const nextId = useRef(0);

  useEventListener(Bridge, 'onLog', (e) =>
    setLog((l) => [{ ...e, id: nextId.current++ }, ...l].slice(0, MAX_LOG)),
  );

  useEffect(() => {
    // Native keeps every recent line (incl. those logged before the UI subscribed), so
    // replace rather than append: appending duplicated lines on remount/hot reload.
    setLog(Bridge.getLogs().reverse().map((e) => ({ ...e, id: nextId.current++ })));
  }, []);

  const refresh = () => Bridge.getStatus().then(setStatus, () => {});
  useEffect(() => {
    let inFlight = false;
    const tick = () => {
      if (inFlight) return;
      inFlight = true;
      refresh().finally(() => (inFlight = false));
    };
    tick();
    const id = setInterval(tick, POLL_MS);
    return () => clearInterval(id);
  }, []);

  const problems = status ? gapProblems(status) : [];

  return (
    <View style={[s.root, { paddingTop: inset.top + 8, paddingLeft: inset.left, paddingRight: inset.right }]}>
      {status && (
        <View style={s.body}>
          <View style={[s.banner, { backgroundColor: problems.length ? color.bad : color.ok }]}>
            <Text style={s.bannerText}>
              {problems.length ? `Not air-gapped: ${problems.join(', ')}` : 'Air-gapped ✓'}
            </Text>
          </View>
          {/* All tabs stay mounted so typed input and scroll position survive switching. */}
          <View style={[s.page, tab !== 'AP' && s.hidden]}>
            <ApScreen status={status} refresh={refresh} />
          </View>
          <View style={[s.page, tab !== 'Payloads' && s.hidden]}>
            <PayloadsScreen status={status} log={log} />
          </View>
          <View style={[s.page, tab !== 'Logs' && s.hidden]}>
            <LogsScreen log={log} clear={() => setLog([])} />
          </View>
        </View>
      )}

      <View style={[s.tabBar, { paddingBottom: inset.bottom }]} accessibilityRole="tablist">
        {TABS.map((t) => (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            onPress={() => setTab(t)}
            style={s.tab}
          >
            <Text style={[s.tabText, tab === t && s.tabTextOn]}>{t}</Text>
            <View style={[s.tabMark, tab === t && s.tabMarkOn]} />
          </Pressable>
        ))}
      </View>
      <StatusBar style="auto" />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  body: { flex: 1, paddingHorizontal: 12, gap: 8 },
  banner: { padding: 10, borderRadius: 8 },
  bannerText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  page: { flex: 1 },
  hidden: { display: 'none' },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: color.border, backgroundColor: '#fff' },
  tab: { flex: 1, alignItems: 'center', paddingTop: 12 },
  tabText: { fontSize: 15, fontWeight: '600', color: color.muted, paddingBottom: 10 },
  tabTextOn: { color: color.text },
  tabMark: { height: 3, width: 32, borderRadius: 2, backgroundColor: 'transparent' },
  tabMarkOn: { backgroundColor: color.ok },
});
