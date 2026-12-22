// U01 (component spec 09) — “nothing here” and “cannot show this” said in words with one way on. The
// Hub picture is decoration (alt=""): it never carries the message, and an empty list, a failed load and
// no permission stay different states.
import type { ReactNode } from 'react';
import allDone from '../assets/scenes/all-done.webp';
import error from '../assets/scenes/error.webp';
import noAccess from '../assets/scenes/no-access.webp';
import noJobs from '../assets/scenes/no-jobs.webp';
import offline from '../assets/scenes/offline.webp';
import searchEmpty from '../assets/scenes/search-empty.webp';

const SCENES = { 'all-done': allDone, error, 'no-access': noAccess, 'no-jobs': noJobs, offline, 'search-empty': searchEmpty } as const;

export function PageState({
  scene,
  title,
  headingLevel = 2,
  children,
  action,
}: {
  readonly scene: keyof typeof SCENES;
  readonly title: string;
  /** 1 when the state is the whole page (it then takes focus after navigation like every page heading). */
  readonly headingLevel?: 1 | 2;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <section className="gm-state">
      <img className="gm-state-art" src={SCENES[scene]} alt="" width="512" height="512" />
      {headingLevel === 1 ? (
        <h1 className="gm-state-title" tabIndex={-1}>
          {title}
        </h1>
      ) : (
        <h2 className="gm-state-title">{title}</h2>
      )}
      {children !== undefined && <div className="gm-state-text">{children}</div>}
      {action !== undefined && <div className="gm-actions">{action}</div>}
    </section>
  );
}
