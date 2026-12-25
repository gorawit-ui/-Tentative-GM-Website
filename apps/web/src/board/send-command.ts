// U04 — one command of the board to the API. A try that got no answer may have been saved, so trying the
// same command again keeps its ID: the API runs one ID once and gives the first answer again (Part 6 §6.6).
import { ApiCallError } from '../api-error';

export interface CommandToSend {
  readonly type: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface CommandAnswer {
  readonly revision: number;
  readonly assignee_on_leave?: boolean;
  /** M06: the technician the command was about. */
  readonly technician_id?: string;
  /** U05: the job just created. */
  readonly request_id?: string;
  readonly request_number?: string;
  readonly assignee_label?: string;
  /** U06: what became of a reminder. */
  readonly reminder?: { readonly status: string };
}

export type PostCommand = (body: unknown) => Promise<{ readonly result?: CommandAnswer }>;

/** Remembers the last command that got no clear answer; only the very same command takes its ID again. */
export class CommandSender {
  private last: { readonly key: string; readonly id: string } | undefined;
  private readonly post: PostCommand;
  private readonly newId: () => string;
  constructor(post: PostCommand, newId: () => string = () => crypto.randomUUID()) {
    this.post = post;
    this.newId = newId;
  }

  async send({ type, payload }: CommandToSend): Promise<CommandAnswer> {
    const key = JSON.stringify([type, payload]);
    const id = this.last?.key === key ? this.last.id : this.newId();
    this.last = { key, id };
    try {
      const { result } = await this.post({ command_id: id, type, payload });
      // An answer cut off half way is no answer.
      if (typeof result?.revision !== 'number') throw new ApiCallError(0, 'NETWORK');
      this.last = undefined;
      return result;
    } catch (error) {
      if (error instanceof ApiCallError && error.status >= 400 && error.status < 500) this.last = undefined;
      throw error;
    }
  }
}
