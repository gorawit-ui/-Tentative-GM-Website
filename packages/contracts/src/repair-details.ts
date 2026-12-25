// M05 (D-TP-51/58) — the details of a repair job as they are sent and stored: `repair_details` in
// `gm_request_details/{id}`, GM only by the Rules. The board gets the kind and whether there are any details,
// never the technician.
import { repairTypeLabel, type RepairDetails, type RepairField } from '@gm/domain';

export interface RepairDetailsDocument {
  readonly repair_type?: string;
  readonly repair_type_text?: string;
  readonly symptom?: string;
  readonly spot?: string;
  /** M06: of the register; never together with a typed name or phone. */
  readonly technician_id?: string;
  readonly technician_name?: string;
  readonly technician_phone?: string;
}

/** The stored name of each field; also the fields of the `set_repair_details` command. */
export const REPAIR_DETAIL_KEYS = {
  type: 'repair_type',
  typeText: 'repair_type_text',
  symptom: 'symptom',
  spot: 'spot',
  technicianId: 'technician_id',
  technicianName: 'technician_name',
  technicianPhone: 'technician_phone',
} as const satisfies Readonly<Record<RepairField, keyof RepairDetailsDocument>>;
const PAIRS = Object.entries(REPAIR_DETAIL_KEYS) as readonly (readonly [RepairField, keyof RepairDetailsDocument])[];

export function repairDetailsOf(stored: RepairDetailsDocument | undefined): RepairDetails {
  return Object.fromEntries(PAIRS.flatMap(([field, key]) => (typeof stored?.[key] === 'string' ? [[field, stored[key]]] : [])));
}

/** Nothing stored when there is nothing to say. */
export function repairDetailsDocument(details: RepairDetails): RepairDetailsDocument | undefined {
  const stored = Object.fromEntries(PAIRS.flatMap(([field, key]) => (details[field] === undefined ? [] : [[key, details[field]]])));
  return Object.keys(stored).length === 0 ? undefined : stored;
}

/** What the GM board shows of it. */
export interface GmRepairSummary {
  readonly has_repair_details: true;
  /** “แอร์”, or what the GM typed for “อื่นๆ”. */
  readonly repair_type_label?: string;
}

export function gmRepairSummary(stored: RepairDetailsDocument | undefined): GmRepairSummary | undefined {
  if (stored === undefined) return undefined;
  const label = repairTypeLabel(repairDetailsOf(stored));
  return { has_repair_details: true, ...(label === undefined ? {} : { repair_type_label: label }) };
}
