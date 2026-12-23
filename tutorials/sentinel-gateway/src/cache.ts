/**
 * Tenant-scoped answer cache.
 *
 * WHY CACHE
 *---------
 * High-frequency questions ("where is my order?") do not need a model call at
 * all. A gateway-level cache turns a 2-second, $0.02 call into a 1-millisecond,
 * $0.00 lookup (book Chapter 4). At 30-50% hit rates on support traffic this
 * alone transforms unit economics.
 *
 * WHY TENANT IN THE KEY
 * ---------------------
 * Session and tenant isolation must be enforced *in the cache*, not just in
 * retrieval. If tenant A and tenant B ask the same question, they must NOT
 * share an entry: cached answers can leak context the way a shared conversation
 * buffer would (the "cross-customer context bleed" incident from the book's
 * case study). The key therefore embeds the tenant id.
 *
 * WHY NORMALIZE
 * -------------
 * Real semantic caches embed the text and do nearest-neighbour lookup. For a
 * deterministic tutorial we normalize (lowercase, collapse whitespace, strip
 * punctuation) so "Where is my order ORD-1042?!" and "where is my order
 * ord-1042" hit the same entry. The comments show where embeddings would slot
 * in.
 */
export interface CacheEntry {
  answer: string;
  model: string;
  createdAt: number;
  expiresAt: number;
}

export interface CacheStats {
  hits: number;
  misses: number;
}

export class TenantCache {
  private readonly entries = new Map<string, CacheEntry>();
  readonly stats: CacheStats = { hits: 0, misses: 0 };

  constructor(private readonly defaultTtlSeconds: number = 300) {}

  /** Deterministic text normalization. Swap in an embedding + ANN for real semantics. */
  static normalize(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  private key(tenantId: string, text: string): string {
    // Tenant id first: isolation by construction, not by convention.
    return `${tenantId}::${TenantCache.normalize(text)}`;
  }

  get(tenantId: string, text: string, now: number = Date.now()): CacheEntry | undefined {
    const k = this.key(tenantId, text);
    const entry = this.entries.get(k);
    if (!entry) {
      this.stats.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= now) {
      // Lazy TTL eviction: delete on read so the map cannot grow unbounded.
      this.entries.delete(k);
      this.stats.misses += 1;
      return undefined;
    }
    this.stats.hits += 1;
    return entry;
  }

  set(tenantId: string, text: string, answer: string, model: string, ttlSeconds = this.defaultTtlSeconds, now: number = Date.now()): void {
    // Never cache an empty answer: an outage reply must not become "truth".
    if (!answer.trim()) return;
    this.entries.set(this.key(tenantId, text), {
      answer,
      model,
      createdAt: now,
      expiresAt: now + ttlSeconds * 1000,
    });
  }

  invalidateTenant(tenantId: string): number {
    let removed = 0;
    for (const k of this.entries.keys()) {
      if (k.startsWith(`${tenantId}::`)) {
        this.entries.delete(k);
        removed += 1;
      }
    }
    return removed;
  }
}
