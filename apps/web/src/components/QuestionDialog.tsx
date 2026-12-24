// A short question before something happens (D-A11-5, D-A13-5), in the middle of the screen. Native modal, as the
// sheets are (G01): Tab stays inside, nothing behind it can be reached, and the focus goes back to the button that
// opened it. The focus starts on the way out; Escape is the same as that button, unless busy.
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

export function QuestionDialog({ title, alert = false, cancel, busy, onCancel, action, children }: { readonly title: string; /** Read out at once: the answer cannot be taken back quietly. */ readonly alert?: boolean; readonly cancel: string; readonly busy: boolean; readonly onCancel: () => void; readonly action: ReactNode; readonly children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    cancelRef.current?.focus();
    // Closing it here, before it is taken away, gives the focus back.
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="gm-dialog"
      role={alert ? 'alertdialog' : undefined}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={() => {
        if (ref.current?.open === false) onCancel();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <div className="gm-admin-stack">{children}</div>
      <div className="gm-admin-row-buttons gm-dialog-buttons">
        <button ref={cancelRef} type="button" className="gm-btn gm-btn--secondary" onClick={onCancel} disabled={busy}>
          {cancel}
        </button>
        {action}
      </div>
    </dialog>
  );
}
