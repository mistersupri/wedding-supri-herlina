import type { Db } from '../infrastructure/prisma.js';
import type { WhatsappItemStatus } from '../../shared/types.js';

export interface WhatsappConfig {
  baseUrl: string;
  instance: string;
  apiKey: string;
  minDelaySec: number;
  maxDelaySec: number;
  batchSize: number;
  batchPauseMin: number;
  dailyLimit: number;
  warmup: boolean;
  startHour: number;
  endHour: number;
  checkNumbers: boolean;
}

export interface WhatsappRun {
  state: 'idle' | 'running' | 'paused';
  pausedReason: string;
  nextSendAt: Date | null;
  sentInBatch: number;
  consecutiveFailures: number;
}

export interface BlastItem {
  id: string;
  guestId: string;
  guestName: string;
  phone: string;
  message: string;
  status: WhatsappItemStatus;
  error: string;
  createdAt: Date;
  sentAt: Date | null;
}

type SettingRow = Awaited<ReturnType<Db['whatsappSetting']['create']>>;
type ItemRow = Awaited<ReturnType<Db['whatsappBlastItem']['create']>>;

const toItem = (r: ItemRow): BlastItem => ({ ...r, status: r.status as WhatsappItemStatus });
const toRun = (r: SettingRow): WhatsappRun => ({
  state: (['running', 'paused'].includes(r.state) ? r.state : 'idle') as WhatsappRun['state'],
  pausedReason: r.pausedReason,
  nextSendAt: r.nextSendAt,
  sentInBatch: r.sentInBatch,
  consecutiveFailures: r.consecutiveFailures,
});
const CONFIG_KEYS = ['baseUrl', 'instance', 'apiKey', 'minDelaySec', 'maxDelaySec', 'batchSize', 'batchPauseMin', 'dailyLimit', 'warmup', 'startHour', 'endHour', 'checkNumbers'] as const;

export function whatsappRepository(db: Db) {
  const row = async () => db.whatsappSetting.upsert({ where: { id: 'main' }, create: { id: 'main' }, update: {} });
  return {
    async config(): Promise<WhatsappConfig> {
      const r = await row();
      return Object.fromEntries(CONFIG_KEYS.map((k) => [k, r[k]])) as unknown as WhatsappConfig;
    },
    async saveConfig(patch: Partial<WhatsappConfig>): Promise<WhatsappConfig> {
      await db.whatsappSetting.upsert({ where: { id: 'main' }, create: { id: 'main', ...patch }, update: patch });
      return this.config();
    },
    async run(): Promise<WhatsappRun> {
      return toRun(await row());
    },
    async setRun(patch: Partial<WhatsappRun>): Promise<WhatsappRun> {
      return toRun(await db.whatsappSetting.upsert({ where: { id: 'main' }, create: { id: 'main', ...patch }, update: patch }));
    },

    async counts(): Promise<Record<WhatsappItemStatus, number>> {
      const groups = await db.whatsappBlastItem.groupBy({ by: ['status'], _count: { _all: true } });
      const out: Record<WhatsappItemStatus, number> = { QUEUED: 0, SENT: 0, FAILED: 0, SKIPPED: 0 };
      for (const g of groups) out[g.status as WhatsappItemStatus] = g._count._all;
      return out;
    },
    async sentSince(since: Date): Promise<number> {
      return db.whatsappBlastItem.count({ where: { status: 'SENT', sentAt: { gte: since } } });
    },
    async firstSentAt(): Promise<Date | null> {
      return (await db.whatsappBlastItem.findFirst({ where: { status: 'SENT' }, orderBy: { sentAt: 'asc' }, select: { sentAt: true } }))?.sentAt ?? null;
    },
    async recent(take: number): Promise<BlastItem[]> {
      return (await db.whatsappBlastItem.findMany({ where: { status: { not: 'QUEUED' } }, orderBy: { sentAt: 'desc' }, take })).map(toItem);
    },
    async next(): Promise<BlastItem | null> {
      const r = await db.whatsappBlastItem.findFirst({ where: { status: 'QUEUED' }, orderBy: { createdAt: 'asc' } });
      return r ? toItem(r) : null;
    },
    async queuedGuestIds(): Promise<Set<string>> {
      return new Set((await db.whatsappBlastItem.findMany({ where: { status: 'QUEUED' }, select: { guestId: true } })).map((r) => r.guestId));
    },
    async add(items: { guestId: string; guestName: string; phone: string; message: string }[]): Promise<number> {
      // Created one by one, in order, so the queue keeps the order the couple chose.
      let n = 0;
      for (const data of items) {
        await db.whatsappBlastItem.create({ data });
        n++;
      }
      return n;
    },
    async finish(id: string, status: Exclude<WhatsappItemStatus, 'QUEUED'>, error = '', at = new Date()) {
      await db.whatsappBlastItem.update({ where: { id }, data: { status, error, sentAt: at } });
    },
    async requeueFailed(): Promise<number> {
      return (await db.whatsappBlastItem.updateMany({ where: { status: 'FAILED' }, data: { status: 'QUEUED', error: '', sentAt: null } })).count;
    },
    async clearQueued(): Promise<number> {
      return (await db.whatsappBlastItem.deleteMany({ where: { status: 'QUEUED' } })).count;
    },
  };
}

export type WhatsappRepository = ReturnType<typeof whatsappRepository>;
