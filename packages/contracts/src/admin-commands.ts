// A11 — Admin commands at the API boundary (Part 3 §13, Part 6 §6.4 “GM Admin แก้ผ่าน API”): the same
// strict envelope as request commands — a lowercase UUID per action is the idempotency key, so a retry
// never runs twice. Only the shape is read here; the API checks the role and the domain decides.
// Dates travel as ค.ศ. `YYYY-MM-DD` (the page converts from พ.ศ. with preview, D-S01-6).
import { PRIORITIES, ROLES, SLA_AMOUNT_UNITS, SLA_CLOCK_UNITS, SLA_MILESTONES, TOPICS, isQrId, type Priority, type Role, type TopicCode } from '@gm/domain';
import { isIsoDate, isLocalTimeOfDay } from '@gm/time';
import { personIdField, personIdFromCsvEmail } from './person-id';
import {
  ContractRejected,
  booleanField,
  enumField,
  idField,
  isPlainObject,
  join,
  positiveIntegerField,
  requiredField,
  strictObject,
  stringField,
  type JsonObject,
} from './strict';
import { TEAM_LISTS, contentListField, type ContentEntry, type TeamPage } from './content-pages';
import type { SlaTargetDocument } from './sla';

export const ADMIN_COMMAND_TYPES = [
  'seed_places',
  'add_location',
  'rename_location',
  'add_area',
  'rename_area',
  'set_area_active',
  'set_location_active',
  'create_qr',
  'move_qr',
  'set_qr_active',
  'set_open_weekdays',
  'put_holiday',
  'remove_holiday',
  'set_reminder_time',
  'set_person_role',
  'set_person_active',
  'add_person',
  'update_person',
  'register_board',
  'rename_board',
  'set_board_label_map',
  'set_board_active',
  'set_board_owners',
  'set_board_inbox',
  'set_person_trello_member',
  'set_sla_policies',
  'save_prelogin_contacts',
  'save_team_page',
] as const;
export type AdminCommandType = (typeof ADMIN_COMMAND_TYPES)[number];

