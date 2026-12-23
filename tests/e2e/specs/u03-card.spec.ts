// Job Card Round 2 (D-TP-49) — the card measured in a real browser: the six widths of the design, the parts
// Phase 1 keeps off (only in tests/e2e/card-lab), the keyboard, and three cards on a phone in the real board.
import { expect, test, type Page } from '@playwright/test';
import design from '../../../reference/gm-job-card-round2/fixtures.json' with { type: 'json' };
import tokens from '../../../reference/gm-job-card-round2/card-tokens.json' with { type: 'json' };
import { box, horizontalOverflow, keepLocal, signInToShell, smallTargets, watchErrors } from '../support/app';
import { DAY, card, cards, onlyMine, seedJob } from '../support/board';

const LAB = 'http://127.0.0.1:4174/';
const APP = 'http://127.0.0.1:5173';
// The design's six, then the two others the app has today: the person view on a laptop and the list at 1024px.
const WIDTHS = [358, 328, 250, 228, 200, 1100, 268, 908] as const;
const PARTS = ['', 'status', 'sla', 'actions', 'status&sla&actions', 'actions&saving'];
const NO_ALERT = ['GM-0427', 'GM-0431', 'GM-0405'];
const rgb = (hex: string) => `rgb(${[1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;

let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  await keepLocal(context);
  problems = watchErrors(page);
});
test.afterEach(() => expect(problems).toEqual([]));

const only = (...projects: readonly string[]) => test.skip(!projects.includes(test.info().project.name), 'the lab has its own width; one screen is enough');
async function lab(page: Page, query: string) {
  await page.goto(`${LAB}?${query}`);
  await expect(cards(page).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
const labCard = (page: Page, number: string) => page.locator(`[data-request="${number.toLowerCase()}"]`);

/** What is wrong with the layout of every card on the page, in words. */
const layoutProblems = (page: Page) =>
  cards(page).evaluateAll((all) =>
    all.flatMap((article) => {
      const name = article.querySelector('.gm-job-id > span')?.textContent ?? '?';
      const found: string[] = [];
      const edge = article.getBoundingClientRect();
      const range = document.createRange();
      const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const parent = node.parentElement!;
        if (parent.closest('.gm-sr-only, .gm-job-menu') !== null || (node.textContent ?? '').trim() === '') continue;
        const size = Number.parseFloat(getComputedStyle(parent).fontSize);
        if (size < 13) found.push(`${name}: "${node.textContent}" is ${size}px`);
        range.selectNodeContents(node);
        for (const line of range.getClientRects()) if (line.left < edge.left || line.right > edge.right + 0.5) found.push(`${name}: "${node.textContent}" leaves the card sideways`);
        // Nothing but the title may be cut.
        for (let up: HTMLElement | null = parent; up !== null && up !== article; up = up.parentElement)
          if (up.closest('.gm-job-title') === null && up.scrollWidth > up.clientWidth + 1 && getComputedStyle(up).display !== 'inline') found.push(`${name}: ${up.className || up.tagName} overflows`);
      }
      const number = article.querySelector('.gm-job-id > span')!.getBoundingClientRect();
      if (number.height > 21) found.push(`${name}: the number is broken over lines`);
      const badge = article.querySelector('.gm-job-priority > *')!.getBoundingClientRect();
      if (number.right > badge.left && number.left < badge.right && number.bottom > badge.top + 0.5 && number.top < badge.bottom - 0.5) found.push(`${name}: number under the priority`);
      const title = article.querySelector('.gm-job-title')!.getBoundingClientRect();
      if (title.height > 48.5) found.push(`${name}: title of ${title.height}px`);
      const more = article.querySelector('.gm-job-more')?.getBoundingClientRect();
      if (more !== undefined && (more.width < 44 || more.height < 44)) found.push(`${name}: button of ${more.width}×${more.height}`);
      return found;
    }),
  );

for (const width of WIDTHS) {
  test(`${width}px: every part fits, with and without the optional ones`, async ({ page }) => {
    only('desktop-1440x900');
    for (const jobs of ['design', 'long'])
      for (const parts of PARTS) {
        await lab(page, `width=${width}&jobs=${jobs}&${parts}`);
        const what = `${width}px ${jobs} [${parts}]`;
        expect(await layoutProblems(page), what).toEqual([]);
        expect(await smallTargets(page), what).toEqual([]);
        if (jobs === 'long') continue;
        const heights = await cards(page).evaluateAll((all) => all.map((element) => [element.querySelector('.gm-job-id > span')!.textContent, element.getBoundingClientRect().height] as const));
        expect(heights.map(([number]) => number)).toEqual(design.jobs.map((job) => job.id));
        if (width === 358) for (const [number, height] of heights) if (NO_ALERT.includes(number ?? '')) expect(height, `${what}: ${number}`).toBeLessThanOrEqual(120);
        if (width === 1100 && parts === '') for (const [number, height] of heights) if (number !== 'GM-0412') expect(height, `${what}: ${number}`).toBeLessThanOrEqual(72);
      }
  });
}

test('the approved pastel for each category; a draft is white until one is chosen and changes at once', async ({ page }) => {
  only('desktop-1440x900');
  await lab(page, 'draft');
  const draft = cards(page).first();
  await expect(draft).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(draft).toContainText('ยังไม่ระบุประเภท');
  for (const { label, surface, base, dot } of Object.values(tokens.category)) {
    await page.getByLabel('หมวดงาน').selectOption({ label });
    await expect(draft).toHaveCSS('background-color', rgb(surface));
    await expect(draft).toHaveCSS('box-shadow', new RegExp(`${rgb(base).replace(/[()]/g, '\\$&')} 0px 4px 0px 0px inset`));
    await expect(draft.locator('.gm-category-name')).toHaveText(label);
    await expect(draft.locator('.gm-badge-dot')).toHaveCSS('background-color', rgb(dot));
  }
  await page.getByLabel('หมวดงาน').selectOption('');
  await expect(draft).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});

test('every text keeps 4.5:1 on what is really behind it', async ({ page }) => {
  only('desktop-1440x900');
  for (const jobs of ['design', 'long']) {
    await lab(page, `jobs=${jobs}&status&sla&actions`);
    const low = await cards(page).evaluateAll((all) => {
      const parse = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
      const light = ([r = 0, g = 0, b = 0]: number[]) => [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
      return all.flatMap((article) =>
        [...article.querySelectorAll<HTMLElement>('*')].flatMap((element) => {
          if (![...element.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim() !== '') || element.closest('.gm-job-menu') !== null) return [];
          let behind: HTMLElement | null = element;
          while (behind !== null && (parse(getComputedStyle(behind).backgroundColor)[3] ?? 1) === 0) behind = behind.parentElement;
          const [a, b] = [light(parse(getComputedStyle(element).color)), light(parse(getComputedStyle(behind!).backgroundColor))];
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          return ratio >= 4.5 ? [] : [`${element.textContent}: ${ratio.toFixed(2)}`];
        }),
      );
    });
    expect(low).toEqual([]);
  }
});

test('Thai marks above and below the line are not cut, and come from the Thai face', async ({ page }) => {
  only('desktop-1440x900');
  await lab(page, 'jobs=long');
  expect(await page.evaluate(() => document.fonts.check('700 16px "Noto Sans Thai"', 'กุฏิ') && document.fonts.check('400 13px "Noto Sans Thai"', 'ที่'))).toBe(true);
  const title = page.locator('[data-request="long-3"] .gm-job-title');
  await expect(title).toContainText('ปั๊มน้ำ กุฏิ ฎีกา ซื้อปุ๋ย');
  const cut = await title.screenshot();
  await title.locator('span').evaluate((span) => Object.assign(span.style, { overflow: 'visible', display: 'block' }));
  expect((await title.screenshot()).equals(cut), 'the same picture with nothing hidden').toBe(true);
});

test('hover and focus change the edge, never the size; the whole card and Enter open the job', async ({ page }) => {
  only('desktop-1440x900');
  await lab(page, 'width=358');
  const job = labCard(page, 'GM-0427');
  const before = await box(job);
  await expect(job).toHaveCSS('border-top-color', rgb(tokens.border));
  await job.hover();
  await expect(job).toHaveCSS('border-top-color', rgb(tokens.focus));
  expect(await box(job)).toEqual(before);
  await page.keyboard.press('Tab');
  await expect(job.getByRole('link')).toBeFocused();
  await expect(job).toHaveCSS('outline', `${rgb(tokens.focus)} solid 2px`);
  await expect(job).toHaveCSS('outline-offset', '2px');
  expect(await box(job)).toEqual(before);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('where')).toHaveText('/requests/gm-0427');
  await labCard(page, 'GM-0431').click({ position: { x: 6, y: 100 } });
  await expect(page.getByTestId('where')).toHaveText('/requests/gm-0431');
});

test('commands (off in Phase 1): a menu beside the link by mouse and keyboard; nothing twice while saving', async ({ page }) => {
  only('desktop-1440x900', 'mobile-390x844');
  await lab(page, 'width=200&actions');
  const job = labCard(page, 'GM-0405');
  const button = job.getByRole('button', { name: 'คำสั่งงาน GM-0405' });
  const menu = page.getByRole('menu', { name: 'คำสั่งงาน GM-0405' });
  const item = (name: string) => menu.getByRole('menuitem', { name });

  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(item('เสร็จ')).toBeFocused();
  await expect(menu.getByRole('menuitem')).toHaveText(['เสร็จ', 'รอผู้อื่น', 'พักงาน']);
  const { width, height } = page.viewportSize()!;
  const area = await box(menu);
  expect(area.x >= 0 && area.y >= 0 && area.x + area.width <= width && area.y + area.height <= height, JSON.stringify(area)).toBe(true);
  expect(await smallTargets(page)).toEqual([]);
  // A second press on the button closes it, and so do Escape and a press elsewhere; the job is not opened.
  await button.click();
  await expect(menu).toBeHidden();
  await button.press('ArrowDown');
  await expect(item('เสร็จ')).toBeFocused();
  for (const [key, name] of [['ArrowDown', 'รอผู้อื่น'], ['End', 'พักงาน'], ['ArrowDown', 'เสร็จ'], ['ArrowUp', 'พักงาน'], ['Home', 'เสร็จ']] as const) {
    await page.keyboard.press(key);
    await expect(item(name)).toBeFocused();
  }
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
  await expect(page.getByTestId('where')).toHaveText('/');

  // Two presses for a command. While it is saved the card says so and takes neither a press nor a command.
  await page.keyboard.press('Enter');
  await expect(item('เสร็จ')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(job).toHaveAttribute('aria-busy', 'true');
  await expect(job.getByRole('status')).toHaveText('กำลังบันทึก…');
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await job.click({ position: { x: 6, y: 100 }, force: true });
  await expect(page.getByTestId('where')).toHaveText('/');
  await expect(page.getByTestId('last-action')).toHaveText('complete');
  await expect(job).not.toHaveAttribute('aria-busy', 'true');
  await button.click();
  await expect(item('เสร็จ')).toBeVisible();
});

test.describe('in the real board', () => {
  test.use({ baseURL: APP });

  const stored = { 'GM-0427': { priority: 'very_urgent', topic: 'asset_maintenance', has_repair_details: true, location_id: 'loc-fac17' }, 'GM-0431': { category: 'purchasing_bills', topic: 'purch_supplies', assignee_id: 'u03.ploy@tdfb.co', assignee_label: 'คุณพลอย' }, 'GM-0405': { category: 'documents_admin', topic: 'admin_hr', priority: 'important', is_confidential: true, assignee_id: 'u03.ton@tdfb.co', assignee_label: 'คุณต้น' } } as const;

  test('three cards without a warning in full on 390×844; no SLA, no buttons', async ({ page }) => {
    const prefix = `GM-9${test.info().project.name.replace(/\D/g, '').charAt(1)}`;
    const jobs = [];
    for (const [index, [id, over]] of Object.entries(stored).entries()) jobs.push(await seedJob(prefix, index + 1, design.jobs.find((job) => job.id === id)!.title, { ...over, last_updated_at: new Date(Date.now() - index * DAY) }));
    await signInToShell(page, 'gm');
    await page.goto('/board');
    await onlyMine(page, prefix);
    await expect(cards(page)).toHaveCount(3);
    expect(await layoutProblems(page)).toEqual([]);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    for (const job of jobs) {
      await expect(card(page, job).getByRole('button')).toHaveCount(0);
      await expect(card(page, job)).not.toContainText('SLA');
    }
    await expect(card(page, jobs[0]!)).toContainText('อัปเดต วันนี้');
    await expect(card(page, jobs[1]!)).toContainText('อัปเดต เมื่อวาน');
    if (test.info().project.name !== 'mobile-390x844') return;
    const navTop = (await box(page.getByRole('navigation', { name: 'เมนูหลักบนมือถือ' }))).y;
    const areas = await cards(page).evaluateAll((all) => all.map((element) => element.getBoundingClientRect().toJSON() as { width: number; height: number; bottom: number }));
    for (const area of areas) {
      expect(area.width).toBe(358);
      expect(area.height).toBeLessThanOrEqual(120);
      expect(area.bottom, 'above the bottom menu').toBeLessThanOrEqual(navTop);
    }
  });

  test('a category that changes in the data changes the card by itself; an unknown one is white', async ({ page }) => {
    const prefix = `CLR${test.info().project.name.replace(/\D/g, '')}`;
    const job = await seedJob(prefix, 1, 'งานที่เปลี่ยนหมวด');
    await signInToShell(page, 'gm');
    await page.goto('/board');
    await onlyMine(page, prefix);
    await expect(card(page, job)).toHaveCSS('background-color', rgb(tokens.category.asset_building.surface));
    await seedJob(prefix, 1, job.title, { category: 'documents_admin' });
    await expect(card(page, job)).toHaveCSS('background-color', rgb(tokens.category.admin_docs.surface));
    await seedJob(prefix, 1, job.title, { category: 'not_a_category' });
    await expect(card(page, job)).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(card(page, job)).toContainText('ยังไม่ระบุประเภท');
  });
});
