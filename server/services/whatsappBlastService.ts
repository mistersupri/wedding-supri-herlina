import { badRequest } from '../http/http.js';
import { parsePhone } from '../../shared/phone.js';
import type { WhatsappEnqueueResult, WhatsappSettings, WhatsappSettingsInput, WhatsappStatus } from '../../shared/types.js';
import type { invitedGuestRepository } from '../repositories/guestRepositories.js';
import type { WhatsappConfig, WhatsappRepository } from '../repositories/whatsappRepository.js';

/** Floors that no setting can go under: they are what keeps the number from being flagged as a bot. */
export const MIN_DELAY_FLOOR_SEC = 20;
export const MAX_DAILY_LIMIT = 150;
const WARMUP_START = 15;
const WARMUP_STEP = 10;
const FAILURES_BEFORE_PAUSE = 3;
const WIB_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;

type Fetch = typeof fetch;

export interface BlastDeps {
  repo: WhatsappRepository;
  guests: ReturnType<typeof invitedGuestRepository>;
  fetch?: Fetch;
  now?: () => Date;
  /** Random number in [0, 1); replaced in tests. */
  random?: () => number;
}

/** Thrown for answers that mean "stop everything" (bad key, wrong address, WhatsApp logged out), not "this one number failed". */
class ConnectionProblem extends Error {}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v: unknown, fallback: number, min: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Start of the Jakarta calendar day that holds `at`. */
const dayStart = (at: Date) => new Date(Math.floor((at.getTime() + WIB_MS) / DAY_MS) * DAY_MS - WIB_MS);
const wibHour = (at: Date) => new Date(at.getTime() + WIB_MS).getUTCHours();

/**
 * Sends the invitations through a self-hosted Evolution API, slowly: a random wait between messages, a rest after
 * every batch, a daily limit that starts small, sending hours only, and a full stop at the first sign of trouble.
 * The unofficial WhatsApp route can still get a number banned; this only keeps the sending pattern as human as possible.
 */
