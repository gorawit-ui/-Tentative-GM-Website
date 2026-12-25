// U01 (D-TP-36, D-TP-46) — the v3 token contract: every colour pair the design declares keeps its
// contrast on the values the app ships, and the app's styles use only variables that exist.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const stylesDir = new URL('.', import.meta.url).pathname;
const read = (path: string) => readFileSync(path, 'utf8');
const tokensCss = read(`${stylesDir}tokens.css`);

function variables(theme: 'light' | 'dark'): Map<string, string> {
  const start = tokensCss.indexOf(theme === 'light' ? ':root, [data-theme="light"] {' : '\n[data-theme="dark"] {');
  const block = tokensCss.slice(start, tokensCss.indexOf('\n}', start));
  return new Map([...block.matchAll(/--gm-([a-z0-9-]+):\s*([^;]+);/g)].map((match) => [match[1] ?? '', match[2] ?? '']));
}

function luminance(channels: string): number {
  const [r = 0, g = 0, b = 0] = channels.split(' ').map((value) => {
    const part = Number(value) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const themes = { light: variables('light'), dark: variables('dark') };
const colour = (theme: 'light' | 'dark', name: string): string => {
  const value = themes[theme].get(name.replaceAll('.', '-').replaceAll('_', '-'));
  if (value === undefined || !/^\d+ \d+ \d+$/.test(value)) throw new Error(`${theme} ${name}: ${value ?? 'missing'}`);
  return value;
};

describe('v3 tokens', () => {
  it('black on white is 21:1 (the calculator itself)', () => {
    expect(contrast('0 0 0', '255 255 255')).toBeCloseTo(21, 5);
  });

  it('all 1,288 declared pairs keep their minimum contrast in the shipped tokens.css', () => {
    const rows = read(new URL('../../../../reference/gm-design-v3/contrast-table.csv', import.meta.url).pathname).trim().split(/\r?\n/).slice(1);
    expect(rows).toHaveLength(1288);
    const failing = rows.filter((row) => {
      const [theme = '', , foreground = '', background = '', , , , minimum = ''] = row.split(',');
      if (theme !== 'light' && theme !== 'dark') return true;
      return !(contrast(colour(theme, foreground), colour(theme, background)) >= Number(minimum));
    });
    expect(failing).toEqual([]);
  });

  it.each(['light', 'dark'] as const)('%s: every badge tone reads on its own background, and on its border', (theme) => {
    const tones = [...new Set([...read(`${stylesDir}components.css`).matchAll(/data-tone="([a-z0-9-]+)"/g)].map((match) => match[1] ?? ''))];
    expect(tones).toHaveLength(28);
    for (const tone of tones) {
      expect(contrast(colour(theme, `${tone}-fg`), colour(theme, `${tone}-bg`)), `${tone} text`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colour(theme, `${tone}-border`), colour(theme, 'surface')), `${tone} border`).toBeGreaterThanOrEqual(3);
    }
  });

  it('every --gm-* variable a style sheet uses is defined', () => {
    const sheets = readdirSync(stylesDir).filter((name) => name.endsWith('.css'));
    const all = sheets.map((name) => read(`${stylesDir}${name}`)).join('\n');
    const defined = new Set([...all.matchAll(/(--gm-[a-z0-9-]+)\s*:/g)].map((match) => match[1]));
    const used = new Set([...all.matchAll(/var\((--gm-[a-z0-9-]+)/g)].map((match) => match[1]));
    expect(used.size).toBeGreaterThan(50);
    expect([...used].filter((name) => !defined.has(name))).toEqual([]);
  });

  it('Thai text is never tracked: letter-spacing only on Latin-only labels', () => {
    const tracked = readdirSync(stylesDir)
      .filter((name) => name.endsWith('.css'))
      .flatMap((name) => [...read(`${stylesDir}${name}`).matchAll(/^([^{}\n]+)\{[^}\n]*letter-spacing:/gm)].map((match) => (match[1] ?? '').trim()));
    expect(tracked).toEqual(['.gm-brand-sub']);
  });
});
