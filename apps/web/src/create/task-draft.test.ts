// U05 — the form of a new job: the topic follows its category, nothing confidential is assumed, and what the
// form says about who sees the job is the rule the projections use.
import { describe, expect, it } from 'vitest';
import { parseCommand } from '@gm/contracts';
import { ApiCallError } from '../api-error';
import { boardOf, emptyTask, hasWork, relatedKey, taskErrors, taskFailure, taskPayload, topicGroups, whoSees, withCategory, withOwner, withTopic, type TaskDraft } from './task-draft';

const ME = 'gm.one@tdfb.co';
const OTHER = 'gm.two@tdfb.co';
const PERSON = { id: 'person.a@tdfb.co', name: 'คุณเอ' };
const task = (over: Partial<TaskDraft> = {}): TaskDraft => ({ ...emptyTask('assets_facilities'), title: ' ซ่อมปั๊มน้ำ ', secrecy: 'general', ...over });
const parsed = (draft: TaskDraft) => parseCommand({ command_id: '7d0c3c5e-0a4b-4c1e-9d6a-1f2e3d4c5b6a', type: 'create_gm_task', payload: taskPayload(draft) }).payload;

describe('category and topic', () => {
  it('without a category every topic is offered, and choosing one chooses its category', () => {
    expect(topicGroups('').length).toBeGreaterThan(1);
    expect(topicGroups('').flatMap((group) => group.topics)).toHaveLength(23);
    expect(withTopic(emptyTask(), 'gov_fda')).toMatchObject({ topic: 'gov_fda', category: 'government_compliance' });
  });

  it('with a category only its topics; another category drops the topic', () => {
    expect(topicGroups('assets_facilities')).toEqual([{ category: 'assets_facilities', topics: ['asset_maintenance', 'asset_it', 'asset_cleaning', 'asset_lease'] }]);
    expect(topicGroups('employee_activities')).toEqual([]);
    const chosen = withTopic(task(), 'asset_maintenance');
    expect(withCategory(chosen, 'assets_facilities').topic).toBe('asset_maintenance');
    expect(withCategory(chosen, 'damage').topic).toBe('');
    expect(withTopic(chosen, '')).toMatchObject({ topic: '', category: 'assets_facilities' });
  });
});

describe('owners', () => {
  it('me is no choice; the second person is never the owner', () => {
    expect(withOwner(task({ handlerId: OTHER }), OTHER, ME)).toMatchObject({ assigneeId: OTHER, handlerId: '' });
    expect(withOwner(task({ assigneeId: OTHER, handlerId: ME }), ME, ME)).toMatchObject({ assigneeId: '', handlerId: '' });
    expect(withOwner(task({ handlerId: ME }), OTHER, ME)).toMatchObject({ assigneeId: OTHER, handlerId: ME });
  });
});

describe('what is missing', () => {
  it('a title, a category and an answer about secrecy; nothing else', () => {
    expect(Object.keys(taskErrors(emptyTask())).sort()).toEqual(['category', 'secrecy', 'title']);
    expect(taskErrors(task())).toEqual({});
    expect(taskErrors(task({ title: 'ก'.repeat(201) }))).toHaveProperty('title');
  });

  it('another secret matter needs a reason; related people of a secret job need a confirmation for exactly them', () => {
    expect(taskErrors(task({ secrecy: 'other', secretNote: ' ' }))).toHaveProperty('secretNote');
    const secret = task({ secrecy: 'contract', related: [PERSON] });
    expect(taskErrors(secret)).toHaveProperty('grant');
    const granted = { ...secret, grantedTo: relatedKey(secret) };
    expect(taskErrors(granted)).toEqual({});
    expect(taskErrors({ ...granted, related: [PERSON, { id: OTHER, name: 'คุณบี' }] })).toHaveProperty('grant');
    expect(taskErrors(task({ related: [PERSON] }))).toEqual({});
  });
});

