// U06 (UI-07, D-TP-62) — what the page of one job is made of, as the API answers it: one answer per person, cut to
// what they may read on the server. People and places are names here, never IDs (a person ID is an e-mail). The
// stored history (`history`, everyone with detail access) and what only GM read (`gm_history`) become one list of
// events for a GM; other people never learn that there is more. An allowlist: a stored field nobody named below
// does not leave the server.
import type { CardField, CardProblem, ClosureKind, GmCategory, Priority, RequestStatus, TopicCode } from '@gm/domain';
import type { HoldIntervalDocument } from './hold-intervals';
import type { WaitingOnDocument } from './request-document';
import type { ViewerJobDocument } from './viewer-jobs';

type Stored = Readonly<Record<string, unknown>>;

/** The names behind the IDs; undefined = not shown (the system, or nobody). */
export interface JobNames {
  readonly person: (personId: string) => string;
  readonly place: (locationId: string) => string;
}

export interface JobEventView {
  readonly id: string;
  readonly kind: string;
  readonly at: number;
  /** Absent = the system did it. */
  readonly by?: string;
  /** Nobody outside the GM team knows of it. */
  readonly gm_only?: true;
  /** Y03: done on the job's Trello card; for GM alone. Without `by`: a member nobody is bound to. */
  readonly from_trello?: true;
  /** What was written, for everyone who may read the job; `gm_text` for GM alone. */
  readonly text?: string;
  readonly gm_text?: string;
  /** Who it was given to, and who had it before. */
  readonly to?: string;
  readonly from?: string;
  readonly people?: readonly string[];
  readonly waiting_on?: string;
  readonly priority?: string;
  readonly previous_priority?: string;
  readonly category?: string;
  readonly previous_category?: string;
  readonly topic?: string;
  readonly previous_topic?: string;
  readonly place?: string;
  readonly previous_place?: string;
  readonly changed_fields?: readonly string[];
  readonly closure_kind?: string;
  readonly auto_close_due_at?: number;
  readonly reminder?: string;
}

export interface JobCommentView {
  readonly id: string;
  readonly at: number;
  readonly by: string;
  readonly from_gm: boolean;
  readonly text: string;
}

/** What became of the message to one waited person (Part 2 §9.3); GM only. */
export interface JobNoticeView {
  readonly to: string;
  readonly state: 'sending' | 'sent' | 'failed' | 'unknown' | 'not_sent';
  readonly reminder?: true;
  readonly at: number;
}

export interface JobWaitView {
  readonly interval_id: number;
  readonly waiting_on: string;
  readonly started_at: number;
  readonly by?: string;
  readonly note?: string;
  readonly responded_at?: number;
  readonly responded_by?: string;
  readonly response_note?: string;
  readonly ended_at?: number;
  /** Of the open interval, for GM. */
  readonly notices?: readonly JobNoticeView[];
}

export interface JobHoldView {
  readonly interval_id: number;
  readonly started_at: number;
  readonly by: string;
  readonly ended_at?: number;
}

/** For a person who may read the job. */
export interface JobDetailView {
  readonly access: 'gm' | 'detail';
  readonly request_id: string;
  readonly request_number: string;
  readonly summary_title: string;
  readonly description?: string;
  readonly category: GmCategory;
  readonly topic?: TopicCode;
  readonly priority: Priority;
  readonly place?: string;
  readonly status: RequestStatus;
  readonly is_confidential: boolean;
  readonly revision: number;
  readonly activity_seq: number;
  readonly created_at: number;
  readonly last_updated_at: number;
  readonly created_by: string;
  /** Only when someone else asked for it. */
  readonly requester?: string;
  readonly assignee?: string;
  readonly completed_at?: number;
  readonly closed_at?: number;
  readonly closure_kind?: ClosureKind;
  readonly cancelled_at?: number;
  readonly auto_close_due_at?: number;
  /** `can_read`: for GM on a confidential job, which only people confirmed one by one may read (D-ACL-2). */
  readonly related: readonly { readonly name: string; readonly can_read?: boolean }[];
  readonly comments: readonly JobCommentView[];
  readonly events: readonly JobEventView[];
  readonly waits: readonly JobWaitView[];
  /** Older comments or events than these exist: ask with `?all=1` (up to MAX_LIST_LIMIT of each). */
  readonly more: boolean;
  /** The waited party reading this has not answered yet: the interval to answer (A2.1). */
  readonly answer_interval_id?: number;
  /** The requester reading this is asked whether the work is good: the round to confirm. */
  readonly confirm_cycle_id?: number;
  readonly gm?: {
    readonly handler?: string;
    readonly holds: readonly JobHoldView[];
    readonly coordinated_at?: number;
    readonly activity_seq: number;
    /** Somebody was told of the open wait, so they can be reminded. */
    readonly can_remind: boolean;
    /** Y02: only while OSS writes to Trello, and only for a job that is written there. */
    readonly trello?: JobTrelloView;
  };
}

