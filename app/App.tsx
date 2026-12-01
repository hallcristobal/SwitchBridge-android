import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { UbuntuMono_400Regular, UbuntuMono_700Bold } from '@expo-google-fonts/ubuntu-mono';
import { useEventListener } from 'expo';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import Bridge, { Status } from './modules/bridge';
import { gapProblems } from './src/airgap';
import { t } from './src/i18n';
import ApScreen from './src/ApScreen';
import LogsScreen from './src/LogsScreen';
import PayloadsScreen from './src/PayloadsScreen';
import { color, Entry, font, Icon, IconName } from './src/ui';

const MAX_LOG = 1000;
// ponytail: status is polled (1 s), not pushed; restricted networks like Wi-Fi Calling
// don't reach app network callbacks, but they do show up in the poll.
const POLL_MS = 1000;

const TABS: { id: 'ap' | 'payloads' | 'logs'; icon: IconName }[] = [
  { id: 'ap', icon: 'feed' },
  { id: 'payloads', icon: 'rocket' },
  { id: 'logs', icon: 'list-alt' },
];


export default function App() {
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, UbuntuMono_400Regular, UbuntuMono_700Bold });
  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: color.bg }}>{fontsLoaded && <Main />}</View>
      <StatusBar style="light" />
    </SafeAreaProvider>
  );
}

function Main() {
  // Real system bar / cutout insets; they change when the Fold folds or unfolds.
  const inset = useSafeAreaInsets();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('ap');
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
  const gapped = !!status && problems.length === 0;

  return (
    <View style={[s.root, { paddingTop: inset.top, paddingLeft: inset.left, paddingRight: inset.right }]}>
      {/* Nyx header: title left, state right, light rule underneath. */}
      <View style={s.header}>
        <Text style={s.title}>{t.app.title}</Text>
        {status && (
          <View style={s.gap}>
            <Icon name={gapped ? 'check' : 'exclamation-triangle'} size={16} tint={gapped ? color.turquoise : color.red} />
            <Text style={[s.gapText, { color: gapped ? color.turquoise : color.red }]}>
              {gapped ? t.app.airGapped : t.app.notAirGapped}
            </Text>
          </View>
        )}
      </View>
      <View style={s.rule} />
      {!gapped && problems.length > 0 && <Text style={s.problems}>{problems.join(' • ')}</Text>}

      {status && (
        <View style={s.body}>
          {/* All tabs stay mounted so typed input and scroll position survive switching. */}
          <View style={[s.page, tab !== 'ap' && s.hidden]}>
            <ApScreen status={status} refresh={refresh} />
          </View>
          <View style={[s.page, tab !== 'payloads' && s.hidden]}>
            <PayloadsScreen status={status} log={log} />
          </View>
          <View style={[s.page, tab !== 'logs' && s.hidden]}>
            <LogsScreen log={log} clear={() => setLog([])} />
          </View>
        </View>
      )}

      <View style={s.rule} />
      <View style={[s.tabBar, { paddingBottom: inset.bottom }]} accessibilityRole="tablist">
        {TABS.map((tb) => {
          const on = tab === tb.id;
          return (
            <Pressable
              key={tb.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setTab(tb.id)}
              style={s.tab}
            >
              <Icon name={tb.icon} size={20} tint={on ? color.turquoise : color.text} />
              <Text style={[s.tabText, { color: on ? color.turquoise : color.text }]}>{t.tabs[tb.id]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 },
  title: { flex: 1, fontFamily: font.regular, fontSize: 22, color: color.text },
  gap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  gapText: { fontFamily: font.regular, fontSize: 17 },
  rule: { height: 1, backgroundColor: color.rule, marginHorizontal: 12 },
  problems: { fontFamily: font.regular, fontSize: 13, color: color.red, paddingHorizontal: 20, paddingTop: 8 },
  body: { flex: 1, paddingHorizontal: 20, paddingTop: 8 },
  page: { flex: 1 },
  hidden: { display: 'none' },
  tabBar: { flexDirection: 'row', backgroundColor: color.bg },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
  tabText: { fontFamily: font.regular, fontSize: 17 },
});
