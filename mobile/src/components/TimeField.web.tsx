import { Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { styles } from './ui';
import type { TimeFieldProps } from './TimeField';

export default function TimeField({ label, value, disabled, onChange }: TimeFieldProps) {
  const colors = useColors();
  return <View style={{ gap: 7 }}><Text style={[styles.label, { color: colors.text }]}>{label} (Philippine time)</Text><input type="time" aria-label={label} value={value} disabled={disabled} onChange={e => onChange(e.target.value)} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: 13, minHeight: 50, fontSize: 16, borderRadius: 10, border: `1px solid ${colors.border}`, color: colors.text, backgroundColor: colors.surface }} /></View>;
}
