import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppCacheService } from '../cache/app-cache.service.js';

const CUSTOMERS_CACHE_KEY = 'customers:all';
const CUSTOMERS_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class CustomersService {
  constructor(
    private prisma: PrismaService,
    private cache: AppCacheService,
  ) {}

  async findAll() {
    return this.cache.getOrSet(CUSTOMERS_CACHE_KEY, CUSTOMERS_TTL_MS, () =>
      this.prisma.customer.findMany({
        select: {
          id: true,
          name: true,
          phone: true,
          disc: true,
          color: true,
          tc: true,
        },
      }),
    );
  }

  async findOne(id: number) {
    return this.prisma.customer.findUnique({
      where: { id },
      include: { bills: true },
    });
  }

  async create(data: any) {
    const created = await this.prisma.customer.create({
      data,
    });
    this.cache.del(CUSTOMERS_CACHE_KEY);
    return created;
  }

  async update(id: number, data: any) {
    const updated = await this.prisma.customer.update({
      where: { id },
      data,
    });
    this.cache.del(CUSTOMERS_CACHE_KEY, 'bills:all');
    return updated;
  }

  async remove(id: number) {
    const removed = await this.prisma.customer.delete({
      where: { id },
    });
    this.cache.del(CUSTOMERS_CACHE_KEY, 'bills:all');
    return removed;
  }
}
