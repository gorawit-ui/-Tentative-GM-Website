// Trello Pivot (D-TP-5/6/7/10–13/24/35, Trello-Pivot-2026-12 §2): the shared label set of the three
// GM boards and what one card's labels mean in OSS. Pure. Labels arrive here as master codes — the
// per-board `(board_id, trello_label_id) → code` registry resolves IDs first (matching is by label
// ID, never by name or colour). Master category codes differ from the stored OSS category keys and
// site codes from `location_id`, so both are mapped here once.
import type { GmCategory } from './request-creation';

export const PRIORITIES = ['very_urgent', 'urgent', 'important', 'normal', 'not_urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];
/** No priority label on the card = P4 (D-TP-7). */
export const DEFAULT_PRIORITY: Priority = 'normal';

const PRIORITY_LABELS: Readonly<Record<Priority, string>> = {
  very_urgent: 'P1 · Today',
  urgent: 'P2 · 3 days',
  important: 'P3 · 5 days',
  normal: '7 days',
  not_urgent: 'P5 · No rush',
};

/** D-TP-24: the English time-frame name shown in OSS (P4 has no Trello label but still reads “7 days”). */
export function priorityLabel(priority: Priority): string {
  return PRIORITY_LABELS[priority];
}

export type TopicPhase = 'now' | 'when_ready';
export interface TopicDefinition {
  readonly category: GmCategory;
  readonly trelloName: string;
  readonly phase: TopicPhase;
}

export const TOPICS = {
  gov_fda: { category: 'government_compliance', trelloName: '#อย.', phase: 'now' },
  gov_import: { category: 'government_compliance', trelloName: '#นำเข้า & ศุลกากร', phase: 'now' },
  gov_excise: { category: 'government_compliance', trelloName: '#สรรพสามิต', phase: 'now' },
  gov_standard: { category: 'government_compliance', trelloName: '#มอก. & สคบ.', phase: 'now' },
  gov_tax_license: { category: 'government_compliance', trelloName: '#ภาษี & ใบอนุญาต', phase: 'now' },
  gov_safety: { category: 'government_compliance', trelloName: '#ความปลอดภัย & สุขอนามัย', phase: 'now' },
  gov_brand_legal: { category: 'government_compliance', trelloName: '#แบรนด์ & กฎหมาย', phase: 'now' },
  gov_grant: { category: 'government_compliance', trelloName: '#ทุน & BOI', phase: 'now' },
  asset_maintenance: { category: 'assets_facilities', trelloName: '#ซ่อมบำรุง', phase: 'now' },
  asset_it: { category: 'assets_facilities', trelloName: '#IT & อุปกรณ์', phase: 'now' },
  asset_cleaning: { category: 'assets_facilities', trelloName: '#แม่บ้าน & ความสะอาด', phase: 'now' },
  asset_lease: { category: 'assets_facilities', trelloName: '#สถานที่ & สัญญาเช่า', phase: 'now' },
  admin_hr: { category: 'documents_admin', trelloName: '#HR & Payroll', phase: 'when_ready' },
  admin_company_docs: { category: 'documents_admin', trelloName: '#เอกสารบริษัท & Vendor', phase: 'when_ready' },
  admin_coordination: { category: 'documents_admin', trelloName: '#ประสานงาน & Logistics', phase: 'when_ready' },
  purch_supplies: { category: 'purchasing_bills', trelloName: '#จัดซื้อ & วัสดุ', phase: 'when_ready' },
  purch_accounting: { category: 'purchasing_bills', trelloName: '#ตั้งจ่าย & บัญชี', phase: 'when_ready' },
  purch_contract_insurance: { category: 'purchasing_bills', trelloName: '#สัญญา & ประกัน', phase: 'when_ready' },
  proj_digital_sop: { category: 'improvement_projects', trelloName: '#Digital, AI & SOP', phase: 'when_ready' },
  proj_process: { category: 'improvement_projects', trelloName: '#ระบบงาน & Process', phase: 'when_ready' },
  proj_kaizen: { category: 'improvement_projects', trelloName: '#Kaizen', phase: 'when_ready' },
  dmg_damage: { category: 'damage', trelloName: '#Damage', phase: 'when_ready' },
  dmg_scrap: { category: 'damage', trelloName: '#Scrap & ขาย', phase: 'when_ready' },
} as const satisfies Record<string, TopicDefinition>;
export type TopicCode = keyof typeof TOPICS;

export type TrelloColor = 'blue' | 'sky' | 'green' | 'purple' | 'lime' | 'pink' | 'black' | 'red' | 'orange' | 'yellow';
export type LabelGroup = 'category' | 'topic' | 'priority' | 'location' | 'visibility' | 'team' | 'status';

interface LabelBase {
  readonly code: string;
  readonly trelloName: string;
  /** Absent = no colour on Trello. */
  readonly trelloColor?: TrelloColor;
}
export type LabelDefinition =
  | (LabelBase & { readonly group: 'category'; readonly category: GmCategory })
  | (LabelBase & { readonly group: 'topic'; readonly code: TopicCode })
  | (LabelBase & { readonly group: 'priority'; readonly code: Exclude<Priority, 'normal'> })
  | (LabelBase & { readonly group: 'location'; readonly locationId: string })
  | (LabelBase & { readonly group: 'visibility'; readonly code: 'confidential' })
  | (LabelBase & { readonly group: 'team'; readonly code: 'team_hr'; readonly team: string })
  | (LabelBase & { readonly group: 'status'; readonly code: 'on_hold' });

const CATEGORY_LABELS = [
  { code: 'asset_building', category: 'assets_facilities', trelloName: 'ทรัพย์สิน & อาคาร', trelloColor: 'blue' },
  { code: 'admin_docs', category: 'documents_admin', trelloName: 'เอกสาร & ธุรการ', trelloColor: 'sky' },
  { code: 'purchasing_bills', category: 'purchasing_bills', trelloName: 'จัดซื้อ & บิล', trelloColor: 'green' },
  { code: 'gov_compliance', category: 'government_compliance', trelloName: 'ภาครัฐ & Compliance', trelloColor: 'purple' },
  { code: 'project_system', category: 'improvement_projects', trelloName: 'Project & ระบบ', trelloColor: 'lime' },
  { code: 'employee_activity', category: 'employee_activities', trelloName: 'กิจกรรมพนักงาน', trelloColor: 'pink' },
  { code: 'damage_scrap', category: 'damage', trelloName: 'Damage & Scrap', trelloColor: 'black' },
] as const satisfies readonly (LabelBase & { readonly category: GmCategory; readonly trelloColor: TrelloColor })[];
export type CategoryLabelCode = (typeof CATEGORY_LABELS)[number]['code'];

const LOCATION_LABELS = [
  { code: 'wh300', trelloName: '@WH300', locationId: 'loc-wh300' },
  { code: 'fac16', trelloName: '@FAC16', locationId: 'loc-fac16' },
  { code: 'fac17', trelloName: '@FAC17', locationId: 'loc-fac17' },
  { code: 'office195', trelloName: '@195', locationId: 'loc-office195' },
  { code: 'exp', trelloName: '@EXP', locationId: 'loc-cafe222' },
] as const;
export type LocationLabelCode = (typeof LOCATION_LABELS)[number]['code'];

/** The 42 labels each board must carry (label master draft 18 Dec 2569 + D-TP-24 names). */
export const LABEL_MASTER: readonly LabelDefinition[] = [
  ...CATEGORY_LABELS.map((label) => ({ group: 'category' as const, ...label })),
  ...(Object.entries(TOPICS) as [TopicCode, TopicDefinition][]).map(([code, topic]) => ({ group: 'topic' as const, code, trelloName: topic.trelloName })),
  { group: 'priority', code: 'very_urgent', trelloName: 'P1 · Today', trelloColor: 'red' },
  { group: 'priority', code: 'urgent', trelloName: 'P2 · 3 days', trelloColor: 'orange' },
  { group: 'priority', code: 'important', trelloName: 'P3 · 5 days', trelloColor: 'yellow' },
  { group: 'priority', code: 'not_urgent', trelloName: 'P5 · No rush' },
  ...LOCATION_LABELS.map((label) => ({ group: 'location' as const, ...label })),
  { group: 'visibility', code: 'confidential', trelloName: 'ลับ' },
  { group: 'team', code: 'team_hr', trelloName: 'HR', team: 'HR' },
  { group: 'status', code: 'on_hold', trelloName: 'Hold' },
];

export type CardLabelCode = (typeof LABEL_MASTER)[number]['code'];

export type CardLabelProblem =
  | 'NO_CATEGORY'
  | 'MULTIPLE_CATEGORIES'
  | 'MULTIPLE_TOPICS'
  | 'TOPIC_PARENT_MISMATCH'
  | 'MULTIPLE_PRIORITIES'
  | 'MULTIPLE_LOCATIONS';

export type CardClassification =
  | {
      readonly ok: true;
      readonly category: GmCategory;
      /** D-TP-51: the card had a topic and no category: this label is to be put on it. */
      readonly fillCategoryLabel?: CategoryLabelCode;
      readonly topic?: TopicCode;
      readonly priority: Priority;
      /** Absent = central (ส่วนกลาง). */
      readonly locationId?: string;
      readonly isConfidential: boolean;
      readonly teamLabels: readonly string[];
      readonly onHold: boolean;
    }
  /** NO_CATEGORY alone = the card is not synced (D-TP-5); anything else = “ยังไม่ระบุประเภท”. */
  | { readonly ok: false; readonly reasons: readonly CardLabelProblem[] };

const BY_CODE = new Map<string, LabelDefinition>(LABEL_MASTER.map((label) => [label.code, label]));

/**
 * What the labels of one card mean. Unknown codes are ignored; a repeated label counts once. A card with a
 * topic but no category belongs to the topic's category (D-TP-51).
 */
export function classifyCardLabels(codes: readonly string[]): CardClassification {
  const labels = [...new Set(codes)].map((code) => BY_CODE.get(code)).filter((label) => label !== undefined);
  const of = <G extends LabelGroup>(group: G) => labels.filter((label): label is Extract<LabelDefinition, { group: G }> => label.group === group);
  const categories = of('category');
  const topics = of('topic');
  const priorities = of('priority');
  const locations = of('location');
  if (categories.length === 0 && topics.length === 0) return { ok: false, reasons: ['NO_CATEGORY'] };
  const reasons: CardLabelProblem[] = [];
  if (categories.length === 0 && topics.length > 1) reasons.push('NO_CATEGORY');
  if (categories.length > 1) reasons.push('MULTIPLE_CATEGORIES');
  if (topics.length > 1) reasons.push('MULTIPLE_TOPICS');
  const [topic] = topics;
  const parent = topic === undefined ? undefined : CATEGORY_LABELS.find((label) => label.category === TOPICS[topic.code].category);
  const category = categories[0] ?? parent;
  if (categories.length === 1 && topics.length === 1 && category !== undefined && topic !== undefined && TOPICS[topic.code].category !== category.category) {
    reasons.push('TOPIC_PARENT_MISMATCH');
  }
  if (priorities.length > 1) reasons.push('MULTIPLE_PRIORITIES');
  if (locations.length > 1) reasons.push('MULTIPLE_LOCATIONS');
  if (reasons.length > 0 || category === undefined) return { ok: false, reasons };
  const [priority] = priorities;
  const [location] = locations;
  return {
    ok: true,
    category: category.category,
    ...(categories.length === 0 && parent !== undefined ? { fillCategoryLabel: parent.code } : {}),
    ...(topic === undefined ? {} : { topic: topic.code }),
    priority: priority?.code ?? DEFAULT_PRIORITY,
    ...(location === undefined ? {} : { locationId: location.locationId }),
    isConfidential: of('visibility').length > 0,
    teamLabels: of('team').map((label) => label.team),
    onHold: of('status').length > 0,
  };
}

export interface JobLabels {
  readonly category: GmCategory;
  readonly topic?: TopicCode | undefined;
  readonly priority: Priority;
  readonly locationId?: string | undefined;
  readonly isConfidential: boolean;
  readonly teamLabels: readonly string[];
  readonly onHold: boolean;
}

/** The labels a card of this job carries, in master order. P4, and a place or team without a label, have none. */
export function cardLabelCodes(job: JobLabels): readonly string[] {
  const carried = (label: LabelDefinition): boolean => {
    switch (label.group) {
      case 'category':
        return label.category === job.category;
      case 'topic':
        return label.code === job.topic;
      case 'priority':
        return label.code === job.priority;
      case 'location':
        return label.locationId === job.locationId;
      case 'visibility':
        return job.isConfidential;
      case 'team':
        return job.teamLabels.includes(label.team);
      case 'status':
        return job.onHold;
    }
  };
  return LABEL_MASTER.filter(carried).map((label) => label.code);
}

/** D-TP-35: topics whose job titles a viewer may read; any other asset topic (or none) is counts only. */
const PUBLIC_TITLE_TOPICS: readonly TopicCode[] = ['asset_maintenance', 'asset_it', 'asset_cleaning'];
const PUBLIC_TITLE_CATEGORIES: readonly GmCategory[] = ['employee_activities'];
const EXCLUDED_TOPICS: readonly TopicCode[] = ['admin_hr'];

/** U07: the categories in which a viewer can meet a job's title; every other one is a number to them. */
export const VIEWER_TITLE_CATEGORIES: readonly GmCategory[] = ['assets_facilities', ...PUBLIC_TITLE_CATEGORIES];

export type PublicDisclosure = 'title' | 'count_only' | 'excluded';

/**
 * D-TP-35 / Q-TP-14: what the viewer projection may carry for one job — the title and public fields,
 * only an aggregate count, or nothing at all (confidential, HR & Payroll: not even in counts).
 * Deny by default: anything not listed is counts only.
 */
export function publicDisclosure(job: { readonly category: GmCategory; readonly topic?: TopicCode; readonly isConfidential: boolean }): PublicDisclosure {
  if (job.isConfidential) return 'excluded';
  if (job.topic !== undefined && EXCLUDED_TOPICS.includes(job.topic)) return 'excluded';
  if (PUBLIC_TITLE_CATEGORIES.includes(job.category)) return 'title';
  if (job.category === 'assets_facilities' && job.topic !== undefined && PUBLIC_TITLE_TOPICS.includes(job.topic)) return 'title';
  return 'count_only';
}
