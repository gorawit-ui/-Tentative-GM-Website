// A11 — what the Admin API answers (`GET /api/admin/places|calendar|health`), shared by the API and the
// Admin pages. Counts and codes only on the health page: never who a notice was for (FU-25).
import type { CardProblem, Priority, TopicCode } from '@gm/domain';
import type { Instant } from '@gm/time';
import type { CardWaitsView } from './job-page';
import type { SlaTargetDocument } from './sla';

export interface AdminLocationView {
  readonly id: string;
  readonly label: string;
  readonly active: boolean;
  readonly area_count: number;
  readonly active_area_count: number;
}

export interface AdminAreaView {
  readonly id: string;
  readonly location_id: string;
  readonly label: string;
  readonly active: boolean;
  readonly qr_id?: string;
}

export interface AdminQrView {
  readonly id: string;
  readonly location_id: string;
  readonly area_id: string;
  readonly active: boolean;
}

export interface AdminPlacesView {
  readonly locations: readonly AdminLocationView[];
  readonly areas: readonly AdminAreaView[];
  readonly qr_codes: readonly AdminQrView[];
}

export interface AdminCalendarView {
  /** false → `calendars/company` is missing: new requests are refused (CALENDAR_NOT_CONFIGURED). */
  readonly configured: boolean;
  readonly revision?: number;
  readonly timezone: string;
  readonly open_weekdays: readonly number[];
  /** ค.ศ. `YYYY-MM-DD`, sorted. */
  readonly holidays: readonly { readonly date: string; readonly name?: string }[];
  readonly working_morning_time: string;
  readonly working_morning_time_is_default: boolean;
}

export type AdminTickView =
  | { readonly level: 'ok'; readonly last_started_at?: Instant; readonly last_completed_at: Instant }
  | { readonly level: 'red'; readonly reason: 'TICK_LATE' | 'TICK_NEVER_COMPLETED'; readonly last_started_at?: Instant; readonly last_completed_at?: Instant };

/** FU-89: the newest copy of the database; `snapshot_at` = the moment it shows. */
export type AdminBackupView =
  | { readonly level: 'ok'; readonly snapshot_at: Instant }
  | { readonly level: 'warning'; readonly reason: 'BACKUP_NEVER' }
  | { readonly level: 'red'; readonly reason: 'BACKUP_LATE'; readonly snapshot_at: Instant };

export interface AdminHealthView {
  readonly level: 'ok' | 'warning' | 'red';
  readonly checked_at: Instant;
  readonly tick: AdminTickView;
  readonly slack_app: { readonly level: 'ok' } | { readonly level: 'red'; readonly code: string; readonly since?: Instant };
  readonly backup: AdminBackupView;
  readonly outbox: { readonly failed: number; readonly delivery_unknown: number; readonly email_cap_pending: number };
  readonly slack_fallback: Readonly<Record<string, number>>;
  readonly failed_jobs: readonly { readonly id: string; readonly kind: string; readonly code?: string; readonly at?: Instant }[];
  readonly failed_job_count: number;
  /** D-A10-1: request types whose default owner is not an active GM (code only, never the person). */
  readonly default_owner_issues: readonly { readonly type: string; readonly code: string }[];
}

/**
 * M01 — `GET /api/admin/sla`: every topic × priority. `not_set`: nobody has confirmed it, so no SLA applies;
 * `target` is then only the suggestion of the priority (D-TP-33), absent where there is none.
 */
export interface AdminSlaPolicyView {
  readonly topic: TopicCode;
  readonly priority: Priority;
  readonly state: 'on' | 'off' | 'not_set';
  readonly target?: SlaTargetDocument;
  readonly updated_at?: Instant;
}

export interface AdminSlaView {
  readonly policies: readonly AdminSlaPolicyView[];
}

/** TP05/U09 — `GET /api/admin/trello`, GM Admin only: IDs of the company's boards, labels and members. */
export interface AdminTrelloBoardView {
  readonly board_id: string;
  readonly name: string;
  readonly active: boolean;
  /** OSS label code → this board's Trello label ID. */
  readonly label_ids: Readonly<Record<string, string>>;
  readonly missing_label_count: number;
  readonly owner_person_ids: readonly string[];
  /** Y02: the “OSS Inbox” list; absent = OSS makes no card on this board. */
  readonly inbox_list_id?: string;
  /** Y03: matched labels somebody renamed or deleted on Trello since the matching was saved. */
  readonly label_alerts: readonly { readonly code: string; readonly alert: 'changed' | 'deleted' }[];
  readonly updated_at?: Instant;
}

/** Y03: a job with something on a card that waits for people (`CardWaitsView`). */
export interface AdminTrelloAttentionView {
  readonly request_id: string;
  readonly request_number: string;
  readonly summary_title: string;
  readonly cards: readonly ({ readonly board_name: string } & CardWaitsView)[];
}

/** Y04 (D-TP-5): a card that is no job yet, as nobody can read its labels. */
export interface AdminUnclassifiedCardView {
  readonly card_id: string;
  readonly board_name: string;
  /** Absent of a card with `ลับ` on it, or without a name. */
  readonly title?: string;
  readonly is_confidential: boolean;
  readonly problems: readonly CardProblem[];
  readonly found_at: Instant;
}

/** The GM team, whoever is bound to a Trello member, and the boards' owners. */
export interface AdminTrelloPersonView {
  readonly person_id: string;
  readonly name: string;
  readonly is_gm: boolean;
  readonly active: boolean;
  readonly trello_member_id?: string;
}

/** D-TP-29: an open confidential job with related people who cannot read its detail yet. */
export interface AdminPendingGrantView {
  readonly request_id: string;
  readonly request_number: string;
  readonly summary_title: string;
  readonly revision: number;
  readonly people: readonly { readonly person_id: string; readonly name: string }[];
}

export interface AdminTrelloView {
  readonly boards: readonly AdminTrelloBoardView[];
  readonly people: readonly AdminTrelloPersonView[];
  readonly pending_grants: readonly AdminPendingGrantView[];
  /** There are more open confidential jobs than were looked at. */
  readonly pending_more: boolean;
  readonly attention: readonly AdminTrelloAttentionView[];
  readonly attention_more: boolean;
  readonly unclassified: readonly AdminUnclassifiedCardView[];
  readonly unclassified_more: boolean;
}
