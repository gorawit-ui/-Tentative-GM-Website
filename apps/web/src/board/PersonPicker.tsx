// U04 (Part 3 “PersonPicker”) — choosing people of the company by name, team or e-mail, for a GM. The list is
// what the GM may read (people_picker), kept in memory while the sheet is open and nowhere else.
import { useId, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import type { PickerPerson } from './firestore-source';

const SHOWN = 6;
const fold = (value: string) => value.normalize('NFC').toLocaleLowerCase('th').trim();

/** The people whose name, team or e-mail has every word typed. */
export function matchPeople(people: readonly PickerPerson[], typed: string, chosen: readonly PickerPerson[]): readonly PickerPerson[] {
  const words = fold(typed).split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return [];
  const taken = new Set(chosen.map((person) => person.id));
  return people.filter((person) => {
    const text = fold(`${person.name} ${person.teamLabel ?? ''} ${person.id}`);
    return !taken.has(person.id) && words.every((word) => text.includes(word));
  });
}

export function PersonPicker({
  label,
  people,
  complete,
  chosen,
  max,
  error,
  disabled,
  onChange,
}: {
  readonly label: string;
  /** Not there yet while loading. */
  readonly people: readonly PickerPerson[] | undefined;
  readonly complete: boolean;
  readonly chosen: readonly PickerPerson[];
  readonly max: number;
  readonly error: string | undefined;
  readonly disabled: boolean;
  readonly onChange: (chosen: readonly PickerPerson[]) => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const pick = (person: PickerPerson) => {
    onChange([...chosen, person]);
    setTyped('');
    // The button pressed goes away with the list: on to the next choice, or to the one made.
    requestAnimationFrame(() => (input.current ?? box.current?.querySelector<HTMLElement>('.gm-picked button'))?.focus());
  };
  const found = matchPeople(people ?? [], typed, chosen);
  const full = chosen.length >= max;
  const searching = typed.trim() !== '' && people !== undefined;
  return (
    <div ref={box} className="gm-field gm-picker" data-testid="person-picker">
      <label htmlFor={id}>{label}</label>
      {chosen.length > 0 && (
        <ul className="gm-picked">
          {chosen.map((person) => (
            <li key={person.id}>
              <button
                type="button"
                className="gm-chip gm-chip--remove"
                aria-label={`เอา ${person.name} ออก`}
                disabled={disabled}
                onClick={() => {
                  onChange(chosen.filter((other) => other.id !== person.id));
                  requestAnimationFrame(() => input.current?.focus());
                }}
              >
                <span>{person.name}</span>
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <>
          <input
            ref={input}
            id={id}
            type="search"
            className="gm-input"
            autoComplete="off"
            placeholder="พิมพ์ชื่อ ทีม หรืออีเมล"
            value={typed}
            disabled={disabled}
            aria-invalid={error !== undefined || undefined}
            aria-describedby={`${id}-error ${id}-found`}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              // Enter chooses the only match; it never sends the form from here.
              if (event.key !== 'Enter') return;
              event.preventDefault();
              const only = found.length === 1 ? found[0] : undefined;
              if (only !== undefined) pick(only);
            }}
          />
          <p id={`${id}-error`} className="gm-error">
            {error}
          </p>
          <p id={`${id}-found`} className="gm-action-hint" role="status">
            {people === undefined
              ? 'กำลังโหลดรายชื่อ'
              : searching
                ? found.length === 0
                  ? `ไม่พบคนที่ตรงกับคำค้น${complete ? '' : ' (รายชื่อโหลดมาได้บางส่วน)'}`
                  : found.length > SHOWN
                    ? `พบ ${found.length} คน แสดง ${SHOWN} คนแรก พิมพ์เพิ่มเพื่อให้แคบลง`
                    : `พบ ${found.length} คน`
                : ''}
          </p>
          {found.length > 0 && (
            <ul className="gm-choices">
              {found.slice(0, SHOWN).map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    className="gm-choice"
                    disabled={disabled}
                    onClick={() => pick(person)}
                  >
                    <strong>{person.name}</strong>
                    <span>{person.teamLabel === undefined ? person.id : `${person.teamLabel} · ${person.id}`}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
