import { Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import type { SchedulePickerProps } from './SchedulePicker';
import { styles } from './ui';

export default function SchedulePicker({ date, time, disabled, onChange }: SchedulePickerProps) {
  const colors = useColors();
  const inputStyle = { width: '100%', minWidth: 0, boxSizing: 'border-box' as const, padding: 13, minHeight: 50, fontSize: 16, borderRadius: 10, border: '1px solid ' + colors.border, color: colors.text, backgroundColor: colors.surface };
  return <View style={styles.stack}><Text style={[styles.label, { color: colors.text }]}>Schedule (Philippine time)</Text>
    <input type="date" aria-label="Service date" value={date} disabled={disabled} onChange={event => onChange(event.target.value, time)} style={inputStyle} />
    <input type="time" aria-label="Service time" value={time} disabled={disabled} onChange={event => onChange(date, event.target.value)} style={inputStyle} />
  </View>;
}
