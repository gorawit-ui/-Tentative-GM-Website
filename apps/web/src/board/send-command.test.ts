// U04 — a command tried again after no answer is the same command to the API; anything else is a new one.
import { describe, expect, it } from 'vitest';
import { ApiCallError } from '../api-error';
import { CommandSender } from './send-command';

const command = { type: 'accept_request', payload: { request_id: 'r1', expected_revision: 1 } };
function sender(...answers: readonly (Error | object)[]) {
  const ids: string[] = [];
  let next = 0;
  const queue = [...answers];
  const it = new CommandSender(
    async (body) => {
      ids.push((body as { command_id: string }).command_id);
      const answer = queue.shift();
      if (answer instanceof Error) throw answer;
      return answer as { result?: { revision: number } };
    },
    () => `id-${++next}`,
  );
  return { ids, it };
}
const ok = { result: { revision: 2 } };

describe('CommandSender', () => {
  it.each([['no answer', new ApiCallError(0, 'NETWORK')], ['a server fault', new ApiCallError(503, 'INTERNAL')], ['an answer cut off', {}]])('%s: the same command keeps its ID', async (_name, first) => {
    const { ids, it: sending } = sender(first, ok);
    await expect(sending.send(command)).rejects.toThrow();
    expect(await sending.send(command)).toEqual({ revision: 2 });
    expect(ids).toEqual(['id-1', 'id-1']);
  });
  it('another payload, a refusal and a success each end it', async () => {
    const { ids, it: sending } = sender(new ApiCallError(0, 'NETWORK'), new ApiCallError(409, 'REVISION_CONFLICT'), ok, ok);
    const changed = { ...command, payload: { ...command.payload, expected_revision: 2 } };
    await expect(sending.send(command)).rejects.toThrow();
    await expect(sending.send(changed)).rejects.toThrow();
    await sending.send(changed);
    await sending.send(changed);
    expect(ids).toEqual(['id-1', 'id-2', 'id-3', 'id-4']);
  });
});
