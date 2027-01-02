import { deviceId, readLocal, writeLocal } from './guestSession.js';
import type {
  AdminUser,
  AttendanceSettings,
  CategoryLinkInfo,
  GuestCategoryInfo,
  WhatsappEnqueueResult,
  WhatsappSettings,
  WhatsappSettingsInput,
  WhatsappStatus,
  AttendanceStatus,
  AuthResponse,
  CameraConfig,
  CameraSettings,
  CMSGeneralData,
  CMSStatsData,
  CoupleProfile,
  GalleryPhoto,
  GiftAccount,
  GuestAccessVerification,
  GuestBulkAction,
  GuestListPage,
  GuestListQuery,
  GuestWish,
  InvitationData,
  InvitedGuest,
  InvitedGuestInput,
  LoveStoryItem,
  PhotoComment,
  PhotoFrameConfig,
  PhotoMoment,
  PresensiCheckInPayload,
  PresensiStats,
  RSVPStats,
  ThemeSettings,
  UploadCategory,
  WeddingEvent,
} from '@shared/types';

const API = '/api';
const TOKEN_KEY = 'wedding_admin_token';
const REFRESH_KEY = 'wedding_admin_refresh_token';

export const AUTH_TOKEN_STORAGE_KEY = TOKEN_KEY;
export const UNAUTHORIZED_EVENT = 'auth:unauthorized';

// --- Token storage ---

function storageGet(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export const getAccessToken = () => storageGet(TOKEN_KEY);
export const getRefreshToken = () => storageGet(REFRESH_KEY);

export function setAuthTokens(accessToken: string, refreshToken?: string) {
  try {
    localStorage.setItem(TOKEN_KEY, accessToken);
    if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
  } catch {
    // Private mode: the session lasts for this tab only.
  }
}

export function clearAuthTokens() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
  } catch {
    // Nothing stored.
  }
}

// --- Transport ---

type Json = Record<string, any>;

export class ApiError extends Error {
  /** The server could not be reached (no signal, server down, proxy error). The request itself may be fine. */
  offline = false;
  /** HTTP status of the answer, when there was one. */
  status?: number;
}

const unreachable = () => Object.assign(new ApiError('Tidak ada koneksi internet. Coba lagi saat sinyal kembali.'), { offline: true });

/** fetch that reports a dead network as an ApiError marked offline, instead of a bare "Failed to fetch". */
async function request(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch {
    throw unreachable();
  }
}

async function parse(res: Response): Promise<Json> {
  const json = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok || json.success === false) {
    // 502, 503 and 504 come from a proxy in front of a server that is down or restarting.
    throw Object.assign(new ApiError(json.message || `Permintaan gagal (${res.status}).`), { offline: [502, 503, 504].includes(res.status), status: res.status });
  }
  return json;
}

const jsonInit = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});

/** Unauthenticated request; resolves to the whole JSON body. */
async function publicRequest(path: string, init?: RequestInit): Promise<Json> {
  const headers = new Headers(init?.headers);
  const device = deviceId();
  if (device) headers.set('X-Device-Id', device);
  return parse(await request(API + path, { ...init, headers }));
}

// One refresh in flight at a time, shared by every request that hit a 401.
let refreshing: Promise<string | null> | null = null;

