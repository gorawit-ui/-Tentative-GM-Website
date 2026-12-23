// M06 (Q-TP-17, SC-7) — “ทะเบียนช่าง”: the technicians the GM team calls, found by kind of repair. Any GM adds,
// changes, switches off or deletes one; nobody else reads them. A job names one by ID only, so a new number is
// changed here once, and a deleted one leaves no name or phone behind in the jobs.
import { reject, requireGmActor } from './command-guards';
import { REPAIR_TYPES, isPhoneText } from './repair-details';
import type { Actor } from './request-creation';

export interface TechnicianDetails {
  /** The person or the shop; the only field that is required. */
  readonly name: string;
  /** Kinds of repair (REPAIR_TYPES keys), in that order, each once. */
  readonly types: readonly string[];
  readonly phone?: string | undefined;
  readonly line?: string | undefined;
  readonly contactName?: string | undefined;
  readonly facebook?: string | undefined;
  readonly link?: string | undefined;
  readonly address?: string | undefined;
  readonly note?: string | undefined;
}
export type TechnicianTextField = Exclude<keyof TechnicianDetails, 'types'>;

export const TECHNICIAN_FIELD_LIMITS = { name: 100, phone: 80, line: 60, contactName: 100, facebook: 200, link: 500, address: 300, note: 500 } as const satisfies Readonly<Record<TechnicianTextField, number>>;
const TEXT_FIELDS = Object.keys(TECHNICIAN_FIELD_LIMITS) as readonly TechnicianTextField[];

/** The page and the sheet read them all at once, and a list read is at most 200 (D-S10-4). */
export const MAX_TECHNICIANS = 200;

/** A link that is opened from the page: http(s) only. */
export function isWebLink(text: string): boolean {
  return /^https?:\/\/[^\s/?#@]+\.[^\s/?#@]+(?:[/?#]\S*)?$/iu.test(text);
}

/** Trimmed, empty ones left out; refused rather than cut. */
export function cleanTechnician(input: Partial<TechnicianDetails>): TechnicianDetails {
  const kept = Object.fromEntries(TEXT_FIELDS.map((field) => [field, input[field]?.trim()] as const).filter(([, value]) => value !== undefined && value !== '')) as Partial<Record<TechnicianTextField, string>>;
  const { name, ...rest } = kept;
  if (name === undefined) return reject('TECHNICIAN_NAME_REQUIRED', 'A technician has a name');
  const long = TEXT_FIELDS.find((field) => (kept[field]?.length ?? 0) > TECHNICIAN_FIELD_LIMITS[field]);
  if (long !== undefined) reject('TECHNICIAN_FIELD_TOO_LONG', `${long} is longer than ${TECHNICIAN_FIELD_LIMITS[long]} characters`);
  if (rest.phone !== undefined && !isPhoneText(rest.phone)) reject('PHONE_INVALID', 'This is not a phone number');
  if (rest.link !== undefined && !isWebLink(rest.link)) reject('LINK_INVALID', 'This is not a web address');
  const types = input.types ?? [];
  if (types.some((type) => !REPAIR_TYPES.some(({ key }) => key === type))) reject('REPAIR_TYPE_UNKNOWN', 'Not one of the kinds of repair');
  return { name, types: REPAIR_TYPES.map(({ key }) => key).filter((key) => types.includes(key)), ...rest };
}

export interface StoredTechnician extends TechnicianDetails {
  readonly id: string;
  readonly active: boolean;
  readonly revision: number;
}

/** The same name and the same number (however it is written) is the same technician. */
const identity = ({ name, phone }: Pick<TechnicianDetails, 'name' | 'phone'>) => `${name.toLowerCase().replaceAll(/\s+/gu, ' ')}|${(phone ?? '').replaceAll(/\D/gu, '')}`;

function requireStored(all: readonly StoredTechnician[], target: { readonly id: string; readonly revision: number }): StoredTechnician {
  const stored = all.find(({ id }) => id === target.id);
  if (stored === undefined) return reject('TECHNICIAN_NOT_FOUND', 'No such technician');
  if (stored.revision !== target.revision) reject('TECHNICIAN_CHANGED', 'The technician changed since it was read');
  return stored;
}

/** A new technician (no `target`) or all the fields of one as they should be. */
export function planSaveTechnician(
  all: readonly StoredTechnician[],
  command: { readonly actor: Actor; readonly target?: { readonly id: string; readonly revision: number } | undefined; readonly details: Partial<TechnicianDetails> },
): { readonly details: TechnicianDetails; readonly active: boolean; readonly revision: number } {
  requireGmActor(command.actor);
  const { target } = command;
  const stored = target === undefined ? undefined : requireStored(all, target);
  const details = cleanTechnician(command.details);
  if (stored === undefined && all.length >= MAX_TECHNICIANS) reject('TECHNICIANS_FULL', `The register holds ${MAX_TECHNICIANS}`);
  if (all.some((other) => other.id !== target?.id && identity(other) === identity(details))) reject('TECHNICIAN_EXISTS', 'This name and number are already in the register');
  return { details, active: stored?.active ?? true, revision: (stored?.revision ?? 0) + 1 };
}

/** Switched off: jobs keep them, no job is given them. */
export function planTechnicianActive(stored: StoredTechnician | undefined, command: { readonly actor: Actor; readonly revision: number; readonly active: boolean }): { readonly revision: number } {
  requireGmActor(command.actor);
  return { revision: requireStored(stored === undefined ? [] : [stored], { id: stored?.id ?? '', revision: command.revision }).revision + 1 };
}

export function planDeleteTechnician(stored: StoredTechnician | undefined, command: { readonly actor: Actor; readonly revision: number }): void {
  requireGmActor(command.actor);
  requireStored(stored === undefined ? [] : [stored], { id: stored?.id ?? '', revision: command.revision });
}

export interface TechnicianFilter {
  readonly text: string;
  /** A REPAIR_TYPES key; '' = every kind. */
  readonly type: string;
  readonly withInactive: boolean;
}

/** By name (Thai order). The text is looked for in every field and in the names of the kinds; a number in any spelling. */
export function findTechnicians<T extends StoredTechnician>(all: readonly T[], filter: TechnicianFilter): readonly T[] {
  const words = filter.text.toLowerCase().split(/\s+/u).filter((word) => word !== '');
  const typedNumber = /^[\d+()\-. ]+$/u.test(filter.text.trim()) ? filter.text.replaceAll(/\D/gu, '') : '';
  const matches = (technician: T): boolean => {
    if (typedNumber !== '' && (technician.phone ?? '').replaceAll(/\D/gu, '').includes(typedNumber)) return true;
    const kinds = REPAIR_TYPES.filter(({ key }) => technician.types.includes(key)).map(({ label }) => label);
    const text = [...TEXT_FIELDS.map((field) => technician[field] ?? ''), ...kinds].join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  };
  return all
    .filter((technician) => (filter.withInactive || technician.active) && (filter.type === '' || technician.types.includes(filter.type)) && matches(technician))
    .sort((a, b) => a.name.localeCompare(b.name, 'th') || (a.id < b.id ? -1 : 1));
}
