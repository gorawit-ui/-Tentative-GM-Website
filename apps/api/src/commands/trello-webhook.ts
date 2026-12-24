// Y03 (Part 6 §6.9 [S10], D-TP-14, D-TP-66) — Trello tells that something happened on a board OSS watches. Nothing of what
// it says is applied: it only marks which card of which job was touched, by whom and when, and leaves the job's one
// `trello_sync` job, which reads the card as it is then. Events may therefore come late, twice or out of order.
//   - Whoever calls must have signed the body with the app's secret; that is checked before anything is parsed.
//   - An action counts once (`integration_inbox/trello-{action}`, IDs only, deleted by TTL).
//   - A comment, a list, a due date, or a label nobody matched: nothing is stored.
//   - Of a card OSS does not know only its ID, and only when it may be a job now (Y04): it got a category or a topic, was
//     copied or moved here, or already waits for somebody to put its labels right. The worker looks at it (`trello_card`).
// How Trello words its actions is known here and nowhere else; it is checked against the real one at Y05 (FU-79).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isTrelloId, labelField } from '@gm/domain';
import type { Instant } from '@gm/time';
import { COMMAND_RETENTION_MS } from './execute-command';
import { trelloCardJobDocument, trelloCardJobPath, trelloUnclassifiedPath } from './trello-intake';
import { TRELLO_BOARDS, labelAlertsOf, trelloCardPath, trelloLinkOf, trelloLinkPath, trelloSyncJobDocument, trelloSyncJobPath, type LabelAlert, type StoredTouch, type TouchedField } from './trello-links';
import type { CommandStore } from './transaction-port';

export interface TrelloWebhookConfig {
  readonly secret: string;
  /** The address exactly as it was registered: it is part of what is signed. */
  readonly callbackUrl: string;
}

/** Base64 HMAC-SHA1 of the raw body followed by the callback URL. */
export const trelloSignature = ({ secret, callbackUrl }: TrelloWebhookConfig, body: Uint8Array): string => createHmac('sha1', secret).update(body).update(callbackUrl).digest('base64');

export function isSignedByTrello(config: TrelloWebhookConfig, body: Uint8Array, given: string | undefined): boolean {
  const expected = Buffer.from(trelloSignature(config, body));
  const actual = Buffer.from(given ?? '');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export interface TrelloActionFacts {
  readonly actionId: string;
  readonly at: Instant | undefined;
  readonly memberId?: string;
  readonly boardId: string;
  readonly what: { readonly kind: 'card'; readonly cardId: string; readonly fields: readonly TouchedField[]; readonly labelId?: string; /** It came to this board as it is, labels and all. */ readonly arrived?: true } | { readonly kind: 'label'; readonly labelId: string; readonly alert: LabelAlert };
}

type Json = Readonly<Record<string, unknown>>;
const object = (value: unknown): Json => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : {});
const id = (value: unknown): string | undefined => (typeof value === 'string' && isTrelloId(value) ? value : undefined);

const CARD_FIELDS: Readonly<Record<string, TouchedField>> = { name: 'title', desc: 'description', closed: 'archived', dueComplete: 'complete', idBoard: 'card' };

