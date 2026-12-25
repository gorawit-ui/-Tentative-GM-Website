// U08 (UI-09, F09) — “ติดต่อทีม GM”: what the team looks after, how to reach it, links and questions, exactly as the GM
// Admin wrote them. A part nobody has written is not shown, and nothing is made up in its place.
import { Link } from 'react-router';
import { TEAM_PAGE_PATH, teamPageOf } from '@gm/contracts';
import { ReadFailed, useRead } from '../board/sheet-parts';
import { ContactList } from '../components/ContactBox';
import { PageState } from '../components/PageState';
import { CONTENT_PATH } from '../routes';
import { readContent } from './content-source';

const read = async () => teamPageOf((await readContent(TEAM_PAGE_PATH)).fields);

export function TeamPage({ admin }: { readonly admin: boolean }) {
  const { data, failed, retry } = useRead(read);
  const edit = admin && (
    <Link to={CONTENT_PATH} className="gm-btn gm-btn--secondary">
      แก้เนื้อหาหน้านี้
    </Link>
  );
  const empty = data !== undefined && Object.values(data).every((list) => list.length === 0);
  return (
    <>
      <div className="gm-page-head">
        <div>
          <h1 tabIndex={-1}>ติดต่อทีม GM</h1>
        </div>
        {!empty && edit}
      </div>
      {data === undefined && (failed ? <ReadFailed onRetry={retry}>โหลดข้อมูลติดต่อไม่สำเร็จ</ReadFailed> : <p role="status">กำลังโหลดข้อมูลติดต่อ</p>)}
      {empty && (
        <PageState scene="search-empty" title="ยังไม่มีข้อมูลติดต่อ" action={edit === false ? undefined : edit}>
          GM Admin ยังไม่ได้ใส่ช่องทางติดต่อและคำถามที่พบบ่อย
        </PageState>
      )}
      {data !== undefined && !empty && (
        <div className="gm-contact">
          {data.contacts.length > 0 && (
            <section aria-labelledby="team-contacts">
              <h2 id="team-contacts">ช่องทางติดต่อ</h2>
              <ContactList className="gm-contact-cards" contacts={data.contacts.map(({ contact_name: name, ...contact }) => ({ ...contact, ...(name === undefined ? {} : { name }) }))} />
            </section>
          )}
          {data.duties.length > 0 && (
            <section aria-labelledby="team-duties">
              <h2 id="team-duties">ทีม GM ดูแลเรื่องอะไร</h2>
              <ul className="gm-contact-cards">
                {data.duties.map((duty, index) => (
                  <li key={index}>
                    <h3>{duty.title}</h3>
                    {duty.detail !== undefined && <p className="gm-lines">{duty.detail}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data.faq.length > 0 && (
            <section aria-labelledby="team-faq">
              <h2 id="team-faq">คำถามที่พบบ่อย</h2>
              <div className="gm-faq">
                {data.faq.map((item, index) => (
                  <details key={index}>
                    <summary>{item.question}</summary>
                    <p className="gm-lines">{item.answer}</p>
                  </details>
                ))}
              </div>
            </section>
          )}
          {data.links.length > 0 && (
            <section aria-labelledby="team-links">
              <h2 id="team-links">
                ลิงก์ที่ใช้บ่อย
              </h2>
              <ContactList className="gm-contact-cards" contacts={data.links} />
            </section>
          )}
        </div>
      )}
    </>
  );
}
