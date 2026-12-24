// M04 (D-TP-70) — the text of the morning digest: one message per GM, how many of each kind, every job with its own
// link, the way to the home page. A confidential job is its number and link only (C3). The same parts for Slack and e-mail.
import { describe, expect, it } from 'vitest';
import type { DigestGroup, DigestJob } from '@gm/domain';
import { emailContent } from './email';
import { composeNotice, renderNotice } from './messages';

const BASE = 'https://gm.example.test';
const DUE = Date.parse('2027-01-08T16:00:00+07:00');

const job = (number: string, over: Partial<DigestJob> = {}): DigestJob & { at: number } => ({
  requestId: `req-${number.slice(-4)}`,
  number,
  title: `งาน ${number.slice(-4)}`,
  isConfidential: false,
  status: 'in_progress',
  lastUpdatedAt: DUE,
  stale: false,
  at: DUE,
  ...over,
});
const digest = (groups: readonly DigestGroup[]) => ({ digest: { businessDate: '2027-01-11', groups } });
const THREE = digest([
  { key: 'over', jobs: [job('GM-0001'), job('GM-0002')] },
  { key: 'near', jobs: [job('GM-0003')] },
  { key: 'today', jobs: [job('GM-0005')] },
  { key: 'stale', jobs: [job('GM-0004')] },
]);

describe('the digest in Slack', () => {
  it('the date and the counts, the jobs of each kind with when, then the home page', () => {
    expect(renderNotice(THREE, BASE).text).toBe(
      [
        '*สรุปงาน 11 ม.ค. 2570* เกิน SLA 2 · ใกล้ครบ SLA 1 · ครบ SLA วันนี้ 1 · ไม่ขยับเกิน 3 วันทำการ 1',
        '',
        'เกิน SLA',
        `• <${BASE}/requests/req-0001|GM-0001> งาน 0001 · เกินตั้งแต่ 8 ม.ค. 2570 16:00 น.`,
        `• <${BASE}/requests/req-0002|GM-0002> งาน 0002 · เกินตั้งแต่ 8 ม.ค. 2570 16:00 น.`,
        '',
        'ใกล้ครบ SLA',
        `• <${BASE}/requests/req-0003|GM-0003> งาน 0003 · ครบ 8 ม.ค. 2570 16:00 น.`,
        '',
        'ครบ SLA วันนี้',
        `• <${BASE}/requests/req-0005|GM-0005> งาน 0005 · ครบ 8 ม.ค. 2570 16:00 น.`,
        '',
        'ไม่ขยับเกิน 3 วันทำการ',
        `• <${BASE}/requests/req-0004|GM-0004> งาน 0004 · อัปเดตล่าสุด 8 ม.ค. 2570 16:00 น.`,
        `<${BASE}/|เปิดหน้าแรก>`,
      ].join('\n'),
    );
  });

  it('only the kinds there are', () => {
    const { headline, text } = renderNotice(digest([{ key: 'near', jobs: [job('GM-0003')] }]), BASE);
    expect(headline).toBe('ใกล้ครบ SLA 1');
    expect(text).not.toMatch(/เกิน SLA|ไม่ขยับ/);
  });

  it('a confidential job: its number, its link and a neutral line; never the title or when', () => {
    const { text } = renderNotice(digest([{ key: 'over', jobs: [job('GM-0009', { isConfidential: true, title: 'เรื่องลับมาก' })] }]), BASE);
    expect(text).toContain(`• <${BASE}/requests/req-0009|GM-0009> ดูรายละเอียดในระบบ\n`);
    expect(text).not.toMatch(/ลับ|เกินตั้งแต่/);
  });

  it('ten of a kind at most, then how many more; the counts are of all of them', () => {
    const many = Array.from({ length: 13 }, (_, index) => job(`GM-${String(index + 1).padStart(4, '0')}`));
    const { headline, text } = renderNotice(digest([{ key: 'over', jobs: many }]), BASE);
    expect(headline).toBe('เกิน SLA 13');
    expect(text.match(/^• </gm)).toHaveLength(10);
    expect(text).toContain('และอีก 3 งาน');
    expect(text).not.toContain('GM-0011');
  });

  it('a title cannot become a link or a mention, and a long one is cut', () => {
    const { text } = renderNotice(digest([{ key: 'near', jobs: [job('GM-0003', { title: `<!channel> & ${'ก'.repeat(200)}` })] }]), BASE);
    expect(text).toContain('&lt;!channel&gt; &amp; ก');
    expect(text).toContain('… · ครบ');
  });
});

describe('the digest by e-mail', () => {
  it('the same words; each job’s address on its own line', () => {
    const { subject, body } = emailContent(composeNotice(digest([{ key: 'near', jobs: [job('GM-0003')] }]), BASE));
    expect(subject).toBe('[สรุปงาน 11 ม.ค. 2570] ใกล้ครบ SLA 1');
    expect(body.split('\n').slice(0, 6)).toEqual([
      'สรุปงาน 11 ม.ค. 2570 ใกล้ครบ SLA 1',
      '',
      'ใกล้ครบ SLA',
      '• GM-0003 งาน 0003 · ครบ 8 ม.ค. 2570 16:00 น.',
      `  ${BASE}/requests/req-0003`,
      '',
    ]);
    expect(body).toContain(`เปิดหน้าแรก: ${BASE}/\n`);
  });
});
