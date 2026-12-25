// M05, M06 — someone else saved first: what I did not touch follows what is stored now; what we both changed
// stays as I typed it and is named in `clashes`, so saving again is a choice and not an accident.
export type Draft<F extends string> = Readonly<Record<F, string>>;

/** `together`: fields that are one answer (a kind and its typed text; who the technician is): all mine or all theirs. */
export function mergeDraft<F extends string>(
  { base, mine, latest }: { readonly base: Draft<F>; readonly mine: Draft<F>; readonly latest: Draft<F> },
  fields: readonly F[],
  together: readonly (readonly F[])[] = [],
): { readonly draft: Draft<F>; readonly clashes: readonly F[] } {
  const touched = (field: F) => mine[field].trim() !== base[field];
  const mineStays = (field: F) => (together.find((group) => group.includes(field)) ?? [field]).some(touched);
  const draft = Object.fromEntries(fields.map((field) => [field, mineStays(field) ? mine[field] : latest[field]])) as Record<F, string>;
  return { draft, clashes: fields.filter((field) => mineStays(field) && latest[field] !== base[field] && latest[field] !== mine[field].trim()) };
}