export function whatsappBlastService(d: BlastDeps) {
  const http: Fetch = d.fetch ?? fetch;
  const now = d.now ?? (() => new Date());
  const random = d.random ?? Math.random;
  let busy = false;

  const isConfigured = (c: WhatsappConfig) => Boolean(c.baseUrl && c.instance && c.apiKey);
  const between = (min: number, max: number) => min + random() * Math.max(0, max - min);
  const publicSettings = (c: WhatsappConfig): WhatsappSettings => {
    const { apiKey, ...rest } = c;
    return { ...rest, hasApiKey: Boolean(apiKey) };
  };

  async function call(c: WhatsappConfig, method: 'GET' | 'POST', path: string, body?: unknown): Promise<any> {
    let res: Response;
    try {
      res = await http(`${c.baseUrl}${path}/${encodeURIComponent(c.instance)}`, {
        method,
        headers: { apikey: c.apiKey, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new ConnectionProblem('Server Evolution API tidak bisa dihubungi.');
    }
    const json = await res.json().catch(() => ({}));
    if ([401, 403, 404].includes(res.status)) {
      throw new ConnectionProblem(res.status === 404 ? 'Alamat atau nama instance Evolution API tidak ditemukan.' : 'API key Evolution API ditolak.');
    }
    if (!res.ok) throw new Error(String(json?.response?.message?.[0] ?? json?.message ?? `Evolution API menjawab ${res.status}.`).slice(0, 200));
    return json;
  }

  const connectionState = async (c: WhatsappConfig) => {
    const json = await call(c, 'GET', '/instance/connectionState');
    return String(json?.instance?.state ?? json?.state ?? 'unknown');
  };

  /** How many messages may still go out today. Warm-up starts at 15 and adds 10 for every day since the first send. */
  async function allowedToday(c: WhatsappConfig) {
    if (!c.warmup) return c.dailyLimit;
    const first = await d.repo.firstSentAt();
    const days = first ? Math.max(0, Math.round((dayStart(now()).getTime() - dayStart(first).getTime()) / DAY_MS)) : 0;
    return Math.min(c.dailyLimit, WARMUP_START + WARMUP_STEP * days);
  }

  /** The next moment inside the sending hours that is at or after `from`, on the day `dayOffset` days away when told so. */
  const nextWindow = (c: WhatsappConfig, from: Date, forceTomorrow: boolean) => {
    const base = dayStart(from).getTime();
    const todayStart = base + c.startHour * 3_600_000;
    if (!forceTomorrow && from.getTime() < todayStart) return new Date(todayStart);
    return new Date(base + DAY_MS + c.startHour * 3_600_000);
  };

  return {
    async settings(): Promise<WhatsappSettings> {
      return publicSettings(await d.repo.config());
    },

    async saveSettings(input: WhatsappSettingsInput): Promise<WhatsappSettings> {
      const cur = await d.repo.config();
      let baseUrl = input.baseUrl === undefined ? cur.baseUrl : clean(input.baseUrl, 200).replace(/\/+$/, '');
      if (baseUrl && !/^https?:\/\/[^\s/]+(\/\S*)?$/i.test(baseUrl)) throw badRequest('Alamat Evolution API harus diawali http:// atau https://.');
      const instance = input.instance === undefined ? cur.instance : clean(input.instance, 80);
      if (instance && !/^[A-Za-z0-9._-]+$/.test(instance)) throw badRequest('Nama instance hanya boleh huruf, angka, titik, minus, dan garis bawah.');
      const typedKey = clean(input.apiKey, 300);
      const apiKey = input.clearApiKey ? '' : typedKey || cur.apiKey;

      const minDelaySec = int(input.minDelaySec, cur.minDelaySec, MIN_DELAY_FLOOR_SEC, 600);
      const maxDelaySec = Math.max(minDelaySec, int(input.maxDelaySec, cur.maxDelaySec, MIN_DELAY_FLOOR_SEC, 1800));
      const startHour = int(input.startHour, cur.startHour, 0, 23);
      const endHour = int(input.endHour, cur.endHour, 1, 24);
      if (endHour <= startHour) throw badRequest('Jam selesai harus setelah jam mulai.');
      const saved = await d.repo.saveConfig({
        baseUrl,
        instance,
        apiKey,
        minDelaySec,
        maxDelaySec,
        batchSize: int(input.batchSize, cur.batchSize, 1, 50),
        batchPauseMin: int(input.batchPauseMin, cur.batchPauseMin, 3, 180),
        dailyLimit: int(input.dailyLimit, cur.dailyLimit, 1, MAX_DAILY_LIMIT),
        warmup: typeof input.warmup === 'boolean' ? input.warmup : cur.warmup,
        startHour,
        endHour,
        checkNumbers: typeof input.checkNumbers === 'boolean' ? input.checkNumbers : cur.checkNumbers,
      });
      return publicSettings(saved);
    },

    /** Is the WhatsApp number behind the instance connected right now? */
    async testConnection(): Promise<{ connected: boolean; state: string }> {
      const c = await d.repo.config();
      if (!isConfigured(c)) throw badRequest('Isi alamat, nama instance, dan API key dulu.');
      try {
        const state = await connectionState(c);
        return { connected: state === 'open', state };
      } catch (err) {
        throw badRequest((err as Error).message);
      }
    },

    async status(): Promise<WhatsappStatus> {
      const [c, run, counts, recent] = await Promise.all([d.repo.config(), d.repo.run(), d.repo.counts(), d.repo.recent(8)]);
      const sentToday = await d.repo.sentSince(dayStart(now()));
      const allowed = await allowedToday(c);
      const avgSec = (c.minDelaySec + c.maxDelaySec) / 2;
      // A day holds at most `allowed` messages and also at most what the sending hours can fit, pauses included.
      const perBatchSec = c.batchSize * avgSec + c.batchPauseMin * 60;
      const byHours = Math.floor(((c.endHour - c.startHour) * 3600) / perBatchSec) * c.batchSize || 1;
      // Day by day: today's remainder first, then a limit that keeps rising during warm-up.
      let left = counts.QUEUED;
      let days = 0;
      while (left > 0 && days < 90) {
        const cap = days === 0 ? Math.max(0, allowed - sentToday) : c.warmup ? Math.min(c.dailyLimit, allowed + WARMUP_STEP * days) : c.dailyLimit;
        left -= Math.min(byHours, cap);
        days++;
      }
      return {
        configured: isConfigured(c),
        state: run.state,
        pausedReason: run.pausedReason,
        counts,
        sentToday,
        allowedToday: allowed,
        nextSendAt: run.nextSendAt ? run.nextSendAt.toISOString() : null,
        estimatedDays: counts.QUEUED ? Math.max(1, days) : 0,
        recent: recent.map((r) => ({ id: r.id, guestName: r.guestName, status: r.status, error: r.error, at: (r.sentAt ?? r.createdAt).toISOString() })),
      };
    },

    /** Adds messages the browser has already written (template filled in) for these guests. */
    async enqueue(input: unknown): Promise<WhatsappEnqueueResult> {
      const list = Array.isArray(input) ? (input as { guestId?: unknown; message?: unknown }[]) : [];
      if (!list.length) throw badRequest('Tidak ada pesan untuk dimasukkan ke antrean.');
      if (list.length > 2000) throw badRequest('Terlalu banyak sekaligus. Masukkan paling banyak 2000 tamu.');
      const waiting = await d.repo.queuedGuestIds();
      const out: WhatsappEnqueueResult = { queued: 0, alreadyQueued: 0, noPhone: 0 };
      const rows: { guestId: string; guestName: string; phone: string; message: string }[] = [];
      for (const item of list) {
        const id = clean(item?.guestId, 60);
        const message = typeof item?.message === 'string' ? item.message.trim().slice(0, 3000) : '';
        const guest = id ? await d.guests.findById(id) : null;
        if (!guest || !message) continue;
        if (waiting.has(guest.id)) {
          out.alreadyQueued++;
          continue;
        }
        const phone = parsePhone(guest.phone)?.international;
        if (!phone) {
          out.noPhone++;
          continue;
        }
        waiting.add(guest.id);
        rows.push({ guestId: guest.id, guestName: guest.name, phone, message });
      }
      out.queued = await d.repo.add(rows);
      return out;
    },

    /** Begins (or resumes) sending. The first message goes out after a normal wait, not at once. */
    async start(): Promise<WhatsappStatus> {
      const c = await d.repo.config();
      if (!isConfigured(c)) throw badRequest('Isi pengaturan koneksi Evolution API dulu.');
      if (!(await d.repo.counts()).QUEUED) throw badRequest('Antrean kosong. Masukkan tamu ke antrean dulu.');
      await d.repo.setRun({
        state: 'running',
        pausedReason: '',
        consecutiveFailures: 0,
        nextSendAt: new Date(now().getTime() + between(c.minDelaySec, c.maxDelaySec) * 1000),
      });
      return this.status();
    },

    async pause(reason = ''): Promise<WhatsappStatus> {
      await d.repo.setRun({ state: 'paused', pausedReason: reason, nextSendAt: null });
      return this.status();
    },

    /** Stops and empties the queue. Messages already sent stay as they are. */
    async cancel(): Promise<WhatsappStatus> {
      await d.repo.clearQueued();
      await d.repo.setRun({ state: 'idle', pausedReason: '', nextSendAt: null, sentInBatch: 0, consecutiveFailures: 0 });
      return this.status();
    },

    async retryFailed(): Promise<{ count: number }> {
      return { count: await d.repo.requeueFailed() };
    },

    /**
     * One step of the sender, called every few seconds. Does nothing until the planned time; then sends at most one
     * message and plans the next one. Returns what it did, for the tests.
     */
    async tick(): Promise<'idle' | 'waiting' | 'sent' | 'skipped' | 'failed' | 'resting' | 'paused' | 'done' | 'busy'> {
      if (busy) return 'busy';
      busy = true;
      try {
        const run = await d.repo.run();
        if (run.state !== 'running') return 'idle';
        const t = now();
        if (run.nextSendAt && t < run.nextSendAt) return 'waiting';
        const c = await d.repo.config();
        const stop = async (reason: string) => {
          await d.repo.setRun({ state: 'paused', pausedReason: reason, nextSendAt: null });
          return 'paused' as const;
        };
        if (!isConfigured(c)) return stop('Pengaturan koneksi belum lengkap.');
        const item = await d.repo.next();
        if (!item) {
          await d.repo.setRun({ state: 'idle', pausedReason: '', nextSendAt: null, sentInBatch: 0 });
          return 'done';
        }
        const hour = wibHour(t);
        if (hour < c.startHour || hour >= c.endHour) {
          await d.repo.setRun({ nextSendAt: nextWindow(c, t, hour >= c.endHour) });
          return 'waiting';
        }
        const sentToday = await d.repo.sentSince(dayStart(t));
        if (sentToday >= (await allowedToday(c))) {
          await d.repo.setRun({ nextSendAt: nextWindow(c, t, true) });
          return 'waiting';
        }

        try {
          const state = await connectionState(c);
          if (state !== 'open') return stop(`WhatsApp di instance sedang tidak tersambung (status: ${state}). Sambungkan lagi, lalu lanjutkan.`);
          if (c.checkNumbers) {
            const found = await call(c, 'POST', '/chat/whatsappNumbers', { numbers: [item.phone] });
            const exists = Array.isArray(found) ? found.some((f: { exists?: boolean }) => f?.exists) : true;
            if (!exists) {
              await d.repo.finish(item.id, 'SKIPPED', 'Nomor tidak terdaftar di WhatsApp.', t);
              await d.repo.setRun({ nextSendAt: new Date(t.getTime() + between(4, 9) * 1000) });
              return 'skipped';
            }
          }
          // The "typing…" time grows with the message, like a person writing it.
          const typing = Math.round(Math.min(8000, 1200 + item.message.length * 12 + random() * 1500));
          await call(c, 'POST', '/message/sendText', { number: item.phone, text: item.message, delay: typing });
        } catch (err) {
          if (err instanceof ConnectionProblem) return stop(err.message);
          await d.repo.finish(item.id, 'FAILED', (err as Error).message, t);
          const failures = run.consecutiveFailures + 1;
          if (failures >= FAILURES_BEFORE_PAUSE) {
            await d.repo.setRun({ consecutiveFailures: failures });
            return stop(`Gagal ${failures} kali berturut-turut (${(err as Error).message}). Periksa dulu sebelum melanjutkan.`);
          }
          await d.repo.setRun({ consecutiveFailures: failures, nextSendAt: new Date(t.getTime() + between(c.minDelaySec, c.maxDelaySec) * 1000) });
          return 'failed';
        }

        await d.repo.finish(item.id, 'SENT', '', t);
        await d.guests.markSent([item.guestId], true);
        const inBatch = run.sentInBatch + 1;
        if (inBatch >= c.batchSize) {
          // A rest after every batch, a little different each time.
          const rest = c.batchPauseMin * 60 * (0.8 + random() * 0.5);
          await d.repo.setRun({ sentInBatch: 0, consecutiveFailures: 0, nextSendAt: new Date(t.getTime() + rest * 1000) });
          return 'resting';
        }
        await d.repo.setRun({ sentInBatch: inBatch, consecutiveFailures: 0, nextSendAt: new Date(t.getTime() + between(c.minDelaySec, c.maxDelaySec) * 1000) });
        return 'sent';
      } finally {
        busy = false;
      }
    },

    /** Runs `tick` on a timer for as long as the server lives. */
    startRunner(everyMs = 5000) {
      const timer = setInterval(() => {
        this.tick().catch((err) => console.error('Pengirim WhatsApp gagal:', err));
      }, everyMs);
      timer.unref();
      return () => clearInterval(timer);
    },
  };
}

export type WhatsappBlastService = ReturnType<typeof whatsappBlastService>;
