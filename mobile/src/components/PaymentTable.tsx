import { Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { Button, styles } from './ui';

export type PaymentRow = { key: number; label: string; detail: string; status: string; open(): void; accessibilityLabel: string };
export default function PaymentTable({ title, rows, page, pages, total, loading, disabled, onPage }: { title: string; rows: PaymentRow[]; page: number; pages: number; total: number; loading: boolean; disabled: boolean; onPage(page: number): void }) {
  const colors = useColors();
  return <><Text style={[styles.small, { color: colors.muted }]}>{total} records</Text><View accessibilityRole="list" accessibilityLabel={title} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface }}>
    <View style={{ flexDirection: 'row', gap: 8, padding: 12, backgroundColor: colors.background }}><Text style={[styles.label, { flex: 1, color: colors.text }]}>Record</Text><Text style={[styles.label, { width: 78, color: colors.text }]}>Status</Text><Text style={[styles.label, { width: 70, color: colors.text }]}>Details</Text></View>
    {rows.map(row => <View key={row.key} style={{ flexDirection: 'row', gap: 8, padding: 12, alignItems: 'center', borderTopWidth: 1, borderColor: colors.border }}><View style={{ flex: 1, minWidth: 0, gap: 4 }}><Text style={[styles.label, { color: colors.text }]}>{row.label}</Text><Text style={[styles.small, { color: colors.muted }]}>{row.detail}</Text></View><Text style={[styles.small, { width: 78, color: colors.text }]}>{row.status}</Text><View style={{ width: 70 }}><Button compact secondary title="Details" accessibilityLabel={row.accessibilityLabel} disabled={disabled} onPress={row.open} /></View></View>)}
    {!rows.length && <Text style={[styles.text, { padding: 18, color: colors.muted }]}>{loading ? 'Loading records…' : 'No records found.'}</Text>}
  </View><View style={styles.row}><Button title="Previous" secondary disabled={disabled || loading || page <= 1} onPress={() => onPage(page - 1)} /><Text style={[styles.small, { color: colors.text }]}>Page {page} of {pages}</Text><Button title="Next" secondary disabled={disabled || loading || page >= pages} onPress={() => onPage(page + 1)} /></View></>;
}
