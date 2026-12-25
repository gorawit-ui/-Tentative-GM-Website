// U08 (F07) — the GM team's profiles, live while the home page is open: one bounded listener, GM only by the Rules.
import { useCallback, useEffect, useState } from 'react';
import { Timestamp, collection, limit, onSnapshot, query } from 'firebase/firestore';
import { GM_PROFILES_COLLECTION, gmProfileOf } from '@gm/contracts';
import type { GmProfile } from '@gm/domain';
import { db } from '../firebase';

const MOST = 200;

export interface GmProfiles {
  readonly profiles: ReadonlyMap<string, GmProfile> | undefined;
  readonly failed: boolean;
  readonly retry: () => void;
}

export function useGmProfiles(): GmProfiles {
  const [profiles, setProfiles] = useState<ReadonlyMap<string, GmProfile>>();
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    setFailed(false);
    return onSnapshot(
      query(collection(db, GM_PROFILES_COLLECTION), limit(MOST)),
      ({ docs }) =>
        setProfiles(
          new Map(
            docs.flatMap((document) => {
              const data = document.data();
              const setAt: unknown = data.presence_updated_at;
              const profile = gmProfileOf(document.id, { ...data, presence_updated_at: setAt instanceof Timestamp ? setAt.toMillis() : undefined });
              return profile === undefined ? [] : [[document.id, profile] as const];
            }),
          ),
        ),
      () => setFailed(true),
    );
  }, [turn]);
  return { profiles, failed, retry: useCallback(() => setTurn((value) => value + 1), []) };
}
