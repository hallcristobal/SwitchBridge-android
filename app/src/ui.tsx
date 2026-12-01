import FontAwesome from '@expo/vector-icons/FontAwesome';
import { ComponentProps, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';

import { LogCat, LogEntry } from '../modules/bridge';
import { t } from './i18n';

export type Entry = LogEntry & { id: number };
export type IconName = ComponentProps<typeof FontAwesome>['name'];

// hekate (Nyx) theme, values from CTCaer/hekate bdk/libs/lvgl/lv_themes/lv_theme_hekate.{c,h}
// and the inline text colors in nyx/nyx_gui/frontend/gui.c.
export const color = {
  bg: '#2D2D2D', // COLOR_HOS_BG
  bgDark: '#222222', // COLOR_HOS_BG_DARK
  bgDarker: '#1B1B1B', // COLOR_HOS_BG_DARKER
  bgLight: '#3D3D3D', // COLOR_BG_LIGHT (buttons)
  bar: '#4D4D4D', // COLOR_BAR
  line: '#656565', // COLOR_LINE (dividers)
  rule: '#DDDDDD', // header/footer rule in Nyx screens
  text: '#FBFBFB', // COLOR_HOS_TXT_WHITE
  textDim: '#CBCBCB', // description text
  inactive: '#888888', // inactive button text
  off: '#D0D0D0', // "OFF" values
  turquoise: '#00FFC9', // COLOR_HOS_TURQUOISE (accent)
  tealLighter: '#00EDBA', // COLOR_HOS_TEAL_LIGHTER (pressed/selected border)
  tealLight: '#00B78F', // COLOR_HOS_TEAL_LIGHT
  cyan: '#00CCFF', // section headers on info screens
  greenish: '#C7EA46', // highlighted values
  yellow: '#FFDD00', // warnings
  orange: '#FF8000', // warnings
  red: '#FF3C28', // errors
  green: '#96FF00', // "good" marks (gui.c)
};

export const font = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  mono: 'UbuntuMono_400Regular',
  monoBold: 'UbuntuMono_700Bold',
};

export type Tone = 'ok' | 'warn' | 'bad' | 'idle';
export const toneColor: Record<Tone, string> = { ok: color.turquoise, warn: color.yellow, bad: color.red, idle: color.inactive };

/**
 * User-facing text for an error: the translation of a native BridgeException code when
 * there is one, else the message without Expo's "Call to function … rejected → Caused by:" wrapper.
 */
export const errMsg = (e: unknown) => {
  const code = (e as { code?: string } | null)?.code;
  if (code && t.errors[code]) return t.errors[code];
  const m = e instanceof Error ? e.message : String(e);
  return m.includes('Caused by: ') ? m.slice(m.lastIndexOf('Caused by: ') + 11) : m;
};

export function Icon({ name, size = 18, tint = color.text }: { name: IconName; size?: number; tint?: string }) {
  return <FontAwesome name={name} size={size} color={tint} />;
}

/** Cyan "Section:" header, like Nyx info screens. */
export function Section({ title }: { title: string }) {
  return <Text style={s.section}>{title}:</Text>;
}

export function Row({ k, v, highlight }: { k: string; v: string; highlight?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={s.rowKey}>{k}</Text>
      <Text style={[s.rowVal, highlight && { color: color.greenish }]} selectable>{v}</Text>
    </View>
  );
}

/** Nyx button: light-grey slab; pressed = teal border + turquoise text. */
export function Button({ title, icon, onPress, disabled, danger }: {
  title: string; icon?: IconName; onPress: () => void; disabled?: boolean; danger?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}>
      {({ pressed }) => {
        const tint = disabled ? color.inactive : pressed ? color.turquoise : danger ? color.red : color.text;
        return (
          <View style={[s.button, pressed && s.pressed]}>
            {icon && <Icon name={icon} tint={tint} />}
            <Text style={[s.buttonText, { color: tint }]}>{title}</Text>
          </View>
        );
      }}
    </Pressable>
  );
}

