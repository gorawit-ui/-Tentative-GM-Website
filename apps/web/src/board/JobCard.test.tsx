// Job Card Round 2 (D-TP-49) — what one card says and which pastel it takes. The colour follows the
// category that came through the board's own label map; it never comes from a name or a Trello colour.
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { GM_CATEGORIES, LABEL_MASTER, classifyCardLabels, resolveBoardLabels, type GmCategory, type TrelloBoardFacts } from '@gm/domain';
import type { CalendarSnapshot } from '@gm/time';
import { JobCard, ownerInitial, type JobCardProps } from './JobCard';
import { gmCardOf } from './gm-card';

const NOW = Date.parse('2026-12-23T10:00:00+07:00');
const CALENDAR: CalendarSnapshot = { timeZone: 'Asia/Bangkok', openWeekdays: [1, 2, 3, 4, 5], holidays: [] };
const base = { request_number: 'GM-10000', summary_title: 'ซ่อมแอร์', category: 'assets_facilities', topic: 'asset_maintenance', has_repair_details: true, priority: 'very_urgent', status: 'in_progress', is_confidential: false, stale: false, created_at: NOW, last_updated_at: Date.parse('2026-12-23T09:20:00+07:00') };
const render = (over: Record<string, unknown> = {}, props: Partial<JobCardProps> = {}) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <JobCard card={gmCardOf('r1', { ...base, ...over })} placeName="FAC17" now={NOW} calendar={CALENDAR} {...props} />
    </MemoryRouter>,
  );
/** The words a card shows, one space between them. */
const text = (markup: string) => markup.replace(/<[^>]*>/g, ' ').replaceAll('&amp;', '&').replace(/\s+/g, ' ').trim();
const colour = (markup: string) => /<article[^>]*data-category="([^"]*)"/.exec(markup)?.[1];

describe('the colour of a card is its category', () => {
  const CODES: Readonly<Record<GmCategory, string>> = {
    assets_facilities: 'asset_building',
    documents_admin: 'admin_docs',
    purchasing_bills: 'purchasing_bills',
    government_compliance: 'gov_compliance',
    improvement_projects: 'project_system',
    employee_activities: 'employee_activity',
    damage: 'damage_scrap',
  };
  it.each(Object.entries(CODES))('%s → %s', (category, code) => expect(colour(render({ category }))).toBe(code));
  it('covers every category there is', () => expect(Object.keys(CODES).sort()).toEqual(Object.keys(GM_CATEGORIES).sort()));

  it('a changed category changes it at once; topic, PIC, priority and status do not', () => {
    expect(colour(render({ category: 'documents_admin', topic: undefined }))).toBe('admin_docs');
    for (const over of [{ topic: 'asset_it' }, { assignee_id: 'p1', assignee_label: 'คุณพลอย' }, { priority: 'not_urgent' }, { status: 'cancelled', cancelled_at: NOW }, { is_confidential: true }]) expect(colour(render(over))).toBe('asset_building');
  });

  it.each([undefined, 'blue', 'ทรัพย์สิน & อาคาร', 'constructor'])('no category or an unknown one (%s) is white and says so, never a guess', (category) => {
    const markup = render({ category });
    expect(colour(markup)).toBeUndefined();
    expect(text(markup)).toContain('ยังไม่ระบุประเภท');
  });
});

describe('from a Trello card: label ID of that board → category → colour', () => {
  const board = (boardId: string, labelIds: Readonly<Record<string, string>>): TrelloBoardFacts => ({ boardId, name: boardId, active: true, labelIds, ownerPersonIds: [] });
  // The same ID means another label on another board, and a board may paint a category any colour.
  const first = board('boardone1', { asset_building: 'label0001', admin_docs: 'label0002', admin_hr: 'label0003' });
  const second = board('boardtwo2', { admin_docs: 'label0001' });
  const colourOf = (on: TrelloBoardFacts, ids: readonly string[]) => {
    const card = classifyCardLabels(resolveBoardLabels(on, ids));
    return card.ok ? colour(render({ category: card.category, topic: card.topic })) : card.reasons;
  };
  it('is read through the board’s own map', () => {
    expect(colourOf(first, ['label0001'])).toBe('asset_building');
    expect(colourOf(second, ['label0001'])).toBe('admin_docs');
    expect(colourOf(first, ['label0002'])).toBe('admin_docs');
  });
  it('none, unknown, two categories or a topic of another category gives no colour at all', () => {
    expect(colourOf(first, [])).toEqual(['NO_CATEGORY']);
    expect(colourOf(first, ['label9999'])).toEqual(['NO_CATEGORY']);
    expect(colourOf(first, ['label0001', 'label0002'])).toEqual(['MULTIPLE_CATEGORIES']);
    expect(colourOf(first, ['label0001', 'label0003'])).toEqual(['TOPIC_PARENT_MISMATCH']);
  });
  it('the mapping itself is untouched: seven categories of the label master', () => {
    expect(LABEL_MASTER.filter((label) => label.group === 'category')).toHaveLength(7);
  });
});

