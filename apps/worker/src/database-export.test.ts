// FU-89 (D-TP-80) — where the daily copy goes: off unless a bucket is named, never from an emulator, and the bucket's
// own rule for old copies (infra/backup-bucket-lifecycle.json), which the administrator puts on it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BACKUP_DAYS_KEPT, backupPrefix } from '@gm/domain';
import { resolveBackupTarget } from './database-export';

const PROJECT = { GOOGLE_CLOUD_PROJECT: 'gm-example-dev' };

describe('GM_BACKUP_BUCKET', () => {
  it('unset = this worker makes no copies', () => {
    expect(resolveBackupTarget({})).toBeUndefined();
    expect(resolveBackupTarget(PROJECT)).toBeUndefined();
  });
  it('a bucket and the project of the database', () => {
    expect(resolveBackupTarget({ ...PROJECT, GM_BACKUP_BUCKET: 'gm-example-backup' })).toEqual({ projectId: 'gm-example-dev', bucket: 'gm-example-backup' });
  });
  it.each(['', 'gs://gm-example-backup', 'gm-example-backup/firestore', 'GM-Backup', 'a b'])('refuses %j: a name only', (bucket) => {
    expect(() => resolveBackupTarget({ ...PROJECT, GM_BACKUP_BUCKET: bucket })).toThrow('GM_BACKUP_BUCKET must be a bucket name');
  });
  it('stops the start without a project, or next to an emulator', () => {
    expect(() => resolveBackupTarget({ GM_BACKUP_BUCKET: 'gm-example-backup' })).toThrow('GOOGLE_CLOUD_PROJECT');
    expect(() => resolveBackupTarget({ ...PROJECT, GM_BACKUP_BUCKET: 'gm-example-backup', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })).toThrow('emulators');
  });
});

describe('infra/backup-bucket-lifecycle.json', () => {
  it('deletes copies of this system after the days kept, and nothing else in the bucket', () => {
    const { rule } = JSON.parse(readFileSync(new URL('../../../infra/backup-bucket-lifecycle.json', import.meta.url), 'utf8')) as { rule: unknown[] };
    expect(rule).toEqual([{ action: { type: 'Delete' }, condition: { age: BACKUP_DAYS_KEPT, matchesPrefix: ['firestore/'] } }]);
    expect(backupPrefix('2027-01-11', 1)).toMatch(/^firestore\//);
  });
});
