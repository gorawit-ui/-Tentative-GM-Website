// M06 (Q-TP-17) — the register of technicians: read once when a page or sheet opens and again after a change,
// never a listener and kept nowhere; GM only by the Rules. Every change goes through the API.
import { collection, doc, getDocFromServer, getDocsFromServer, limit, query } from 'firebase/firestore';
import { TECHNICIANS_COLLECTION, technicianOf } from '@gm/contracts';
import { MAX_TECHNICIANS, type StoredTechnician } from '@gm/domain';
import { postTo } from '../api-client';
import type { PostCommand } from '../board/send-command';
import { db } from '../firebase';

export async function readTechnicians(): Promise<readonly StoredTechnician[]> {
  const { docs } = await getDocsFromServer(query(collection(db, TECHNICIANS_COLLECTION), limit(MAX_TECHNICIANS)));
  return docs.map((document) => technicianOf(document.id, document.data()));
}

/** U06: the one a job names; undefined = deleted since. */
export async function readTechnician(id: string): Promise<StoredTechnician | undefined> {
  const found = await getDocFromServer(doc(db, TECHNICIANS_COLLECTION, id));
  return found.exists() ? technicianOf(found.id, found.data()) : undefined;
}

export const postTechnician: PostCommand = (body) => postTo('/api/gm/technicians', body);
