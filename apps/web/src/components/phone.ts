// M05, M06 — a phone number as people write it, and the number to call: the first one, without the extension.
export const PHONE_HINT = 'ใส่เฉพาะเบอร์โทร เช่น 081-234-5678 หรือ 02-123-4567 ต่อ 12';

export function telHref(text: string | undefined): string | undefined {
  const number = text?.trim().match(/^[\d+()\-. ]+/)?.[0].replaceAll(/[^\d+]/g, '') ?? '';
  return number === '' ? undefined : `tel:${number}`;
}