export function refreshAuthToken(): Promise<string | null> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return Promise.resolve(null);
  refreshing ??= (async () => {
    try {
      const json = await publicRequest('/auth/refresh', jsonInit('POST', { refreshToken }));
      const { accessToken, refreshToken: next } = json.data as AuthResponse;
      setAuthTokens(accessToken, next);
      return accessToken;
    } catch {
      clearAuthTokens();
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

function withToken(init: RequestInit = {}, token: string | null): RequestInit {
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return { ...init, headers };
}

/** Admin request; refreshes the token once on 401 and replays. Resolves to the whole JSON body. */
async function adminRequest(path: string, init?: RequestInit): Promise<Json> {
  let res = await request(API + path, withToken(init, getAccessToken()));
  if (res.status === 401) {
    const token = await refreshAuthToken();
    if (!token) throw new ApiError('Sesi berakhir. Silakan masuk lagi.');
    res = await request(API + path, withToken(init, token));
  }
  return parse(res);
}

const adminData = async <T>(path: string, init?: RequestInit) => (await adminRequest(path, init)).data as T;

/** list/create/update/remove for one CMS collection. */
function collection<T extends { id: string }>(path: string) {
  return {
    list: () => adminData<T[]>(path),
    create: (input: Omit<T, 'id'>) => adminData<T>(path, jsonInit('POST', input)),
    update: (id: string, patch: Partial<T>) => adminData<T>(`${path}/${id}`, jsonInit('PUT', patch)),
    remove: async (id: string) => {
      await adminRequest(`${path}/${id}`, { method: 'DELETE' });
    },
  };
}

const query = (params: Record<string, string | number | undefined>) => {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') qs.set(k, String(v));
  const s = qs.toString();
  return s ? `?${s}` : '';
};

// --- Public API (guests) ---

export const publicApi = {
  invitation: async () => (await publicRequest('/invitation')).data as InvitationData,

  /** Venue addresses, map links and gift accounts; the server answers only for a valid invitation code. */
  guestDetails: async (code: string) => {
    const clean = code.trim().toUpperCase();
    const saved = `wedding_guest_details_${clean}`;
    try {
      const data = (await publicRequest('/public/guest-details', jsonInit('POST', { code: clean }))).data as Pick<InvitationData, 'events' | 'giftInfo'>;
      // Kept on this device, so the venue address and gift accounts are still there with no signal.
      writeLocal(saved, data);
      return data;
    } catch (err) {
      const offline = readLocal<Pick<InvitationData, 'events' | 'giftInfo'> | null>(saved, null);
      if ((err as ApiError).offline && offline) return offline;
      throw err;
    }
  },

  /** Public wishes, plus the caller's own wish when their invitation code is given. */
  guestbook: async (code = ''): Promise<{ data: GuestWish[]; stats: RSVPStats; mine: GuestWish | null }> => {
    const json = await publicRequest(`/public/guestbook${query({ c: code })}`);
    return { data: json.data || [], stats: json.stats, mine: json.mine ?? null };
  },

  submitWish: async (input: {
    guestSlug: string;
    guestName: string;
    relationship: string;
    attendanceStatus: AttendanceStatus;
    numberOfGuests: number;
    message: string;
    voiceUrl?: string | null;
  }) => (await publicRequest('/public/guestbook', jsonInit('POST', input))).data as GuestWish,

  /** Marks the guest present from their own phone. `position` is needed when the couple verifies location. */
  selfCheckIn: async (code: string, position?: { lat: number; lng: number; accuracy?: number }) => {
    const json = await publicRequest('/public/check-in', jsonInit('POST', { code: code.trim().toUpperCase(), position }));
    return { isValid: true, guest: json.guest, message: json.message, alreadyCheckedIn: Boolean(json.alreadyCheckedIn) } as GuestAccessVerification & {
      alreadyCheckedIn: boolean;
    };
  },

  /** Tells the couple this guest opened their invitation. Best effort: a lost ping is never shown to the guest. */
  recordOpen: async (code: string) => {
    await publicRequest('/public/opened', jsonInit('POST', { code: code.trim().toUpperCase() }));
  },

  /** The names a category link offers. Rejects when the link is not known. */
  categoryLink: async (token: string) => (await publicRequest(`/public/category/${encodeURIComponent(token)}`)).data as CategoryLinkInfo,

  /** The visitor of a category link says who they are. Never throws, like `verifyCode`. */
  pickFromCategory: async (token: string, guestId: string): Promise<GuestAccessVerification> => {
    try {
      const json = await publicRequest(`/public/category/${encodeURIComponent(token)}/pick`, jsonInit('POST', { guestId }));
      return { isValid: Boolean(json.isValid), guest: json.guest || null, message: json.message, answered: true, deviceLocked: json.deviceLocked === true };
    } catch (err) {
      return { isValid: false, guest: null, message: (err as Error).message, offline: (err as ApiError).offline === true };
    }
  },

  /** Never throws: a network failure reads as "not verified". */
  verifyCode: async (code: string): Promise<GuestAccessVerification> => {
    try {
      const json = await publicRequest('/public/verify-access', jsonInit('POST', { code: code.trim().toUpperCase() }));
      return { isValid: Boolean(json.isValid), guest: json.guest || null, message: json.message, answered: true, deviceLocked: json.deviceLocked === true };
    } catch (err) {
      // `offline` tells the caller this is "could not check", not "not on the list".
      return { isValid: false, guest: null, message: (err as Error).message, offline: (err as ApiError).offline === true };
    }
  },

  photoMoments: async (params: { guestName?: string; guestSlug?: string; page: number; limit: number }) => {
    const json = await publicRequest(`/public/photo-moments${query(params)}`);
    return {
      data: (json.data || []) as PhotoMoment[],
      userCount: Number(json.userCount) || 0,
      total: Number(json.total) || 0,
      hasMore: Boolean(json.hasMore),
    };
  },

  reactPhotoMoment: async (id: string, emoji: string, action: 'add' | 'remove') => {
    const json = await publicRequest(`/public/photo-moments/${id}/react`, jsonInit('POST', { emoji, action }));
    return { likesCount: Number(json.likesCount) || 0, reactions: (json.reactions || {}) as Record<string, number> };
  },

  frameConfig: async () => (await publicRequest('/public/photo-moments/frame-config')).data as PhotoFrameConfig,

  /** Name-only entry to the camera. Resolves to the name as the guest list spells it; throws the server's reason when refused. */
  enterMoments: async (guestName: string) =>
    ((await publicRequest('/public/photo-moments/enter', jsonInit('POST', { guestName }))).data as { name: string }).name,
  cameraConfig: async () => (await publicRequest('/public/photo-moments/config')).data as CameraConfig,

  photoComments: async (id: string) => (await publicRequest(`/public/photo-moments/${id}/comments`)).data as PhotoComment[],

  addPhotoComment: async (id: string, input: { guestName: string; guestSlug?: string; text: string }) =>
    (await publicRequest(`/public/photo-moments/${id}/comments`, jsonInit('POST', input))).data as PhotoComment,

  screen: async () => {
    const json = await publicRequest('/public/photo-moments/screen');
    return { data: (json.data || []) as PhotoMoment[], total: Number(json.total) || 0 };
  },
};

// --- Auth ---

export const authApi = {
  login: async (username: string, password: string) => {
    const auth = (await publicRequest('/auth/login', jsonInit('POST', { username, password }))).data as AuthResponse;
    setAuthTokens(auth.accessToken, auth.refreshToken);
    return auth;
  },
  me: () => adminData<AdminUser>('/auth/me'),
  logout: async () => {
    await fetch(`${API}/auth/logout`, { method: 'POST' }).catch(() => undefined);
    clearAuthTokens();
  },
  changePassword: async (currentPassword: string, newPassword: string) =>
    (await adminRequest('/auth/change-password', jsonInit('POST', { currentPassword, newPassword }))).message as string,
};

// --- CMS API (admin) ---

export const cmsApi = {
  stats: () => adminData<CMSStatsData>('/cms/stats'),
  general: () => adminData<CMSGeneralData>('/cms/general'),
  exportGuests: () => downloadAdminFile('/cms/export/guests.csv', 'daftar-tamu.csv'),
  exportWishes: () => downloadAdminFile('/cms/export/wishes.csv', 'ucapan-rsvp.csv'),
  resetDemo: () => adminData<InvitationData>('/admin/reset-default', jsonInit('POST', { confirm: 'RESET' })),

  couple: {
    get: () => adminData<CoupleProfile>('/cms/couple'),
    save: (input: Partial<CoupleProfile>) => adminData<CoupleProfile>('/cms/couple', jsonInit('PUT', input)),
  },
  theme: {
    get: () => adminData<ThemeSettings>('/cms/theme'),
    save: (input: Partial<ThemeSettings>) => adminData<ThemeSettings>('/cms/theme', jsonInit('PUT', input)),
  },

  categories: {
    list: () => adminData<GuestCategoryInfo[]>('/cms/guest-categories'),
    create: (name: string) => adminData<GuestCategoryInfo>('/cms/guest-categories', jsonInit('POST', { name })),
    rename: (id: string, name: string) => adminData<GuestCategoryInfo>(`/cms/guest-categories/${id}`, jsonInit('PUT', { name })),
    remove: (id: string, moveTo: string) => adminData<{ moved: number }>(`/cms/guest-categories/${id}`, jsonInit('DELETE', { moveTo })),
    renewLink: (id: string) => adminData<GuestCategoryInfo>(`/cms/guest-categories/${id}/renew-link`, jsonInit('POST')),
  },

  whatsapp: {
    settings: () => adminData<WhatsappSettings>('/cms/whatsapp/settings'),
    saveSettings: (input: WhatsappSettingsInput) => adminData<WhatsappSettings>('/cms/whatsapp/settings', jsonInit('PUT', input)),
    status: () => adminData<WhatsappStatus>('/cms/whatsapp/status'),
    test: () => adminData<{ connected: boolean; state: string }>('/cms/whatsapp/test', jsonInit('POST')),
    enqueue: (items: { guestId: string; message: string }[]) => adminData<WhatsappEnqueueResult>('/cms/whatsapp/enqueue', jsonInit('POST', { items })),
    start: () => adminData<WhatsappStatus>('/cms/whatsapp/start', jsonInit('POST')),
    pause: () => adminData<WhatsappStatus>('/cms/whatsapp/pause', jsonInit('POST')),
    cancel: () => adminData<WhatsappStatus>('/cms/whatsapp/cancel', jsonInit('POST')),
    retry: () => adminData<{ count: number }>('/cms/whatsapp/retry', jsonInit('POST')),
  },

  attendance: {
    get: () => adminData<AttendanceSettings>('/cms/attendance-settings'),
    save: (input: Partial<AttendanceSettings>) => adminData<AttendanceSettings>('/cms/attendance-settings', jsonInit('PUT', input)),
  },

  events: collection<WeddingEvent>('/cms/events'),
  stories: collection<LoveStoryItem>('/cms/stories'),
  gifts: collection<GiftAccount>('/cms/gifts'),
  gallery: {
    ...collection<GalleryPhoto>('/cms/gallery'),
    createMany: (photos: Omit<GalleryPhoto, 'id'>[]) => adminData<GalleryPhoto[]>('/cms/gallery/batch', jsonInit('POST', { photos })),
  },

  wishes: {
    list: async (status: string, search: string): Promise<{ data: GuestWish[]; stats: RSVPStats }> => {
      const json = await adminRequest(`/cms/guests${query({ status, search })}`);
      return { data: json.data || [], stats: json.stats };
    },
    reply: (id: string, reply: string) => adminData<GuestWish>(`/cms/guests/${id}/reply`, jsonInit('PUT', { reply })),
    toggleVisibility: (id: string) => adminData<GuestWish>(`/cms/guests/${id}/visibility`, { method: 'PUT' }),
    remove: async (id: string) => {
      await adminRequest(`/cms/guests/${id}`, { method: 'DELETE' });
    },
  },

  invitedGuests: {
    list: async (filter = 'ALL', search = ''): Promise<{ data: InvitedGuest[]; stats: PresensiStats }> => {
      const json = await adminRequest(`/cms/invited-guests${query({ filter, search })}`);
      return { data: json.data || [], stats: json.stats };
    },
    create: (input: InvitedGuestInput) => adminData<InvitedGuest>('/cms/invited-guests', jsonInit('POST', input)),
    /** One page of the list, filtered and sorted on the server. */
    page: async (q: GuestListQuery): Promise<GuestListPage> =>
      (await adminRequest(`/cms/invited-guests${query({ ...q, page: q.page ?? 1 })}`)) as unknown as GuestListPage,
    bulk: (ids: string[], op: GuestBulkAction) => adminData<{ count: number }>('/cms/invited-guests/bulk', jsonInit('POST', { ids, ...op })),
    createMany: (guests: InvitedGuestInput[], skipDuplicates = false) =>
      adminRequest('/cms/invited-guests/batch', jsonInit('POST', { guests, skipDuplicates })).then(
        (json) => ({ created: json.data as InvitedGuest[], skipped: Number(json.skipped) || 0, message: String(json.message || '') }),
      ),
    update: (id: string, patch: Partial<InvitedGuest>) => adminData<InvitedGuest>(`/cms/invited-guests/${id}`, jsonInit('PUT', patch)),
    remove: async (id: string) => {
      await adminRequest(`/cms/invited-guests/${id}`, { method: 'DELETE' });
    },
    markSent: (ids: string[], sentStatus: boolean) =>
      adminData<{ updatedCount: number }>('/cms/invited-guests/batch-sent', jsonInit('POST', { ids, sentStatus })),
    checkIn: async (input: PresensiCheckInPayload) => {
      const json = await adminRequest('/cms/presensi/check-in', jsonInit('POST', input));
      return json as unknown as { guest: InvitedGuest; alreadyCheckedIn: boolean; message: string; stats: PresensiStats };
    },
    undoCheckIn: async (guestId: string) => {
      const json = await adminRequest('/cms/presensi/undo', jsonInit('POST', { guestId }));
      return json as unknown as { guest: InvitedGuest; message: string; stats: PresensiStats };
    },
  },

  photoMoments: {
    list: () => adminData<PhotoMoment[]>('/cms/photo-moments'),
    comments: (id: string) => adminData<PhotoComment[]>(`/cms/photo-moments/${id}/comments`),
    remove: async (id: string) => {
      await adminRequest(`/cms/photo-moments/${id}`, { method: 'DELETE' });
    },
    frame: () => adminData<PhotoFrameConfig>('/cms/photo-moments/frame-config'),
    saveFrame: (input: Partial<PhotoFrameConfig>) => adminData<PhotoFrameConfig>('/cms/photo-moments/frame-config', jsonInit('PUT', input)),
    settings: () => adminData<CameraSettings>('/cms/photo-moments/settings'),
    saveSettings: (input: Partial<CameraSettings>) => adminData<CameraSettings>('/cms/photo-moments/settings', jsonInit('PUT', input)),
    approveAll: () => adminData<{ count: number }>('/cms/photo-moments/approve-all', { method: 'POST' }),
    downloadZip: downloadPhotosZip,
    approve: (id: string, approved: boolean) => adminData<PhotoMoment>(`/cms/photo-moments/${id}/approval`, jsonInit('PUT', { approved })),
    removeComment: async (id: string) => {
      await adminRequest(`/cms/photo-moments/comments/${id}`, { method: 'DELETE' });
    },
  },
};

/** Downloads a protected file (CSV, ZIP) with the admin token and hands it to the browser as a save-as. */
export async function downloadAdminFile(path: string, fallbackName: string) {
  let res = await fetch(API + path, withToken(undefined, getAccessToken()));
  if (res.status === 401) {
    const token = await refreshAuthToken();
    if (!token) throw new ApiError('Sesi berakhir. Silakan masuk lagi.');
    res = await fetch(API + path, withToken(undefined, token));
  }
  if (!res.ok) throw new ApiError((await res.json().catch(() => ({}))).message || `Unduhan gagal (${res.status}).`);
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Asks for a short-lived ticket, then lets the browser stream the ZIP straight to disk (no memory spike for big albums). */
export async function downloadPhotosZip(includeHidden: boolean) {
  const { ticket } = (await adminRequest('/cms/export/photos-ticket', { method: 'POST' })) as { ticket: string };
  const link = Object.assign(document.createElement('a'), {
    href: `${API}/export/photos.zip${query({ t: ticket, include: includeHidden ? 'all' : '' })}`,
    download: 'foto-tamu.zip',
  });
  document.body.appendChild(link);
  link.click();
  link.remove();
}

// --- File uploads ---

/** Uploads one file. Guests may only use the "moments" and "voice" categories; anything else sends the admin token. */
export async function uploadFile(file: File, category: UploadCategory): Promise<string> {
  const body = new FormData();
  body.append('file', file);
  const path = `/upload${query({ category })}`;
  const json =
    category === 'moments' || category === 'voice' ? await publicRequest(path, { method: 'POST', body }) : await adminRequest(path, { method: 'POST', body });
  return json.url as string;
}

/**
 * Admin upload with progress. `onProgress` gets 0..1 while the bytes go up. Refreshes an expired session
 * once and sends the file again. `signal` cancels the transfer.
 */
export function uploadFileWithProgress(file: Blob, name: string, category: UploadCategory, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<string> {
  const send = (token: string | null) =>
    new Promise<{ status: number; json: Json }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API}/upload${query({ category })}`);
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        let json: Json = {};
        try {
          json = JSON.parse(xhr.responseText);
        } catch {
          // Not JSON (a proxy error page): the status below says what happened.
        }
        resolve({ status: xhr.status, json });
      };
      xhr.onerror = () => reject(unreachable());
      xhr.onabort = () => reject(Object.assign(new ApiError('Unggahan dibatalkan.'), { aborted: true }));
      signal?.addEventListener('abort', () => xhr.abort(), { once: true });
      const body = new FormData();
      body.append('file', file, name);
      xhr.send(body);
    });

  return (async () => {
    let res = await send(getAccessToken());
    if (res.status === 401) {
      const token = await refreshAuthToken();
      if (!token) throw new ApiError('Sesi berakhir. Silakan masuk lagi.');
      res = await send(token);
    }
    if (res.status < 200 || res.status >= 300 || !res.json.url) {
      throw Object.assign(new ApiError(res.json.message || `Unggahan gagal (${res.status}).`), { offline: [502, 503, 504].includes(res.status), status: res.status });
    }
    return res.json.url as string;
  })();
}

export async function uploadFiles(files: File[], category: UploadCategory) {
  const body = new FormData();
  files.forEach((f) => body.append('files', f));
  const json = await adminRequest(`/upload/batch${query({ category })}`, { method: 'POST', body });
  return json.files as Array<{ url: string; originalName: string; mimetype: string; size: number }>;
}
