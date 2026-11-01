import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useEffect, useRef, useState } from 'react';
import { scheduleInstant, scheduleParts } from '../lib/requests';
import { Button, Message } from './ui';

export type TimeFieldProps = { label: string; value: string; disabled: boolean; onChange(value: string): void };
export default function TimeField({ label, value, disabled, onChange }: TimeFieldProps) {
  const mounted = useRef(true), pending = useRef(false);
  const [error, setError] = useState('');
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (pending.current) void DateTimePickerAndroid.dismiss('time').catch(() => {}); }; }, []);
  const choose = () => { pending.current = true; setError(''); DateTimePickerAndroid.open({ mode: 'time', value: scheduleInstant('2030-01-01', value) || new Date(), timeZoneName: 'Asia/Manila', is24Hour: true,
    onValueChange: (_event, date) => { pending.current = false; if (mounted.current) onChange(scheduleParts(date).time); },
    onDismiss: () => { pending.current = false; }, onError: () => { pending.current = false; if (mounted.current) setError('Unable to open the time picker. Try again.'); },
  }); };
  return <>{!!error && <Message error>{error}</Message>}<Button title={`${label}: ${value}`} accessibilityLabel={label} secondary disabled={disabled} onPress={choose} /></>;
}
