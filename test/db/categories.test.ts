import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { freshServices } from '../support/app.js';

let ctx: Awaited<ReturnType<typeof freshServices>>;
const cats = () => ctx.services.categories;

beforeEach(async () => {
  ctx = await freshServices();
  await ctx.db.invitedGuest.deleteMany();
  await ctx.db.guestCategory.deleteMany();
});
afterAll(async () => ctx?.db.$disconnect());

describe('guest categories', () => {
  it('lists the categories guests already use, each with a link token and a count', async () => {
    await ctx.services.guests.create({ name: 'A', category: 'Keluarga' });
    await ctx.services.guests.create({ name: 'B', category: 'keluarga' });
    await ctx.services.guests.create({ name: 'C', category: 'Sahabat' });
    const list = await cats().list();
    expect(list.map((c) => [c.name.toLowerCase(), c.guestCount])).toEqual([['keluarga', 2], ['sahabat', 1]]);
    expect(list[0].token.length).toBeGreaterThanOrEqual(8);
    // Asking again gives the same tokens.
    expect((await cats().list())[0].token).toBe(list[0].token);
  });

  it('adds a category even when nobody is in it, and refuses a repeat', async () => {
    const made = await cats().create({ name: '  Tetangga  ' });
    expect(made).toMatchObject({ name: 'Tetangga', guestCount: 0 });
    await expect(cats().create({ name: 'tetangga' })).rejects.toMatchObject({ status: 409 });
    await expect(cats().create({ name: '  ' })).rejects.toMatchObject({ status: 400 });
    expect((await cats().list()).map((c) => c.name)).toContain('Tetangga');
  });

  it('renames a category together with its guests', async () => {
    const g = await ctx.services.guests.create({ name: 'A', category: 'Sahabat' });
    const [cat] = await cats().list();
    await cats().rename(cat.id, { name: 'Teman Dekat' });
    expect((await ctx.services.guests.page({})).data.find((x) => x.id === g.id)!.category).toBe('Teman Dekat');
    const other = await cats().create({ name: 'VIP' });
    await expect(cats().rename(other.id, { name: 'teman dekat' })).rejects.toMatchObject({ status: 409 });
  });

  it('deletes a category and moves its guests to another one', async () => {
    const g = await ctx.services.guests.create({ name: 'A', category: 'Rekan' });
    const umum = await cats().create({ name: 'Umum' });
    const rekan = (await cats().list()).find((c) => c.name === 'Rekan')!;
    await expect(cats().remove(rekan.id, {})).rejects.toMatchObject({ status: 400 });
    expect(await cats().remove(rekan.id, { moveTo: 'umum' })).toEqual({ moved: 1 });
    expect((await ctx.services.guests.page({})).data.find((x) => x.id === g.id)!.category).toBe('Umum');
    expect((await cats().list()).map((c) => c.id)).toEqual([umum.id]);
  });

  it('a category link lists only its names, and picking one works like the code', async () => {
    const a = await ctx.services.guests.create({ name: 'Andi', category: 'Keluarga' });
    await ctx.services.guests.create({ name: 'Budi', category: 'Sahabat' });
    const keluarga = (await cats().list()).find((c) => c.name === 'Keluarga')!;
    const sahabat = (await cats().list()).find((c) => c.name === 'Sahabat')!;

    const info = await cats().linkInfo(keluarga.token);
    expect(info).toEqual({ name: 'Keluarga', guests: [{ id: a.id, name: 'Andi' }] });
    expect(JSON.stringify(info)).not.toContain(a.slug);
    await expect(cats().linkInfo('salah-token-xx')).rejects.toMatchObject({ status: 404 });

    const picked = await cats().pick(keluarga.token, a.id, 'hp-1');
    expect(picked).toMatchObject({ isValid: true, guest: { name: 'Andi', slug: a.slug } });
    // A name from another category cannot be picked through this link.
    const budi = (await ctx.services.guests.page({})).data.find((g) => g.name === 'Budi')!;
    await expect(cats().pick(keluarga.token, budi.id, 'hp-1')).rejects.toMatchObject({ status: 400 });
    expect((await cats().pick(sahabat.token, budi.id, 'hp-1')).isValid).toBe(true);
  });

  it('follows the one-device rule when a name is picked', async () => {
    const a = await ctx.services.guests.create({ name: 'Andi', category: 'Keluarga' });
    await ctx.services.invitation.saveTheme({ singleDevice: true });
    const cat = (await cats().list())[0];
    expect(await cats().pick(cat.token, a.id, 'hp-1')).toMatchObject({ isValid: true });
    expect(await cats().pick(cat.token, a.id, 'hp-2')).toMatchObject({ isValid: false, deviceLocked: true });
  });

  it('a renewed link invalidates the old one', async () => {
    await ctx.services.guests.create({ name: 'A', category: 'Keluarga' });
    const cat = (await cats().list())[0];
    const renewed = await cats().renewLink(cat.id);
    expect(renewed.token).not.toBe(cat.token);
    await expect(cats().linkInfo(cat.token)).rejects.toMatchObject({ status: 404 });
    await expect(cats().linkInfo(renewed.token)).resolves.toMatchObject({ name: 'Keluarga' });
  });
});
