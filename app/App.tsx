import { useEventListener } from 'expo';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { PermissionsAndroid, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import Bridge, { ApInfo } from './modules/bridge';

// Spike screen (plan step 2): bring the AP up and watch what the Switch asks for.
// Payload sending (step 3) comes after the Switch passes the connectivity check.

async function askPermission() {
  const p =
    Number(Platform.Version) >= 33
      ? PermissionsAndroid.PERMISSIONS.NEARBY_WIFI_DEVICES
      : PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
  return (await PermissionsAndroid.request(p)) === PermissionsAndroid.RESULTS.GRANTED;
}

export default function App() {
  const [ap, setAp] = useState<ApInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [passed, setPassed] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  const add = (line: string) => setLog((l) => [line, ...l].slice(0, 100));

  useEventListener(Bridge, 'onRequest', (e) => {
    add(`${e.status}  ${e.line}`);
    if (e.status === 200) setPassed(true);
  });
  useEventListener(Bridge, 'onStopped', (e) => {
    setAp(null);
    setPassed(false);
    setError(`AP stopped: ${e.reason}`);
  });

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      if (ap) {
        await Bridge.stopAp();
        setAp(null);
        setPassed(false);
      } else {
        if (!(await askPermission())) throw new Error('Permission denied');
        setAp(await Bridge.startAp());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={s.root}>
      <Text style={s.title}>SwitchBridge</Text>

      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={toggle}
        style={[s.button, ap && s.stop, busy && s.dim]}
      >
        <Text style={s.buttonText}>{busy ? '…' : ap ? 'Stop AP' : 'Start AP'}</Text>
      </Pressable>

      {!!error && <Text style={s.error}>{error}</Text>}

      {ap ? (
        <View style={s.card}>
          <Text style={s.label}>Network</Text>
          <Text style={s.value} selectable>{ap.ssid}</Text>
          <Text style={s.label}>Password</Text>
          <Text style={s.value} selectable>{ap.passphrase}</Text>
          <Text style={s.hint}>
            One-time Switch setup: System Settings → Internet → Internet Settings → Manual Setup. Enter the
            network name and password above, then set Proxy Settings → On, server {ap.gateway}, port 8080.
          </Text>
          <Text style={[s.status, passed && s.ok]}>
            {passed ? '✓ Switch passed the connectivity check' : 'Waiting for the Switch…'}
          </Text>
        </View>
      ) : (
        <Text style={s.hint}>
          Turn on airplane mode, then turn Wi-Fi back on without joining any network. The AP refuses to start
          while any internet connection exists, and shuts down if one appears.
        </Text>
      )}

      <ScrollView style={s.log}>
        {log.map((l, i) => (
          <Text key={i} style={s.logLine}>{l}</Text>
        ))}
      </ScrollView>
      <StatusBar style="auto" />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff', padding: 16, paddingTop: 56, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  button: { backgroundColor: '#1a7f37', padding: 16, borderRadius: 8, alignItems: 'center' },
  stop: { backgroundColor: '#cf222e' },
  dim: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: '600' },
  error: { color: '#cf222e' },
  card: { gap: 4, padding: 12, borderRadius: 8, backgroundColor: '#f6f8fa' },
  label: { color: '#57606a', fontSize: 12 },
  value: { fontSize: 20, fontFamily: 'monospace' },
  hint: { color: '#57606a', marginTop: 8 },
  status: { marginTop: 8, fontWeight: '600' },
  ok: { color: '#1a7f37' },
  log: { flex: 1 },
  logLine: { fontFamily: 'monospace', fontSize: 12 },
});
