// U08 (F07, D-TP-69) — “ทีม GM ตอนนี้”: for each GM where they are, what they are doing and how much they have. Pure,
// from what the page already reads: the names (API), the live profiles, and the jobs of the board.
import { BOARD_NONE, PRESENCE_KIND_LABELS, currentWork, effectivePresence, type CurrentWork, type GmProfile, type HomeLoad } from '@gm/domain';
import { bangkokDateOf, formatThaiDate, formatThaiUpdated, type Instant } from '@gm/time';
import type { GmMember } from '../board/firestore-source';
import type { GmCard } from '../board/gm-card';

export interface TeamRow {
  readonly key: string;
  /** Absent: the jobs nobody has. */
  readonly name?: string;
  readonly open: number;
  readonly over: number;
  /** Absent: not (or no longer) a GM, or not known yet. */
  readonly presence?: { readonly text: string; readonly detail?: string; readonly away: boolean };
  readonly work?: CurrentWork;
}

const NOBODY_THERE: GmProfile = { personId: '', presenceStatus: { kind: 'unspecified' } };

function presenceOf(profile: GmProfile, now: Instant, placeNames: ReadonlyMap<string, string>): NonNullable<TeamRow['presence']> {
  const { status, setAt, leaveEndsOn } = effectivePresence(profile, now);
  const text = status.kind === 'at_location' ? `อยู่ ${placeNames.get(status.locationId) ?? 'ไม่ทราบสถานที่'}` : status.kind === 'unspecified' ? 'ยังไม่ระบุว่าอยู่ที่ไหน' : PRESENCE_KIND_LABELS[status.kind];
  if (leaveEndsOn !== undefined) return { text: `${text} ถึง ${formatThaiDate(leaveEndsOn)}`, away: true };
  return { text, ...(setAt === undefined ? {} : { detail: `ตั้งเมื่อ${formatThaiUpdated(setAt, now)}` }), away: status.kind === 'on_leave' };
}

export function teamRows({ members, loads, profiles, cards, placeNames, me, now }: {
  /** Undefined: not read. The rows are then the people who have jobs. */
  readonly members: readonly GmMember[] | undefined;
  readonly loads: readonly HomeLoad[];
  readonly profiles: ReadonlyMap<string, GmProfile> | undefined;
  readonly cards: readonly GmCard[];
  readonly placeNames: ReadonlyMap<string, string>;
  readonly me: string;
  readonly now: Instant;
}): readonly TeamRow[] {
  const names = new Map((members ?? []).map((member) => [member.person_id, member.display_name]));
  const requests = cards.map((card) => ({
    id: card.requestId,
    source: 'web' as const,
    status: card.status,
    summaryTitle: card.title,
    isConfidential: card.isConfidential,
    lastUpdatedAt: card.lastUpdatedAt,
    ...(card.closedAt === undefined ? {} : { closedAt: card.closedAt }),
    ...(card.assigneeId === undefined ? {} : { assigneeId: card.assigneeId }),
    ...(card.handlerId === undefined ? {} : { handlerId: card.handlerId }),
  }));
  const byKey = new Map(loads.map((load) => [load.key, load]));
  const rowOf = (key: string): TeamRow => {
    const load = byKey.get(key);
    const counts = { key, open: load?.open ?? 0, over: load?.over ?? 0 };
    if (key === BOARD_NONE) return counts;
    const row = { ...counts, name: names.get(key) ?? load?.label ?? 'ไม่ทราบชื่อ' };
    if (!names.has(key) || profiles === undefined) return row;
    const profile = profiles.get(key) ?? { ...NOBODY_THERE, personId: key };
    // The whole GM team may open confidential jobs (C1); this page is theirs only.
    return { ...row, presence: presenceOf(profile, now, placeNames), work: currentWork(profile, { requests, viewerCanSeeDetail: () => true }) };
  };
  const people = [...new Set([...names.keys(), ...byKey.keys()])].filter((key) => key !== BOARD_NONE).map(rowOf);
  const rank = (row: TeamRow) => (row.key === me ? 0 : 1);
  people.sort((a, b) => rank(a) - rank(b) || (a.name ?? '').localeCompare(b.name ?? '', 'th'));
  return (byKey.get(BOARD_NONE)?.open ?? 0) > 0 ? [...people, rowOf(BOARD_NONE)] : people;
}

/** The last day of a leave, for the form: as it is set now, otherwise today. */
export const leaveDayOf = (profile: GmProfile | undefined, now: Instant): string => (profile === undefined ? undefined : effectivePresence(profile, now).leaveEndsOn) ?? bangkokDateOf(now);
