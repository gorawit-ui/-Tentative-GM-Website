// Y02 — what a GM sees of Trello, both only while this deployment writes there (`trelloSync`):
//   `GET /api/gm/boards`: the boards a new job's card can go to (D-TP-30), for the create form;
//   the cards of one job on its page (D-TP-52), with the boards that wait for a GM's word.
// Board names and whose default they are; no card, label or member ID.
import { joinRequestRecord, type GmBoardsView, type GmRequestDetailDocument, type JobCardViewState, type JobTrelloView, type RequestDocument } from '@gm/contracts';
import { isGm, planJobCards, type BoardBlock, type TrelloBoardFacts } from '@gm/domain';
import { MAX_BOARDS, TRELLO_BOARDS, boardFactsOf, cardWaits, jobCardsInput, syncsToTrello, trelloLinkOf, trelloLinkPath, trelloSyncJobPath } from '../commands/trello-links';
import { fromStored } from '../firestore/admin-store';
import { authenticate, guarded } from './authenticate';
import type { ApiDeps } from './deps';
import { ApiError } from './errors';

async function boardsOf({ db }: Pick<ApiDeps, 'db'>): Promise<readonly TrelloBoardFacts[]> {
  const { docs } = await db.collection(TRELLO_BOARDS).limit(MAX_BOARDS).get();
  return docs.map((doc) => boardFactsOf(doc.id, fromStored(doc.data()))).filter((board): board is TrelloBoardFacts => board !== undefined);
}

export function readGmBoards(deps: ApiDeps, idToken: string | undefined, on: boolean): Promise<GmBoardsView> {
  return guarded(deps, 'gm.boards', undefined, async () => {
    const { viewer } = await authenticate(deps, idToken);
    if (!isGm(viewer)) throw new ApiError(403, 'GM_ONLY');
    if (!on) return { on, items: [] };
    const boards = (await boardsOf(deps)).filter((board) => board.active && board.inboxListId !== undefined);
    return { on, items: boards.sort((a, b) => a.name.localeCompare(b.name, 'th')).map(({ boardId, name, ownerPersonIds }) => ({ board_id: boardId, name, owner_person_ids: ownerPersonIds })) };
  });
}

const BLOCKED: Readonly<Record<BoardBlock, JobCardViewState>> = { NEEDS_CONFIRMATION: 'needs_confirmation', BOARD_NOT_READY: 'not_ready', BOARD_OFF: 'off', CARD_LOST: 'lost' };

/** For a GM who may read the job already (the job page). */
export async function jobTrello(deps: Pick<ApiDeps, 'db'>, requestId: string, request: RequestDocument, gmDetail: GmRequestDetailDocument | undefined): Promise<JobTrelloView | undefined> {
  if (!syncsToTrello(request)) return undefined;
  const { db } = deps;
  const [boards, [stored, job]] = await Promise.all([boardsOf(deps), db.getAll(db.doc(trelloLinkPath(requestId)), db.doc(trelloSyncJobPath(requestId)))]);
  const link = trelloLinkOf(stored?.exists === true ? fromStored(stored.data() ?? {}) : undefined);
  const plan = planJobCards(jobCardsInput(joinRequestRecord(request, gmDetail), link), boards);
  const nameOf = (boardId: string) => boards.find((board) => board.boardId === boardId)?.name ?? 'บอร์ดที่ไม่อยู่ในทะเบียนแล้ว';
  const state = job?.get('state');
  return {
    cards: [
      ...plan.cards.map(({ boardId }): JobTrelloView['cards'][number] => ({ board_id: boardId, board_name: nameOf(boardId), state: link.cards[boardId]?.state === 'live' ? 'on_board' : 'planned', ...(link.cards[boardId]?.state === 'live' ? cardWaits(link.cards[boardId]!) : {}) })),
      ...plan.blocked.map(({ boardId, reason }) => ({ board_id: boardId, board_name: nameOf(boardId), state: BLOCKED[reason] })),
    ],
    sync: state === 'scheduled' ? 'waiting' : state === 'failed' ? 'failed' : 'done',
    no_board: plan.noBoard,
  };
}