/** What of an action matters to OSS; undefined = nothing. */
export function readTrelloAction(body: unknown): TrelloActionFacts | undefined {
  const action = object(object(body).action);
  const data = object(action.data);
  const [actionId, boardId, cardId, labelId, memberId] = [id(action.id), id(object(data.board).id), id(object(data.card).id), id(object(data.label).id), id(action.idMemberCreator)];
  if (actionId === undefined || boardId === undefined) return undefined;
  const at = typeof action.date === 'string' ? Date.parse(action.date) : Number.NaN;
  const facts = { actionId, boardId, at: Number.isNaN(at) ? undefined : at, ...(memberId === undefined ? {} : { memberId }) };
  const card = (fields: readonly TouchedField[]): TrelloActionFacts | undefined => (cardId === undefined || fields.length === 0 ? undefined : { ...facts, what: { kind: 'card', cardId, fields } });
  switch (action.type) {
    case 'updateCard':
      return card(Object.keys(object(data.old)).flatMap((key) => (Object.hasOwn(CARD_FIELDS, key) ? [CARD_FIELDS[key]!] : [])));
    case 'addLabelToCard':
    case 'removeLabelFromCard':
      return cardId === undefined || labelId === undefined ? undefined : { ...facts, what: { kind: 'card', cardId, fields: [], labelId } };
    case 'addMemberToCard':
    case 'removeMemberFromCard':
      return card(['members']);
    case 'deleteCard':
      return card(['card', 'deleted']);
    case 'moveCardFromBoard':
      return card(['card']);
    case 'moveCardToBoard':
    case 'copyCard':
      return cardId === undefined ? undefined : { ...facts, what: { kind: 'card', cardId, fields: ['card'], arrived: true } };
    case 'updateLabel':
      // Another colour changes nothing for OSS.
      return labelId === undefined || !Object.hasOwn(object(data.old), 'name') ? undefined : { ...facts, what: { kind: 'label', labelId, alert: 'changed' } };
    case 'deleteLabel':
      return labelId === undefined ? undefined : { ...facts, what: { kind: 'label', labelId, alert: 'deleted' } };
    default:
      return undefined;
  }
}

export type TrelloActionResult = 'marked' | 'new_card' | 'label' | 'repeated' | 'ignored';

export async function receiveTrelloAction(store: CommandStore, action: TrelloActionFacts, now: Instant): Promise<TrelloActionResult> {
  const { actionId, boardId, what } = action;
  return store.runTransaction(async (transaction) => {
    const inbox = `integration_inbox/trello-${actionId}`;
    if ((await transaction.get(inbox)) !== undefined) return 'repeated';
    const boardPath = `${TRELLO_BOARDS}/${boardId}`;
    const board = await transaction.get(boardPath);
    const codeOf = (labelId: string) => Object.entries((board?.label_ids ?? {}) as Record<string, unknown>).find(([, one]) => one === labelId)?.[0];
    const noted = () => transaction.set(inbox, { provider: 'trello', action_id: actionId, created_at: now, expire_at: now + COMMAND_RETENTION_MS });

    if (what.kind === 'label') {
      const code = codeOf(what.labelId);
      if (board === undefined || code === undefined) return 'ignored';
      // Not `updated_at`: the Admin's own page has not become old by this.
      transaction.set(boardPath, { ...board, label_alerts: { ...labelAlertsOf(board), [code]: what.alert } });
      noted();
      return 'label';
    }

    const { cardId, labelId, arrived } = what;
    const code = labelId === undefined ? undefined : codeOf(labelId);
    const field = code === undefined ? undefined : labelField(code);
    const fields = labelId === undefined ? what.fields : field === undefined ? [] : [field];
    if (fields.length === 0) return 'ignored';
    const requestId = (await transaction.get(trelloCardPath(cardId)))?.request_id;
    if (typeof requestId !== 'string') {
      if (board === undefined || board.active === false) return 'ignored';
      const matters = arrived === true || fields.some((one) => one === 'category' || one === 'topic') || (await transaction.get(trelloUnclassifiedPath(cardId))) !== undefined;
      if (!matters) return 'ignored';
      transaction.set(trelloCardJobPath(cardId), trelloCardJobDocument(cardId, now));
      noted();
      return 'new_card';
    }
    const stored = await transaction.get(trelloLinkPath(requestId));
    const { cards } = trelloLinkOf(stored);
    const [on, entry] = Object.entries(cards).find(([, one]) => one.card_id === cardId) ?? [];
    if (stored === undefined || on === undefined || entry?.state !== 'live') return 'ignored';
    // A clock ahead of this one never outweighs what is done later here.
    const touch: StoredTouch = { at: Math.min(action.at ?? now, now), ...(action.memberId === undefined ? {} : { member_id: action.memberId }) };
    const touched = { ...entry.touched };
    for (const one of fields) if ((touched[one]?.at ?? 0) <= touch.at) touched[one] = touch;
    transaction.set(trelloLinkPath(requestId), { ...stored, updated_at: now, cards: { ...cards, [on]: { ...entry, touched } } });
    transaction.set(trelloSyncJobPath(requestId), trelloSyncJobDocument(requestId, now));
    noted();
    return 'marked';
  });
}
