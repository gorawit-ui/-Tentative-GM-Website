// @ts-check
// FU-88(2) — the Cloud Run image: same Node as the team, not root, and nothing copied that is not named.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const repo = new URL('../../', import.meta.url);
/** @param {string} path */
const read = (path) => readFileSync(new URL(path, repo), 'utf8');
const dockerfile = read('Dockerfile');
const ignore = read('.dockerignore')
  .split('\n')
  .filter((line) => line !== '' && !line.startsWith('#'));

describe('Dockerfile', () => {
  it('uses the Node version of .nvmrc in every stage', () => {
    const images = [...dockerfile.matchAll(/^FROM (node:\S+)/gm)].map((match) => match[1]);
    expect(images).toHaveLength(2);
    expect(new Set(images)).toEqual(new Set([`node:${read('.nvmrc').trim()}-bookworm-slim`]));
  });

  it('does not run as root, and hears calls from outside the container', () => {
    const last = dockerfile.slice(dockerfile.lastIndexOf('\nFROM '));
    expect(last).toMatch(/^USER node$/m);
    expect(last).toMatch(/^ENV .*HOST=0\.0\.0\.0/m);
  });

  it('copies the package.json of every workspace: npm ci needs them all', () => {
    for (const folder of ['apps', 'packages']) {
      for (const name of readdirSync(new URL(`${folder}/`, repo))) expect(dockerfile).toContain(`COPY ${folder}/${name}/package.json ${folder}/${name}/`);
    }
  });

  it('holds no setting of a project', () => {
    expect(dockerfile).not.toMatch(/GM_[A-Z_]+=|GOOGLE_|AIza|\bARG\b/);
  });
});

describe('.dockerignore', () => {
  it('starts from nothing, and ends by leaving out .env files, builds and tests', () => {
    expect(ignore[0]).toBe('**');
    expect(ignore.slice(-4)).toEqual(['**/*.test.ts', '**/.env*', '**/node_modules', '**/dist']);
  });

  it('names source and build files only', () => {
    const named = ignore.filter((line) => line.startsWith('!'));
    expect(named.filter((line) => !/^!(package\.json|package-lock\.json|\.npmrc|tsconfig\.base\.json|(apps|packages)\/(web|api|worker|\*)\/(package\.json|tsconfig\.json|src\/\*\*))$/.test(line))).toEqual([]);
    expect(named).not.toContain('!apps/web/src/**');
  });
});
