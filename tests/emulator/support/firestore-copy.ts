// FU-89 — a real copy of the emulator's database and its import, by the emulator's own export and import (the same
// semantics as Firestore's: documents of the copy are written over, documents made since stay). Emulator only.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const project = process.env.GCLOUD_PROJECT ?? '';
const host = process.env.FIRESTORE_EMULATOR_HOST ?? '';
const database = `projects/${project}/databases/(default)`;

async function ask(verb: 'export' | 'import', body: object): Promise<void> {
  if (!project.startsWith('demo-') || !/^(127\.0\.0\.1|localhost):/.test(host)) throw new Error('copies are made of the emulator only');
  const response = await fetch(`http://${host}/emulator/v1/projects/${project}:${verb}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ database, ...body }) });
  if (!response.ok) throw new Error(`${verb} failed: ${response.status} ${await response.text()}`);
}

export interface DatabaseCopy {
  putBack(): Promise<void>;
  remove(): Promise<void>;
}

export async function copyDatabase(): Promise<DatabaseCopy> {
  const directory = await mkdtemp(join(tmpdir(), 'gm-copy-'));
  await ask('export', { export_directory: directory, export_name: 'copy' });
  return {
    putBack: () => ask('import', { export_directory: join(directory, 'copy', 'copy.overall_export_metadata') }),
    remove: () => rm(directory, { recursive: true, force: true }),
  };
}
