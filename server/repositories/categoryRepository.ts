import type { Db } from '../infrastructure/prisma.js';

export interface CategoryRow {
  id: string;
  name: string;
  token: string;
}

export function categoryRepository(db: Db) {
  return {
    async list(): Promise<CategoryRow[]> {
      return (await db.guestCategory.findMany({ orderBy: { name: 'asc' } })).map(({ id, name, token }) => ({ id, name, token }));
    },
    async findById(id: string) {
      return db.guestCategory.findUnique({ where: { id } });
    },
    async findByToken(token: string) {
      return db.guestCategory.findUnique({ where: { token } });
    },
    /** Guests per category name, as the guests themselves spell it. */
    async countsByName(): Promise<Map<string, number>> {
      const groups = await db.invitedGuest.groupBy({ by: ['category'], _count: { _all: true } });
      return new Map(groups.map((g) => [g.category, g._count._all]));
    },
    async guestsIn(name: string) {
      return db.invitedGuest.findMany({ where: { category: { equals: name, mode: 'insensitive' } }, select: { id: true, name: true, slug: true, category: true }, orderBy: { name: 'asc' } });
    },
    async create(name: string, token: string) {
      return db.guestCategory.create({ data: { name, token } });
    },
    /** Renames the category and moves its guests with it, in one step. */
    async rename(id: string, from: string, to: string) {
      return db.$transaction(async (tx) => {
        await tx.invitedGuest.updateMany({ where: { category: { equals: from, mode: 'insensitive' } }, data: { category: to } });
        return tx.guestCategory.update({ where: { id }, data: { name: to } });
      });
    },
    /** Deletes the category; its guests go to `moveTo`. */
    async remove(id: string, name: string, moveTo: string) {
      await db.$transaction(async (tx) => {
        await tx.invitedGuest.updateMany({ where: { category: { equals: name, mode: 'insensitive' } }, data: { category: moveTo } });
        await tx.guestCategory.delete({ where: { id } });
      });
    },
    async setToken(id: string, token: string) {
      return db.guestCategory.update({ where: { id }, data: { token } });
    },
  };
}

export type CategoryRepository = ReturnType<typeof categoryRepository>;
