// The web app talks to the API with the signed-in person's ID token (Part 6 §6.4); the API checks the
// account and the role again on every call. Errors come back as codes only.
import { ApiCallError } from './api-error';
import { auth, webConfig } from './firebase';

export { ApiCallError };

/** No answer in this time counts as none: the command may still have been saved. */
const COMMAND_ANSWER_WITHIN_MS = 30_000;
export const postTo = <T>(path: string, body: unknown): Promise<{ readonly result?: T }> => apiCall('POST', path, body, { timeoutMs: COMMAND_ANSWER_WITHIN_MS });
export const postCommand = <T>(body: unknown): Promise<{ readonly result?: T }> => postTo('/api/commands', body);

export async function apiCall<T>(method: 'GET' | 'POST', path: string, body?: unknown, options: { readonly timeoutMs?: number } = {}): Promise<T> {
  const user = auth.currentUser;
  if (user === null) throw new ApiCallError(401, 'UNAUTHENTICATED');
  let response: Response;
  try {
    response = await fetch(`${webConfig.apiBaseUrl}${path}`, {
      method,
      credentials: 'omit',
      headers: { authorization: `Bearer ${await user.getIdToken()}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(options.timeoutMs === undefined ? {} : { signal: AbortSignal.timeout(options.timeoutMs) }),
    });
  } catch {
    throw new ApiCallError(0, 'NETWORK');
  }
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const current = typeof payload.current === 'object' && payload.current !== null ? (payload.current as Readonly<Record<string, unknown>>) : undefined;
    throw new ApiCallError(response.status, typeof payload.error === 'string' ? payload.error : 'INTERNAL', current);
  }
  return payload as T;
}
