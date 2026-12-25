// M06 — how to reach a technician: on their card in the register and in the sheet of a job that has them.
import type { StoredTechnician } from '@gm/domain';
import { Icon } from '../components/Icon';
import { telHref } from '../components/phone';

export function TechnicianContact({ technician }: { readonly technician: StoredTechnician }) {
  const { phone, line, contactName, facebook, link, address, note } = technician;
  const href = telHref(phone);
  const facts: readonly (readonly [string, string | undefined])[] = [
    ['ผู้ติดต่อ', contactName],
    ['LINE', line],
    ['Facebook', facebook],
    ['ที่อยู่', address],
    ['หมายเหตุ', note],
  ];
  const known = facts.filter(([, value]) => value !== undefined);
  return (
    <>
      {(known.length > 0 || link !== undefined) && (
        <dl className="gm-tech-facts">
          {known.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          {link !== undefined && (
            <div>
              <dt>ลิงก์</dt>
              <dd>
                <a className="gm-text-link" href={link} target="_blank" rel="noopener noreferrer">
                  เปิดลิงก์
                </a>
              </dd>
            </div>
          )}
        </dl>
      )}
      {href === undefined ? (
        <p className="gm-mt-muted">ยังไม่มีเบอร์โทร</p>
      ) : (
        <a className="gm-btn gm-btn--secondary gm-tech-call" href={href}>
          <Icon name="phone" />
          โทร {phone}
        </a>
      )}
    </>
  );
}
