import { useRef, type PropsWithChildren, type ReactElement, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useColors } from '../context/ThemeContext';
import { foreground } from '../lib/theme';

export const styles = StyleSheet.create({
  screen: { flex: 1 }, page: { width: '100%', maxWidth: 840, alignSelf: 'center', padding: 22, gap: 20, paddingBottom: 36 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, stack: { gap: 14 }, grow: { flex: 1 },
  title: { fontSize: 27, fontWeight: '800', lineHeight: 34 }, heading: { fontSize: 19, fontWeight: '700', lineHeight: 26 },
  text: { fontSize: 15, lineHeight: 23 }, small: { fontSize: 13, lineHeight: 20 }, label: { fontSize: 14, fontWeight: '600', lineHeight: 20 },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  button: { minHeight: 48, borderRadius: 10, borderWidth: 1, paddingHorizontal: 17, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 9 },
  buttonText: { fontSize: 15, fontWeight: '700', lineHeight: 22 }, message: { padding: 14, borderWidth: 1, borderRadius: 10, gap: 6 },
  dataRow: { flexDirection: 'row', gap: 20, justifyContent: 'space-between', paddingVertical: 15, borderBottomWidth: 1 },
  modalBackdrop: { flex: 1, backgroundColor: '#00000080', justifyContent: 'center', padding: 20 },
  modalBody: { width: '100%', maxWidth: 600, maxHeight: '90%', alignSelf: 'center', borderRadius: 16, padding: 22, gap: 18 },
});

export function Page({ children, refreshControl }: PropsWithChildren<{ refreshControl?: ReactElement }>) {
  const colors = useColors();
  return <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.background }]}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page} refreshControl={refreshControl}>{children}</ScrollView></SafeAreaView>;
}

export function Brand({ subtitle = 'Services close to home' }: { subtitle?: string }) {
  const colors = useColors();
  return <View style={[styles.row, { justifyContent: 'flex-start' }]}><View style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: foreground(colors.primary), fontSize: 25, fontWeight: '800' }}>H</Text></View><View><Text style={[styles.heading, { color: colors.text }]}>Hanaply</Text><Text style={[styles.small, { color: colors.muted }]}>{subtitle}</Text></View></View>;
}

export function Button({ title, onPress, disabled, busy, secondary = false, accessibilityLabel, compact = false }: { title: string; onPress(): void; disabled?: boolean; busy?: boolean; secondary?: boolean; accessibilityLabel?: string; compact?: boolean }) {
  const colors = useColors();
  const text = secondary ? colors.text : foreground(colors.primary);
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel || title} accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }} disabled={disabled || busy} onPress={onPress}
    style={({ pressed }) => [styles.button, compact && { paddingHorizontal: 10, paddingVertical: 10, minHeight: 44 }, { backgroundColor: secondary ? colors.surface : colors.primary, borderColor: secondary ? colors.border : colors.primary, opacity: disabled || busy ? 0.5 : pressed ? 0.8 : 1 }]}>
    {busy && <ActivityIndicator color={text} size="small" />}<Text style={[styles.buttonText, { color: text }]}>{title}</Text>
  </Pressable>;
}

export function Input({ label, ...props }: TextInputProps & { label: string }) {
  const colors = useColors();
  return <View style={{ gap: 7 }}><Text style={[styles.label, { color: colors.text }]}>{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} {...props} style={[styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }, props.style]} /></View>;
}

export function Message({ children, error = false }: PropsWithChildren<{ error?: boolean }>) {
  const colors = useColors();
  return <View accessibilityRole={error ? 'alert' : undefined} style={[styles.message, { borderColor: error ? colors.danger : colors.border, backgroundColor: colors.surface }]}><Text style={[styles.text, { color: error ? colors.danger : colors.text }]}>{children}</Text></View>;
}

export function DataRow({ label, value }: { label: string; value: string | number }) {
  const colors = useColors();
  return <View style={[styles.dataRow, { borderColor: colors.border }]}><Text style={[styles.text, { color: colors.muted, flex: 1, minWidth: 0 }]}>{label}</Text><Text selectable style={[styles.text, { color: colors.text, fontWeight: '600', flex: 1.2, minWidth: 0, textAlign: 'right' }]}>{value}</Text></View>;
}

export function Dialog({ title, children, onClose, busy = false, footer, followEnd = false }: PropsWithChildren<{ title: string; onClose(): void; busy?: boolean; footer?: ReactNode; followEnd?: boolean }>) {
  const colors = useColors();
  const scroll = useRef<ScrollViewInstance>(null);
  return <Modal visible transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}><View style={styles.modalBackdrop}><View accessibilityViewIsModal style={[styles.modalBody, { backgroundColor: colors.surface }]}><Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>{title}</Text><ScrollView ref={scroll} onContentSizeChange={() => { if (followEnd) requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: false })); }} contentContainerStyle={[styles.stack, { paddingRight: 8 }]} keyboardShouldPersistTaps="handled">{children}</ScrollView>{footer}<Button title="Close" secondary disabled={busy} onPress={onClose} /></View></View></Modal>;
}