export type AdminCommand =
  | { readonly command_id: string; readonly type: 'seed_places'; readonly payload: Record<string, never> }
  | { readonly command_id: string; readonly type: 'add_location'; readonly payload: { readonly label: string } }
  | { readonly command_id: string; readonly type: 'rename_location'; readonly payload: { readonly location_id: string; readonly label: string } }
  | { readonly command_id: string; readonly type: 'add_area'; readonly payload: { readonly location_id: string; readonly label: string } }
  | { readonly command_id: string; readonly type: 'rename_area'; readonly payload: { readonly area_id: string; readonly label: string } }
  | { readonly command_id: string; readonly type: 'set_area_active'; readonly payload: { readonly area_id: string; readonly active: boolean } }
  | { readonly command_id: string; readonly type: 'set_location_active'; readonly payload: { readonly location_id: string; readonly active: boolean } }
  | { readonly command_id: string; readonly type: 'create_qr'; readonly payload: { readonly area_id: string } }
  | { readonly command_id: string; readonly type: 'move_qr'; readonly payload: { readonly qr_id: string; readonly area_id: string } }
  | { readonly command_id: string; readonly type: 'set_qr_active'; readonly payload: { readonly qr_id: string; readonly active: boolean } }
  | { readonly command_id: string; readonly type: 'set_open_weekdays'; readonly payload: { readonly open_weekdays: readonly number[] } }
  | { readonly command_id: string; readonly type: 'put_holiday'; readonly payload: { readonly date: string; readonly name: string; readonly replaces?: string } }
  | { readonly command_id: string; readonly type: 'remove_holiday'; readonly payload: { readonly date: string } }
  | { readonly command_id: string; readonly type: 'set_reminder_time'; readonly payload: { readonly working_morning_time: string } }
  | {
      readonly command_id: string;
      readonly type: 'set_person_role';
      /** D-A12-2: moving a GM with open requests to a role that is not a GM carries the confirmed count. */
      readonly payload: { readonly person_id: string; readonly role: Role; readonly release_open_requests?: number };
    }
  | {
      readonly command_id: string;
      readonly type: 'set_person_active';
      /** D-A10-2: switching off a GM with open requests carries the count the Admin confirmed. */
      readonly payload: { readonly person_id: string; readonly active: boolean; readonly release_open_requests?: number };
    }
  | { readonly command_id: string; readonly type: 'add_person'; readonly payload: { readonly email: string; readonly name: string; readonly team?: string } }
  /** D-A10-6: name and team edited by hand (no team = cleared); the next CSV import writes over them. */
  | { readonly command_id: string; readonly type: 'update_person'; readonly payload: { readonly person_id: string; readonly name: string; readonly team?: string } }
  /** TP05 (D-TP-13/14/30): the Trello board registry. Real IDs are read by the Admin during setup, never kept in the repo. */
  | { readonly command_id: string; readonly type: 'register_board'; readonly payload: { readonly board_id: string; readonly name: string } }
  | { readonly command_id: string; readonly type: 'rename_board'; readonly payload: { readonly board_id: string; readonly name: string } }
  /** U09: `expected_updated_at` = the board's `updated_at` as it was read; changed since then = refused. Both replace the whole list. */
  | { readonly command_id: string; readonly type: 'set_board_label_map'; readonly payload: { readonly board_id: string; readonly label_ids: Readonly<Record<string, string>>; readonly expected_updated_at?: number } }
  | { readonly command_id: string; readonly type: 'set_board_active'; readonly payload: { readonly board_id: string; readonly active: boolean } }
  | { readonly command_id: string; readonly type: 'set_board_owners'; readonly payload: { readonly board_id: string; readonly owner_person_ids: readonly string[]; readonly expected_updated_at?: number } }
  /** Y02 (D-TP-14): the list new cards go into (absent = none, no cards are made there). */
  | { readonly command_id: string; readonly type: 'set_board_inbox'; readonly payload: { readonly board_id: string; readonly list_id?: string } }
  /** D-TP-10 / FU-54: which Trello member is this person (absent = clear). */
  | { readonly command_id: string; readonly type: 'set_person_trello_member'; readonly payload: { readonly person_id: string; readonly trello_member_id?: string } }
  | { readonly command_id: string; readonly type: 'set_sla_policies'; readonly payload: { readonly policies: readonly SlaPolicyPayload[] } }
  /** U08 (FU-39): the whole list, or the whole page, as it should be; `expected_updated_at` as for a board. */
  | { readonly command_id: string; readonly type: 'save_prelogin_contacts'; readonly payload: { readonly contacts: readonly ContentEntry<'prelogin_contacts'>[]; readonly expected_updated_at?: number } }
  | { readonly command_id: string; readonly type: 'save_team_page'; readonly payload: TeamPage & { readonly expected_updated_at?: number } };

/** M01 (D-TP-15/33): one cell of the SLA table, always whole — nothing is filled in for the Admin here. */
export interface SlaPolicyPayload extends SlaTargetDocument {
  readonly topic: TopicCode;
  readonly priority: Priority;
  readonly enabled: boolean;
  /** M02: `updated_at` of the policy as it was read; absent = it was not set. Changed since then = refused. */
  readonly expected_updated_at?: number;
}

/** The cells saved at once: at most the whole table. */
const TOPIC_CODES = Object.keys(TOPICS) as TopicCode[];
const MAX_SLA_POLICIES = TOPIC_CODES.length * PRIORITIES.length;

/** When what is being replaced was last changed, as the Admin's page read it. */
const asRead = (object: JsonObject, path: string): { readonly expected_updated_at?: number } => (Object.hasOwn(object, 'expected_updated_at') ? { expected_updated_at: positiveIntegerField(object, path, 'expected_updated_at') } : {});

