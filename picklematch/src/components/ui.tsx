import { router } from 'expo-router';
import React from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type PressableProps, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { initials } from '@/lib/format';
import { colors, fonts, radius, space } from '@/lib/theme';
import { Icon, type IconName } from './Icon';

// ---------------------------------------------------------------- text
type TxtVariant = 'h1' | 'h2' | 'h3' | 'body' | 'bodyBold' | 'small' | 'label' | 'number';
const txt: Record<TxtVariant, TextStyle> = {
  h1: { fontFamily: fonts.display, fontSize: 28, lineHeight: 32, letterSpacing: -0.6, color: colors.ink },
  h2: { fontFamily: fonts.display, fontSize: 21, lineHeight: 26, letterSpacing: -0.3, color: colors.ink },
  h3: { fontFamily: fonts.bodyHeavy, fontSize: 16, lineHeight: 21, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink },
  bodyBold: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  label: { fontFamily: fonts.bodyHeavy, fontSize: 11, lineHeight: 14, letterSpacing: 1.1, textTransform: 'uppercase', color: colors.muted },
  number: { fontFamily: fonts.display, fontSize: 17, color: colors.ink },
};

export function Txt({ v = 'body', style, children, numberOfLines, ...rest }:
  { v?: TxtVariant; style?: StyleProp<TextStyle>; children?: React.ReactNode; numberOfLines?: number; testID?: string; selectable?: boolean }) {
  return <Text style={[txt[v], style]} numberOfLines={numberOfLines} {...rest}>{children}</Text>;
}

// ---------------------------------------------------------------- layout
export function Screen({ children, scroll = true, refreshing, onRefresh, padded = true, footer, testID }: {
  children: React.ReactNode; scroll?: boolean; refreshing?: boolean; onRefresh?: () => void; padded?: boolean;
  footer?: React.ReactNode; testID?: string;
}) {
  const inner = padded ? { paddingHorizontal: space(5), paddingBottom: space(10) } : undefined;
  return (
    <SafeAreaView style={styles.screen} edges={['top']} testID={testID}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={inner}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} /> : undefined}>
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner]}>{children}</View>
      )}
      {footer}
    </SafeAreaView>
  );
}

export function Header({ title, subtitle, back = false, right }: { title?: string; subtitle?: string; back?: boolean; right?: React.ReactNode }) {
  return (
    <View style={styles.header}>
      {back && (
        <Pressable accessibilityRole="button" accessibilityLabel="Zpět" testID="back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={styles.iconBtn}>
          <Icon name="back" />
        </Pressable>
      )}
      <View style={{ flex: 1 }}>
        {title ? <Txt v="h1" numberOfLines={2}>{title}</Txt> : null}
        {subtitle ? <Txt v="small" style={{ marginTop: 2 }}>{subtitle}</Txt> : null}
      </View>
      {right}
    </View>
  );
}

export function IconButton({ name, onPress, label, badge, testID, tone = 'default' }:
  { name: IconName; onPress: () => void; label: string; badge?: number; testID?: string; tone?: 'default' | 'primary' }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} testID={testID}
      style={[styles.iconBtn, tone === 'primary' && { backgroundColor: colors.primary }]}>
      <Icon name={name} color={tone === 'primary' ? colors.white : colors.ink} />
      {badge ? <View style={styles.badgeDot}><Text style={styles.badgeDotText}>{badge > 9 ? '9+' : badge}</Text></View> : null}
    </Pressable>
  );
}

export function Section({ title, action, children, style }: { title: string; action?: React.ReactNode; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: space(6) }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space(3) }}>
        <Txt v="label" style={{ flex: 1 }}>{title}</Txt>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Card({ children, style, onPress, testID, accent }: {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; testID?: string; accent?: string;
}) {
  const body = (
    <View style={[styles.card, accent ? { borderLeftWidth: 4, borderLeftColor: accent } : null, style]}>{children}</View>
  );
  if (!onPress) return <View testID={testID}>{body}</View>;
  return (
    <Pressable onPress={onPress} testID={testID} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      {body}
    </Pressable>
  );
}

export const Row = ({ children, style, gap = 8 }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
);

export const Divider = () => <View style={{ height: 1, backgroundColor: colors.line, marginVertical: space(3) }} />;

