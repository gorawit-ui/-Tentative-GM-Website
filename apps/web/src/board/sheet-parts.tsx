// U04 (split off for M05) — what every sheet of a card's command shares: sending it, why it was not saved, the
// buttons, and reading what the sheet needs.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { postCommand } from '../api-client';
import { Sheet as BaseSheet } from '../components/Sheet';
import { failureOf, type Failure, type SheetKind } from './actions';
import type { GmCard } from './gm-card';
import { Owners } from './JobCard';
import { CommandSender, type CommandAnswer } from './send-command';

export interface SheetProps {
  /** As it was when the sheet opened. */
  readonly card: GmCard;
  /** As the live board has it now. */
  readonly live: GmCard | undefined;
  readonly me: string;
  readonly placeNames: ReadonlyMap<string, string>;
  readonly onSaved: (card: GmCard, revision: number, text: string) => void;
  readonly onClose: () => void;
}

/** One command of a sheet: busy, why it was not saved, and the revision to save on. */
export function useSheetCommand(kind: SheetKind, { card, onSaved }: SheetProps) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const [revision, setRevision] = useState(card.revision);
  const [sender] = useState(() => new CommandSender(postCommand));
  const send = async (type: string, payload: Readonly<Record<string, unknown>>, done: (answer: CommandAnswer) => string) => {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const answer = await sender.send({ type, payload: { request_id: card.requestId, expected_revision: revision, ...payload } });
      onSaved(card, answer.revision, done(answer));
    } catch (error) {
      const why = failureOf(error, card, kind);
      if (why.revision !== undefined) setRevision(why.revision);
      setFailure(why);
      setBusy(false);
    }
  };
  /** The job is past this command: nothing left to save here. */
  const over = failure?.conflict === true && failure.revision === undefined;
  return { busy, failure, over, send };
}

export function Sheet({ card, children, ...sheet }: { readonly title: string; readonly card: GmCard; readonly busy: boolean; readonly onClose: () => void; readonly children: ReactNode }) {
  return (
    <BaseSheet {...sheet}>
      <p className="gm-action-job">
        <strong>{card.number}</strong> {card.title}
      </p>
      {children}
    </BaseSheet>
  );
}

/** Why it was not saved; after a change by someone else, also what the job is now. */
export function NotSaved({ failure, live }: { readonly failure: Failure | undefined; readonly live: GmCard | undefined }) {
  return (
    <div role="alert">
      {failure !== undefined && (
        <div className={failure.conflict ? 'gm-notice gm-notice--warning' : 'gm-notice gm-notice--danger'} data-testid="not-saved">
          <p>{failure.text}</p>
          {failure.conflict && live !== undefined && (
            <p>
              ผู้รับผิดชอบตอนนี้: <Owners card={live} />
            </p>
          )}
          {failure.conflict && <p>{failure.revision === undefined ? 'ปิดหน้าต่างนี้แล้วดูการ์ดอีกครั้ง' : 'ถ้ายังต้องการ ตรวจแล้วกดบันทึกอีกครั้งได้'}</p>}
        </div>
      )}
    </div>
  );
}

export function Buttons({ command, label, onClose, blocked = false, danger = false, dismiss = 'ยกเลิก' }: { readonly command: Pick<ReturnType<typeof useSheetCommand>, 'busy' | 'failure' | 'over'>; readonly label: string; readonly onClose: () => void; readonly blocked?: boolean; readonly danger?: boolean; readonly dismiss?: string }) {
  const { busy, failure, over } = command;
  return (
    <div className="gm-action-buttons">
      <button type="button" className="gm-btn gm-btn--secondary" disabled={busy} onClick={onClose}>
        {over ? 'ปิด' : dismiss}
      </button>
      {!over && (
        <button type="submit" className={danger ? 'gm-btn gm-btn--danger' : 'gm-btn gm-btn--primary'} aria-disabled={busy || blocked || undefined}>
          {busy ? 'กำลังบันทึก…' : failure?.retry === true ? 'ลองใหม่' : failure?.revision !== undefined ? 'บันทึกอีกครั้ง' : label}
        </button>
      )}
    </div>
  );
}

/** Read when the sheet opens, and again on “ลองใหม่”. */
export function useRead<T>(read: () => Promise<T>): { readonly data: T | undefined; readonly failed: boolean; readonly retry: () => void } {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let open = true;
    setFailed(false);
    read().then(
      (found) => open && setData(found),
      () => open && setFailed(true),
    );
    return () => {
      open = false;
    };
  }, [read, turn]);
  return { data, failed, retry: useCallback(() => setTurn((value) => value + 1), []) };
}

export function ReadFailed({ children, onRetry }: { readonly children: string; readonly onRetry: () => void }) {
  return (
    <div className="gm-notice gm-notice--warning" role="alert">
      <p>{children}</p>
      <div>
        <button type="button" className="gm-btn gm-btn--secondary" onClick={onRetry}>
          โหลดอีกครั้ง
        </button>
      </div>
    </div>
  );
}
