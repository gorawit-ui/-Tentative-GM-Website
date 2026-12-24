// U08 (F07, C7, D-TP-69) — a GM's presence and “กำลังทำตอนนี้” as stored (`gm_profiles/{person_id}`, GM read only,
// written by the API alone), and the three commands with which a GM changes their own (`POST /api/gm/profile`). There is
// no person in a command: it is always the one who signed in.
import { PRESENCE_KINDS, type GmProfile, type PresenceKind, type PresenceStatus } from '@gm/domain';
import { COMMAND_ID_PATTERN } from './admin-commands';
import { ContractRejected, enumField, idField, isPlainObject, optional, optionalId, optionalString, requiredField, strictObject } from './strict';

export const GM_PROFILES_COLLECTION = 'gm_profiles';

export interface GmProfileFieldsDocument {
  readonly presence_status: { readonly kind: PresenceKind; readonly location_id?: string };
  /** When it was set; epoch ms here, a Timestamp in Firestore. */
  readonly presence_updated_at?: number;
  /** Only with `on_leave`: a Bangkok date, inclusive. */
  readonly leave_ends_on?: string;
  readonly focus_request_id?: string;
}

function presenceOf(stored: Readonly<Record<string, unknown>>): PresenceStatus {
  const status = stored.presence_status as { kind?: unknown; location_id?: unknown } | undefined;
  if (status?.kind === 'at_location' && typeof status.location_id === 'string') return { kind: 'at_location', locationId: status.location_id };
  if (status?.kind === 'off_site' || status?.kind === 'on_leave') return { kind: status.kind };
  return { kind: 'unspecified' };
}

/** The stored profile as the domain's (instants already in epoch ms). */
export function gmProfileOf(personId: string, stored: Readonly<Record<string, unknown>> | undefined): GmProfile | undefined {
  if (stored === undefined) return undefined;
  return {
    personId,
    presenceStatus: presenceOf(stored),
    ...(typeof stored.presence_updated_at === 'number' ? { presenceUpdatedAt: stored.presence_updated_at } : {}),
    ...(typeof stored.leave_ends_on === 'string' ? { leaveEndsOn: stored.leave_ends_on } : {}),
    ...(typeof stored.focus_request_id === 'string' ? { focusRequestId: stored.focus_request_id } : {}),
  };
}

/** The document with this profile's fields in place of its old ones; anything else on it stays. */
export function withGmProfile(stored: Readonly<Record<string, unknown>> | undefined, profile: GmProfile): GmProfileFieldsDocument {
  const { presence_status: _status, presence_updated_at: _at, leave_ends_on: _until, focus_request_id: _focus, ...rest } = stored ?? {};
  const { presenceStatus: status, presenceUpdatedAt, leaveEndsOn, focusRequestId } = profile;
  return {
    ...rest,
    presence_status: { kind: status.kind, ...(status.kind === 'at_location' ? { location_id: status.locationId } : {}) },
    ...optional('presence_updated_at', presenceUpdatedAt),
    ...optional('leave_ends_on', leaveEndsOn),
    ...optional('focus_request_id', focusRequestId),
  };
}

export const GM_PROFILE_COMMAND_TYPES = ['set_presence', 'set_focus', 'clear_focus'] as const;

export type GmProfileCommand =
  | { readonly command_id: string; readonly type: 'set_presence'; readonly payload: { readonly kind: PresenceKind; readonly location_id?: string; readonly leave_ends_on?: string } }
  | { readonly command_id: string; readonly type: 'set_focus'; readonly payload: { readonly request_id: string } }
  | { readonly command_id: string; readonly type: 'clear_focus'; readonly payload: Readonly<Record<string, never>> };

function payloadOf(type: GmProfileCommand['type'], value: unknown): GmProfileCommand['payload'] {
  const path = 'payload';
  switch (type) {
    case 'set_presence': {
      const payload = strictObject(value, path, ['kind', 'location_id', 'leave_ends_on']);
      return { kind: enumField(payload, path, 'kind', PRESENCE_KINDS), ...optional('location_id', optionalId(payload, path, 'location_id')), ...optional('leave_ends_on', optionalString(payload, path, 'leave_ends_on')) };
    }
    case 'set_focus':
      return { request_id: idField(strictObject(value, path, ['request_id']), path, 'request_id') };
    case 'clear_focus':
      strictObject(value, path, []);
      return {};
  }
}

export function parseGmProfileCommand(body: unknown): GmProfileCommand {
  if (!isPlainObject(body)) throw new ContractRejected('BODY_INVALID', '', 'the body must be a JSON object');
  const envelope = strictObject(body, '', ['command_id', 'type', 'payload']);
  if (typeof envelope.command_id !== 'string' || !COMMAND_ID_PATTERN.test(envelope.command_id)) throw new ContractRejected('COMMAND_ID_INVALID', 'command_id', 'command_id must be a lowercase UUID');
  const type = GM_PROFILE_COMMAND_TYPES.find((known) => known === envelope.type);
  if (type === undefined) throw new ContractRejected('COMMAND_TYPE_UNKNOWN', 'type', 'unknown GM profile command type');
  return { command_id: envelope.command_id, type, payload: payloadOf(type, requiredField(envelope, '', 'payload')) } as GmProfileCommand;
}
