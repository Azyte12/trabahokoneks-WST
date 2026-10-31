import { Link } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Text, View } from 'react-native';
import { Brand, Button, Input, Message, Page, styles } from '../components/ui';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';

export default function SignIn() {
  const colors = useColors();
  const { signIn, notice } = useSession();
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const submit = async () => {
    if (busy) return;
    if (!email.trim() || !password) { setError('Enter your email and password.'); return; }
    setBusy(true); setError('');
    try { await signIn(email, password); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to sign in.'); } finally { setBusy(false); }
  };
  return <Page><Brand /><KeyboardAvoidingView behavior="height" style={[styles.stack, { paddingTop: 35 }]}>
    <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Welcome back</Text>
    <Text style={[styles.text, { color: colors.muted }]}>Find local help or manage your services around Bongabong.</Text>
    {!!notice && <Message>{notice}</Message>}{!!error && <Message error>{error}</Message>}
    <View style={{ gap: 18, marginVertical: 12 }}><Input label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} editable={!busy} />
      <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" autoCapitalize="none" editable={!busy} returnKeyType="go" onSubmitEditing={() => void submit()} />
    </View>
    <Button title="Sign in" busy={busy} onPress={() => void submit()} />
    <Link href="/register" style={[styles.text, { color: colors.primary, textAlign: 'center', paddingVertical: 14 }]} disabled={busy}>Create an account</Link>
  </KeyboardAvoidingView></Page>;
}
