// U04 — jobs made and changed through the API, as another person's web app would: these have everything a
// command needs (the request itself, its revision), unlike `seedJob`, which writes only what the board reads.
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { idToken } from './app';
import type { Job } from './board';

const API = 'http://127.0.0.1:8787';

export interface Actor {
  readonly send: (type: string, payload: Record<string, unknown>) => Promise<Record<string, unknown>>;
  readonly gmTask: (title: string, over?: Record<string, unknown>) => Promise<Job>;
  /** A job opened for a requester with an account: completing it waits for them. */
  readonly forRequester: (title: string, requesterId: string) => Promise<Job>;
}

/** The person signed in on `page`, straight to the API. */
export async function actor(page: Page): Promise<Actor> {
  const token = await idToken(page);
  const send: Actor['send'] = async (type, payload) => {
    const response = await fetch(`${API}/api/commands`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ command_id: randomUUID(), type, payload }) });
    const body = (await response.json()) as { result?: Record<string, unknown> };
    expect(response.ok, `${type}: ${JSON.stringify(body)}`).toBe(true);
    return body.result ?? {};
  };
  const job = (title: string, made: Record<string, unknown>): Job => ({ id: String(made.request_id), number: String(made.request_number), title });
  return {
    send,
    gmTask: async (title, over = {}) => job(title, await send('create_gm_task', { summary_title: title, category: 'assets_facilities', sensitivity_subject: 'general', ...over })),
    forRequester: async (title, requesterId) =>
      job(title, await send('create_on_behalf', { requester: { person_id: requesterId }, details: { type: 'document_request', summary_title: title, sensitivity_subject: 'general' } })),
  };
}