describe('the command', () => {
  it('leaves out what was not chosen, and is what the API takes', () => {
    expect(parsed(task())).toEqual({ summary_title: 'ซ่อมปั๊มน้ำ', category: 'assets_facilities', priority: 'normal', sensitivity_subject: 'general' });
    const full = task({ topic: 'asset_maintenance', priority: 'urgent', locationId: 'loc-fac16', assigneeId: OTHER, handlerId: ME, description: 'รั่ว', secrecy: 'other', secretNote: 'เรื่องคดี', related: [PERSON], grantedTo: PERSON.id });
    expect(parsed(full)).toEqual({
      summary_title: 'ซ่อมปั๊มน้ำ',
      category: 'assets_facilities',
      topic: 'asset_maintenance',
      priority: 'urgent',
      location_id: 'loc-fac16',
      assignee_id: OTHER,
      handler_id: ME,
      description: 'รั่ว',
      sensitivity_subject: 'general',
      mark_confidential: true,
      confidential_note: 'เรื่องคดี',
      related_person_ids: [PERSON.id],
      confirm_confidential_grant: true,
    });
  });

  it('a reason typed before “ไม่ลับ” was chosen is not sent', () => {
    expect(taskPayload(task({ secretNote: 'เรื่องคดี' }))).not.toHaveProperty('confidential_note');
  });
});

describe('who sees it (D-TP-35)', () => {
  it('says nothing until both questions are answered', () => {
    expect(whoSees(emptyTask())).toBeUndefined();
    expect(whoSees(task({ secrecy: '' }))).toBeUndefined();
  });

  it('everyone, a number, or nobody', () => {
    expect(whoSees(task({ topic: 'asset_maintenance' }))).toMatchObject({ open: true, text: expect.stringContaining('ทุกคนในบริษัท') });
    expect(whoSees(task())).toMatchObject({ open: false, text: expect.stringContaining('จำนวน') });
    expect(whoSees(task({ category: 'documents_admin', topic: 'admin_hr' }))?.text).toContain('แม้ในจำนวน');
    expect(whoSees(task({ topic: 'asset_maintenance', secrecy: 'personnel' }))).toMatchObject({ open: false, text: expect.stringContaining('เฉพาะทีม GM') });
  });
});

describe('closing and failing', () => {
  it('only a changed form asks before it is thrown away', () => {
    const start = emptyTask('assets_facilities');
    expect(hasWork(start, start)).toBe(false);
    expect(hasWork({ ...start, title: 'ก' }, start)).toBe(true);
  });

  it('no answer may have been saved; a refusal says why', () => {
    expect(taskFailure(new ApiCallError(0, 'NETWORK'))).toMatchObject({ retry: true, text: expect.stringContaining('ไม่สร้างซ้ำ') });
    expect(taskFailure(new ApiCallError(422, 'LOCATION_UNAVAILABLE'))).toMatchObject({ retry: false, text: expect.stringContaining('สถานที่') });
    expect(taskFailure(new ApiCallError(500, 'INTERNAL')).retry).toBe(true);
  });
});

describe('the Trello board of its card (Y02, D-TP-30)', () => {
  const boards = [
    { board_id: 'board-one', name: 'หนึ่ง', owner_person_ids: ['me@tdfb.co'] },
    { board_id: 'board-two', name: 'สอง', owner_person_ids: ['two@tdfb.co'] },
  ];
  const of = (over: Partial<TaskDraft>, me = 'me@tdfb.co') => boardOf(task(over), boards, me)?.board_id;
  it('the owner’s own, else the creator’s, until one is chosen; none when nobody has one', () => {
    expect(of({})).toBe('board-one');
    expect(of({ assigneeId: 'two@tdfb.co' })).toBe('board-two');
    expect(of({ assigneeId: 'three@tdfb.co' })).toBe('board-one');
    expect(of({ assigneeId: 'two@tdfb.co', boardId: 'board-one' })).toBe('board-one');
    expect(of({}, 'three@tdfb.co')).toBeUndefined();
    expect(boardOf(task(), [], 'me@tdfb.co')).toBeUndefined();
  });
  it('is sent as it was shown, and left out when there is none', () => {
    expect(taskPayload(task(), 'board-one')).toMatchObject({ board_id: 'board-one' });
    expect(taskPayload(task())).not.toHaveProperty('board_id');
  });
});
