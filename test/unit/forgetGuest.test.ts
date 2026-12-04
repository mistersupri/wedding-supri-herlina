import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetGuest } from '../../src/lib/guestSession.js';

const guest = { id: 'g1', name: 'Budi Santoso', slug: 'ABCD', category: 'Umum', pax: 2, isCheckedIn: false };

function stubBrowser(href: string) {
  const store = new Map<string, string>([
    ['wedding_verified_guest', JSON.stringify(guest)],
    ['wedding_guest_details_ABCD', '{"events":[]}'],
    ['wedding_guest_details_WXYZ', '{"events":[]}'],
    ['wedding_rsvp_edited_budi santoso', 'true'],
    ['wedding_moments_name', '"Budi"'],
  ]);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
  const entries = new Map<string, string[]>([
    ['api-v1', ['https://x.id/api/invitation', 'https://x.id/api/public/guestbook?c=ABCD', 'https://x.id/api/public/guestbook?c=WXYZ', 'https://x.id/api/public/photo-moments?guestSlug=abcd&page=1']],
    ['images-v1', ['https://x.id/uploads/a.jpg']],
  ]);
  vi.stubGlobal('caches', {
    keys: async () => [...entries.keys()],
    open: async (name: string) => ({
      keys: async () => (entries.get(name) ?? []).map((url) => ({ url })),
      delete: async (r: { url: string }) => {
        entries.set(name, (entries.get(name) ?? []).filter((u) => u !== r.url));
        return true;
      },
    }),
  });
  const replaced: string[] = [];
  vi.stubGlobal('window', { location: { href }, history: { replaceState: (_s: unknown, _t: string, url: string) => replaced.push(url) } });
  return { store, entries, replaced };
}

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe('forgetGuest', () => {
  it('removes the saved login, address details, RSVP memory and cached answers of one code, and nothing else', async () => {
    const { store, entries } = stubBrowser('https://x.id/');
    await forgetGuest('abcd');
    expect(store.has('wedding_verified_guest')).toBe(false);
    expect(store.has('wedding_guest_details_ABCD')).toBe(false);
    expect(store.has('wedding_rsvp_edited_budi santoso')).toBe(false);
    // Another code's data and unrelated settings stay.
    expect(store.has('wedding_guest_details_WXYZ')).toBe(true);
    expect(store.has('wedding_moments_name')).toBe(true);
    expect(entries.get('api-v1')).toEqual(['https://x.id/api/invitation', 'https://x.id/api/public/guestbook?c=WXYZ']);
    expect(entries.get('images-v1')).toEqual(['https://x.id/uploads/a.jpg']);
  });

  it('keeps a different guest saved on the device', async () => {
    const { store } = stubBrowser('https://x.id/');
    await forgetGuest('QQQQ');
    expect(store.has('wedding_verified_guest')).toBe(true);
  });

  it('takes the code and the name out of the link', async () => {
    const { replaced } = stubBrowser('https://x.id/?to=Budi%20Santoso&c=ABCD&utm=wa');
    await forgetGuest('ABCD');
    expect(replaced).toEqual(['https://x.id/?utm=wa']);
  });
});
