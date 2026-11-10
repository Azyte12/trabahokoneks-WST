import { createContext, useContext, useEffect, useRef, useState } from 'react';
import PortalModal from './PortalModal';
import './OperationsPanel.css';
import './InstallAppButton.css';

const InstallContext = createContext({ prompt: null, installed: false, clearPrompt: () => {} });

export function InstallAppProvider({ children }) {
  const [prompt, setPrompt] = useState(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)');
    const sync = () => setInstalled(media.matches || navigator.standalone === true);
    const ready = event => { event.preventDefault(); setPrompt(event); };
    const complete = () => { setInstalled(true); setPrompt(null); };
    sync();
    media.addEventListener?.('change', sync);
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', complete);
    return () => { media.removeEventListener?.('change', sync); window.removeEventListener('beforeinstallprompt', ready); window.removeEventListener('appinstalled', complete); };
  }, []);
  return <InstallContext.Provider value={{ prompt, installed, clearPrompt: () => setPrompt(null) }}>{children}</InstallContext.Provider>;
}

export default function InstallAppButton() {
  const { prompt, installed, clearPrompt } = useContext(InstallContext);
  const [help, setHelp] = useState(false), [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  if (installed) return null;
  async function install() {
    if (inFlight.current) return;
    if (!prompt) { setHelp(true); return; }
    inFlight.current = true; setBusy(true);
    try { await prompt.prompt(); await prompt.userChoice; }
    catch { setHelp(true); }
    finally { clearPrompt(); inFlight.current = false; setBusy(false); }
  }
  return <>
    <button type="button" className="hanaply-install-button" disabled={busy} onClick={install}>{busy ? 'Opening install…' : 'Install Hanaply'}</button>
    {help && <PortalModal title="Add Hanaply to your phone" onClose={() => setHelp(false)}>
      <p>Keep the Hanaply website on your home screen for quick access. An internet connection is required.</p>
      <ol className="hanaply-install-steps"><li><strong>Android:</strong> Open this site in Chrome. Open the ⋮ menu, then choose “Install app” or “Add to Home screen”.</li><li><strong>iPhone or iPad:</strong> Open this site in Safari. Tap Share, then “Add to Home Screen”.</li><li><strong>Computer:</strong> Look for the install icon in your browser’s address bar or app menu.</li></ol>
      <p className="ho-muted">If the option is missing, open Hanaply directly in your browser rather than inside Facebook or Messenger, and check that the address starts with https://.</p>
      <button onClick={() => setHelp(false)}>Got it</button>
    </PortalModal>}
  </>;
}
