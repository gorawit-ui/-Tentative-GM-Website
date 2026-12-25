// Why a call to the API failed, as a code. On its own, so that the pure parts of a page can read it
// without starting Firebase.
export class ApiCallError extends Error {
  readonly status: number;
  readonly code: string;
  /** The latest safe state a 409 carries (Part 6 §6.6): revision, status, who accepted. */
  readonly current: Readonly<Record<string, unknown>> | undefined;
  constructor(status: number, code: string, current?: Readonly<Record<string, unknown>>) {
    super(code);
    this.name = 'ApiCallError';
    this.status = status;
    this.code = code;
    this.current = current;
  }
}
