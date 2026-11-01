import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { bookingTimezone, formatSchedule, scheduleInstant, scheduleParts } from '../lib/requests';
import { Button, Message, styles } from './ui';

export type SchedulePickerProps = { date: string; time: string; disabled: boolean; onChange(date: string, time: string): void };

export default function SchedulePicker({ date, time, disabled, onChange }: SchedulePickerProps) {
  const colors = useColors();
  const mounted = useRef(true);
  const [error, setError] = useState('');
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; void DateTimePickerAndroid.dismiss('date').catch(() => {}); void DateTimePickerAndroid.dismiss('time').catch(() => {}); }; }, []);
  const choose = (mode: 'date' | 'time') => { setError(''); DateTimePickerAndroid.open({
    value: scheduleInstant(date, time) || new Date(Date.now() + 86400000), mode, timeZoneName: bookingTimezone, is24Hour: false,
    ...(mode === 'date' ? { minimumDate: new Date() } : {}),
    onValueChange: (_event, value) => {
      if (!mounted.current) return;
      const parts = scheduleParts(value);
      onChange(mode === 'date' ? parts.date : date, mode === 'time' ? parts.time : time);
    },
    onError: () => { if (mounted.current) setError('Unable to open the date/time picker. Check that your Android app is up to date and try again.'); },
  }); };
  const instant = scheduleInstant(date, time);
  return <View style={styles.stack}><Text style={[styles.label, { color: colors.text }]}>Schedule (Philippine time)</Text>
    {!!error && <Message error>{error}</Message>}
    <Text style={[styles.text, { color: colors.text }]}>{instant ? formatSchedule(instant) : 'Choose a date and time'}</Text>
    <View style={styles.wrap}><Button title="Choose date" secondary disabled={disabled} onPress={() => choose('date')} /><Button title="Choose time" secondary disabled={disabled} onPress={() => choose('time')} /></View>
  </View>;
}
