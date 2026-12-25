// Who the Trello members on a card are in OSS, and whether they are GM now (Y03/Y04). A member nobody is bound to is
// left out: never guessed.
import type { CardContext } from '@gm/domain';
import type { StoredData, WorkerTransaction } from '../store';

const GM_ROLES: readonly unknown[] = ['gm_staff', 'gm_admin'];
export const isGmNow = (person: StoredData | undefined): boolean => person?.active === true && GM_ROLES.includes(person.role);

export async function membersOf(transaction: WorkerTransaction, memberIds: Iterable<string>): Promise<CardContext['directory']> {
  if (transaction.list === undefined) throw new Error('this store cannot look members up');
  const directory: Record<string, { personId: string; isGm: boolean }> = {};
  for (const memberId of new Set(memberIds)) {
    const [row] = await transaction.list('people', 'trello_member_id', memberId, 1);
    if (row !== undefined) directory[memberId] = { personId: row.id, isGm: isGmNow(row.data) };
  }
  return directory;
}

/** The other way round: the members these people are bound to. */
export async function directoryOf(transaction: WorkerTransaction, personIds: Iterable<string | undefined>): Promise<CardContext['directory']> {
  const directory: Record<string, { personId: string; isGm: boolean }> = {};
  for (const personId of new Set(personIds)) {
    const person = personId === undefined ? undefined : await transaction.get(`people/${personId}`);
    if (typeof person?.trello_member_id === 'string') directory[person.trello_member_id] = { personId: personId!, isGm: isGmNow(person) };
  }
  return directory;
}