describe('what the card says', () => {
  it('title, priority, whole number, category, topic, place, owner and the last update, in that order', () => {
    const said = text(render({ assignee_id: 'p1', assignee_label: 'คุณพลอย ทดสอบ' }));
    expect(said).toBe('ซ่อมแอร์ P1 · Today GM-10000 ทรัพย์สิน & อาคาร #ซ่อมบำรุง FAC17 พ คุณพลอย ทดสอบ อัปเดต วันนี้ 09:20 อัปเดตล่าสุด 23 ธ.ค. 2569 09:20 น.');
  });
  it('U10: the main owner, then who it was handed to', () => {
    const said = text(render({ assignee_id: 'p1', assignee_label: 'คุณพลอย', handler_id: 'p2', handler_label: 'คุณเอ' }));
    expect(said).toContain('พ คุณพลอย → ผู้รับงานต่อ คุณเอ อัปเดต');
    expect(text(render({ assignee_id: 'p1', assignee_label: 'คุณพลอย', handler_id: 'p2' }))).toContain('คุณพลอย → ผู้รับงานต่อ ไม่ทราบชื่อ');
  });
  it('nobody yet, and confidential, in words', () => {
    const said = text(render({ is_confidential: true }));
    expect(said).toContain('ยังไม่มอบหมาย');
    expect(said).toContain('GM-10000 ลับ');
  });
  it('every warning, in order, before the category', () => {
    const said = text(render({ status: 'waiting', waiting_on_label: 'ช่างไฟภายนอก', waiting_since: Date.parse('2026-12-21T10:00:00+07:00'), waiting_party_responded: true, requester_not_notified: {}, stale: true, last_updated_at: Date.parse('2026-12-11T10:00:00+07:00') }));
    const order = ['ผู้ขอยังไม่ได้รับแจ้ง', 'ฝ่ายที่รอตอบแล้ว', 'ไม่ขยับ 8 วันทำการ · ถึงเวลาติดตาม', 'รอ ช่างไฟภายนอก · 2 วันทำการ', 'ทรัพย์สิน & อาคาร'].map((words) => said.indexOf(words));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order).not.toContain(-1);
  });
  it.each([
    ['คุณพลอย ทดสอบ', 'พ'],
    ['คุณ เบนซ์', 'บ'],
    ['คุณากร', 'ค'],
    ['somchai', 'S'],
    ['…', undefined],
  ])('the letter for %s is %s', (name, letter) => expect(ownerInitial(name)).toBe(letter));
});

describe('Phase 1: no status in the status views, no SLA, no buttons', () => {
  it('a card as the board mounts it has one link and no control', () => {
    const markup = render();
    expect(markup).not.toMatch(/<button|SLA|กำลังดำเนินการ|กำลังบันทึก|aria-busy/);
    expect(markup.match(/<a /g)).toHaveLength(1);
  });
  it('the status only where the view asks for it', () => expect(text(render({}, { showStatus: true }))).toContain('กำลังดำเนินการ'));
  it.each([
    ['ok', 'SLA · ตามกำหนด'],
    ['near', 'SLA · ใกล้ครบ'],
    ['over', 'เกิน SLA'],
    ['paused', 'พัก SLA'],
  ] as const)('SLA %s reads “%s” when turned on', (sla, words) => {
    const said = text(render({}, { sla }));
    expect(said).toContain(words);
    expect(said).not.toContain('SLA · เกิน SLA');
  });
  it('no SLA policy is no badge, not a guess from the priority', () => expect(text(render({}, { sla: 'unset' }))).not.toContain('SLA'));
  it('buttons and saving when turned on: a menu beside the link, and nothing to press while saving', () => {
    const actions = [{ key: 'close', label: 'เสร็จ' }];
    expect(render({}, { actions })).toMatch(/<button[^>]*aria-label="คำสั่งงาน GM-10000"[^>]*aria-haspopup="menu"/);
    const saving = render({}, { actions, saving: true });
    expect(text(saving)).toContain('กำลังบันทึก…');
    expect(saving).toMatch(/<article[^>]*aria-busy="true"/);
    expect(saving).toMatch(/<a [^>]*aria-disabled="true"/);
    expect(saving).toMatch(/<button[^>]*aria-disabled="true"/);
  });
});
