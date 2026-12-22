// U03 (UI-08, D-TP-48) — one job on the GM board. The same parts are a card (mobile, columns) or a row
// (desktop list); the CSS places them. The whole card opens the job through its title link. Status, stale
// and confidential are always words, never colour alone.
import { memo } from 'react';
import { Link } from 'react-router';
import { TOPICS } from '@gm/domain';
import { formatThaiDateTime, type CalendarSnapshot, type Instant } from '@gm/time';
import { CategoryName, ConfidentialBadge, PriorityBadge, StatusName } from '../components/Badges';
import { Icon } from '../components/Icon';
import { requestPath } from '../routes';
import { cardSignals, type GmCard } from './gm-card';

/** The place under the title only when the title does not already say it. */
export function placeOnCard(card: GmCard, placeName: string | undefined): string | undefined {
  return placeName === undefined || card.title.toLowerCase().includes(placeName.toLowerCase()) ? undefined : placeName;
}

export const JobCard = memo(function JobCard({
  card,
  placeName,
  now,
  calendar,
  showStatus = false,
}: {
  readonly card: GmCard;
  readonly placeName: string | undefined;
  readonly now: Instant;
  readonly calendar: CalendarSnapshot | undefined;
  /** In the person and place views, where the group does not say it. */
  readonly showStatus?: boolean;
}) {
  const signals = cardSignals(card, now, calendar);
  const stale = signals.some((signal) => signal.kind === 'stale');
  const topic = card.topic === undefined ? undefined : TOPICS[card.topic]?.trelloName;
  const place = placeOnCard(card, placeName);
  return (
    <article className={stale ? 'gm-job gm-job--stale' : 'gm-job'} data-testid="job-card" data-request={card.requestId}>
      <p className="gm-job-id">
        <span>{card.number}</span>
        {card.isConfidential && <ConfidentialBadge />}
      </p>
      <h3 className="gm-job-title">
        <Link to={requestPath(card.requestId)}>
          <span>{card.title}</span>
        </Link>
      </h3>
      <p className="gm-job-about">
        <span className="gm-job-kind">
          <CategoryName category={card.category} />
          {topic !== undefined && <span className="gm-job-topic">{topic}</span>}
        </span>
        {place !== undefined && <span className="gm-job-place">{place}</span>}
      </p>
      <p className="gm-job-person">
        {card.assigneeId === undefined ? <span className="gm-job-nobody">ยังไม่มอบหมาย</span> : <span>{card.assigneeLabel ?? 'ไม่ทราบชื่อ'}</span>}
      </p>
      <p className="gm-job-priority">
        <PriorityBadge priority={card.priority} />
      </p>
      <p className="gm-job-time">
        <span className="gm-sr-only">อัปเดตล่าสุด </span>
        <time dateTime={new Date(card.lastUpdatedAt).toISOString()}>{formatThaiDateTime(card.lastUpdatedAt)}</time>
      </p>
      {(signals.length > 0 || showStatus) && (
        <ul className="gm-job-signals">
          {showStatus && (
            <li data-signal="status" data-tone={`status-${card.status.replaceAll('_', '-')}`}>
              <StatusName status={card.status} />
            </li>
          )}
          {signals.map((signal) => (
            <li key={signal.kind} data-signal={signal.kind}>
              <Icon name={signal.icon} />
              <span>{signal.text}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
});
