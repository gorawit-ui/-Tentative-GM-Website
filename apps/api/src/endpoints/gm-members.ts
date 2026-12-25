// U04 (D-TP-50) — `GET /api/gm/members`: who a GM can give a request to: the active GMs (the role in
// people, D-A10-1) with their presence now, so the sheet can say who is on leave before the choice (A3); U08: the names of the home page.
// GM only. A name, never an e-mail in its place (D-S10-1); the command decides again when it is sent.
import { UNKNOWN_PERSON_DISPLAY_NAME, gmProfileOf, isPersonId, type PersonDisplay } from '@gm/contracts';
import { effectivePresence, isGm, type PresenceKind } from '@gm/domain';
import { fromStored } from '../firestore/admin-store';
import { MAX_GM_MEMBERS } from '../firestore/directories';
import { authenticate, guarded } from './authenticate';
import type { ApiDeps } from './deps';
import { ApiError } from './errors';

export interface GmMemberView extends PersonDisplay {
  readonly presence: PresenceKind;
  /** Only with `at_location`. */
  readonly location_id?: string;
  /** Only with `on_leave`, when an end date was given (Bangkok date, inclusive). */
  readonly leave_ends_on?: string;
}

export function readGmMembers(deps: ApiDeps, idToken: string | undefined): Promise<{ readonly items: readonly GmMemberView[] }> {
  return guarded(deps, 'gm.members', undefined, async () => {
    const { viewer } = await authenticate(deps, idToken);
    if (!isGm(viewer)) throw new ApiError(403, 'GM_ONLY');
    const people = await deps.db.collection('people').where('role', 'in', ['gm_staff', 'gm_admin']).limit(2 * MAX_GM_MEMBERS).get();
    const active = people.docs.filter((person) => person.get('active') === true && isPersonId(person.id));
    if (active.length === 0) return { items: [] };
    const profiles = await deps.db.getAll(...active.map((person) => deps.db.doc(`gm_profiles/${person.id}`)));
    const now = deps.now();
    const items = active.map((person, index): GmMemberView => {
      const name: unknown = person.get('name');
      const stored = profiles[index]?.data();
      const profile = gmProfileOf(person.id, stored === undefined ? undefined : fromStored(stored));
      const presence = profile === undefined ? undefined : effectivePresence(profile, now);
      return {
        person_id: person.id,
        display_name: typeof name === 'string' && name.trim() !== '' && !name.includes('@') ? name.trim() : UNKNOWN_PERSON_DISPLAY_NAME,
        presence: presence?.status.kind ?? 'unspecified',
        ...(presence?.status.kind === 'at_location' ? { location_id: presence.status.locationId } : {}),
        ...(presence?.leaveEndsOn === undefined ? {} : { leave_ends_on: presence.leaveEndsOn }),
      };
    });
    return { items: items.sort((a, b) => a.display_name.localeCompare(b.display_name, 'th') || (a.person_id < b.person_id ? -1 : 1)) };
  });
}
