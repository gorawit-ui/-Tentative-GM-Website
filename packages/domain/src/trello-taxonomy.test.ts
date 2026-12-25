import { describe, expect, it } from 'vitest';
import {
  GM_CATEGORY_KEYS,
  LABEL_MASTER,
  PRIORITIES,
  TOPICS,
  cardLabelCodes,
  classifyCardLabels,
  priorityLabel,
  VIEWER_TITLE_CATEGORIES,
  publicDisclosure,
  type CardLabelCode,
  type TopicCode,
} from './index';

const classify = (...codes: CardLabelCode[]) => classifyCardLabels(codes);

describe('label master v1 draft (D-TP-6/7/11/12/13, Trello-Pivot §2)', () => {
  it('has 42 labels per board: 7 categories, 23 topics, 4 priority labels, 5 sites, ลับ, HR, Hold', () => {
    const byGroup = (group: string) => LABEL_MASTER.filter((label) => label.group === group).length;
    expect(LABEL_MASTER).toHaveLength(42);
    expect([byGroup('category'), byGroup('topic'), byGroup('priority'), byGroup('location'), byGroup('visibility'), byGroup('team'), byGroup('status')])
      .toEqual([7, 23, 4, 5, 1, 1, 1]);
    expect(new Set(LABEL_MASTER.map((label) => label.code)).size).toBe(42);
    expect(new Set(LABEL_MASTER.map((label) => label.trelloName)).size).toBe(42);
  });
  it('every category label maps to one of the 7 existing OSS category keys, each used once', () => {
    const mapped = LABEL_MASTER.filter((label) => label.group === 'category').map((label) => label.category);
    expect([...mapped].sort()).toEqual([...GM_CATEGORY_KEYS].sort());
  });
  it('every topic sits under an existing category; topics have no colour; asset/gov topics start now', () => {
    expect(Object.keys(TOPICS)).toHaveLength(23);
    for (const [code, topic] of Object.entries(TOPICS)) {
      expect(GM_CATEGORY_KEYS).toContain(topic.category);
      expect(topic.trelloName.startsWith('#')).toBe(true);
      const label = LABEL_MASTER.find((entry) => entry.code === code);
      expect(label?.trelloColor).toBeUndefined();
    }
    const startsNow = Object.values(TOPICS).filter((topic) => topic.phase === 'now').map((topic) => topic.category);
    expect(startsNow).toHaveLength(12);
    expect(new Set(startsNow)).toEqual(new Set(['assets_facilities', 'government_compliance']));
    expect(Object.values(TOPICS).map((topic): string => topic.category)).not.toContain('employee_activities');
  });
  it('priority names follow D-TP-24: P4 normal has no label and reads “7 days”', () => {
    expect(PRIORITIES).toEqual(['very_urgent', 'urgent', 'important', 'normal', 'not_urgent']);
    expect(PRIORITIES.map(priorityLabel)).toEqual(['P1 · Today', 'P2 · 3 days', 'P3 · 5 days', '7 days', 'P5 · No rush']);
    expect(LABEL_MASTER.some((label) => label.code === 'normal')).toBe(false);
  });
  it('site labels map to existing location IDs, @EXP is Cafe 222', () => {
    const sites = Object.fromEntries(LABEL_MASTER.filter((label) => label.group === 'location').map((label) => [label.trelloName, label.locationId]));
    expect(sites).toEqual({ '@WH300': 'loc-wh300', '@FAC16': 'loc-fac16', '@FAC17': 'loc-fac17', '@195': 'loc-office195', '@EXP': 'loc-cafe222' });
  });
});