/** Y02 — the job's Trello cards, one per board of its owners (D-TP-52). */
export interface JobTrelloView {
  readonly cards: readonly ({ readonly board_id: string; readonly board_name: string; readonly state: JobCardViewState } & CardWaitsView)[];
  /** `waiting` = to be written at the next round; `failed` = given up after every try. */
  readonly sync: 'done' | 'waiting' | 'failed';
  /** Nobody of this job has a board (Admin: `/admin/trello`). */
  readonly no_board: boolean;
}
/** Y03 — what is on a card and not in the job, for people to settle; each absent when there is none. */
export interface CardWaitsView {
  /** Its labels or name cannot be read (D-TP-5). */
  readonly problems?: readonly CardProblem[];
  /** What the job could not follow, by field, and why. */
  readonly waiting?: readonly { readonly field: CardField; readonly code: string }[];
  /** Members on it who are nobody in OSS yet. */
  readonly unknown_members?: number;
}
/** `on_board` = the card is there; `planned` = it will be made; the rest say why there is none. */
export type JobCardViewState = 'on_board' | 'planned' | 'needs_confirmation' | 'not_ready' | 'off' | 'lost';

/** Y02 — `GET /api/gm/boards`: where the card of a new job can go (D-TP-30). `on` = OSS writes to Trello. */
export interface GmBoardsView {
  readonly on: boolean;
  readonly items: readonly { readonly board_id: string; readonly name: string; readonly owner_person_ids: readonly string[] }[];
}

/** For every other active account, and only for a job whose title anyone may read (`viewer_jobs`, D-TP-35). */
export type JobPageView = JobDetailView | { readonly access: 'summary'; readonly job: ViewerJobDocument & { readonly place?: string } };

const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value : undefined);
const number = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
const strings = (value: unknown): readonly string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
/** Without the fields that have nothing to say. */
function known<T extends object>(value: { readonly [K in keyof T]: T[K] | undefined }): T {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;
}

const by = (stored: Stored, names: JobNames, key = 'actor_id'): string | undefined => {
  const id = text(stored[key]);
  return id === undefined || id === 'system' ? undefined : names.person(id);
};

/** Who is waited on, in words. */
export function waitedPartyName(waitingOn: unknown, names: JobNames): string | undefined {
  const party = waitingOn as Partial<WaitingOnDocument> | undefined;
  if (party?.kind === 'person') return party.person_id === undefined ? undefined : names.person(party.person_id);
  return text(party?.kind === 'team' ? party.team_label : party?.name);
}

