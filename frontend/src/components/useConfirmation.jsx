import { useCallback, useEffect, useRef, useState } from 'react';
import PortalModal from './PortalModal';
import './OperationsPanel.css';

export default function useConfirmation() {
  const [request, setRequest] = useState(null);
  const resolve = useRef(null);
  useEffect(() => () => resolve.current?.(false), []);
  const confirm = useCallback(options => {
    if (resolve.current) return Promise.resolve(false);
    return new Promise(done => { resolve.current = done; setRequest(options); });
  }, []);
  const finish = value => {
    const done = resolve.current;
    resolve.current = null;
    setRequest(null);
    done?.(value);
  };
  return { confirm, confirmation: request && <PortalModal title={request.title} onClose={() => finish(false)}>
    <p>{request.message}</p>
    <div className="ho-table-actions"><button className="ho-button-secondary" onClick={() => finish(false)}>{request.cancelLabel || 'Go back'}</button><button className={request.danger ? 'ho-button-danger' : ''} onClick={() => finish(true)}>{request.label || 'Confirm'}</button></div>
  </PortalModal> };
}
