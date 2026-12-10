import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppCacheService } from '../cache/app-cache.service.js';
import { SettingsService } from '../settings/settings.service.js';

const BILLS_ALL_KEY = 'bills:all';
const BILLS_TOTAL_KEY = 'bills:totalRecv';
const ARCHIVES_LIST_KEY = 'archives:list';
const ARCHIVE_ITEM_PREFIX = 'archives:item:';
const BILLS_TTL_MS = 5 * 60 * 1000;
const ARCHIVES_LIST_TTL_MS = 10 * 60 * 1000;
const ARCHIVE_ITEM_TTL_MS = 60 * 60 * 1000;

@Injectable()
export class BillsService {
  constructor(
    private prisma: PrismaService,
    private cache: AppCacheService,
    private settingsService: SettingsService,
  ) {}

  async findAll() {
    return this.cache.getOrSet(BILLS_ALL_KEY, BILLS_TTL_MS, () =>
      this.prisma.bill.findMany({
        select: {
          id: true,
          customerId: true,
          total: true,
          createdAt: true,
          status: true,
          customer: {
            select: {
              id: true,
              name: true,
              phone: true,
              disc: true,
              color: true,
              tc: true,
            },
          },
          entries: {
            select: {
              id: true,
              number: true,
              type: true,
              amount: true,
            },
          },
        },
      }),
    );
  }

  async getTopbarSummary() {
    const [totalRecv, settings] = await Promise.all([
      this.cache.getOrSet(BILLS_TOTAL_KEY, BILLS_TTL_MS, async () => {
        const agg = await this.prisma.entry.aggregate({
          _sum: { amount: true },
        });
        return agg._sum.amount || 0;
      }),
      this.settingsService.findAll(),
    ]);

    let totalSent = 0;
    if (settings.cutouts_json) {
      try {
        const cutouts = JSON.parse(settings.cutouts_json) || [];
        if (Array.isArray(cutouts)) {
          for (const c of cutouts) {
            totalSent += c?.amount || 0;
          }
        }
      } catch {}
    }

    return {
      period: settings.general_period || '',
      master_pin: settings.master_pin || '',
      totalRecv,
      totalSent,
      totalKeep: Math.max(0, totalRecv - totalSent),
    };
  }

  async create(data: { customerId: number; entries: any[] }) {
    // calculate total
    const total = data.entries.reduce((sum, entry) => sum + (entry.amount || 0), 0);

    const created = await this.prisma.bill.create({
      data: {
        customerId: data.customerId,
        total,
        entries: {
          create: data.entries,
        },
      },
      include: {
        entries: true,
      },
    });
    this.cache.del(BILLS_ALL_KEY, BILLS_TOTAL_KEY);
    return created;
  }

  async remove(id: number) {
    // delete related entries first
    await this.prisma.entry.deleteMany({
      where: { billId: id },
    });
    // then delete the bill
    const deleted = await this.prisma.bill.delete({
      where: { id },
    });
    this.cache.del(BILLS_ALL_KEY, BILLS_TOTAL_KEY);
    return deleted;
  }

  async update(id: number, data: { entries: any[] }) {
    const total = data.entries.reduce((sum, entry) => sum + (entry.amount || 0), 0);

    // Replace all entries
    // We do this by deleting all existing entries and creating new ones in a transaction
    const updated = await this.prisma.$transaction(async (prisma) => {
      await prisma.entry.deleteMany({
        where: { billId: id },
      });

      return prisma.bill.update({
        where: { id },
        data: {
          total,
          entries: {
            create: data.entries,
          },
        },
        include: {
          entries: true,
        },
      });
    });
    this.cache.del(BILLS_ALL_KEY, BILLS_TOTAL_KEY);
    return updated;
  }

  async archiveCurrentPeriod(periodName: string, cutoutsJson: string, resultsJson: string) {
    // Get all bills (reuses cache if warm)
    const allBills = await this.findAll();

    // Get all settings (exclude cutouts_json / results_json since they are stored in dedicated columns)
    const allSettings = await this.prisma.setting.findMany({
      where: {
        key: { notIn: ['cutouts_json', 'results_json'] },
      },
      select: { key: true, value: true },
    });
    const settingsObj: Record<string, string> = {};
    allSettings.forEach(s => {
      settingsObj[s.key] = s.value;
    });

    // Create archive + clear active bills atomically (all-or-nothing).
    // Only Bill/Entry are cleared. AI data (AiHistoricalData, AiPrediction) is NOT touched.
    const [archive] = await this.prisma.$transaction([
      this.prisma.periodArchive.create({
        data: {
          period: periodName,
          bills: JSON.stringify(allBills),
          cutouts: cutoutsJson,
          results: resultsJson,
          settings: JSON.stringify(settingsObj)
        },
        select: {
          id: true,
          period: true,
          createdAt: true,
        },
      }),
      this.prisma.entry.deleteMany({}),
      this.prisma.bill.deleteMany({}),
    ]);

    this.cache.del(BILLS_ALL_KEY, BILLS_TOTAL_KEY, ARCHIVES_LIST_KEY);
    return archive;
  }

  async getArchives() {
    return this.cache.getOrSet(ARCHIVES_LIST_KEY, ARCHIVES_LIST_TTL_MS, () =>
      this.prisma.periodArchive.findMany({
        select: {
          id: true,
          period: true,
          createdAt: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
      }),
    );
  }

  async getArchiveById(id: number) {
    return this.cache.getOrSet(`${ARCHIVE_ITEM_PREFIX}${id}`, ARCHIVE_ITEM_TTL_MS, () =>
      this.prisma.periodArchive.findUnique({
        where: { id },
      }),
    );
  }

  async removeArchive(id: number) {
    const removed = await this.prisma.periodArchive.delete({
      where: { id },
      select: { id: true },
    });
    this.cache.del(ARCHIVES_LIST_KEY, `${ARCHIVE_ITEM_PREFIX}${id}`);
    return removed;
  }
}
