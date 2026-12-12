// Not being a burden on the sites that are read: one request at a time to a host, a pause between two requests
// to the same host, and only a few requests in the air at once. The clock and the waiting are passed in, so a
// test can run a minute of pauses in no time.

export type Clock = { /** Milliseconds, as Date.now() counts them. */ now: () => number; wait: (ms: number) => Promise<void> };

export const realClock: Clock = {
  now: () => Date.now(),
  wait: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
};

/** A host could only be asked after a longer pause than the caller was willing to wait. No request was made. */
export class HostBusy extends Error {
  readonly waitMs: number;
  constructor(host: string, waitMs: number) {
    super(`${host} asks for a longer pause between requests than this search waits`);
    this.name = "HostBusy";
    this.waitMs = waitMs;
  }
}

export class HostGate {
  private readonly clock: Clock;
  private readonly defaultGapMs: number;
  private readonly gaps = new Map<string, number>();
  /** The earliest moment the next request to a host may start. */
  private readonly free = new Map<string, number>();
  /** When the last request to a host ended. */
  private readonly last = new Map<string, number>();
  private readonly tails = new Map<string, Promise<void>>();

  constructor(clock: Clock, defaultGapMs: number) {
    this.clock = clock;
    this.defaultGapMs = Math.max(0, defaultGapMs);
  }

  gap(host: string): number { return this.gaps.get(host) ?? this.defaultGapMs; }

  /**
   * Set the pause a host asked for. It never goes below the default. A host that was asked a moment ago is
   * held to the new pause from that request on: the pause is often learned from the answer to it.
   */
  setGap(host: string, ms: number): void {
    if (Number.isFinite(ms) && ms > this.defaultGapMs) this.gaps.set(host, ms); else this.gaps.delete(host);
    const last = this.last.get(host);
    if (last !== undefined) this.rest(host, last + this.gap(host));
  }

  /** Leave a host alone until a moment it named (a Retry-After). */
  rest(host: string, until: number): void {
    if (Number.isFinite(until)) this.free.set(host, Math.max(this.free.get(host) ?? 0, until));
  }

  /**
   * Make one request to a host: after the one before it has finished, and no sooner than the host's pause
   * after that. When the pause still to wait is longer than `maxWaitMs`, nothing is requested and HostBusy is thrown.
   */
  async run<T>(host: string, request: () => Promise<T>, maxWaitMs = Infinity): Promise<T> {
    const before = this.tails.get(host) ?? Promise.resolve();
    let done!: () => void;
    const mine = new Promise<void>((resolve) => { done = resolve; });
    const tail = before.then(() => mine);
    this.tails.set(host, tail);
    await before;
    try {
      // Looked at again after each wait: the host may have asked to be left alone longer in the meantime.
      for (;;) {
        const due = (this.free.get(host) ?? 0) - this.clock.now();
        if (due > maxWaitMs) throw new HostBusy(host, due);
        if (due <= 0) break;
        await this.clock.wait(due);
      }
      try { return await request(); }
      finally {
        const ended = this.clock.now();
        this.last.set(host, ended);
        this.free.set(host, Math.max(this.free.get(host) ?? 0, ended + this.gap(host)));
      }
    } finally {
      done();
      if (this.tails.get(host) === tail) this.tails.delete(host);
      if (this.free.size > 5000) {
        const now = this.clock.now();
        for (const [h, t] of this.free) if (t <= now) { this.free.delete(h); this.last.delete(h); }
      }
    }
  }
}

/** Let at most `max` of the given tasks run at once; the rest wait their turn in the order they came. */
export function limiter(max: number): <T>(task: () => Promise<T>) => Promise<T> {
  const waiting: (() => void)[] = [];
  let active = 0;
  return async (task) => {
    if (active >= max) await new Promise<void>((resolve) => { waiting.push(resolve); });
    else active++;
    try { return await task(); }
    finally {
      // A finished task hands its place straight to the next in line, so a newcomer cannot slip in between.
      const next = waiting.shift();
      if (next) next(); else active--;
    }
  };
}
