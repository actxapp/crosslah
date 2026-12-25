// Where you were on each page (v1.6.9): Back returns to it, a page opened by a tap starts at the top. Each entry in the
// browser's history gets a number (kept in its state); the places live in memory, so a reload starts at the top.
export class ScrollKeep {
  private at = new Map<number, number>();
  private next = 1;
  private cur = 0;

  /** Arriving at a history entry with the number stamped on it (null: a new one). */
  arrive(stamp: number | null): { id: number; y: number; fresh: boolean } {
    const known = stamp != null && this.at.has(stamp);
    if (stamp != null) this.next = Math.max(this.next, stamp + 1);
    const id = stamp ?? this.next++;
    const y = this.at.get(id) ?? 0;
    this.at.set(id, y);
    this.cur = id;
    return { id, y, fresh: !known };
  }

  /** The page scrolled: remember it for the entry on screen. */
  save(y: number) { if (this.cur) this.at.set(this.cur, y); }
}
