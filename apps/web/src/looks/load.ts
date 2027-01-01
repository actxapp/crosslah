// How a look's file is waited for: at opening, and on a change. Kept apart from the files themselves, so it can be tested.
import type { LookId } from '../lib/looks';

/** At opening: the chosen look once its file is in, or Classic when it has failed or has not come within `ms`.
 *  What was chosen stays saved, so the next visit tries again. */
export function opening<P>(look: LookId, load: () => Promise<P>, classic: P, ms: number): Promise<{ look: LookId; pieces: P }> {
  const plain = { look: 'classic' as const, pieces: classic };
  return Promise.race([
    load().then((pieces) => ({ look, pieces }), () => plain),
    new Promise<{ look: LookId; pieces: P }>((ok) => setTimeout(() => ok(plain), ms)),
  ]);
}

/** On a change: the old look stays until the new file is in, and for good when it fails. The last tap wins. */
export function switcher<P>(load: (id: LookId) => Promise<P>, on: { busy: (id: LookId | null) => void; apply: (id: LookId, pieces: P) => void; fail: (id: LookId) => void }) {
  let last = 0;
  return (id: LookId) => {
    const n = ++last;
    on.busy(id);
    load(id).then(
      (pieces) => { if (n === last) { on.busy(null); on.apply(id, pieces); } },
      () => { if (n === last) { on.busy(null); on.fail(id); } },
    );
  };
}
