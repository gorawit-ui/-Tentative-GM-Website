// TP05 — the Trello registry (D-TP-10/13/14/30). One transaction each, run by the Admin command
// executor (idempotent by command_id, GM Admin only, every read before the first write).
//   trello_boards/{board_id}   name, active, label_ids {code → Trello label ID}, owner_person_ids,
//                              inbox_list_id (Y02: the “OSS Inbox” new cards go into)
//   people/{person_id}         trello_member_id (one person per Trello member, FU-54)
// API-only: no client rule (Rules deny unknown collections). The IDs are read by the Admin during
// setup and typed/pasted here; none is kept in the repo. Nothing here talks to Trello (stage 3).
import type { AdminCommand } from '@gm/contracts';
import {
  planBoardInbox,
  planBoardLabelMap,
  planBoardOwners,
  planBoardRegistration,
  planBoardRename,
  planMemberBinding,
} from '@gm/domain';
import type { Instant } from '@gm/time';
import { CommandRejected } from '../commands/execute-command';
import { TRELLO_BOARDS, allBoards, boardFactsOf } from '../commands/trello-links';
import type { CommandTransaction, StoredData } from '../commands/transaction-port';

const MAX_MEMBER_LOOKUP = 5;
const boardPath = (id: string) => `${TRELLO_BOARDS}/${id}`;

/** U09: both lists are replaced whole, so a page that read the board before another change must read it again. */
function requireAsRead(stored: StoredData, expected: number | undefined): void {
  if (expected !== undefined && stored.updated_at !== expected) throw new CommandRejected('BOARD_CHANGED', 'The board changed since it was read');
}

export async function runTrelloCommand(
  transaction: CommandTransaction,
  command: Extract<AdminCommand, { type: 'register_board' | 'rename_board' | 'set_board_label_map' | 'set_board_active' | 'set_board_owners' | 'set_board_inbox' | 'set_person_trello_member' }>,
  now: Instant,
): Promise<Readonly<Record<string, unknown>>> {
  switch (command.type) {
    case 'register_board': {
      const boards = await allBoards(transaction);
      const planned = planBoardRegistration(boards, { boardId: command.payload.board_id, name: command.payload.name });
      transaction.set(boardPath(planned.boardId), { name: planned.name, active: true, label_ids: {}, owner_person_ids: [], created_at: now, updated_at: now });
      return { board_id: planned.boardId };
    }
    case 'rename_board': {
      const { board_id: boardId, name } = command.payload;
      const planned = planBoardRename(await allBoards(transaction), { boardId, name });
      transaction.update(boardPath(boardId), { name: planned.name, updated_at: now });
      return { board_id: boardId };
    }
    case 'set_board_label_map': {
      const { board_id: boardId } = command.payload;
      const stored = await transaction.get(boardPath(boardId));
      const board = boardFactsOf(boardId, stored);
      if (board === undefined || stored === undefined) throw new CommandRejected('BOARD_NOT_FOUND', 'No such board');
      requireAsRead(stored, command.payload.expected_updated_at);
      const planned = planBoardLabelMap(board, command.payload.label_ids);
      // Y03: the Admin has looked at what was renamed or deleted on Trello.
      const { label_alerts: _alerts, ...rest } = stored;
      transaction.set(boardPath(boardId), { ...rest, label_ids: planned.labelIds, updated_at: now });
      return { board_id: boardId, complete: planned.complete, missing_label_count: planned.missingCodes.length };
    }
    case 'set_board_active': {
      const { board_id: boardId, active } = command.payload;
      const stored = await transaction.get(boardPath(boardId));
      if (stored === undefined) throw new CommandRejected('BOARD_NOT_FOUND', 'No such board');
      transaction.set(boardPath(boardId), { ...stored, active, updated_at: now });
      return { board_id: boardId, active };
    }
    case 'set_board_owners': {
      const { board_id: boardId } = command.payload;
      const boards = await allBoards(transaction);
      const owners = planBoardOwners(boards, boardId, command.payload.owner_person_ids);
      const people = await Promise.all(owners.map((personId) => transaction.get(`people/${personId}`)));
      if (people.some((person) => person === undefined)) throw new CommandRejected('PERSON_NOT_FOUND', 'An owner is not on the people list');
      const stored = (await transaction.get(boardPath(boardId)))!;
      requireAsRead(stored, command.payload.expected_updated_at);
      transaction.set(boardPath(boardId), { ...stored, owner_person_ids: [...owners], updated_at: now });
      return { board_id: boardId, owner_person_ids: [...owners] };
    }
    case 'set_board_inbox': {
      const { board_id: boardId, list_id: listId } = command.payload;
      const stored = await transaction.get(boardPath(boardId));
      if (stored === undefined) throw new CommandRejected('BOARD_NOT_FOUND', 'No such board');
      const { inboxListId } = planBoardInbox(listId);
      const { inbox_list_id: _previous, ...rest } = stored;
      transaction.set(boardPath(boardId), { ...rest, ...(inboxListId === undefined ? {} : { inbox_list_id: inboxListId }), updated_at: now });
      return { board_id: boardId, ...(inboxListId === undefined ? {} : { inbox_list_id: inboxListId }) };
    }
    case 'set_person_trello_member': {
      const { person_id: personId, trello_member_id: memberId } = command.payload;
      const stored = await transaction.get(`people/${personId}`);
      if (stored === undefined) throw new CommandRejected('PERSON_NOT_FOUND', 'No such person');
      if (transaction.list === undefined) throw new Error('this store cannot look people up');
      const holders = memberId === undefined ? [] : await transaction.list('people', 'trello_member_id', memberId, MAX_MEMBER_LOOKUP);
      const planned = planMemberBinding(
        personId,
        memberId,
        holders.map((row) => ({ personId: row.id, trelloMemberId: String(row.data.trello_member_id) })),
      );
      const { trello_member_id: _previous, ...rest } = stored;
      transaction.set(`people/${personId}`, { ...rest, ...(planned.trelloMemberId === undefined ? {} : { trello_member_id: planned.trelloMemberId }), updated_at: now });
      return { person_id: personId, ...(planned.trelloMemberId === undefined ? {} : { trello_member_id: planned.trelloMemberId }) };
    }
  }
}
