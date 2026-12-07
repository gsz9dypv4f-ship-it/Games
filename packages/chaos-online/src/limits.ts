// Rate limits (plain, time passed in so tests can control the clock).

/** A bucket that refills at `perSecond` up to `capacity`; each action takes one token. */
export class TokenBucket {
  private tokens: number;
  private last: number | null = null;
  constructor(readonly capacity: number, readonly perSecond: number) {
    this.tokens = capacity;
  }
  take(now: number, n = 1): boolean {
    if (this.last !== null) this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    if (this.tokens < n) return false;
    this.tokens -= n;
    return true;
  }
}

/** At most `max` hits in any `windowMs` (per device / per IP: creating and joining rooms). */
export class WindowLimiter {
  constructor(readonly max: number, readonly windowMs: number, public hits: number[] = []) {}
  hit(now: number): boolean {
    this.hits = this.hits.filter((t) => now - t < this.windowMs);
    if (this.hits.length >= this.max) return false;
    this.hits.push(now);
    return true;
  }
}

/** per-player limits inside a room */
export const LIMITS = {
  /** all messages: 20 per second is normal play (one per tick), allow bursts */
  messages: { capacity: 120, perSecond: 60 },
  /** moves: a fast player makes ~2 per second */
  commands: { capacity: 10, perSecond: 6 },
  emotes: { capacity: 2, perSecond: 0.5 },
  /** this many dropped messages in one match and the player is disconnected */
  kickAfterDrops: 300,
  /** rooms a device may create / joins it may try in 10 minutes */
  createsPerDevice: 10,
  createsPerIp: 30,
  joinsPerDevice: 40,
  /** Shared networks need more headroom than a single device. */
  joinsPerIp: 240,
  windowMs: 10 * 60_000,
};
