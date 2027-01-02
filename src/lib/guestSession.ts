import type { PublicGuest } from '@shared/types';

const STORAGE_KEY = 'wedding_verified_guest';

/** Reads ?to= (display name) and ?c= (4-char code) from the invitation link. */
export function readInvitationParams() {
  const params = new URLSearchParams(window.location.search);
  const name = params.get('to') || params.get('guest') || params.get('nama') || '';
  const code = (params.get('c') || params.get('code') || params.get('slug') || params.get('u') || '').trim().toUpperCase();
  // `k` is the secret of a category link: the visitor then picks their own name instead of holding a personal code.
  const category = (params.get('k') || '').trim();
  return { name: name.trim(), code: code.length === 4 ? code : '', category };
}

export function loadStoredGuest(): PublicGuest | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return parsed?.slug ? (parsed as PublicGuest) : null;
  } catch {
    return null;
  }
}

export function storeGuest(guest: PublicGuest) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(guest));
  } catch {
    // Without storage the guest re-enters the code next visit; the link still carries it.
  }
}

/** Puts the verified guest into the address bar so a refresh or shared link keeps the access. */
export function writeInvitationParams(guest: PublicGuest) {
  const url = new URL(window.location.href);
  url.searchParams.set('to', guest.name);
  url.searchParams.set('c', guest.slug);
  url.searchParams.delete('k');
  window.history.replaceState({}, '', url.toString());
}

/** Random id kept in this browser; the server ties a guest's invitation to it when the single-device rule is on. */
export function deviceId(): string {
  const KEY = 'wedding_device_id';
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/[^a-zA-Z0-9-]/g, '');
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

/** Small JSON-in-localStorage helpers for per-device memory (reactions, own photos, RSVP sent). */
export function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Per-device convenience only.
  }
}

const CODE_PARAMS = ['c', 'code', 'slug', 'u'];
const NAME_PARAMS = ['to', 'guest', 'nama'];
const GUEST_KEYS = {
  stored: STORAGE_KEY,
  details: (code: string) => `wedding_guest_details_${code}`,
  rsvpEdited: (name: string) => `wedding_rsvp_edited_${name.trim().toLowerCase()}`,
};

/** Everything the page keeps about a guest code: their saved login, address details, per-device RSVP memory and cached answers. */
export async function forgetGuest(code: string) {
  const clean = code.trim().toUpperCase();
  const stored = loadStoredGuest();
  try {
    if (stored?.slug === clean) {
      localStorage.removeItem(GUEST_KEYS.stored);
      localStorage.removeItem(GUEST_KEYS.rsvpEdited(stored.name));
    }
    localStorage.removeItem(GUEST_KEYS.details(clean));
  } catch {
    // Storage blocked: nothing was saved there either.
  }
  // Cached server answers asked for with this code (guest book "mine", camera pages), kept for offline use.
  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      for (const name of names.filter((n) => n.startsWith('api-'))) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          const params = new URL(request.url).searchParams;
          if ([...params.values()].some((v) => v.trim().toUpperCase() === clean)) await cache.delete(request);
        }
      }
    }
  } catch {
    // The cache is a convenience; the next online visit rebuilds it.
  }
  // The link in the address bar carries the refused code and the name that went with it.
  try {
    const url = new URL(window.location.href);
    const had = [...CODE_PARAMS, ...NAME_PARAMS].some((k) => url.searchParams.has(k));
    for (const k of [...CODE_PARAMS, ...NAME_PARAMS]) url.searchParams.delete(k);
    if (had) window.history.replaceState({}, '', url.toString());
  } catch {
    // Not in a browser window.
  }
}
