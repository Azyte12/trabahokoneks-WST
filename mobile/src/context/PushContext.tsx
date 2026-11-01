import { createContext, useContext } from 'react';

export type PushState = { phase: 'unsupported' | 'unconfigured' | 'disabled' | 'enabled' | 'busy' | 'denied' | 'error'; message: string; revision: number; enable(): Promise<void>; disable(): Promise<void> };
export const PushContext = createContext<PushState>({ phase: 'unsupported', message: 'Use the installed Hanaply Android app for device notifications. Alerts are still available here.', revision: 0, enable: async () => {}, disable: async () => {} });
export const usePush = () => useContext(PushContext);
