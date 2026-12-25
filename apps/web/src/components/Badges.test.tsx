// U01 — badges say what they mean in words (component spec 05): label from the one shared list, the tone
// of the right token group, and an icon or dot that screen readers skip.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GM_CATEGORIES, PRIORITIES, REQUEST_STATUSES, type GmCategory } from '@gm/domain';
import tokens from '../styles/tokens.json';
import { CategoryBadge, ConfidentialBadge, PriorityBadge, SlaBadge, StatusBadge, TopicBadge, type SlaDisplay } from './Badges';

const text = (markup: string) => markup.replace(/<[^>]*>/g, '').replaceAll('&amp;', '&');
const tone = (markup: string) => /data-tone="([^"]+)"/.exec(markup)?.[1];

describe('badges', () => {
  it.each(REQUEST_STATUSES)('status %s: the design label, its own tone and an icon', (status) => {
    const markup = renderToStaticMarkup(<StatusBadge status={status} />);
    expect(text(markup)).toBe(tokens.status_labels[status]);
    expect(tone(markup)).toBe(`status-${status.replace('_', '-')}`);
    expect(markup).toMatch(/<svg[^>]*aria-hidden="true"/);
  });

  it('priority: P1–P5 in the domain order, the D-TP-24 names', () => {
    const shown = PRIORITIES.map((priority) => renderToStaticMarkup(<PriorityBadge priority={priority} />));
    expect(shown.map(text)).toEqual(['P1 · Today', 'P2 · 3 days', 'P3 · 5 days', '7 days', 'P5 · No rush']);
    expect(shown.map(tone)).toEqual(['priority-p1', 'priority-p2', 'priority-p3', 'priority-p4', 'priority-p5']);
  });

  it('category: every stored key has its label, its tone (master code) and a dot', () => {
    const keys = Object.keys(GM_CATEGORIES) as GmCategory[];
    const shown = keys.map((category) => renderToStaticMarkup(<CategoryBadge category={category} />));
    expect(new Set(shown.map(tone)).size).toBe(7);
    for (const markup of shown) expect(markup).toMatch(/gm-badge-dot"[^>]*aria-hidden="true"/);
    const asset = renderToStaticMarkup(<CategoryBadge category="assets_facilities" />);
    expect([text(asset), tone(asset)]).toEqual(['ทรัพย์สิน & อาคาร', 'category-asset-building']);
  });

  it('topic: the Trello name with its #', () => {
    expect(text(renderToStaticMarkup(<TopicBadge topic="asset_maintenance" />))).toBe('#ซ่อมบำรุง');
  });

  it('SLA and confidential: words, not colour alone', () => {
    for (const state of Object.keys(tokens.sla_labels) as SlaDisplay[]) {
      const markup = renderToStaticMarkup(<SlaBadge state={state} />);
      expect([text(markup), tone(markup)]).toEqual([tokens.sla_labels[state], `sla-${state}`]);
    }
    expect(text(renderToStaticMarkup(<ConfidentialBadge />))).toBe('ลับ');
  });
});