function eventOf(id: string, shared: Stored | undefined, gmOnly: Stored | undefined, names: JobNames, forGm: boolean): JobEventView {
  const stored = shared ?? gmOnly ?? {};
  // What a person wrote; the system's own reasons are codes, for the log of the job alone.
  const written = (value: unknown) => [text(value)].find((one) => one !== undefined && !/^[A-Z]+(_[A-Z]+)+$/.test(one));
  const words = (from: Stored | undefined) => (from === undefined ? undefined : (written(from.reason) ?? text(from.note) ?? text(from.resolution_summary)));
  const person = (key: string) => by(stored, names, key);
  const place = (key: string) => {
    const locationId = text(stored[key]);
    return locationId === undefined ? undefined : names.place(locationId);
  };
  const kind = text(stored.kind) ?? 'unknown';
  // U10 (D-TP-59): the second person is the GM team's own; `delegated` is never in `history`.
  const [to, from] = kind === 'delegated' ? ['handler_id', 'previous_handler_id'] : ['assignee_id', 'previous_assignee_id'];
  const people = [...strings(stored.person_ids), ...(text(stored.person_id) === undefined ? [] : [stored.person_id as string])];
  const changed = strings(stored.changed_fields);
  return known<JobEventView>({
    id,
    kind,
    at: number(stored.at) ?? number(stored.created_at) ?? 0,
    by: by(stored, names, stored.via === 'trello' ? 'trello_actor_id' : 'actor_id'),
    from_trello: forGm && stored.via === 'trello' ? true : undefined,
    gm_only: shared === undefined ? true : undefined,
    text: words(shared),
    gm_text: words(gmOnly),
    to: person(to!),
    from: person(from!),
    people: people.length === 0 ? undefined : people.map(names.person),
    waiting_on: waitedPartyName(stored.waiting_on, names),
    priority: text(stored.priority),
    previous_priority: text(stored.previous_priority),
    category: text(stored.category),
    previous_category: text(stored.previous_category),
    topic: text(stored.topic),
    previous_topic: text(stored.previous_topic),
    place: place('location_id'),
    previous_place: place('previous_location_id'),
    changed_fields: changed.length === 0 ? undefined : changed,
    closure_kind: text(stored.closure_kind),
    auto_close_due_at: number(stored.auto_close_due_at),
    reminder: text((stored.reminder as Stored | undefined)?.status),
  });
}

const newestFirst = (a: { readonly at: number; readonly id: string }, b: { readonly at: number; readonly id: string }) => b.at - a.at || (a.id < b.id ? 1 : -1);

/** One event per change, newest first; `gmHistory` only for a GM. Both parts of one change share their ID. */
export function jobEvents(history: ReadonlyMap<string, Stored>, gmHistory: ReadonlyMap<string, Stored> | undefined, names: JobNames): readonly JobEventView[] {
  const ids = new Set([...history.keys(), ...(gmHistory?.keys() ?? [])]);
  return [...ids].map((id) => eventOf(id, history.get(id), gmHistory?.get(id), names, gmHistory !== undefined)).sort(newestFirst);
}

export function jobComments(comments: ReadonlyMap<string, Stored>, names: JobNames): readonly JobCommentView[] {
  return [...comments].map(([id, stored]) => ({ id, at: number(stored.at) ?? 0, by: by(stored, names) ?? 'ระบบ', from_gm: stored.from_gm === true, text: text(stored.text) ?? '' })).sort(newestFirst);
}

export function jobWait(stored: Stored, names: JobNames, notices?: readonly JobNoticeView[]): JobWaitView {
  return known<JobWaitView>({
    interval_id: number(stored.interval_id) ?? 0,
    waiting_on: waitedPartyName(stored.waiting_on, names) ?? 'ไม่ทราบชื่อ',
    started_at: number(stored.started_at) ?? 0,
    by: by(stored, names, 'started_by_id'),
    note: text(stored.note),
    responded_at: number(stored.responded_at),
    responded_by: by(stored, names, 'responded_by_id'),
    response_note: text(stored.response_note),
    ended_at: number(stored.exited_at),
    notices: notices === undefined || notices.length === 0 ? undefined : notices,
  });
}

export function jobHold(stored: HoldIntervalDocument, names: JobNames): JobHoldView {
  return known<JobHoldView>({ interval_id: stored.interval_id, started_at: stored.started_at, by: stored.opened_by_id === 'system' ? 'สมาชิกบน Trello' : names.person(stored.opened_by_id), ended_at: stored.released_at });
}

const NOTICE_STATES: Readonly<Record<string, JobNoticeView['state']>> = { pending: 'sending', processing: 'sending', provider_accepted: 'sent', failed: 'failed', delivery_unknown: 'unknown', suppressed: 'not_sent' };

/** One stored outbox entry as the GM page says it: who and how it went, never an address or provider detail. */
export function jobNotice(stored: Stored, names: JobNames): JobNoticeView | undefined {
  const state = NOTICE_STATES[String(stored.state)];
  const recipient = text(stored.recipient_id);
  if (state === undefined || recipient === undefined) return undefined;
  return { to: names.person(recipient), state, ...(stored.event_kind === 'waiting_reminder' ? { reminder: true as const } : {}), at: number(stored.next_attempt_at) ?? number(stored.created_at) ?? 0 };
}
