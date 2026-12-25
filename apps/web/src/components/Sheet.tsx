// A question in its own window (U04, M02): a sheet from the bottom on a phone, a dialog in the middle on a
// desktop. Native modal: the focus stays inside and goes back to where it was; Escape closes it unless busy.
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

export function Sheet({ title, busy, onClose, mayClose, className = '', children }: { readonly title: string; readonly busy: boolean; readonly onClose: () => void; /** Asked before the X or Escape closes it; false keeps it open (something typed would be lost). */ readonly mayClose?: () => boolean; readonly className?: string; readonly children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Closing it here, before it is taken away, gives the focus back.
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`gm-sheet gm-action-sheet ${className}`.trim()}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        // A second Escape in a row closes a native dialog without asking; a form that asks decides itself.
        if (mayClose === undefined || event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        if (!busy && mayClose()) onClose();
      }}
      onCancel={(event) => {
        if (busy || mayClose?.() === false) event.preventDefault();
      }}
      onClose={() => {
        if (ref.current?.open === false) onClose();
      }}
    >
      <div className="gm-sheet-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="gm-btn gm-btn--secondary" aria-label="ปิดโดยไม่บันทึก" disabled={busy} onClick={() => mayClose?.() !== false && onClose()}>
          <Icon name="close" />
        </button>
      </div>
      <div className="gm-sheet-body">{children}</div>
    </dialog>
  );
}