function slaPoliciesField(object: JsonObject, path: string): readonly SlaPolicyPayload[] {
  const field = join(path, 'policies');
  const value = requiredField(object, path, 'policies');
  if (!Array.isArray(value)) throw new ContractRejected('FIELD_TYPE', field, `${field} must be a list`);
  if (value.length > MAX_SLA_POLICIES) throw new ContractRejected('FIELD_INVALID', field, `${field} has too many policies`);
  return value.map((item, index) => {
    const at = `${field}[${index}]`;
    const policy = strictObject(item, at, ['topic', 'priority', 'milestone_type', 'amount', 'amount_unit', 'unit', 'enabled', 'expected_updated_at']);
    return {
      topic: enumField(policy, at, 'topic', TOPIC_CODES),
      priority: enumField(policy, at, 'priority', PRIORITIES),
      milestone_type: enumField(policy, at, 'milestone_type', SLA_MILESTONES),
      amount: positiveIntegerField(policy, at, 'amount'),
      amount_unit: enumField(policy, at, 'amount_unit', SLA_AMOUNT_UNITS),
      unit: enumField(policy, at, 'unit', SLA_CLOCK_UNITS),
      enabled: booleanField(policy, at, 'enabled'),
      ...asRead(policy, at),
    };
  });
}

/** Bounds of the registry commands (42 master labels; the people list is small). */
const MAX_LABEL_MAP_ENTRIES = 100;
const MAX_BOARD_OWNERS = 100;

function labelIdsField(object: JsonObject, path: string, key: string): Readonly<Record<string, string>> {
  const value = requiredField(object, path, key);
  if (!isPlainObject(value)) throw new ContractRejected('FIELD_TYPE', join(path, key), `${join(path, key)} must be an object of label code → Trello label ID`);
  const entries = Object.entries(value);
  if (entries.length > MAX_LABEL_MAP_ENTRIES) throw new ContractRejected('FIELD_INVALID', join(path, key), `${join(path, key)} has too many labels`);
  const map: Record<string, string> = {};
  for (const [code, id] of entries) {
    if (typeof id !== 'string') throw new ContractRejected('FIELD_TYPE', join(join(path, key), code), `${join(join(path, key), code)} must be text`);
    map[code] = id;
  }
  return map;
}

function personIdsField(object: JsonObject, path: string, key: string): readonly string[] {
  const value = requiredField(object, path, key);
  if (!Array.isArray(value)) throw new ContractRejected('FIELD_TYPE', join(path, key), `${join(path, key)} must be a list of people`);
  if (value.length > MAX_BOARD_OWNERS) throw new ContractRejected('FIELD_INVALID', join(path, key), `${join(path, key)} has too many people`);
  return value.map((_, index) => personIdField({ item: value[index] }, join(path, key), 'item'));
}

export const COMMAND_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function qrIdField(object: JsonObject, path: string, key: string): string {
  const value = stringField(object, path, key);
  if (!isQrId(value)) throw new ContractRejected('FIELD_INVALID', join(path, key), `${join(path, key)} is not a QR code ID`);
  return value;
}

function dateField(object: JsonObject, path: string, key: string): string {
  const value = stringField(object, path, key);
  if (!isIsoDate(value)) throw new ContractRejected('FIELD_INVALID', join(path, key), `${join(path, key)} must be a ค.ศ. YYYY-MM-DD date`);
  return value;
}

function weekdaysField(object: JsonObject, path: string, key: string): readonly number[] {
  const value = requiredField(object, path, key);
  if (!Array.isArray(value)) throw new ContractRejected('FIELD_TYPE', join(path, key), `${join(path, key)} must be a list of ISO weekdays`);
  const valid = value.length > 0 && value.every((day) => Number.isInteger(day) && day >= 1 && day <= 7) && new Set(value).size === value.length;
  if (!valid) throw new ContractRejected('FIELD_INVALID', join(path, key), `${join(path, key)} must list distinct ISO weekdays 1–7, at least one`);
  return value as number[];
}

