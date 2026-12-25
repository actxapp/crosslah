import { shareFailed, type ShareState } from '../tracker/sharing';

/** The visitor's own tap on the sharing switch. The switch moves at once and the choice is kept on the phone; if it did
 *  not work, the kept choice goes back too, else sharing would start by itself the next time the app opens. */
export class ShareChoice {
  private asked = false; // tapped on, and not started yet
  private save: (paused: boolean) => void;
  private count: (e: 'share_on' | 'share_off') => void;
  constructor(save: (paused: boolean) => void, count: (e: 'share_on' | 'share_off') => void) { this.save = save; this.count = count; }

  on() { this.asked = true; this.save(false); }
  /** the phone has given a location: counted now, and only for a tap (not every reopen) */
  started() { if (this.asked) { this.asked = false; this.count('share_on'); } }
  state(s: ShareState) { if (this.asked && shareFailed(s)) { this.asked = false; this.save(true); } }
  /** off again before it had started: neither is counted */
  off() { if (!this.asked) this.count('share_off'); this.asked = false; this.save(true); }
}
