import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api } from './api';

type Resource<T> = { path: string | null; data: T | null; loading: boolean; error: string };

export function useApiResource<T>(path: string | null, pollMilliseconds = 10000, revision = 0) {
  const resourceKey = path === null ? null : `${path}#${revision}`;
  const [state, setState] = useState<Resource<T>>({ path: null, data: null, loading: true, error: '' });
  const active = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const load = useCallback(async (scope?: AbortSignal): Promise<T | undefined> => {
    if (!path || scope?.aborted) return;
    const current = ++generation.current;
    active.current?.abort();
    const controller = new AbortController(); active.current = controller;
    const abort = () => controller.abort();
    scope?.addEventListener('abort', abort, { once: true });
    setState(previous => ({ path: resourceKey, data: previous.path === resourceKey ? previous.data : null, loading: true, error: '' }));
    try {
      const result = await api.request<T>(path, { signal: controller.signal });
      if (controller.signal.aborted || current !== generation.current) return;
      setState({ path: resourceKey, data: result, loading: false, error: '' });
      return result;
    } catch (error) {
      if (!controller.signal.aborted && current === generation.current) setState(previous => ({ ...previous, loading: false, error: error instanceof Error ? error.message : 'Unable to load records.' }));
    } finally { scope?.removeEventListener('abort', abort); if (active.current === controller) active.current = null; }
  }, [path, resourceKey]);
  const stopLoading = useCallback(() => { ++generation.current; active.current?.abort(); }, []);
  useFocusEffect(useCallback(() => {
    const scope = new AbortController();
    void load(scope.signal);
    const timer = setInterval(() => { if (AppState.currentState === 'active' && !active.current) void load(scope.signal); }, pollMilliseconds);
    const subscription = AppState.addEventListener('change', status => { if (status === 'active') void load(scope.signal); else stopLoading(); });
    return () => { scope.abort(); stopLoading(); clearInterval(timer); subscription.remove(); };
  }, [load, pollMilliseconds, stopLoading]));
  return { data: state.path === resourceKey ? state.data : null, loading: state.path !== resourceKey || state.loading, error: state.path === resourceKey ? state.error : '', refresh: load };
}
