import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { ThrottlerStorage } from "@nestjs/throttler";

export const identityMaxKeys = 50_000;
type RecordState = {
  hits: number[];
  expiresAt: number;
  blockExpiresAt: number;
};

/** Single-process sliding hit window with a fixed block deadline. Keys are already
 * domain-separated HMACs. Admission never relies on a timer having fired.
 * One startup timer reclaims idle memory; it is not involved in correctness.
 */
@Injectable()
export class IdentityThrottleStorage implements ThrottlerStorage {
  private readonly records = new Map<string, RecordState>();
  private readonly sweep = setInterval(() => this.cleanup(Date.now()), 60000);

  constructor() {
    this.sweep.unref();
  }

  // Read-only inspection for contract/security tests; never exposed over HTTP.
  get storage(): ReadonlyMap<string, Readonly<RecordState>> {
    return this.records;
  }

  private cleanup(now: number) {
    for (const [key, record] of this.records) {
      if (record.blockExpiresAt > now) continue;
      if (record.hits.every((expiry) => expiry <= now))
        this.records.delete(key);
    }
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    _throttlerName: string,
  ) {
    const now = Date.now();
    let record = this.records.get(key);
    if (!record) {
      if (this.records.size >= identityMaxKeys) this.cleanup(now);
      if (this.records.size >= identityMaxKeys) {
        throw new ServiceUnavailableException(
          "Authentication protection at capacity",
        );
      }
      record = { hits: [], expiresAt: now + ttl, blockExpiresAt: 0 };
      this.records.set(key, record);
    }
    // Rejections are read-only. Neither hit count nor block deadline is extended.
    if (record.blockExpiresAt > now) return this.result(record, now);
    if (record.blockExpiresAt !== 0) {
      record.hits = [];
      record.blockExpiresAt = 0;
    }
    record.hits = record.hits.filter((expiry) => expiry > now);
    if (record.expiresAt <= now) record.expiresAt = now + ttl;
    record.hits.push(now + ttl);
    if (record.hits.length > limit) record.blockExpiresAt = now + blockDuration;
    return this.result(record, now);
  }

  private result(record: RecordState, now: number) {
    return {
      totalHits: record.hits.length,
      timeToExpire: Math.max(0, Math.ceil((record.expiresAt - now) / 1000)),
      isBlocked: record.blockExpiresAt > now,
      timeToBlockExpire: Math.max(
        0,
        Math.ceil((record.blockExpiresAt - now) / 1000),
      ),
    };
  }

  onApplicationShutdown() {
    clearInterval(this.sweep);
    this.records.clear();
  }
}
