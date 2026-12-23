// M06 (Q-TP-17) — the register of technicians as it is stored (`technicians/{id}`, GM read only, written by the
// API alone) and the three commands that change it (`POST /api/gm/technicians`): the same envelope as the
// other commands, one lowercase UUID per action as the idempotency key.
import type { StoredTechnician, TechnicianDetails, TechnicianTextField } from '@gm/domain';
import { COMMAND_ID_PATTERN } from './admin-commands';
import { ContractRejected, booleanField, idField, isPlainObject, join, optionalString, positiveIntegerField, requiredField, strictObject, stringField, type JsonObject } from './strict';

export const TECHNICIANS_COLLECTION = 'technicians';

/** The stored name of each text field; also the fields of `save_technician`. */
export const TECHNICIAN_KEYS = {
  name: 'name',
  phone: 'phone',
  line: 'line',
  contactName: 'contact_name',
  facebook: 'facebook',
  link: 'link',
  address: 'address',
  note: 'note',
} as const satisfies Readonly<Record<TechnicianTextField, string>>;
const PAIRS = Object.entries(TECHNICIAN_KEYS) as readonly (readonly [TechnicianTextField, string])[];

export interface TechnicianFieldsDocument {
  readonly name: string;
  readonly types: readonly string[];
  readonly phone?: string;
  readonly line?: string;
  readonly contact_name?: string;
  readonly facebook?: string;
  readonly link?: string;
  readonly address?: string;
  readonly note?: string;
}

export interface TechnicianDocument extends TechnicianFieldsDocument {
  readonly active: boolean;
  readonly revision: number;
  readonly created_at: number;
  readonly created_by_id: string;
  readonly updated_at: number;
  readonly updated_by_id: string;
}

export function technicianFields(details: TechnicianDetails): TechnicianFieldsDocument {
  return { types: [...details.types], ...Object.fromEntries(PAIRS.flatMap(([field, key]) => (details[field] === undefined ? [] : [[key, details[field]]]))) } as unknown as TechnicianFieldsDocument;
}

export function technicianDetailsOf(source: Readonly<Record<string, unknown>> | TechnicianFieldsDocument): TechnicianDetails {
  const stored = source as Readonly<Record<string, unknown>>;
  const types = Array.isArray(stored.types) ? stored.types.filter((type): type is string => typeof type === 'string') : [];
  return { name: '', types, ...Object.fromEntries(PAIRS.flatMap(([field, key]) => (typeof stored[key] === 'string' ? [[field, stored[key]]] : []))) };
}

export const technicianOf = (id: string, stored: Readonly<Record<string, unknown>>): StoredTechnician => ({
  ...technicianDetailsOf(stored),
  id,
  active: stored.active === true,
  revision: typeof stored.revision === 'number' ? stored.revision : 0,
});

export const TECHNICIAN_COMMAND_TYPES = ['save_technician', 'set_technician_active', 'delete_technician'] as const;
type TechnicianCommandType = (typeof TECHNICIAN_COMMAND_TYPES)[number];

interface Target {
  readonly technician_id: string;
  /** The revision that was read; changed since then = refused. */
  readonly expected_revision: number;
}
/** All the fields as they should be: one left out = none. Without a target it is a new technician. */
export type SaveTechnicianPayload = TechnicianFieldsDocument & (Target | { readonly technician_id?: undefined; readonly expected_revision?: undefined });

export type TechnicianCommand =
  | { readonly command_id: string; readonly type: 'save_technician'; readonly payload: SaveTechnicianPayload }
  | { readonly command_id: string; readonly type: 'set_technician_active'; readonly payload: Target & { readonly active: boolean } }
  | { readonly command_id: string; readonly type: 'delete_technician'; readonly payload: Target };

const MAX_TYPES = 50;

const target = (payload: JsonObject, path: string): Target => ({ technician_id: idField(payload, path, 'technician_id'), expected_revision: positiveIntegerField(payload, path, 'expected_revision') });

function typesField(payload: JsonObject, path: string): readonly string[] {
  const at = join(path, 'types');
  const value = requiredField(payload, path, 'types');
  if (!Array.isArray(value) || value.some((type) => typeof type !== 'string')) throw new ContractRejected('FIELD_TYPE', at, `${at} must be a list of kinds of repair`);
  if (value.length > MAX_TYPES) throw new ContractRejected('FIELD_INVALID', at, `${at} has too many kinds`);
  return value as string[];
}

function payloadOf(type: TechnicianCommandType, value: unknown): TechnicianCommand['payload'] {
  const path = 'payload';
  switch (type) {
    case 'save_technician': {
      const payload = strictObject(value, path, ['technician_id', 'expected_revision', 'types', ...PAIRS.map(([, key]) => key)]);
      const texts = PAIRS.flatMap(([field, key]) => {
        const text = field === 'name' ? stringField(payload, path, key) : optionalString(payload, path, key);
        return text === undefined ? [] : [[key, text] as const];
      });
      const existing = Object.hasOwn(payload, 'technician_id') || Object.hasOwn(payload, 'expected_revision');
      return { ...(existing ? target(payload, path) : {}), types: typesField(payload, path), ...Object.fromEntries(texts) } as unknown as SaveTechnicianPayload;
    }
    case 'set_technician_active': {
      const payload = strictObject(value, path, ['technician_id', 'expected_revision', 'active']);
      return { ...target(payload, path), active: booleanField(payload, path, 'active') };
    }
    case 'delete_technician':
      return target(strictObject(value, path, ['technician_id', 'expected_revision']), path);
  }
}

export function parseTechnicianCommand(body: unknown): TechnicianCommand {
  if (!isPlainObject(body)) throw new ContractRejected('BODY_INVALID', '', 'the body must be a JSON object');
  const envelope = strictObject(body, '', ['command_id', 'type', 'payload']);
  if (typeof envelope.command_id !== 'string' || !COMMAND_ID_PATTERN.test(envelope.command_id)) throw new ContractRejected('COMMAND_ID_INVALID', 'command_id', 'command_id must be a lowercase UUID');
  const type = TECHNICIAN_COMMAND_TYPES.find((known) => known === envelope.type);
  if (type === undefined) throw new ContractRejected('COMMAND_TYPE_UNKNOWN', 'type', 'unknown technician command type');
  return { command_id: envelope.command_id, type, payload: payloadOf(type, requiredField(envelope, '', 'payload')) } as TechnicianCommand;
}
