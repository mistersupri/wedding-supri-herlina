import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createServices } from '../../server/app.js';
import { freshServices } from '../support/app.js';

let ctx: Awaited<ReturnType<typeof freshServices>>;
let clock: number;
let calls: { path: string; body?: any }[];
let state: string;
let unknownNumbers: Set<string>;
let sendError: { status: number; message?: string } | null;
let wa: ReturnType<typeof createServices>['whatsapp'];

const WIB = (iso: string) => new Date(`${iso}+07:00`).getTime();
const advance = (sec: number) => (clock += sec * 1000);

const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
  const path = String(url).replace('https://evo.test', '');
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  calls.push({ path, body });
  const reply = (status: number, json: unknown) => new Response(JSON.stringify(json), { status });
  if (path.startsWith('/instance/connectionState')) return reply(200, { instance: { instanceName: 'main', state } });
  if (path.startsWith('/chat/whatsappNumbers')) return reply(200, body.numbers.map((n: string) => ({ number: n, exists: !unknownNumbers.has(n) })));
  if (path.startsWith('/message/sendText')) return sendError ? reply(sendError.status, { message: sendError.message }) : reply(201, { key: { id: 'x' } });
  return reply(404, {});
}) as typeof fetch;

const addGuests = async (n: number) => {
  const ids: { guestId: string; message: string }[] = [];
  for (let i = 0; i < n; i++) {
    const g = await ctx.services.guests.create({ name: `Tamu ${i + 1}`, phone: `0812-0000-${String(1000 + i)}` });
    ids.push({ guestId: g.id, message: `Halo ${g.name}` });
  }
  return ids;
};

beforeEach(async () => {
  ctx = await freshServices();
  clock = WIB('2027-01-10T10:00:00');
  calls = [];
  state = 'open';
  unknownNumbers = new Set();
  sendError = null;
  wa = createServices(ctx.db, { whatsappFetch: fakeFetch, now: () => new Date(clock), random: () => 0.5 }).whatsapp;
  await wa.saveSettings({ baseUrl: 'https://evo.test/', instance: 'main', apiKey: 'secret-key', minDelaySec: 30, maxDelaySec: 90, batchSize: 3, batchPauseMin: 10, dailyLimit: 40, warmup: false });
});
afterAll(async () => ctx?.db.$disconnect());

const sends = () => calls.filter((c) => c.path.startsWith('/message/sendText'));

describe('settings', () => {
  it('keeps the key on the server and never lets pacing go below the safe floor', async () => {
    const saved = await wa.saveSettings({ minDelaySec: 1, maxDelaySec: 2, dailyLimit: 9999, batchSize: 500 });
    expect(saved).toMatchObject({ baseUrl: 'https://evo.test', hasApiKey: true, minDelaySec: 20, maxDelaySec: 20, dailyLimit: 150, batchSize: 50 });
    expect(JSON.stringify(saved)).not.toContain('secret-key');
    await expect(wa.saveSettings({ startHour: 20, endHour: 8 })).rejects.toMatchObject({ status: 400 });
    await expect(wa.saveSettings({ baseUrl: 'ftp://x' })).rejects.toMatchObject({ status: 400 });
    // An empty key field leaves the saved key alone.
    expect((await wa.saveSettings({ apiKey: '' })).hasApiKey).toBe(true);
  });
});

describe('queue', () => {
  it('skips guests without a usable number and guests already waiting', async () => {
    const list = await addGuests(2);
    const nobody = await ctx.services.guests.create({ name: 'Tanpa Nomor' });
    const first = await wa.enqueue([...list, { guestId: nobody.id, message: 'hi' }]);
    expect(first).toEqual({ queued: 2, alreadyQueued: 0, noPhone: 1 });
    expect(await wa.enqueue(list)).toEqual({ queued: 0, alreadyQueued: 2, noPhone: 0 });
  });
});