// ---------------------------------------------------------------- controls
type BtnKind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'lime';
export function Button({ title, onPress, kind = 'primary', loading, disabled, icon, style, testID, small }: {
  title: string; onPress?: () => void; kind?: BtnKind; loading?: boolean; disabled?: boolean; icon?: IconName;
  style?: StyleProp<ViewStyle>; testID?: string; small?: boolean;
} & Pick<PressableProps, 'accessibilityLabel'>) {
  const k = btn[kind];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading) }}
      onPress={disabled || loading ? undefined : onPress}
      style={({ pressed }) => [
        styles.btn, small && styles.btnSmall, { backgroundColor: k.bg, borderColor: k.border },
        (disabled || loading) && { opacity: 0.5 }, pressed && { transform: [{ scale: 0.98 }] }, style,
      ]}>
      {loading ? <ActivityIndicator color={k.fg} /> : (
        <>
          {icon ? <Icon name={icon} color={k.fg} size={small ? 16 : 20} /> : null}
          <Text style={[styles.btnText, small && { fontSize: 14 }, { color: k.fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}
const btn: Record<BtnKind, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
  lime: { bg: colors.lime, fg: colors.ink, border: colors.lime },
  secondary: { bg: colors.surface, fg: colors.ink, border: colors.line },
  ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
  danger: { bg: colors.surface, fg: colors.danger, border: colors.dangerSoft },
};

export function Chip({ label, selected, onPress, testID, icon }: { label: string; selected?: boolean; onPress?: () => void; testID?: string; icon?: IconName }) {
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!selected }}
      style={[styles.chip, selected && { backgroundColor: colors.ink, borderColor: colors.ink }]}>
      {icon ? <Icon name={icon} size={15} color={selected ? colors.white : colors.ink} /> : null}
      <Text style={[styles.chipText, selected && { color: colors.white }]}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string | number>({ options, value, onChange, testID }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; testID?: string;
}) {
  return (
    <View style={styles.segment} testID={testID}>
      {options.map((o) => (
        <Pressable key={String(o.value)} onPress={() => onChange(o.value)} testID={testID ? `${testID}-${o.value}` : undefined}
          accessibilityRole="button" accessibilityState={{ selected: o.value === value }}
          style={[styles.segmentItem, o.value === value && styles.segmentItemOn]}>
          <Text style={[styles.segmentText, o.value === value && { color: colors.ink }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Field({ label, hint, style, ...props }: TextInputProps & { label: string; hint?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginBottom: space(4) }, style]}>
      <Txt v="label" style={{ marginBottom: 6 }}>{label}</Txt>
      <TextInput placeholderTextColor={colors.faint} {...props} style={[styles.input, props.multiline && { minHeight: 90, textAlignVertical: 'top' }]} />
      {hint ? <Txt v="small" style={{ marginTop: 4 }}>{hint}</Txt> : null}
    </View>
  );
}

// ---------------------------------------------------------------- display
export function Avatar({ name, color, size = 40, ring }: { name: string; color: string; size?: number; ring?: string }) {
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center',
      borderWidth: ring ? 2.5 : 0, borderColor: ring,
    }}>
      <Text style={{ color: colors.white, fontFamily: fonts.bodyHeavy, fontSize: size * 0.38 }}>{initials(name)}</Text>
    </View>
  );
}

export function Badge({ label, tone = 'neutral', testID }: { label: string; tone?: 'neutral' | 'primary' | 'lime' | 'warning' | 'danger' | 'success' | 'coral'; testID?: string }) {
  const t = {
    neutral: [colors.surfaceAlt, colors.muted], primary: [colors.primarySoft, colors.primary], lime: [colors.limeSoft, colors.primaryDark],
    warning: [colors.warningSoft, '#8A5A12'], danger: [colors.dangerSoft, colors.danger], success: [colors.primarySoft, colors.success],
    coral: [colors.coralSoft, '#A23D17'],
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t[0] }]} testID={testID}>
      <Text style={[styles.badgeText, { color: t[1] }]}>{label}</Text>
    </View>
  );
}

export const DemoBadge = () => <Badge label="DEMO" tone="warning" />;

export function Loading() {
  return <View style={{ padding: space(10), alignItems: 'center' }}><ActivityIndicator color={colors.primary} size="large" /></View>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.error} testID="error">
      <Txt v="bodyBold" style={{ color: colors.danger }}>{message}</Txt>
      {onRetry ? <Button title="Zkusit znovu" kind="ghost" small onPress={onRetry} /> : null}
    </View>
  );
}

export function Empty({ icon = 'ball', title, text, action }: { icon?: IconName; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}><Icon name={icon} size={28} color={colors.primary} /></View>
      <Txt v="h3" style={{ textAlign: 'center' }}>{title}</Txt>
      {text ? <Txt v="small" style={{ textAlign: 'center', marginTop: 4 }}>{text}</Txt> : null}
      {action ? <View style={{ marginTop: space(4) }}>{action}</View> : null}
    </View>
  );
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Txt v="label">{label}</Txt>
      <Txt v="h2" style={{ marginTop: 4 }}>{value}</Txt>
      {sub ? <Txt v="small">{sub}</Txt> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingTop: space(3), paddingBottom: space(2) },
  iconBtn: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.line,
  },
  badgeDot: {
    position: 'absolute', top: -3, right: -3, minWidth: 19, height: 19, borderRadius: 10, backgroundColor: colors.coral,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: colors.bg,
  },
  badgeDotText: { color: colors.white, fontFamily: fonts.bodyHeavy, fontSize: 10 },
  card: {
    backgroundColor: colors.surface, borderRadius: radius.lg, padding: space(4), borderWidth: 1, borderColor: colors.line,
  },
  btn: {
    minHeight: 52, borderRadius: radius.pill, paddingHorizontal: space(5), flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 8, borderWidth: 1.5,
  },
  btnSmall: { minHeight: 38, paddingHorizontal: space(4) },
  btnText: { fontFamily: fonts.bodyHeavy, fontSize: 16 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: radius.pill,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line,
  },
  chipText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  segment: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, padding: 4 },
  segmentItem: { flex: 1, height: 38, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  segmentItemOn: { backgroundColor: colors.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  segmentText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.muted },
  input: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 14,
    paddingVertical: 12, fontFamily: fonts.body, fontSize: 16, color: colors.ink,
  },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, alignSelf: 'flex-start' },
  badgeText: { fontFamily: fonts.bodyHeavy, fontSize: 11, letterSpacing: 0.4 },
  error: { backgroundColor: colors.dangerSoft, borderRadius: radius.md, padding: space(3), marginVertical: space(2), gap: 4 },
  empty: { alignItems: 'center', padding: space(8), backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed' },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: space(3) },
});
