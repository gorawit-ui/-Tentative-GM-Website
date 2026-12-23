// U03 (UI-08, D-TP-48), Job Card Round 2 (D-TP-49, reference/gm-job-card-round2) — one job on the GM board.
// The same parts are a card or a row: board.css places them by the width the card really has. Its pastel
// is its category and nothing else; status, warnings and confidential are always words too. The whole card
// opens the job through its title link.
import { Fragment, memo } from 'react';
import { Link } from 'react-router';
import { TOPICS } from '@gm/domain';
import { formatThaiDateTime, formatThaiUpdated, type CalendarSnapshot, type Instant } from '@gm/time';
import { CategoryName, ConfidentialBadge, PriorityBadge, SlaBadge, StatusBadge, categoryCode, type SlaDisplay } from '../components/Badges';
import { Icon } from '../components/Icon';
import { requestPath } from '../routes';
import { CardMenu, type CardAction } from './CardMenu';
import { cardSignals, ownerNames, type GmCard } from './gm-card';

export interface JobCardProps {
  readonly card: GmCard;
  readonly placeName: string | undefined;
  readonly now: Instant;
  readonly calendar: CalendarSnapshot | undefined;
  /** In the person and place views, where the group does not say it. */
  readonly showStatus?: boolean;
  /** M01: how its SLA stands now (`cardSla`); none or `unset` = no badge. */
  readonly sla?: SlaDisplay | undefined;
  /** The commands of its menu (U04); none = no menu. */
  readonly actions?: readonly CardAction[] | undefined;
  readonly onAction?: ((key: string, card: GmCard) => void) | undefined;
  readonly saving?: boolean;
  /** U06 / FU-50: someone outside the GM team wrote on it since this GM last opened it. */
  readonly unread?: boolean;
  /** Short facts a page adds (M03: age, SLA time). */
  readonly facts?: readonly string[] | undefined;
}

/** The place only when the title does not already say it. */
export function placeOnCard(card: GmCard, placeName: string | undefined): string | undefined {
  return placeName === undefined || card.title.toLowerCase().includes(placeName.toLowerCase()) ? undefined : placeName;
}

/** The first letter of a name for its circle: without “คุณ”, and not a vowel written before its consonant. */
export function ownerInitial(name: string): string | undefined {
  return name
    .replace(/^คุณ\s*(?=\p{L})(?![ะาำ])/u, '')
    .match(/(?![เแโใไ])\p{L}/u)?.[0]
    .toUpperCase();
}

/** “ก → ข”: the main owner, and who it was handed to (U10). */
export function Owners({ card }: { readonly card: GmCard }) {
  const [owner = 'ยังไม่มอบหมาย', handler] = ownerNames(card);
  if (handler === undefined) return owner;
  return (
    <>
      {owner} <span aria-hidden="true">→</span>
      <span className="gm-sr-only">ผู้รับงานต่อ</span> {handler}
    </>
  );
}

export const JobCard = memo(function JobCard({ card, placeName, now, calendar, showStatus = false, sla, actions = [], onAction, saving = false, unread = false, facts = [] }: JobCardProps) {
  const signals = cardSignals(card, now, calendar, unread);
  const topic = [card.topic === undefined ? undefined : TOPICS[card.topic]?.trelloName, card.repairType].filter((part) => part !== undefined).join(' · ');
  const place = placeOnCard(card, placeName);
  const slaShown = sla !== undefined && sla !== 'unset';
  const [owner] = ownerNames(card);
  // A card with one of the optional parts is packed tighter, so that a phone still shows three of them.
  const tight = showStatus || slaShown || actions.length > 0 || saving;
  return (
    <article className={tight ? 'gm-job gm-job--tight' : 'gm-job'} data-testid="job-card" data-request={card.requestId} data-category={categoryCode(card.category)} aria-busy={saving || undefined}>
      <div className="gm-job-head">
        <h3 className="gm-job-title">
          <Link to={requestPath(card.requestId)} aria-disabled={saving || undefined} onClick={saving ? (event) => event.preventDefault() : undefined}>
            <span>{card.title}</span>
          </Link>
        </h3>
        <div className="gm-job-tools">
          <div className="gm-job-rail">
            <p className="gm-job-priority">
              <PriorityBadge priority={card.priority} />
            </p>
            <p className="gm-job-id">
              <span>{card.number}</span>
              {card.isConfidential && <ConfidentialBadge />}
            </p>
          </div>
          {actions.length > 0 && <CardMenu number={card.number} actions={actions} busy={saving} onAction={(key) => onAction?.(key, card)} />}
        </div>
      </div>
      {signals.length > 0 && (
        <ul className="gm-job-signals">
          {signals.map((signal) => (
            <li key={signal.kind} data-signal={signal.kind}>
              <Icon name={signal.icon} />
              <span>
                {signal.text.replaceAll(' น.', '\u00a0น.').split(' · ').map((phrase, index, phrases) => (
                  <Fragment key={index}>
                    {index > 0 && ' '}
                    <span>{index < phrases.length - 1 ? `${phrase} ·` : phrase}</span>
                  </Fragment>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="gm-job-about">
        <CategoryName category={card.category} />
        {topic !== '' && <span>{topic}</span>}
        {place !== undefined && (
          <span className="gm-job-place">
            <Icon name="location" />
            {place}
          </span>
        )}
        {showStatus && <StatusBadge status={card.status} />}
        {slaShown && <SlaBadge state={sla} named />}
        {facts.map((fact) => (
          <span key={fact}>{fact}</span>
        ))}
        {saving && (
          <span className="gm-job-saving" role="status">
            <Icon name="loader-circle" />
            กำลังบันทึก…
          </span>
        )}
      </div>
      <div className="gm-job-foot">
        <p className={owner === undefined ? 'gm-job-person gm-job-nobody' : 'gm-job-person'}>
          <span className="gm-job-avatar" aria-hidden="true">
            {(owner === undefined ? undefined : ownerInitial(owner)) ?? <Icon name="user" />}
          </span>
          <span>
            <Owners card={card} />
          </span>
        </p>
        <p className="gm-job-time">
          <time dateTime={new Date(card.lastUpdatedAt).toISOString()}>
            <span aria-hidden="true">อัปเดต {formatThaiUpdated(card.lastUpdatedAt, now)}</span>
            <span className="gm-sr-only">อัปเดตล่าสุด {formatThaiDateTime(card.lastUpdatedAt)}</span>
          </time>
        </p>
      </div>
    </article>
  );
});
