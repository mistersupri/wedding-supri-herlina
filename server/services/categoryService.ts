import crypto from 'crypto';
import { HttpError, badRequest, notFound } from '../http/http.js';
import type { CategoryLinkInfo, GuestCategoryInfo } from '../../shared/types.js';
import type { CategoryRepository } from '../repositories/categoryRepository.js';
import type { GuestService } from './guestService.js';

const newToken = () => crypto.randomBytes(9).toString('base64url');
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function cleanName(raw: unknown) {
  const name = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, 40) : '';
  if (!name) throw badRequest('Nama kategori wajib diisi.');
  return name;
}

/**
 * Guest categories, and the shared link of each one: a visitor who opens a category link picks their own name
 * from that category, instead of typing a personal code.
 */
export function categoryService(d: { repo: CategoryRepository; guestService: GuestService }) {
  /** Every category that guests use gets a row, so all of them can be renamed and linked. */
  async function synced() {
    const [rows, counts] = await Promise.all([d.repo.list(), d.repo.countsByName()]);
    const have = new Set(rows.map((r) => r.name.toLowerCase()));
    const missing = [...counts.keys()]
      .sort((a, b) => a.localeCompare(b, 'id'))
      .filter((name) => {
        const key = name.trim().toLowerCase();
        if (!key || have.has(key)) return false;
        have.add(key);
        return true;
      });
    for (const name of missing) {
      try {
        await d.repo.create(name, newToken());
      } catch {
        // Another request added it first.
      }
    }
    return { rows: missing.length ? await d.repo.list() : rows, counts };
  }

  const countOf = (counts: Map<string, number>, name: string) =>
    [...counts].reduce((n, [k, v]) => (sameName(k, name) ? n + v : n), 0);

  return {
    async list(): Promise<GuestCategoryInfo[]> {
      const { rows, counts } = await synced();
      return rows.map((r) => ({ ...r, guestCount: countOf(counts, r.name) })).sort((a, b) => a.name.localeCompare(b.name, 'id'));
    },

    async create(input: { name?: unknown }): Promise<GuestCategoryInfo> {
      const name = cleanName(input.name);
      const { rows } = await synced();
      if (rows.some((r) => sameName(r.name, name))) throw new HttpError(409, `Kategori "${name}" sudah ada.`);
      const row = await d.repo.create(name, newToken());
      return { id: row.id, name: row.name, token: row.token, guestCount: 0 };
    },

    async rename(id: string, input: { name?: unknown }): Promise<GuestCategoryInfo> {
      const name = cleanName(input.name);
      const { rows, counts } = await synced();
      const row = rows.find((r) => r.id === id);
      if (!row) throw notFound('Kategori tidak ditemukan.');
      if (rows.some((r) => r.id !== id && sameName(r.name, name))) throw new HttpError(409, `Kategori "${name}" sudah ada.`);
      const saved = await d.repo.rename(id, row.name, name);
      return { id: saved.id, name: saved.name, token: saved.token, guestCount: countOf(counts, row.name) };
    },

    /** Deletes a category. Its guests move to `moveTo`, which must be another existing category. */
    async remove(id: string, input: { moveTo?: unknown }): Promise<{ moved: number }> {
      const { rows, counts } = await synced();
      const row = rows.find((r) => r.id === id);
      if (!row) throw notFound('Kategori tidak ditemukan.');
      const moved = countOf(counts, row.name);
      let target = '';
      if (moved) {
        const asked = typeof input.moveTo === 'string' ? input.moveTo : '';
        const dest = rows.find((r) => r.id !== id && sameName(r.name, asked));
        if (!dest) throw badRequest('Pilih kategori tujuan untuk tamu di kategori ini.');
        target = dest.name;
      }
      await d.repo.remove(id, row.name, target);
      return { moved };
    },

    /** A new secret for the category's link; the old link stops working. */
    async renewLink(id: string): Promise<GuestCategoryInfo> {
      const { rows, counts } = await synced();
      const row = rows.find((r) => r.id === id);
      if (!row) throw notFound('Kategori tidak ditemukan.');
      const saved = await d.repo.setToken(id, newToken());
      return { id: saved.id, name: saved.name, token: saved.token, guestCount: countOf(counts, row.name) };
    },

    /** Public: the names a visitor of this category link can choose from. */
    async linkInfo(token: string): Promise<CategoryLinkInfo> {
      const row = token.length >= 8 ? await d.repo.findByToken(token) : null;
      if (!row) throw notFound('Tautan kategori tidak dikenal.');
      return { name: row.name, guests: (await d.repo.guestsIn(row.name)).map((g) => ({ id: g.id, name: g.name })) };
    },

    /** Public: the visitor says who they are among the category's names. Answers like the code check does. */
    async pick(token: string, guestId: unknown, deviceId = '') {
      const row = token.length >= 8 ? await d.repo.findByToken(token) : null;
      if (!row) throw notFound('Tautan kategori tidak dikenal.');
      const guest = (await d.repo.guestsIn(row.name)).find((g) => g.id === guestId);
      if (!guest) throw badRequest('Nama itu tidak ada di kategori ini.');
      return d.guestService.verify(guest.slug, deviceId);
    },
  };
}

export type CategoryService = ReturnType<typeof categoryService>;
