import { Injectable } from '@nestjs/common';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

@Injectable()
export class AppCacheService {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly versions = new Map<string, number>();
  private readonly maxEntries = 200;

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs = 5 * 60 * 1000): void {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  async getOrSet<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
    const cached = this.get<T>(key);
    if (cached !== undefined) {
      return cached;
    }

    const pending = this.inFlight.get(key);
    if (pending) {
      return pending as Promise<T>;
    }

    const startVersion = this.versions.get(key) ?? 0;
    const promise = loader()
      .then((value) => {
        // Only cache if key was not invalidated while the query was in flight
        if ((this.versions.get(key) ?? 0) === startVersion) {
          this.set(key, value, ttlMs);
        }
        return value;
      })
      .finally(() => {
        if (this.inFlight.get(key) === promise) {
          this.inFlight.delete(key);
        }
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  del(...keys: string[]): void {
    for (const key of keys) {
      this.versions.set(key, (this.versions.get(key) ?? 0) + 1);
      this.store.delete(key);
      this.inFlight.delete(key);
    }
  }

  delPrefix(prefix: string): void {
    const matched = new Set<string>();
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) matched.add(key);
    }
    for (const key of this.inFlight.keys()) {
      if (key.startsWith(prefix)) matched.add(key);
    }
    for (const key of matched) {
      this.del(key);
    }
  }
}
