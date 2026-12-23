// U04 (component spec 10) — one message at a time about something the person just did. Said by a live region
// without moving the focus. A success leaves after five seconds, not while it is pointed at or focused; an
// error stays until it is closed or tried again.
import { useEffect, useState } from 'react';
import { Icon } from './Icon';

export interface ToastMessage {
  readonly id: number;
  readonly tone: 'success' | 'error';
  readonly text: string;
  readonly retry?: (() => void) | undefined;
}

const SHOWN_MS = 5_000;

export function Toast({ message, onClose }: { readonly message: ToastMessage | undefined; readonly onClose: () => void }) {
  const [held, setHeld] = useState(false);
  const leaves = message?.tone === 'success' && !held;
  useEffect(() => {
    if (!leaves) return undefined;
    const timer = setTimeout(onClose, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [leaves, message?.id, onClose]);
  useEffect(() => setHeld(false), [message?.id]);
  const box = message !== undefined && (
    <div
      key={message.id}
      className="gm-toast"
      data-testid="toast"
      data-kind={message.tone}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <Icon name={message.tone === 'success' ? 'circle-check' : 'circle-alert'} />
      <p>{message.text}</p>
      {message.retry !== undefined && (
        <button type="button" className="gm-btn gm-btn--secondary" onClick={message.retry}>
          ลองใหม่
        </button>
      )}
      <button type="button" className="gm-toast-close" aria-label="ปิดข้อความ" onClick={onClose}>
        <Icon name="close" />
      </button>
    </div>
  );
  // Both regions are always there: a region added together with its text may not be read out.
  return (
    <div className="gm-toasts">
      <div role="status">{message?.tone === 'success' && box}</div>
      <div role="alert">{message?.tone === 'error' && box}</div>
    </div>
  );
}