function payloadOf(type: AdminCommandType, value: unknown): AdminCommand['payload'] {
  const path = 'payload';
  switch (type) {
    case 'seed_places':
      strictObject(value, path, []);
      return {};
    case 'add_location': {
      const payload = strictObject(value, path, ['label']);
      return { label: stringField(payload, path, 'label') };
    }
    case 'rename_location': {
      const payload = strictObject(value, path, ['location_id', 'label']);
      return { location_id: idField(payload, path, 'location_id'), label: stringField(payload, path, 'label') };
    }
    case 'add_area': {
      const payload = strictObject(value, path, ['location_id', 'label']);
      return { location_id: idField(payload, path, 'location_id'), label: stringField(payload, path, 'label') };
    }
    case 'rename_area': {
      const payload = strictObject(value, path, ['area_id', 'label']);
      return { area_id: idField(payload, path, 'area_id'), label: stringField(payload, path, 'label') };
    }
    case 'set_area_active': {
      const payload = strictObject(value, path, ['area_id', 'active']);
      return { area_id: idField(payload, path, 'area_id'), active: booleanField(payload, path, 'active') };
    }
    case 'set_location_active': {
      const payload = strictObject(value, path, ['location_id', 'active']);
      return { location_id: idField(payload, path, 'location_id'), active: booleanField(payload, path, 'active') };
    }
    case 'create_qr': {
      const payload = strictObject(value, path, ['area_id']);
      return { area_id: idField(payload, path, 'area_id') };
    }
    case 'move_qr': {
      const payload = strictObject(value, path, ['qr_id', 'area_id']);
      return { qr_id: qrIdField(payload, path, 'qr_id'), area_id: idField(payload, path, 'area_id') };
    }
    case 'set_qr_active': {
      const payload = strictObject(value, path, ['qr_id', 'active']);
      return { qr_id: qrIdField(payload, path, 'qr_id'), active: booleanField(payload, path, 'active') };
    }
    case 'set_open_weekdays': {
      const payload = strictObject(value, path, ['open_weekdays']);
      return { open_weekdays: weekdaysField(payload, path, 'open_weekdays') };
    }
    case 'put_holiday': {
      const payload = strictObject(value, path, ['date', 'name', 'replaces']);
      const date = dateField(payload, path, 'date');
      const name = stringField(payload, path, 'name');
      return Object.hasOwn(payload, 'replaces') ? { date, name, replaces: dateField(payload, path, 'replaces') } : { date, name };
    }
    case 'remove_holiday': {
      const payload = strictObject(value, path, ['date']);
      return { date: dateField(payload, path, 'date') };
    }
    case 'set_person_role': {
      const payload = strictObject(value, path, ['person_id', 'role', 'release_open_requests']);
      const parsed = { person_id: personIdField(payload, path, 'person_id'), role: enumField(payload, path, 'role', ROLES) };
      return Object.hasOwn(payload, 'release_open_requests') ? { ...parsed, release_open_requests: releaseCount(payload, path) } : parsed;
    }
    case 'set_person_active': {
      const payload = strictObject(value, path, ['person_id', 'active', 'release_open_requests']);
      const parsed = { person_id: personIdField(payload, path, 'person_id'), active: booleanField(payload, path, 'active') };
      return Object.hasOwn(payload, 'release_open_requests') ? { ...parsed, release_open_requests: releaseCount(payload, path) } : parsed;
    }
    case 'add_person': {
      const payload = strictObject(value, path, ['email', 'name', 'team']);
      const email = personIdFromCsvEmail(stringField(payload, path, 'email'), join(path, 'email'));
      const name = stringField(payload, path, 'name');
      return Object.hasOwn(payload, 'team') ? { email, name, team: stringField(payload, path, 'team') } : { email, name };
    }
    case 'update_person': {
      const payload = strictObject(value, path, ['person_id', 'name', 'team']);
      const personId = personIdField(payload, path, 'person_id');
      const name = stringField(payload, path, 'name');
      return Object.hasOwn(payload, 'team') ? { person_id: personId, name, team: stringField(payload, path, 'team') } : { person_id: personId, name };
    }
    case 'register_board':
    case 'rename_board': {
      const payload = strictObject(value, path, ['board_id', 'name']);
      return { board_id: stringField(payload, path, 'board_id'), name: stringField(payload, path, 'name') };
    }
    case 'set_board_label_map': {
      const payload = strictObject(value, path, ['board_id', 'label_ids', 'expected_updated_at']);
      return { board_id: stringField(payload, path, 'board_id'), label_ids: labelIdsField(payload, path, 'label_ids'), ...asRead(payload, path) };
    }
    case 'set_board_active': {
      const payload = strictObject(value, path, ['board_id', 'active']);
      return { board_id: stringField(payload, path, 'board_id'), active: booleanField(payload, path, 'active') };
    }
    case 'set_board_owners': {
      const payload = strictObject(value, path, ['board_id', 'owner_person_ids', 'expected_updated_at']);
      return { board_id: stringField(payload, path, 'board_id'), owner_person_ids: personIdsField(payload, path, 'owner_person_ids'), ...asRead(payload, path) };
    }
    case 'set_board_inbox': {
      const payload = strictObject(value, path, ['board_id', 'list_id']);
      const boardId = stringField(payload, path, 'board_id');
      return Object.hasOwn(payload, 'list_id') ? { board_id: boardId, list_id: stringField(payload, path, 'list_id') } : { board_id: boardId };
    }
    case 'set_person_trello_member': {
      const payload = strictObject(value, path, ['person_id', 'trello_member_id']);
      const personId = personIdField(payload, path, 'person_id');
      return Object.hasOwn(payload, 'trello_member_id') ? { person_id: personId, trello_member_id: stringField(payload, path, 'trello_member_id') } : { person_id: personId };
    }
    case 'set_sla_policies':
      return { policies: slaPoliciesField(strictObject(value, path, ['policies']), path) };
    case 'save_prelogin_contacts': {
      const payload = strictObject(value, path, ['contacts', 'expected_updated_at']);
      return { contacts: contentListField(payload, path, 'prelogin_contacts', 'contacts'), ...asRead(payload, path) };
    }
    case 'save_team_page': {
      const payload = strictObject(value, path, [...TEAM_LISTS, 'expected_updated_at']);
      return {
        duties: contentListField(payload, path, 'duties'),
        contacts: contentListField(payload, path, 'contacts'),
        links: contentListField(payload, path, 'links'),
        faq: contentListField(payload, path, 'faq'),
        ...asRead(payload, path),
      };
    }
    case 'set_reminder_time': {
      const payload = strictObject(value, path, ['working_morning_time']);
      const time = stringField(payload, path, 'working_morning_time');
      if (!isLocalTimeOfDay(time)) throw new ContractRejected('FIELD_INVALID', join(path, 'working_morning_time'), 'working_morning_time must be HH:MM');
      return { working_morning_time: time };
    }
  }
}

