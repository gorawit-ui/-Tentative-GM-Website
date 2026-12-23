// Job Card Round 2 (D-TP-49) — the commands of one card behind a 44px button beside its link. Off in
// Phase 1: the board passes no commands until U04. The menu is a native popover (top layer), so a column or
// a card never clips it; the browser closes it on Escape or a press outside and gives the focus back.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../components/Icon';

export interface CardAction {
  readonly key: string;
  readonly label: string;
}

const GAP = 4;
const ITEM_HEIGHT = 44;

export function CardMenu({ number, actions, busy, onAction }: { readonly number: string; readonly actions: readonly CardAction[]; readonly busy: boolean; readonly onAction?: ((key: string) => void) | undefined }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // The menu stays where its button was: a scroll or a new size closes it.
  useEffect(() => {
    if (!open) return;
    const close = () => menu.current?.hidePopover();
    window.addEventListener('scroll', close, { capture: true, passive: true });
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const place = () => {
    if (button.current === null || menu.current === null) return;
    const at = button.current.getBoundingClientRect();
    const height = actions.length * ITEM_HEIGHT + 2 * GAP + 2;
    const below = at.bottom + GAP + height <= window.innerHeight - 2 * GAP;
    menu.current.style.top = `${below ? at.bottom + GAP : Math.max(2 * GAP, at.top - GAP - height)}px`;
    menu.current.style.right = `${document.documentElement.clientWidth - at.right}px`;
  };

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab') menu.current?.hidePopover();
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll('button')];
    const at = items.findIndex((item) => item === document.activeElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : at + (event.key === 'ArrowUp' ? items.length - 1 : 1);
    items[next % items.length]?.focus();
  };

  return (
    <>
      {/* aria-disabled, not disabled: the button keeps the focus while the command is being saved. */}
      <button
        ref={button}
        type="button"
        className="gm-job-more"
        aria-label={`คำสั่งงาน ${number}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-disabled={busy || undefined}
        popoverTarget={busy ? undefined : id}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' || busy) return;
          event.preventDefault();
          menu.current?.showPopover();
        }}
      >
        <Icon name="more" />
      </button>
      <div
        ref={menu}
        id={id}
        role="menu"
        aria-label={`คำสั่งงาน ${number}`}
        className="gm-job-menu"
        popover="auto"
        onBeforeToggle={(event) => {
          if (event.newState === 'open') place();
        }}
        onToggle={(event) => {
          setOpen(event.newState === 'open');
          if (event.newState === 'open') menu.current?.querySelector('button')?.focus();
        }}
        onKeyDown={move}
      >
        {actions.map((action) => (
          <button
            key={action.key}
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              menu.current?.hidePopover();
              onAction?.(action.key);
            }}
          >
            {action.label}
          </button>
        ))}
      </div>
    </>
  );
}
