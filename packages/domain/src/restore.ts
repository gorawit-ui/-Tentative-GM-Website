// FU-89 (D-TP-81, Part 6 §6.13) — an older copy of the database is put back: what it undoes is work, which is what a
// restore is for, but also every “not for you any more” since the copy. The rule for all of it: after a restore nobody
// sees or may do more than just before it. So the narrower of the two always wins, and what was opened up since the
// copy has to be opened again by a person.
import { requestNumberSequence } from './request-number';
import type { Role, SensitivityReason } from './request-creation';

/** The GM-only note of a job closed off because nobody knows how it was before the restore. */
export const RESTORE_REVIEW_NOTE = 'กู้คืนจากชุดสำรอง รอ GM ตรวจว่าใครเห็นงานนี้ได้';

/** Who may read or follow one job, as stored. */
export interface JobReaders {
  readonly isConfidential: boolean;
  readonly sensitivityReason?: SensitivityReason;
  readonly sensitivityNote?: string;
  readonly relatedPersonIds: readonly string[];
  readonly confidentialGrantIds?: readonly string[];
  readonly watcherIds: readonly string[];
}

const both = (a: readonly string[], b: readonly string[]) => a.filter((id) => b.includes(id));
/** D-S05-6: a flag has its reason, and `other` a note. */
const flagOf = ({ sensitivityReason: reason = 'other', sensitivityNote: note }: JobReaders) =>
  reason === 'other' ? { sensitivityReason: reason, sensitivityNote: note ?? RESTORE_REVIEW_NOTE } : { sensitivityReason: reason, ...(note === undefined ? {} : { sensitivityNote: note }) };

/** `restored` = from the copy, `before` = just before the restore. */
export function narrowerReaders(restored: JobReaders, before: JobReaders): JobReaders {
  const relatedPersonIds = both(restored.relatedPersonIds, before.relatedPersonIds);
  const watcherIds = both(restored.watcherIds, before.watcherIds);
  if (!restored.isConfidential && !before.isConfidential) return { isConfidential: false, relatedPersonIds, watcherIds };
  const readers = (of: JobReaders) => (of.isConfidential ? (of.confidentialGrantIds ?? []) : of.relatedPersonIds);
  return { isConfidential: true, ...flagOf(before.isConfidential ? before : restored), relatedPersonIds, watcherIds, confidentialGrantIds: both(readers(restored), readers(before)) };
}

/** Changed after the copy, and how it was before the restore is not known: the GM team and its requester only. */
export function closedOffReaders(restored: JobReaders): JobReaders {
  return { ...restored, isConfidential: true, ...(restored.isConfidential ? flagOf(restored) : { sensitivityReason: 'other' as const, sensitivityNote: RESTORE_REVIEW_NOTE }), confidentialGrantIds: [] };
}

export interface AccountState {
  readonly role: Role;
  readonly active: boolean;
}

const ROLE_ORDER: readonly Role[] = ['viewer', 'requester', 'gm_staff', 'gm_admin'];
const lower = (a: Role, b: Role): Role => (ROLE_ORDER.indexOf(a) <= ROLE_ORDER.indexOf(b) ? a : b);

/**
 * The account of everybody on the list after a restore. The lower of the two, but never a system nobody can
 * administer: if that leaves no active GM Admin, those of just before the restore stay, else those of the copy.
 */
export function accountsAfterRestore(restored: ReadonlyMap<string, AccountState>, before: ReadonlyMap<string, AccountState>): ReadonlyMap<string, AccountState> {
  const isAdmin = (state: AccountState | undefined) => state?.active === true && state.role === 'gm_admin';
  const next = new Map([...restored].map(([id, state]): [string, AccountState] => {
    const was = before.get(id);
    return [id, was === undefined ? state : { role: lower(state.role, was.role), active: state.active && was.active }];
  }));
  if ([...next.values()].some(isAdmin)) return next;
  const wereAdmins = [...restored.keys()].filter((id) => isAdmin(before.get(id)));
  for (const id of wereAdmins.length > 0 ? wereAdmins : [...restored.keys()].filter((one) => isAdmin(restored.get(one)))) next.set(id, { role: 'gm_admin', active: true });
  return next;
}

/** The number counter after a restore: past every number given out that anybody still knows of. */
export function lastIssuedAfterRestore(numbers: Iterable<unknown>, counters: Iterable<unknown>): number {
  let last = 0;
  for (const number of numbers) last = Math.max(last, requestNumberSequence(number) ?? 0);
  for (const counter of counters) if (Number.isSafeInteger(counter)) last = Math.max(last, counter as number);
  return last;
}
