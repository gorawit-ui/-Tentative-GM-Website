// M04 (B09, D-TP-70, PRD §6.9) — the `digest` job: one per Bangkok day, started by the tick there is (no other
// Scheduler). It waits for the Admin's morning time (09:00 unless set), then leaves one outbox entry per GM who is in
// use now and sends them. A closed day has none. A worker that was away sends today's when it is back, and never one of
// a day that is over. Run again, it finds the entries there and sends only what has not been settled.
import type { LifecycleDirectories } from '@gm/api/commands';
import { gmPeople, transactionCompanyCalendar } from '@gm/api/directories';
import { DEFAULT_WORKING_MORNING_TIME } from '@gm/domain';
import { bangkokDateOf, isIsoDate, workingMorningOn, type CalendarSnapshot, type Instant } from '@gm/time';
import { digestEntry } from '../digest';
import { JobFailed, SCHEDULED_WORK_COLLECTION, type JobHandler } from '../scheduled-work';

export const digestJobId = (bangkokDate: string): string => `digest-${bangkokDate}`;

type Plan = { readonly kind: 'none' } | { readonly kind: 'wait'; readonly until: Instant } | { readonly kind: 'send'; readonly outboxIds: readonly string[] };

export function digestJob({ routingDirectory }: Pick<LifecycleDirectories, 'routingDirectory'>): JobHandler {
  return async (context) => {
    const { business_date: date } = context.job.data;
    if (!isIsoDate(date)) throw new JobFailed('JOB_INVALID', true);
    // A day late is another day's digest, which has its own job.
    if (bangkokDateOf(context.now) !== date) return { kind: 'superseded' };
    const run = await context.runChecked(async (transaction): Promise<Plan> => {
      let calendar: CalendarSnapshot;
      try {
        calendar = await transactionCompanyCalendar(transaction);
      } catch {
        throw new JobFailed('CALENDAR_NOT_CONFIGURED');
      }
      const time = (await routingDirectory.workingMorningTime?.(transaction)) ?? DEFAULT_WORKING_MORNING_TIME;
      const dueAt = workingMorningOn(date, calendar, time);
      if (dueAt === undefined) return { kind: 'none' };
      const path = `${SCHEDULED_WORK_COLLECTION}/${context.job.id}`;
      if (context.now < dueAt) {
        // Waiting is not a failed attempt.
        transaction.set(path, { ...(await transaction.get(path)), attempts: 0 });
        return { kind: 'wait', until: dueAt };
      }
      const entries = (await gmPeople(transaction)).filter(({ data }) => data.active === true).map(({ id }) => digestEntry(date, id, context.now));
      const missing = [];
      for (const entry of entries) if ((await transaction.get(`outbox/${entry.id}`)) === undefined) missing.push(entry);
      for (const { id, data } of missing) transaction.set(`outbox/${id}`, data);
      return { kind: 'send', outboxIds: entries.map(({ id }) => id) };
    });
    if (run.kind !== 'ran') return { kind: 'superseded' };
    if (run.value.kind === 'wait') return { kind: 'reschedule', at: run.value.until };
    // At once, not at the next tick: the digest goes out within a tick of its time (Part 6 §6.1).
    if (run.value.kind === 'send') for (const id of run.value.outboxIds) await context.dispatch(id);
    return { kind: 'done' };
  };
}