/**
 * Small Nyx button. With `on` it's a toggle (on = teal border + turquoise text, off = grey);
 * without `on` it's an action (white text, turquoise while pressed), never greyed out.
 */
export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  const toggle = on !== undefined;
  return (
    <Pressable
      accessibilityRole={toggle ? 'switch' : 'button'}
      accessibilityState={toggle ? { checked: on } : undefined}
      onPress={onPress}
    >
      {({ pressed }) => (
        <View style={[s.chip, (on || pressed) && s.chipOn]}>
          <Text
            style={[s.chipText, { color: pressed || on ? color.turquoise : toggle ? color.inactive : color.text }]}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function Input(props: TextInputProps) {
  const [focus, setFocus] = useState(false);
  return (
    <TextInput
      placeholderTextColor={color.inactive}
      selectionColor={color.tealLight}
      cursorColor={color.turquoise}
      {...props}
      onFocus={(e) => (setFocus(true), props.onFocus?.(e))}
      onBlur={(e) => (setFocus(false), props.onBlur?.(e))}
      style={[s.input, focus && { borderColor: color.tealLighter }, props.style]}
    />
  );
}

const catColor: Record<LogCat, { color: string }> = {
  app: { color: color.cyan },
  http: { color: color.greenish },
  dns: { color: color.orange },
  relay: { color: color.turquoise },
};

export const time = (t: number) => new Date(t).toTimeString().slice(0, 8) + '.' + String(t % 1000).padStart(3, '0');

export function LogLine({ item }: { item: Entry }) {
  return (
    <Text style={s.logLine} selectable>
      <Text style={s.logTime}>{time(item.t)} </Text>
      <Text style={catColor[item.cat]}>{item.cat.padEnd(6)}</Text>
      {item.msg}
    </Text>
  );
}

/** Short, non-virtualized log (for use inside a ScrollView). The Logs tab uses a FlatList. */
export function LogList({ entries, empty }: { entries: Entry[]; empty: string }) {
  return (
    <View style={s.log}>
      {entries.length === 0 ? <Text style={s.empty}>{empty}</Text> : entries.map((e) => <LogLine key={e.id} item={e} />)}
    </View>
  );
}

export const s = StyleSheet.create({
  section: { fontFamily: font.regular, fontSize: 17, color: color.cyan, marginTop: 6 },
  hint: { fontFamily: font.regular, color: color.textDim, fontSize: 13, lineHeight: 18 },
  error: { fontFamily: font.regular, color: color.red, fontSize: 14 },
  divider: { height: 1, backgroundColor: color.line },
  row: { flexDirection: 'row', gap: 8, paddingVertical: 1 },
  rowKey: { width: 96, fontFamily: font.regular, color: color.text, fontSize: 14 },
  rowVal: { flex: 1, fontFamily: font.mono, color: color.text, fontSize: 15 },
  button: {
    flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: color.bgLight, borderRadius: 6, paddingVertical: 13, paddingHorizontal: 16,
    borderWidth: 3, borderColor: color.bgLight,
    elevation: 4, shadowColor: '#000', // Nyx buttons carry a soft drop shadow
  },
  pressed: { borderColor: color.tealLighter, elevation: 0 },
  buttonText: { fontFamily: font.regular, fontSize: 18 },
  chip: {
    paddingVertical: 4, paddingHorizontal: 12, borderRadius: 6, backgroundColor: color.bgLight,
    borderWidth: 2, borderColor: color.bgLight,
  },
  chipOn: { borderColor: color.tealLighter },
  chipText: { fontFamily: font.medium, fontSize: 13 },
  input: {
    backgroundColor: color.bgDark, borderWidth: 2, borderColor: color.line, borderRadius: 6,
    paddingHorizontal: 10, paddingVertical: 8, fontFamily: font.mono, fontSize: 17, color: color.text,
  },
  log: { backgroundColor: color.bgDarker, borderRadius: 6, padding: 8, gap: 2 },
  logLine: { fontFamily: font.mono, fontSize: 13, color: color.textDim },
  logTime: { color: color.inactive },
  empty: { fontFamily: font.regular, color: color.inactive, fontSize: 13 },
});
