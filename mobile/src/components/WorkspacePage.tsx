import type { PropsWithChildren } from 'react';
import { router } from 'expo-router';
import { Text } from 'react-native';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';
import { Brand, Button, Message, Page, styles } from './ui';

export default function WorkspacePage({ title, workerOnly = false, children }: PropsWithChildren<{ title: string; workerOnly?: boolean }>) {
  const { account } = useSession(), colors = useColors();
  return <Page><Brand subtitle={account?.user.role === 'worker' ? 'Worker workspace' : 'Client workspace'} /><Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text><Button title="Back to workspace" secondary onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/account'); }} />
    {workerOnly && account?.user.role !== 'worker' ? <Message>This screen is available to Worker accounts.</Message> : children}
  </Page>;
}
