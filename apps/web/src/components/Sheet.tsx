// A question in its own window (U04, M02): a sheet from the bottom on a phone, a dialog in the middle on a
// desktop. Native modal: the focus stays inside and goes back to where it was; Escape closes it unless busy.
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

export function Sheet({ title, busy, onClose, className = '', children }: { readonly title: string; readonly busy: boolean; readonly onClose: () => void; readonly className?: string; readonly children: ReactNode }) {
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
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={() => {
        if (ref.current?.open === false) onClose();
      }}
    >
      <div className="gm-sheet-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="gm-btn gm-btn--secondary" aria-label="ปิดโดยไม่บันทึก" disabled={busy} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="gm-sheet-body">{children}</div>
    </dialog>
  );
}
