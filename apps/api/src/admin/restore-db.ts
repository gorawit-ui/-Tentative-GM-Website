// FU-89 — whole collections read and written a page at a time, for the restore tools only (./restore, ./restore-trello).
import { createHash } from 'node:crypto';
import { FieldPath, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { canonicalJson } from '@gm/contracts';
import type { StoredData } from '../commands/transaction-port';
import { fromStored, toStored } from '../firestore/admin-store';

const PAGE = 200;

export const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
export const whole = (value: unknown): number => (Number.isSafeInteger(value) ? (value as number) : 0);
export const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);
export const hash = (data: StoredData) => createHash('sha256').update(canonicalJson(data)).digest('hex');

export interface Row {
  readonly id: string;
  readonly data: StoredData;
}

/** A whole collection, a page at a time. */
export async function* pagesOf(db: Firestore, path: string): AsyncGenerator<readonly Row[]> {
  let after: string | undefined;
  for (;;) {
    const ordered = db.collection(path).orderBy(FieldPath.documentId()).limit(PAGE);
    const { docs } = await (after === undefined ? ordered : ordered.startAfter(after)).get();
    if (docs.length > 0) yield docs.map((doc) => ({ id: doc.id, data: fromStored(doc.data()) }));
    if (docs.length < PAGE) return;
    after = docs.at(-1)!.id;
  }
}
export async function allOf(db: Firestore, path: string): Promise<Row[]> {
  const rows: Row[] = [];
  for await (const page of pagesOf(db, path)) rows.push(...page);
  return rows;
}
export async function readAt(db: Firestore, path: string): Promise<StoredData | undefined> {
  const snapshot = await db.doc(path).get();
  return snapshot.exists ? fromStored(snapshot.data() ?? {}) : undefined;
}
export async function existing(db: Firestore, paths: readonly string[]): Promise<Map<string, StoredData>> {
  const found = new Map<string, StoredData>();
  if (paths.length === 0) return found;
  for (const snapshot of await db.getAll(...paths.map((path) => db.doc(path)))) if (snapshot.exists) found.set(snapshot.ref.path, fromStored(snapshot.data() ?? {}));
  return found;
}
export interface Write {
  readonly ref: DocumentReference;
  /** Absent = deleted. */
  readonly data?: object;
}
export async function writeAll(db: Firestore, writes: readonly Write[]): Promise<void> {
  for (let start = 0; start < writes.length; start += PAGE) {
    const batch = db.batch();
    for (const { ref, data } of writes.slice(start, start + PAGE)) if (data === undefined) batch.delete(ref);
    else batch.set(ref, toStored(data));
    await batch.commit();
  }
}
