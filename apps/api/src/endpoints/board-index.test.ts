// U03 (FU-13) — the GM board's live queries need composite indexes where they filter on one field and
// sort on another; both are declared in the repository (the emulator does not check indexes).
import { readFileSync } from 'node:fs';
import { BOARD_SECTIONS, boardSectionQuery, viewerFinishedQuery, viewerLatestQuery, viewerMaintenanceQuery, viewerOpenQuery } from '@gm/contracts';
import { MAINTENANCE_CATEGORY } from '@gm/domain';
import { describe, expect, it } from 'vitest';

const { indexes } = JSON.parse(readFileSync(new URL('../../../../infra/firestore.indexes.json', import.meta.url), 'utf8')) as {
  readonly indexes: readonly unknown[];
};

describe('GM board indexes (U03)', () => {
  const needed = BOARD_SECTIONS.map((section) => boardSectionQuery(section, 0)).filter((query) => query.where !== undefined && query.where.field !== query.orderBy);

  it('two of the four queries need one', () => expect(needed.map((query) => query.where?.field)).toEqual(['status', 'awaiting_confirmation']));

  it.each(needed.map((query) => [query.where?.field, query] as const))('%s', (field, query) => {
    expect(indexes).toContainEqual({
      collectionGroup: query.collection,
      queryScope: 'COLLECTION',
      fields: [
        { fieldPath: field, order: 'ASCENDING' },
        { fieldPath: query.orderBy, order: 'DESCENDING' },
      ],
    });
  });
});

describe('maintenance page indexes (M03)', () => {
  const queries = [...BOARD_SECTIONS.map((section) => boardSectionQuery(section, 0, MAINTENANCE_CATEGORY)), viewerMaintenanceQuery()];

  it.each(queries.map((query) => [`${query.collection}: ${query.where?.field}`, query] as const))('%s', (_name, { collection, category, where, orderBy }) => {
    expect(category).toBe(MAINTENANCE_CATEGORY);
    expect(indexes).toContainEqual({
      collectionGroup: collection,
      queryScope: 'COLLECTION',
      fields: [
        { fieldPath: 'category', order: 'ASCENDING' },
        ...(where === undefined || where.field === orderBy ? [] : [{ fieldPath: where.field, order: 'ASCENDING' }]),
        { fieldPath: orderBy, order: 'DESCENDING' },
      ],
    });
  });
});

describe('viewer job list indexes (U07, FU-63)', () => {
  it('open jobs of every category: by status, newest first', () => {
    const { collection, category, where, orderBy } = viewerOpenQuery();
    expect([collection, category, where?.field, orderBy]).toEqual(['viewer_jobs', undefined, 'status', 'created_at']);
    expect(indexes).toContainEqual({
      collectionGroup: 'viewer_jobs',
      queryScope: 'COLLECTION',
      fields: [
        { fieldPath: 'status', order: 'ASCENDING' },
        { fieldPath: 'created_at', order: 'DESCENDING' },
      ],
    });
  });

  it.each([viewerFinishedQuery(), viewerLatestQuery()])('$orderBy: one field alone, which Firestore indexes itself', (query) => {
    expect(query.collection).toBe('viewer_jobs');
    expect([query.category, query.where]).toEqual([undefined, undefined]);
  });
});
