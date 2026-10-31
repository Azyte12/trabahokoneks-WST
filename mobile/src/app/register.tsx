import { Link } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Brand, Button, Input, Message, Page, styles } from '../components/ui';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';
import type { Registration } from '../lib/types';

export default function Register() {
  const colors = useColors();
  const { register } = useSession();
  const [form, setForm] = useState<Registration>({ full_name: '', email: '', contact_number: '', role: 'client', password: '', password_confirmation: '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const field = (key: keyof Registration, value: string) => setForm(current => ({ ...current, [key]: value }));
  const submit = async () => {
    if (busy) return;
    if (!form.full_name.trim() || !form.email.trim() || !form.contact_number.trim()) { setError('Complete your name, email and mobile number.'); return; }
    if (form.password.length < 8 || form.password !== form.password_confirmation) { setError('Use at least 8 characters and matching passwords.'); return; }
    setBusy(true); setError('');
    try { await register({ ...form, full_name: form.full_name.trim(), email: form.email.trim(), contact_number: form.contact_number.trim() }); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to register.'); } finally { setBusy(false); }
  };
  return <Page><Brand /><Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Join Hanaply</Text>
    {!!error && <Message error>{error}</Message>}
    <Text style={[styles.label, { color: colors.text }]}>I want to</Text><View style={styles.wrap}>
      <Button title="Find a worker" secondary={form.role !== 'client'} disabled={busy} onPress={() => field('role', 'client')} />
      <Button title="Offer my services" secondary={form.role !== 'worker'} disabled={busy} onPress={() => field('role', 'worker')} />
    </View>
    <Input label="Full name" value={form.full_name} onChangeText={value => field('full_name', value)} autoComplete="name" editable={!busy} maxLength={150} />
    <Input label="Email" value={form.email} onChangeText={value => field('email', value)} autoComplete="email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} editable={!busy} maxLength={100} />
    <Input label="Mobile number" value={form.contact_number} onChangeText={value => field('contact_number', value)} autoComplete="tel" keyboardType="phone-pad" editable={!busy} maxLength={20} />
    <Input label="Password" value={form.password} onChangeText={value => field('password', value)} secureTextEntry autoComplete="new-password" autoCapitalize="none" editable={!busy} />
    <Input label="Confirm password" value={form.password_confirmation} onChangeText={value => field('password_confirmation', value)} secureTextEntry autoComplete="new-password" autoCapitalize="none" editable={!busy} />
    {form.role === 'worker' && <Message>Your worker profile starts Pending and unavailable until you complete onboarding and receive Admin verification.</Message>}
    <Button title="Create account" busy={busy} onPress={() => void submit()} />
    <Link href="/sign-in" style={[styles.text, { color: colors.primary, textAlign: 'center', paddingVertical: 8 }]} disabled={busy}>Already registered? Sign in</Link>
  </Page>;
}
