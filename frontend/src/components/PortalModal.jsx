import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

export default function PortalModal({title,children,onClose,busy=false,wide=false}) {
  const titleId=useId(),dialog=useRef(null),closeRef=useRef(onClose),busyRef=useRef(busy);
  closeRef.current=onClose;busyRef.current=busy;
  useEffect(()=>{
    const previous=document.activeElement,overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';dialog.current?.focus();
    const keydown=event=>{
      if(event.key==='Escape'&&!busyRef.current){event.preventDefault();closeRef.current();}
      if(event.key==='Tab'){
        const controls=Array.from(dialog.current?.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],iframe')||[]).filter(node=>!node.hidden);
        const first=controls[0],last=controls[controls.length-1];
        if(event.shiftKey&&(document.activeElement===first||document.activeElement===dialog.current)){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&(document.activeElement===last||!first)){event.preventDefault();(first||dialog.current)?.focus();}
      }
    };
    document.addEventListener('keydown',keydown);
    return()=>{document.body.style.overflow=overflow;document.removeEventListener('keydown',keydown);if(previous?.isConnected)previous.focus();};
  },[]);
  return createPortal(<div className="ho-dialog-backdrop" onClick={event=>{if(event.target===event.currentTarget&&!busy)onClose();}}>
    <section className={`ho-dialog ho-modal-window ${wide?'ho-modal-wide':''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={dialog}>
      <header className="ho-modal-header"><h2 id={titleId}>{title}</h2><button type="button" className="ho-button-secondary" disabled={busy} aria-label="Close review" onClick={onClose}>Close</button></header>
      {children}
    </section>
  </div>,document.body);
}
