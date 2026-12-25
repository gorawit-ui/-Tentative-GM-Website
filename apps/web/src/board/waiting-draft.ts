// U04 (F05 §9.1–9.2) — the “รอผู้อื่น” sheet as data: what was chosen, what is still missing, and the command
// it makes. Nothing is chosen at the start, and data of another kind is never sent along.
import type { WaitingOnPayload, WaitingOnDocument } from '@gm/contracts';
import type { PickerPerson } from './firestore-source';

export type WaitingKind = WaitingOnDocument['kind'];

export const WAITING_KINDS: readonly { readonly kind: WaitingKind; readonly label: string; readonly textLabel?: string }[] = [
  { kind: 'person', label: 'พนักงาน' },
  { kind: 'team', label: 'ทีมภายใน', textLabel: 'ชื่อทีม' },
  { kind: 'contractor', label: 'ผู้รับเหมา', textLabel: 'ชื่อผู้รับเหมา' },
  { kind: 'government', label: 'หน่วยงานรัฐ', textLabel: 'ชื่อหน่วยงาน' },
  { kind: 'other', label: 'อื่นๆ', textLabel: 'ชื่อฝ่ายที่รอ' },
];

export interface WaitingDraft {
  readonly kind?: WaitingKind;
  readonly chosen: readonly PickerPerson[];
  readonly text: string;
  readonly notify: boolean;
  readonly note: string;
}

export interface WaitingPreview {
  readonly recipients: readonly { readonly person_id: string; readonly display_name: string }[];
  readonly new_related_person_ids: readonly string[];
  readonly new_grant_person_ids: readonly string[];
  readonly needs_confidential_grant: boolean;
}

/** `notify`: somebody will be told. `offered`: there is somebody to ask it about. */
export type WaitingAnswer =
  | { readonly ok: false; readonly missing: 'kind' | 'person' | 'text' }
  | { readonly ok: true; readonly waitingOn: WaitingOnPayload; readonly offered: boolean; readonly notify: boolean };

export function waitingAnswer({ kind, chosen, text, notify }: WaitingDraft): WaitingAnswer {
  const name = text.trim();
  if (kind === undefined) return { ok: false, missing: 'kind' };
  if (kind === 'person') {
    const person = chosen[0];
    return person === undefined ? { ok: false, missing: 'person' } : { ok: true, waitingOn: { kind, person_id: person.id }, offered: true, notify };
  }
  if (name === '') return { ok: false, missing: 'text' };
  if (kind === 'team') {
    const offered = chosen.length > 0;
    return { ok: true, waitingOn: { kind, team_label: name, ...(offered ? { contact_ids: chosen.map((person) => person.id) } : {}) }, offered, notify: offered && notify };
  }
  return { ok: true, waitingOn: { kind, name }, offered: false, notify: false };
}

/** The grant is sent only when the sheet asked for it and it was given (C3). */
export function waitingPayload({ waitingOn, offered, notify }: Extract<WaitingAnswer, { readonly ok: true }>, note: string, granted: boolean): Readonly<Record<string, unknown>> {
  return {
    waiting_on: waitingOn,
    ...(offered ? { notify } : {}),
    ...(granted ? { confirm_confidential_grant: true } : {}),
    ...(note.trim() === '' ? {} : { note: note.trim() }),
  };
}
