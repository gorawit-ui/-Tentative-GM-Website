// U01 (component spec 05, D-TP-46) — the badges of a job: status, priority, category, topic, SLA and
// confidential are separate facts, each with its words (never colour alone) on its own token group
// (`data-tone`, components.css). Not buttons. Labels come from @gm/domain (the Trello label master) and
// labels.ts, so a card, a list and a filter cannot name the same thing differently.
import type { ReactNode } from 'react';
import { LABEL_MASTER, TOPICS, priorityLabel, type GmCategory, type Priority, type RequestStatus, type TopicCode } from '@gm/domain';
import { SLA_LABELS, STATUS_LABELS, type SlaDisplay } from '../labels';
import { Icon, type IconName } from './Icon';

export type { SlaDisplay };

const STATUS_ICONS: Readonly<Record<RequestStatus, IconName>> = {
  queued: 'circle-dashed',
  in_progress: 'loader-circle',
  waiting: 'hourglass',
  on_hold: 'circle-pause',
  completed: 'circle-check',
  cancelled: 'circle-x',
};

const SLA_ICONS: Readonly<Record<SlaDisplay, IconName>> = {
  ok: 'clock',
  near: 'clock-alert',
  over: 'circle-alert',
  paused: 'pause',
  unset: 'circle-minus',
};

const PRIORITY_TONES: Readonly<Record<Priority, string>> = { very_urgent: 'p1', urgent: 'p2', important: 'p3', normal: 'p4', not_urgent: 'p5' };

/** Stored category key → its master label (the tokens are named by master code, D-TP-39). */
const CATEGORIES = new Map(LABEL_MASTER.flatMap((label) => (label.group === 'category' ? [[label.category, label] as const] : [])));

function Badge({ tone, icon, children }: { readonly tone: string; readonly icon?: IconName; readonly children: ReactNode }) {
  return (
    <span className="gm-badge" data-tone={tone.replaceAll('_', '-')}>
      {icon !== undefined && <Icon name={icon} />}
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { readonly status: RequestStatus }) {
  return (
    <Badge tone={`status-${status}`} icon={STATUS_ICONS[status]}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

/** U03: the status as the heading of its group or column (icon and words, the group carries the tone). */
export function StatusName({ status }: { readonly status: RequestStatus }) {
  return (
    <span className="gm-status-name">
      <Icon name={STATUS_ICONS[status]} />
      {STATUS_LABELS[status]}
    </span>
  );
}

export function PriorityBadge({ priority }: { readonly priority: Priority }) {
  return <Badge tone={`priority-${PRIORITY_TONES[priority]}`}>{priorityLabel(priority)}</Badge>;
}

export function CategoryBadge({ category }: { readonly category: GmCategory }) {
  const label = CATEGORIES.get(category);
  if (label === undefined) return null;
  return (
    <Badge tone={`category-${label.code}`}>
      <span className="gm-badge-dot" aria-hidden="true" />
      {label.trelloName}
    </Badge>
  );
}

/** The master code of a stored category: the name of its colours. Nothing for a value that is not a category. */
export function categoryCode(category: GmCategory): string | undefined {
  return CATEGORIES.get(category)?.code;
}

export function categoryName(category: GmCategory): string {
  return CATEGORIES.get(category)?.trelloName ?? '';
}

/** U03: the category as plain text with its dot, for lists where a badge per job would shout. A value that is
    not a category is said to have none (D-TP-5), never shown as one. */
export function CategoryName({ category }: { readonly category: GmCategory }) {
  const label = CATEGORIES.get(category);
  return (
    <span className="gm-category-name" data-tone={label === undefined ? undefined : `category-${label.code.replaceAll('_', '-')}`}>
      <span className="gm-badge-dot" aria-hidden="true" />
      {label?.trelloName ?? 'ยังไม่ระบุประเภท'}
    </span>
  );
}

export function TopicBadge({ topic }: { readonly topic: TopicCode }) {
  return <Badge tone="badge-topic">{TOPICS[topic].trelloName}</Badge>;
}

/** `named`: on a card, where nothing around the badge says that it is about the SLA. */
export function SlaBadge({ state, named = false }: { readonly state: SlaDisplay; readonly named?: boolean }) {
  const label = SLA_LABELS[state];
  return (
    <Badge tone={`sla-${state}`} icon={SLA_ICONS[state]}>
      {named && !label.includes('SLA') ? `SLA · ${label}` : label}
    </Badge>
  );
}

export function ConfidentialBadge() {
  return (
    <Badge tone="badge-confidential" icon="lock">
      ลับ
    </Badge>
  );
}
