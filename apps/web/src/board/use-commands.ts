// U04 (A20, D-TP-50) — running the commands of the board's cards. A card says “กำลังบันทึก…” until the live
// board shows the saved revision and moves only when that arrives: nothing is shown as done before it is.
import { useCallback, useEffect, useRef, useState } from 'react';
import { postCommand, postTo } from '../api-client';
import type { ToastMessage } from '../components/Toast';
import { directCommand, failureOf, isSheetKind, type DirectCommand, type SheetKind } from './actions';
import type { GmCard } from './gm-card';
import { CommandSender, type PostCommand } from './send-command';

/** The live board normally shows a saved change at once; when it is offline the card stops waiting. */
const SHOWN_WITHIN_MS = 5_000;
const NOT_SAVED_YET = Number.POSITIVE_INFINITY;

/** U08: the GM's own profile has no revision; “any” lets the card go at once. */
export const postProfile: PostCommand = async (body) => {
  const { result } = await postTo<object>('/api/gm/profile', body);
  return result === undefined ? {} : { result: { ...result, revision: 0 } };
};

export interface OpenSheet {
  readonly kind: SheetKind;
  /** As it was when the sheet opened: what the GM is answering about. */
  readonly card: GmCard;
}

export interface CardCommands {
  readonly saving: ReadonlyMap<string, number>;
  readonly sheet: OpenSheet | undefined;
  readonly toast: ToastMessage | undefined;
  readonly run: (key: string, card: GmCard) => void;
  /** A sheet saved its command. */
  readonly saved: (card: GmCard, revision: number, text: string) => void;
  /** What became of something else on the same page (U08), in the same place. */
  readonly say: (tone: ToastMessage['tone'], text: string, retry?: () => void) => void;
  readonly closeSheet: () => void;
  readonly closeToast: () => void;
}

/** After its card moved to another group the focus would be lost: back to the card, or to the page. */
function focusCard(requestId: string): void {
  if (document.activeElement !== null && document.activeElement !== document.body) return;
  const card = document.querySelector(`[data-testid="job-card"][data-request="${CSS.escape(requestId)}"]`);
  const target = card?.querySelector<HTMLElement>('.gm-job-more') ?? card?.querySelector<HTMLElement>('a') ?? document.querySelector<HTMLElement>('h1');
  target?.focus({ preventScroll: true });
}

export function useCardCommands(cards: readonly GmCard[]): CardCommands {
  const [saving, setSaving] = useState<ReadonlyMap<string, number>>(new Map());
  const [sheet, setSheet] = useState<OpenSheet>();
  const [toast, setToast] = useState<ToastMessage>();
  const waitingFor = useRef(new Map<string, number>());
  const senders = useRef(new Map<string, CommandSender>());
  const messages = useRef(0);
  const moved = useRef<string>(undefined);

  const say = useCallback((tone: ToastMessage['tone'], text: string, retry?: () => void) => setToast({ id: ++messages.current, tone, text, ...(retry === undefined ? {} : { retry }) }), []);
  const mark = useCallback((requestId: string, revision: number | undefined) => {
    if (revision === undefined) waitingFor.current.delete(requestId);
    else waitingFor.current.set(requestId, revision);
    setSaving(new Map(waitingFor.current));
  }, []);

  const saved = useCallback(
    (card: GmCard, revision: number, text: string) => {
      setSheet(undefined);
      moved.current = card.requestId;
      mark(card.requestId, revision);
      setTimeout(() => {
        // Not a later command of the same card.
        if (waitingFor.current.get(card.requestId) === revision) mark(card.requestId, undefined);
      }, SHOWN_WITHIN_MS);
      say('success', text);
    },
    [mark, say],
  );

  const send = useCallback(
    async (card: GmCard, command: DirectCommand) => {
      if (waitingFor.current.has(card.requestId)) return;
      const key = `${command.profile === true ? 'profile:' : ''}${card.requestId}`;
      const sender = senders.current.get(key) ?? new CommandSender(command.profile === true ? postProfile : postCommand);
      senders.current.set(key, sender);
      mark(card.requestId, NOT_SAVED_YET);
      setToast(undefined);
      try {
        const answer = await sender.send(command);
        saved(card, answer.revision, typeof command.done === 'string' ? command.done : command.done(answer));
      } catch (error) {
        mark(card.requestId, undefined);
        const failure = failureOf(error, card);
        say('error', failure.text, failure.retry ? () => void send(card, command) : undefined);
      }
    },
    [mark, saved, say],
  );

  const run = useCallback(
    (key: string, card: GmCard) => {
      if (waitingFor.current.has(card.requestId)) return;
      const direct = directCommand(key, card);
      if (direct !== undefined) void send(card, direct);
      else if (isSheetKind(key)) {
        setToast(undefined);
        setSheet({ kind: key, card });
      }
    },
    [send],
  );

  // The saved change is on the board (or the job left it): the card is itself again.
  useEffect(() => {
    if (saving.size === 0) {
      if (moved.current !== undefined) focusCard(moved.current);
      moved.current = undefined;
      return;
    }
    const revisions = new Map(cards.map((card) => [card.requestId, card.revision ?? 0]));
    for (const [requestId, revision] of saving) if (revision !== NOT_SAVED_YET && (revisions.get(requestId) ?? revision) >= revision) mark(requestId, undefined);
  }, [cards, saving, mark]);

  const closeSheet = useCallback(() => setSheet(undefined), []);
  const closeToast = useCallback(() => setToast(undefined), []);
  return { saving, sheet, toast, run, saved, say, closeSheet, closeToast };
}
