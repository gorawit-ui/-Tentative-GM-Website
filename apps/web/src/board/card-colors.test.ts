// Job Card Round 2 (D-TP-49) — the seven pastels in board.css are the approved ones, and every text on a
// card reads on them. The colour comes from the category only.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LABEL_MASTER } from '@gm/domain';
import design from '../../../../reference/gm-job-card-round2/card-tokens.json';
import tokens from '../styles/tokens.json';

const css = readFileSync(new URL('../styles/board.css', import.meta.url), 'utf8');
const contrastTable = readFileSync(new URL('../../../../reference/gm-job-card-round2/contrast.csv', import.meta.url), 'utf8');

const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = channels(hex).map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

describe('card colours', () => {
  it('one surface and one accent per category of the label master, as approved', () => {
    const shipped = Object.fromEntries(
      [...css.matchAll(/^\.gm-job\[data-category="([a-z_]+)"\] \{ --job-surface: ([\d ]+); --job-accent: ([\d ]+); \}$/gm)].map(([, code = '', surface = '', accent = '']) => [code, { surface, accent }]),
    );
    const approved = Object.fromEntries(Object.entries(design.category).map(([code, { surface, base }]) => [code, { surface: channels(surface).join(' '), accent: channels(base).join(' ') }]));
    expect(shipped).toEqual(approved);
    expect(Object.keys(shipped).sort()).toEqual(LABEL_MASTER.flatMap((label) => (label.group === 'category' ? [label.code] : [])).sort());
  });

  it('nothing but the category sets them: no rule by status, priority, person or label colour', () => {
    const setters = [...css.matchAll(/([^{}]*)\{[^}]*--job-(?:surface|accent):/g)].map((match) => (match[1] ?? '').trim().split('\n').at(-1));
    expect(setters.filter((selector) => selector !== '.gm-job' && !/^\.gm-job\[data-category="[a-z_]+"\]$/.test(selector ?? ''))).toEqual([]);
  });

  it('the ink of the app reads on every pastel, and all pairs of the design keep 4.5:1', () => {
    const ink = `#${tokens.themes.light.text.split(' ').map((value) => Number(value).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
    expect(ink).toBe(design.text);
    for (const { surface } of Object.values(design.category)) expect(contrast(ink, surface)).toBeGreaterThanOrEqual(4.5);
    const pairs = contrastTable.trim().split(/\r?\n/).slice(1).map((row) => row.split(','));
    expect(pairs).toHaveLength(32);
    expect(pairs.filter(([, foreground = '', background = '']) => !(contrast(foreground, background) >= 4.5))).toEqual([]);
  });
});
