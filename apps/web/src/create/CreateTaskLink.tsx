// U05 — the way to “สร้างงาน GM” from any page: the form opens over the page, which stays as it is.
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { AREA_LABELS } from '../labels';
import { GM_CREATE_PATH } from '../routes';

export function CreateTaskLink({ className, iconOnly = false, onPick, children }: { readonly className?: string; readonly iconOnly?: boolean; readonly onPick?: (() => void) | undefined; readonly children: ReactNode }) {
  const { pathname, search } = useLocation();
  const here = `${pathname}${search}`;
  return (
    // Already open: the link changes nothing.
    <Link to={GM_CREATE_PATH} {...(here === GM_CREATE_PATH ? {} : { state: { under: here } })} className={className} aria-label={iconOnly ? AREA_LABELS.gm_create : undefined} onClick={onPick}>
      {children}
    </Link>
  );
}
