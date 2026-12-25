// TP03 (D-TP-18): the repair intake of phase A — the requester repair form with its QR landing, areas
// and duplicate check (A11–A14), the GM's repair for someone else and “คำขอของฉัน” — is switched off
// for the Trello pivot unless a deployment turns it on. The code and its tests stay until the team is
// sure; places and the calendar are still used. The web hides and refuses these pages, the API refuses
// their reads and commands.
import type { AdminSection, AppArea } from './navigation';

export interface FeatureFlags {
  /** Repair form, QR, areas, duplicate check, on-behalf repair, “คำขอของฉัน”. */
  readonly repairIntake: boolean;
}

/** Nothing set = off (D-TP-18). */
export const DEFAULT_FEATURES: FeatureFlags = { repairIntake: false };

export const REPAIR_INTAKE_AREAS: readonly AppArea[] = ['my_requests', 'repair', 'gm_on_behalf'];
export const REPAIR_INTAKE_ADMIN_SECTIONS: readonly AdminSection[] = ['qr'];

/**
 * One deployment setting: `on` or `off` (any case, surrounding spaces ignored); unset or empty = off.
 * Anything else is refused, so a typo never switches the intake on or off without anyone noticing.
 */
export function parseFeatureFlag(raw: string | undefined, name: string): boolean {
  const value = raw?.trim().toLowerCase() ?? '';
  if (value === '' || value === 'off') return false;
  if (value === 'on') return true;
  throw new Error(`${name} must be "on" or "off"`);
}

/**
 * Y02: whether changed jobs are written to Trello (`GM_TRELLO_SYNC`, off by default). Nothing can reach the real
 * Trello before Y05, so anywhere but on the emulators `on` stops the start instead of leaving jobs unwritten.
 */
export function parseTrelloSync(raw: string | undefined, onEmulators: boolean): boolean {
  const on = parseFeatureFlag(raw, 'GM_TRELLO_SYNC');
  if (on && !onEmulators) throw new Error('GM_TRELLO_SYNC=on needs the Trello adapter (Y05)');
  return on;
}

/**
 * Y03: where Trello calls when a card changes, and the secret it signs with. Both or neither; without them there is
 * no such address. Until Y05 only on the emulators, with made-up values.
 */
export function parseTrelloWebhook(raw: { readonly secret: string | undefined; readonly callbackUrl: string | undefined }, on: { readonly emulators: boolean; readonly trelloSync: boolean }): { readonly secret: string; readonly callbackUrl: string } | undefined {
  const [secret, callbackUrl] = [raw.secret?.trim() ?? '', raw.callbackUrl?.trim() ?? ''];
  if (secret === '' && callbackUrl === '') return undefined;
  if (secret === '' || callbackUrl === '') throw new Error('GM_TRELLO_WEBHOOK_SECRET and GM_TRELLO_WEBHOOK_URL go together');
  if (!on.emulators || !on.trelloSync) throw new Error('GM_TRELLO_WEBHOOK_URL needs GM_TRELLO_SYNC=on and the Trello adapter (Y05)');
  return { secret, callbackUrl };
}
