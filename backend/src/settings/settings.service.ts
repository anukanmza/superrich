import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppCacheService } from '../cache/app-cache.service.js';

const SETTINGS_CACHE_KEY = 'settings:all';
const SETTINGS_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class SettingsService {
  constructor(
    private prisma: PrismaService,
    private cache: AppCacheService,
  ) {}

  async findAll() {
    return this.cache.getOrSet(SETTINGS_CACHE_KEY, SETTINGS_TTL_MS, async () => {
      const settings = await this.prisma.setting.findMany({
        select: { key: true, value: true },
      });
      const result: Record<string, any> = {};
      for (const s of settings) {
        try {
          result[s.key] = JSON.parse(s.value);
        } catch {
          result[s.key] = s.value;
        }
      }
      return result;
    });
  }

  async update(settings: Record<string, any>) {
    const entries = Object.entries(settings);
    if (entries.length > 0) {
      await this.prisma.$transaction(
        entries.map(([key, val]) => {
          const valueStr = JSON.stringify(val);
          return this.prisma.setting.upsert({
            where: { key },
            update: { value: valueStr },
            create: { key, value: valueStr },
            select: { key: true },
          });
        }),
      );
    }

    const existing = this.cache.get<Record<string, any>>(SETTINGS_CACHE_KEY);
    if (existing) {
      const updated = { ...existing, ...settings };
      this.cache.set(SETTINGS_CACHE_KEY, updated, SETTINGS_TTL_MS);
      return updated;
    }

    this.cache.del(SETTINGS_CACHE_KEY);
    return this.findAll();
  }
}
