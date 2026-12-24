// U07 (D-TP-35/44/68) — what the viewer pages work out from the jobs they were given and from the number of open
// jobs whose title is not shown. Pure; nothing here knows of a job that is in neither.
import { BOARD_NONE, LABEL_MASTER, TOPICS, VIEWER_TITLE_CATEGORIES, type GmCategory } from '@gm/domain';
import type { Place } from '../board/firestore-source';
import { categoryName } from '../components/Badges';
import type { ViewerJob } from './viewer-job';

/** Open jobs per category that a viewer gets as a number only (GET /api/viewer/counts). */
export type OtherCounts = Readonly<Record<GmCategory, number>>;

/** In the order of the Trello label master, like everywhere a person chooses one. */
export const CATEGORY_ORDER: readonly GmCategory[] = LABEL_MASTER.flatMap((label) => (label.group === 'category' ? [label.category] : []));

export interface ViewerFilter {
  readonly text: string;
  readonly category?: GmCategory | undefined;
  /** A location, or `BOARD_NONE`. */
  readonly place?: string | undefined;
}

export const placeName = (key: string | undefined, places: readonly Place[]): string =>
  key === undefined || key === BOARD_NONE ? 'ส่วนกลาง' : (places.find((place) => place.id === key)?.label ?? 'ไม่ทราบสถานที่');

const plain = (text: string) => text.normalize('NFC').trim().toLowerCase();

/** The words are looked for in all a row says: title, number, place, category and topic. */
export function matchesViewerJob(job: ViewerJob, { text, category, place }: ViewerFilter, places: readonly Place[]): boolean {
  if (category !== undefined && job.category !== category) return false;
  if (place !== undefined && (job.locationId ?? BOARD_NONE) !== place) return false;
  const words = plain(text);
  if (words === '') return true;
  return [job.title, job.number, placeName(job.locationId, places), categoryName(job.category), job.topic === undefined ? '' : (TOPICS[job.topic]?.trelloName ?? '')].some((part) => plain(part).includes(words));
}

export interface PlaceCount {
  readonly key: string;
  readonly name: string;
  readonly open: number;
}

/** Every place in use in the Admin's order, a closed one while it has a job, then jobs without a place. */
export function countByPlace(jobs: readonly ViewerJob[], places: readonly Place[]): readonly PlaceCount[] {
  const counts = new Map<string, number>();
  for (const job of jobs) counts.set(job.locationId ?? BOARD_NONE, (counts.get(job.locationId ?? BOARD_NONE) ?? 0) + 1);
  const known = new Set(places.map((place) => place.id));
  const keys = [...places.filter((place) => place.closed !== true || counts.has(place.id)).map((place) => place.id), ...[...counts.keys()].filter((key) => key !== BOARD_NONE && !known.has(key)), ...(counts.has(BOARD_NONE) ? [BOARD_NONE] : [])];
  return keys.map((key) => ({ key, name: placeName(key, places), open: counts.get(key) ?? 0 }));
}

export interface CategoryCount {
  readonly category: GmCategory;
  /** Open jobs, those shown as a number only included. */
  readonly open: number;
  /** Those of them that are in the list. */
  readonly listed: number;
}

/** Every category; without `others` only the ones that have titles, because nothing is known of the rest. */
export function countByCategory(jobs: readonly ViewerJob[], others: OtherCounts | undefined): readonly CategoryCount[] {
  return CATEGORY_ORDER.filter((category) => others !== undefined || VIEWER_TITLE_CATEGORIES.includes(category)).map((category) => {
    const listed = jobs.filter((job) => job.category === category).length;
    return { category, listed, open: listed + (others?.[category] ?? 0) };
  });
}
