import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { api } from '../lib/api';
import { ApiError } from '../lib/client';
import type { Account, Registration } from '../lib/types';

type SessionContextValue = {
  account: Account | null;
  initializing: boolean;
  recoveryError: string;
  notice: string;
  retry(): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  register(form: Registration): Promise<void>;
  signOut(notice?: string): Promise<void>;
  refreshAccount(): Promise<void>;
};

const Context = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: PropsWithChildren) {
  const [account, setAccount] = useState<Account | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [recoveryError, setRecoveryError] = useState('');
  const [notice, setNotice] = useState('');
  const version = useRef(0);
  const restore = useCallback(async () => {
    const current = ++version.current;
    try {
      const restored = await api.restore();
      if (current === version.current) setAccount(restored);
    } catch (error) {
      if (current !== version.current) return;
      if (error instanceof ApiError && [401, 403].includes(error.status)) {
        try { await api.signOut(); setNotice('Please sign in again to continue.'); }
        catch { setRecoveryError('Unable to clear your saved sign-in. Please try again.'); }
      } else { setRecoveryError(error instanceof Error ? error.message : 'Unable to restore your session.'); }
    } finally { if (current === version.current) setInitializing(false); }
  }, []);
  const retry = async () => { setInitializing(true); setRecoveryError(''); await restore(); };
  const stopRestoring = useCallback(() => { ++version.current; api.onSessionLost = () => {}; }, []);
  useEffect(() => {
    api.onSessionLost = message => { ++version.current; setAccount(null); setNotice(message || ''); setInitializing(false); setRecoveryError(''); };
    // Restore awaits secure storage and the API before updating React state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void restore();
    return stopRestoring;
  }, [restore, stopRestoring]);

  const signIn = async (email: string, password: string) => {
    const current = ++version.current;
    const result = await api.signIn(email, password);
    if (current === version.current) { setAccount(result); setNotice(''); setRecoveryError(''); }
  };
  const register = async (form: Registration) => {
    const current = ++version.current;
    const result = await api.register(form);
    if (current === version.current) { setAccount(result); setNotice(''); setRecoveryError(''); }
  };
  const refreshAccount = useCallback(async () => {
    const current = version.current;
    const result = await api.request<Account>('/account/profile');
    if (current === version.current) setAccount(result);
  }, []);
  return <Context.Provider value={{ account, initializing, recoveryError, notice, retry, signIn, register, signOut: message => api.signOut(message), refreshAccount }}>{children}</Context.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(Context);
  if (!context) throw new Error('SessionProvider is required.');
  return context;
}