describe('classifyCardLabels: the label set of one card (D-TP-5, §3)', () => {
  it('a full card: category, topic, priority, site, confidential, HR, Hold', () => {
    expect(classify('asset_building', 'asset_maintenance', 'urgent', 'fac17', 'confidential', 'team_hr', 'on_hold')).toEqual({
      ok: true,
      category: 'assets_facilities',
      topic: 'asset_maintenance',
      priority: 'urgent',
      locationId: 'loc-fac17',
      isConfidential: true,
      teamLabels: ['HR'],
      onHold: true,
    });
  });
  it('category only: P4 normal, central (no site), not confidential, no hold', () => {
    expect(classify('employee_activity')).toEqual({
      ok: true, category: 'employee_activities', priority: 'normal', isConfidential: false, teamLabels: [], onHold: false,
    });
  });
  it('no category but one topic: the topic’s own category, and the label to put on the card (D-TP-51)', () => {
    expect(classify('asset_maintenance', 'urgent')).toEqual({
      ok: true, category: 'assets_facilities', fillCategoryLabel: 'asset_building', topic: 'asset_maintenance', priority: 'urgent', isConfidential: false, teamLabels: [], onHold: false,
    });
    for (const [topic, { category }] of Object.entries(TOPICS)) {
      const read = classify(topic as CardLabelCode);
      expect(read).toMatchObject({ ok: true, category });
      if (read.ok) expect(classify(read.fillCategoryLabel!, topic as CardLabelCode)).toMatchObject({ ok: true, category, topic });
    }
  });
  it('no category and several topics is not guessed, and is not a card to ignore either', () => {
    expect(classify('asset_it', 'asset_cleaning')).toEqual({ ok: false, reasons: ['NO_CATEGORY', 'MULTIPLE_TOPICS'] });
    expect(classify('asset_it', 'urgent', 'important')).toEqual({ ok: false, reasons: ['MULTIPLE_PRIORITIES'] });
  });
  it('without a category or topic the other labels do not matter: not synced', () => {
    expect(classify('urgent', 'important', 'fac16', 'wh300')).toEqual({ ok: false, reasons: ['NO_CATEGORY'] });
  });
  it('no category → not synced (NO_CATEGORY)', () => {
    expect(classify('urgent', 'fac16')).toEqual({ ok: false, reasons: ['NO_CATEGORY'] });
    expect(classify()).toEqual({ ok: false, reasons: ['NO_CATEGORY'] });
  });
  it('rule breaks go to “ยังไม่ระบุประเภท” with every reason', () => {
    expect(classify('asset_building', 'admin_docs', 'gov_fda', 'urgent', 'important', 'fac16', 'wh300')).toEqual({
      ok: false,
      reasons: ['MULTIPLE_CATEGORIES', 'MULTIPLE_PRIORITIES', 'MULTIPLE_LOCATIONS'],
    });
    expect(classify('asset_building', 'gov_fda')).toEqual({ ok: false, reasons: ['TOPIC_PARENT_MISMATCH'] });
    expect(classify('asset_building', 'asset_it', 'asset_cleaning')).toEqual({ ok: false, reasons: ['MULTIPLE_TOPICS'] });
  });
  it('a label repeated is counted once; order does not matter', () => {
    expect(classify('fac16', 'asset_building', 'asset_building', 'fac16')).toMatchObject({ ok: true, category: 'assets_facilities', locationId: 'loc-fac16' });
  });
});

describe('cardLabelCodes: the labels a job should carry', () => {
  it('reads back as the same job, for every category, topic, priority, site and flag', () => {
    const sites = LABEL_MASTER.flatMap((label) => (label.group === 'location' ? [label.locationId] : []));
    const jobs = [
      ...GM_CATEGORY_KEYS.map((category) => ({ category })),
      ...Object.entries(TOPICS).map(([topic, { category }]) => ({ category, topic: topic as TopicCode })),
      ...PRIORITIES.map((priority) => ({ category: 'damage' as const, priority })),
      ...sites.map((locationId) => ({ category: 'damage' as const, locationId })),
      { category: 'damage' as const, isConfidential: true, teamLabels: ['HR'], onHold: true },
    ].map((job) => ({ priority: 'normal' as const, isConfidential: false, teamLabels: [], onHold: false, ...job }));
    for (const job of jobs) expect(classifyCardLabels(cardLabelCodes(job))).toEqual({ ok: true, ...job });
  });
  it('P4, a place without a label and another team have none (D-TP-7)', () => {
    expect(cardLabelCodes({ category: 'damage', priority: 'normal', locationId: 'loc-new', isConfidential: false, teamLabels: ['ACC'], onHold: false })).toEqual(['damage_scrap']);
  });
});

describe('publicDisclosure: what a viewer may see of a job (D-TP-35 / Q-TP-14)', () => {
  it('U07: the categories a viewer can meet a title in are exactly those publicDisclosure gives one', () => {
    const topics = Object.entries(TOPICS) as [keyof typeof TOPICS, (typeof TOPICS)[keyof typeof TOPICS]][];
    const titled = GM_CATEGORY_KEYS.filter((category) => [undefined, ...topics.filter(([, topic]) => topic.category === category).map(([code]) => code)].some((topic) => job(category, topic) === 'title'));
    expect(VIEWER_TITLE_CATEGORIES).toEqual(titled);
  });

  const job = (category: Parameters<typeof publicDisclosure>[0]['category'], topic?: keyof typeof TOPICS, isConfidential = false) => publicDisclosure({
    category, isConfidential, ...(topic === undefined ? {} : { topic }),
  });
  it('titles only for maintenance, IT & equipment, housekeeping topics and employee activities', () => {
    expect(job('assets_facilities', 'asset_maintenance')).toBe('title');
    expect(job('assets_facilities', 'asset_it')).toBe('title');
    expect(job('assets_facilities', 'asset_cleaning')).toBe('title');
    expect(job('employee_activities')).toBe('title');
  });
  it('lease, missing asset topic and every other category are counts only', () => {
    expect(job('assets_facilities', 'asset_lease')).toBe('count_only');
    expect(job('assets_facilities')).toBe('count_only');
    expect(job('government_compliance', 'gov_fda')).toBe('count_only');
    expect(job('documents_admin', 'admin_company_docs')).toBe('count_only');
    expect(job('damage')).toBe('count_only');
  });
  it('HR & Payroll and confidential jobs are excluded entirely, even from counts', () => {
    expect(job('documents_admin', 'admin_hr')).toBe('excluded');
    expect(job('assets_facilities', 'asset_maintenance', true)).toBe('excluded');
    expect(job('employee_activities', undefined, true)).toBe('excluded');
  });
});
