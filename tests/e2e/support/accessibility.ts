// G01 — the WCAG 2.1 A/AA checks of axe-core on the page as it stands (names of controls, labels, contrast, roles,
// headings, landmarks). axe-core is a test tool only; nothing of it is in the web build.
import type { Page } from '@playwright/test';
import axe from 'axe-core';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
/** Beyond WCAG’s own tests: one way through the page for a screen reader. */
const EXTRA_RULES = ['heading-order', 'landmark-one-main', 'landmark-unique', 'page-has-heading-one', 'region', 'tabindex'];

/** `rule: where (why)` for every element that fails; `within` = only that part of the page. */
export async function accessibilityProblems(page: Page, within?: string): Promise<string[]> {
  if (!(await page.evaluate(() => 'axe' in window))) await page.evaluate(axe.source);
  return page.evaluate(
    async ({ tags, extra, scope }) => {
      const runner = (window as unknown as { axe: typeof axe }).axe;
      const { violations } = await runner.run(scope ?? document, {
        runOnly: { type: 'rule', values: [...new Set([...runner.getRules(tags).map((rule) => rule.ruleId), ...extra])] },
        resultTypes: ['violations'],
      });
      return violations.flatMap((rule) => rule.nodes.map((node) => `${rule.id}: ${node.target.join(' ')} — ${(node.failureSummary ?? '').split('\n').slice(1).map((line) => line.trim()).join('; ').slice(0, 220)} ${node.html.slice(0, 160)}`));
    },
    { tags: TAGS, extra: EXTRA_RULES, scope: within },
  );
}
