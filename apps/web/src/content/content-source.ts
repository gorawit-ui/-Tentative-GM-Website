// U08 — the two pages the GM Admin writes, read straight from Firestore, once per visit: nothing personal is in them and
// every signed-in account may read them (Rules). The login page takes its own part from the API (ContactBox).
import { Timestamp, doc, getDocFromServer } from 'firebase/firestore';
import { db } from '../firebase';

export interface ContentDocument {
  readonly fields: Readonly<Record<string, unknown>> | undefined;
  /** The version to save on (epoch ms). */
  readonly updatedAt: number | undefined;
}

export async function readContent(path: string): Promise<ContentDocument> {
  const fields = (await getDocFromServer(doc(db, path))).data();
  const at: unknown = fields?.updated_at;
  return { fields, updatedAt: at instanceof Timestamp ? at.toMillis() : undefined };
}