describe('sending', () => {
  it('waits a random time first, then one message per interval, resting after each batch', async () => {
    await wa.enqueue(await addGuests(5));
    await wa.start();
    expect(await wa.tick()).toBe('waiting');
    expect(sends()).toHaveLength(0);

    advance(61); // random = 0.5 -> 60s wait
    expect(await wa.tick()).toBe('sent');
    expect(await wa.tick()).toBe('waiting'); // the next one is not due yet
    advance(61);
    expect(await wa.tick()).toBe('sent');
    advance(61);
    expect(await wa.tick()).toBe('resting'); // third of a batch of three
    advance(61);
    expect(await wa.tick()).toBe('waiting'); // still resting (10 min)
    advance(10 * 60);
    expect(await wa.tick()).toBe('sent');
    expect(sends()).toHaveLength(4);
    expect(sends()[0].body).toMatchObject({ number: '6281200001000', text: 'Halo Tamu 1' });
    expect(sends()[0].body.delay).toBeGreaterThan(1000);
    // Sent guests are marked as sent in the guest list.
    const page = await ctx.services.guests.page({ sent: 'SENT' });
    expect(page.data).toHaveLength(4);
  });

  it('stays inside the sending hours', async () => {
    clock = WIB('2027-01-10T21:00:00');
    await wa.enqueue(await addGuests(1));
    await wa.start();
    advance(120);
    expect(await wa.tick()).toBe('waiting');
    expect(sends()).toHaveLength(0);
    const next = new Date((await wa.status()).nextSendAt!).getTime();
    expect(next).toBe(WIB('2027-01-11T08:00:00'));
  });

  it('stops for the day at the daily limit, and warm-up starts smaller', async () => {
    await wa.saveSettings({ dailyLimit: 2, batchSize: 50 });
    await wa.enqueue(await addGuests(3));
    await wa.start();
    for (let i = 0; i < 2; i++) {
      advance(91);
      expect(await wa.tick()).toBe('sent');
    }
    advance(91);
    expect(await wa.tick()).toBe('waiting');
    expect(new Date((await wa.status()).nextSendAt!).getTime()).toBe(WIB('2027-01-11T08:00:00'));
    expect(sends()).toHaveLength(2);

    await wa.saveSettings({ dailyLimit: 100, warmup: true });
    expect((await wa.status()).allowedToday).toBe(15); // first send was today
    clock = WIB('2027-01-12T09:00:00');
    expect((await wa.status()).allowedToday).toBe(35); // two days later: 15 + 2 x 10
  });

  it('skips numbers that are not on WhatsApp without sending anything', async () => {
    const list = await addGuests(2);
    unknownNumbers.add('6281200001000');
    await wa.enqueue(list);
    await wa.start();
    advance(91);
    expect(await wa.tick()).toBe('skipped');
    expect(sends()).toHaveLength(0);
    advance(10);
    expect(await wa.tick()).toBe('sent');
    expect((await wa.status()).counts).toMatchObject({ SKIPPED: 1, SENT: 1 });
  });

  it('pauses as soon as WhatsApp is disconnected or the key is refused', async () => {
    await wa.enqueue(await addGuests(2));
    await wa.start();
    state = 'close';
    advance(91);
    expect(await wa.tick()).toBe('paused');
    expect((await wa.status())).toMatchObject({ state: 'paused', pausedReason: expect.stringContaining('tidak tersambung') });
    expect(sends()).toHaveLength(0);

    state = 'open';
    sendError = { status: 401 };
    await wa.start();
    advance(91);
    expect(await wa.tick()).toBe('paused');
    expect((await wa.status()).pausedReason).toContain('API key');
    expect((await wa.status()).counts.QUEUED).toBe(2); // nothing was lost
  });

  it('pauses after three failures in a row and can retry them', async () => {
    await wa.enqueue(await addGuests(4));
    await wa.start();
    sendError = { status: 500, message: 'boom' };
    for (const expected of ['failed', 'failed', 'paused']) {
      advance(91);
      expect(await wa.tick()).toBe(expected);
    }
    expect((await wa.status()).counts).toMatchObject({ FAILED: 3, QUEUED: 1 });
    expect(await wa.retryFailed()).toEqual({ count: 3 });
    expect((await wa.status()).counts).toMatchObject({ FAILED: 0, QUEUED: 4 });
  });

  it('cancel empties the queue but keeps what was already sent', async () => {
    await wa.enqueue(await addGuests(3));
    await wa.start();
    advance(61);
    await wa.tick();
    const status = await wa.cancel();
    expect(status).toMatchObject({ state: 'idle', counts: { QUEUED: 0, SENT: 1 } });
  });
});
