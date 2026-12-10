import { demo, SERVER_ROUTES, type LoanAnswer } from './store';

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new Error('aborted'));
    });
  });

/** A pretend backend. The Home screen changes what it answers. */
export const server = {
  /** `{ route: mayOpen }` for the signed-in user. */
  async screens(): Promise<Record<string, boolean>> {
    await wait(150);
    const { closed } = demo.get();
    return Object.fromEntries(SERVER_ROUTES.map((route) => [route, !closed.includes(route)]));
  },
  /** Asked by the guard of `/loan/[id]` before the screen opens. */
  async loanApplication(signal: AbortSignal, answer?: LoanAnswer): Promise<LoanAnswer> {
    const loanAnswer = answer ?? demo.get().loanAnswer;
    await wait(loanAnswer === 'slow' ? 60_000 : 600, signal);
    if (loanAnswer === 'error') {
      throw new Error('loan service is down');
    }
    return loanAnswer;
  },
};
