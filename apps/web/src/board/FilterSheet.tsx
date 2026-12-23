// U03 (design v3 “ตัวกรองงาน”) — the filter sheet: full screen on a phone, from the right on a desktop.
// Choices are a draft: “แสดงผล” applies them, closing leaves the board as it was. Trello board and SLA
// join when they have data (Y-tasks, M01).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { activeFilterCount, BOARD_NONE, BOARD_STATUS_ORDER, GM_CATEGORY_KEYS, PRIORITIES, TOPICS, ownerIds, priorityLabel, type BoardFilter, type BoardFilterField, type GmCategory, type TopicCode } from '@gm/domain';
import { categoryName } from '../components/Badges';
import { Icon } from '../components/Icon';
import { STATUS_LABELS } from '../labels';
import type { Place } from './firestore-source';
import { ownerNames, type GmCard } from './gm-card';

export interface FilterPerson {
  readonly id: string;
  readonly label: string;
}

/** Whoever has one of these jobs, by name. */
export function peopleOn(cards: readonly GmCard[]): readonly FilterPerson[] {
  const known = new Map<string, string>();
  for (const card of cards) {
    const names = ownerNames(card);
    ownerIds(card).forEach((id, index) => known.set(id, names[index] ?? 'ไม่ทราบชื่อ'));
  }
  return [...known].map(([id, label]): FilterPerson => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label, 'th'));
}

export const FILTER_LABELS: Readonly<Record<BoardFilterField, string>> = {
  category: 'หมวดงาน',
  topic: 'หัวข้อ',
  priority: 'Priority',
  locationId: 'สถานที่',
  assigneeId: 'ผู้รับผิดชอบ (PIC)',
  status: 'สถานะ',
  confidential: 'งานลับ',
};
const EVERYTHING: Readonly<Record<BoardFilterField, string>> = {
  category: 'ทุกหมวด',
  topic: 'ทุกหัวข้อ',
  priority: 'ทุก Priority',
  locationId: 'ทุกสถานที่',
  assigneeId: 'ทุกคน',
  status: 'ทุกสถานะ',
  confidential: 'ทั้งงานลับและไม่ลับ',
};

const TOPIC_CODES = Object.keys(TOPICS) as TopicCode[];
type Option = readonly [value: string, label: string];

/** The choices of each field; a chosen person or place that is not on the list any more keeps its place. */
export function filterOptions(filter: BoardFilter, places: readonly Place[], people: readonly FilterPerson[]): Readonly<Record<BoardFilterField, readonly Option[]>> {
  const topics = TOPIC_CODES.filter((code) => filter.category === undefined || TOPICS[code].category === filter.category);
  const gone = (field: 'locationId' | 'assigneeId', known: readonly Option[], label: string): readonly Option[] => {
    const value = filter[field];
    return value === undefined || known.some(([id]) => id === value) ? known : [...known, [value, label]];
  };
  return {
    category: GM_CATEGORY_KEYS.map((key: GmCategory) => [key, categoryName(key)]),
    topic: topics.map((code) => [code, TOPICS[code].trelloName]),
    priority: PRIORITIES.map((priority) => [priority, priorityLabel(priority)]),
    locationId: gone('locationId', [...places.map((place): Option => [place.id, place.label]), [BOARD_NONE, 'ส่วนกลาง (ไม่ระบุสถานที่)']], 'สถานที่ที่เลือกไว้'),
    assigneeId: gone('assigneeId', people.map((person) => [person.id, person.label]), 'คนที่เลือกไว้'),
    status: BOARD_STATUS_ORDER.map((status) => [status, STATUS_LABELS[status]]),
    confidential: [
      ['only', 'เฉพาะงานลับ'],
      ['none', 'เฉพาะงานไม่ลับ'],
    ],
  };
}

export const FILTER_FIELDS: readonly BoardFilterField[] = ['category', 'topic', 'priority', 'locationId', 'assigneeId', 'status', 'confidential'];

/** The filter with one field changed; a topic of another category goes with the category it belonged to. */
export function withChoice(filter: BoardFilter, field: BoardFilterField, value: string | undefined): BoardFilter {
  const { [field]: _old, ...rest } = filter;
  const next = (value === undefined ? rest : { ...rest, [field]: value }) as BoardFilter;
  if (field !== 'category' || next.topic === undefined || next.category === undefined || TOPICS[next.topic].category === next.category) return next;
  const { topic: _topic, ...withoutTopic } = next;
  return withoutTopic;
}

function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <label className="gm-filter-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function FilterSheet({
  open,
  filter,
  places,
  people,
  fields = FILTER_FIELDS,
  category,
  onApply,
  onClose,
}: {
  readonly open: boolean;
  readonly filter: BoardFilter;
  readonly places: readonly Place[];
  readonly people: readonly FilterPerson[];
  /** The fields to offer. */
  readonly fields?: readonly BoardFilterField[];
  /** The page's own category (M03), when that is not a choice. */
  readonly category?: GmCategory | undefined;
  readonly onApply: (filter: BoardFilter) => void;
  readonly onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(filter);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return;
    if (open && !dialog.open) {
      setDraft(filter);
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open, filter]);
  const options = filterOptions(category === undefined ? draft : { ...draft, category }, places, people);
  return (
    <dialog ref={ref} className="gm-sheet gm-filter-sheet" aria-labelledby="gm-filter-title" onClose={onClose}>
      <form
        className="gm-filter-form"
        onSubmit={(event) => {
          event.preventDefault();
          onApply(draft);
        }}
      >
        <div className="gm-sheet-head">
          <h2 id="gm-filter-title">ตัวกรองงาน</h2>
          <button type="button" className="gm-btn gm-btn--secondary" aria-label="ปิดโดยไม่เปลี่ยนตัวกรอง" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div className="gm-filter-fields">
          {fields.map((field) => (
            <Field key={field} label={FILTER_LABELS[field]}>
              <select className="gm-input" value={draft[field] ?? ''} onChange={({ target: { value } }) => setDraft((now) => withChoice(now, field, value === '' ? undefined : value))}>
                <option value="">{EVERYTHING[field]}</option>
                {options[field].map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
        <div className="gm-filter-actions">
          <button type="button" className="gm-btn gm-btn--secondary" onClick={() => setDraft({ quick: draft.quick, text: draft.text })}>
            ล้างตัวกรอง
          </button>
          <button type="submit" className="gm-btn gm-btn--primary">
            แสดงผล
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** The chosen filters, each removable on its own. */
export function ActiveFilters({ filter, places, people, onChange }: { readonly filter: BoardFilter; readonly places: readonly Place[]; readonly people: readonly FilterPerson[]; readonly onChange: (filter: BoardFilter) => void }) {
  if (activeFilterCount(filter) === 0) return null;
  const options = filterOptions(filter, places, people);
  const active = FILTER_FIELDS.filter((field): field is BoardFilterField => filter[field] !== undefined);
  return (
    <div className="gm-active-filters" role="group" aria-label="ตัวกรองที่ใช้อยู่">
      {active.map((field) => {
        const name = options[field].find(([value]) => value === filter[field])?.[1] ?? '';
        return (
          <button key={field} type="button" className="gm-chip gm-chip--remove" aria-label={`เอาตัวกรอง ${FILTER_LABELS[field]}: ${name} ออก`} onClick={() => onChange(withChoice(filter, field, undefined))}>
            <span>{name}</span>
            <Icon name="close" />
          </button>
        );
      })}
      <button type="button" className="gm-chip gm-chip--clear" onClick={() => onChange({ quick: filter.quick, text: filter.text })}>
        ล้างทั้งหมด
      </button>
    </div>
  );
}
