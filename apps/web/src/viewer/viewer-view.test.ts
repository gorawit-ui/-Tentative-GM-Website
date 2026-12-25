// U07 — the numbers and the search of the viewer pages. Synthetic data only.
import { describe, expect, it } from 'vitest';
import { BOARD_NONE, GM_CATEGORY_KEYS } from '@gm/domain';
import { viewerJobOf } from './viewer-job';
import { CATEGORY_ORDER, countByCategory, countByPlace, matchesViewerJob, type OtherCounts } from './viewer-view';

const PLACES = [
  { id: 'loc-wh300', label: 'WH300' },
  { id: 'loc-fac16', label: 'FAC16' },
  { id: 'loc-old', label: 'โกดังเก่า', closed: true },
];
const job = (id: string, over: Record<string, unknown> = {}) =>
  viewerJobOf(id, { request_number: `GM-${id}`, summary_title: 'ซ่อมแอร์ห้องประชุม', category: 'assets_facilities', topic: 'asset_maintenance', location_id: 'loc-wh300', status: 'queued', created_at: 1, last_updated_at: 2, ...over });
const others = (over: Partial<OtherCounts> = {}): OtherCounts => ({ ...(Object.fromEntries(GM_CATEGORY_KEYS.map((key) => [key, 0])) as OtherCounts), ...over });

describe('viewerJobOf', () => {
  it('takes the fields a page shows and nothing else, whatever the document has', () => {
    const read = job('1', { assignee_label: 'คุณเจ้าของงาน', priority: 'urgent', description: 'ภายใน', completed_at: { toMillis: () => 9 } });
    expect(Object.keys(read).sort()).toEqual(['category', 'completedAt', 'createdAt', 'locationId', 'number', 'requestId', 'status', 'title', 'topic', 'updatedAt']);
    expect(read).toMatchObject({ createdAt: 1, updatedAt: 2, completedAt: 9 });
  });
});

describe('matchesViewerJob', () => {
  const finds = (text: string, over: Record<string, unknown> = {}) => matchesViewerJob(job('0601', over), { text }, PLACES);

  it.each(['แอร์', 'gm-0601', 'wh300', ' WH ', 'ทรัพย์สิน', '#ซ่อมบำรุง', ''])('finds “%s” in the title, number, place, category or topic', (text) => expect(finds(text)).toBe(true));
  it('says no to anything else', () => expect(finds('FAC16')).toBe(false));
  it('a job without a place is of “ส่วนกลาง”', () => {
    expect(finds('ส่วนกลาง', { location_id: undefined })).toBe(true);
    expect(matchesViewerJob(job('1', { location_id: undefined }), { text: '', place: BOARD_NONE }, PLACES)).toBe(true);
    expect(matchesViewerJob(job('1'), { text: '', place: BOARD_NONE }, PLACES)).toBe(false);
  });
  it('the words, the category and the place all have to fit', () => {
    expect(matchesViewerJob(job('1'), { text: 'แอร์', category: 'assets_facilities', place: 'loc-wh300' }, PLACES)).toBe(true);
    expect(matchesViewerJob(job('1'), { text: 'แอร์', category: 'employee_activities', place: 'loc-wh300' }, PLACES)).toBe(false);
    expect(matchesViewerJob(job('1'), { text: 'แอร์', category: 'assets_facilities', place: 'loc-fac16' }, PLACES)).toBe(false);
  });
});

describe('countByPlace', () => {
  it('every place in use in order, 0 included; a closed or unknown one only with a job; no place last', () => {
    expect(countByPlace([job('1'), job('2')], PLACES)).toEqual([
      { key: 'loc-wh300', name: 'WH300', open: 2 },
      { key: 'loc-fac16', name: 'FAC16', open: 0 },
    ]);
    expect(countByPlace([job('1', { location_id: undefined }), job('2', { location_id: 'loc-gone' }), job('3', { location_id: 'loc-old' })], PLACES)).toEqual([
      { key: 'loc-wh300', name: 'WH300', open: 0 },
      { key: 'loc-fac16', name: 'FAC16', open: 0 },
      { key: 'loc-old', name: 'โกดังเก่า', open: 1 },
      { key: 'loc-gone', name: 'ไม่ทราบสถานที่', open: 1 },
      { key: BOARD_NONE, name: 'ส่วนกลาง', open: 1 },
    ]);
  });
});

describe('countByCategory', () => {
  it('adds the jobs that are a number only, and says how many are in the list', () => {
    const counts = countByCategory([job('1'), job('2', { category: 'employee_activities', topic: undefined })], others({ assets_facilities: 3, damage: 2 }));
    expect(counts.map(({ category }) => category)).toEqual(CATEGORY_ORDER);
    expect([...CATEGORY_ORDER].sort()).toEqual([...GM_CATEGORY_KEYS].sort());
    expect(counts).toContainEqual({ category: 'assets_facilities', open: 4, listed: 1 });
    expect(counts).toContainEqual({ category: 'employee_activities', open: 1, listed: 1 });
    expect(counts).toContainEqual({ category: 'damage', open: 2, listed: 0 });
  });
  it('without those numbers only the categories with titles are named: the rest is not known, not 0', () => {
    expect(countByCategory([job('1')], undefined)).toEqual([
      { category: 'assets_facilities', open: 1, listed: 1 },
      { category: 'employee_activities', open: 0, listed: 0 },
    ]);
  });
});