export function parseAdminCommand(body: unknown): AdminCommand {
  if (!isPlainObject(body)) throw new ContractRejected('BODY_INVALID', '', 'the body must be a JSON object');
  const envelope = strictObject(body, '', ['command_id', 'type', 'payload']);
  const commandId = envelope.command_id;
  if (typeof commandId !== 'string' || !COMMAND_ID_PATTERN.test(commandId)) {
    throw new ContractRejected('COMMAND_ID_INVALID', 'command_id', 'command_id must be a lowercase UUID');
  }
  const type = envelope.type;
  if (typeof type !== 'string' || !(ADMIN_COMMAND_TYPES as readonly string[]).includes(type)) {
    throw new ContractRejected('COMMAND_TYPE_UNKNOWN', 'type', 'unknown Admin command type');
  }
  const payload = payloadOf(type as AdminCommandType, requiredField(envelope, '', 'payload'));
  return { command_id: commandId, type, payload } as AdminCommand;
}

/** D-A10-2 / D-A12-2: the open-request count the Admin confirmed. */
function releaseCount(payload: Readonly<Record<string, unknown>>, path: string): number {
  const count = payload.release_open_requests;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
    throw new ContractRejected('FIELD_INVALID', join(path, 'release_open_requests'), 'release_open_requests must be a whole number ≥ 0');
  }
  return count;
}

/** TP03 (D-TP-18): the Admin's area and QR commands belong to the repair intake; places stay. */
const REPAIR_INTAKE_ADMIN_COMMANDS: ReadonlySet<AdminCommandType> = new Set(['add_area', 'rename_area', 'set_area_active', 'create_qr', 'move_qr', 'set_qr_active']);

export function adminCommandNeedsRepairIntake(command: AdminCommand): boolean {
  return REPAIR_INTAKE_ADMIN_COMMANDS.has(command.type);
}
