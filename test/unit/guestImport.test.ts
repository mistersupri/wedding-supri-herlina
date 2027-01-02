import { describe, expect, it } from 'vitest';
import { parseGuestRows, parseGuestLinesWithIssues } from '../../src/components/cms/guests/GuestForm.js';
import { parseDelimited } from '../../src/lib/xlsx.js';

describe('guest import rows', () => {
  it('reads the institution name from its column', () => {
    const { guests } = parseGuestRows([
      ['Nama', 'Nama Instansi'],
      ['Dewi', 'PT Maju Jaya'],
    ]);
    expect(guests[0]).toMatchObject({ name: 'Dewi', organization: 'PT Maju Jaya' });
  });

  it('maps columns by their titles, in any order and with common aliases', () => {
    const { guests, hasHeader, issues } = parseGuestRows([
      ['No', 'Nama Tamu', 'Grup', 'Jumlah Kursi', 'No HP', 'Meja'],
      ['1', 'Andi Wijaya', 'Keluarga', '3', '812345678901', 'A1'],
      ['2', 'Rina', '', '', '', ''],
    ].map((r) => r.slice(1)));
    expect(hasHeader).toBe(true);
    expect(issues).toEqual([]);
    expect(guests[0]).toMatchObject({ name: 'Andi Wijaya', category: 'Keluarga', pax: 3, phone: '0812-3456-78901', tableNumber: 'A1' });
    expect(guests[1]).toMatchObject({ name: 'Rina', category: 'Umum', pax: 2, phone: '' });
  });

  it('falls back to the template order without titles and reports unreadable cells', () => {
    const { guests, issues, hasHeader } = parseGuestRows([
      ['Budi', 'Pria', 'VIP', 'PT Maju', 'B2', '99', 'abc', 'bud.i', 'Teman'],
      ['', 'Wanita', 'Umum'],
    ]);
    expect(hasHeader).toBe(false);
    expect(guests).toHaveLength(1);
    expect(guests[0]).toMatchObject({ name: 'Budi', side: 'GROOM', category: 'VIP', organization: 'PT Maju', tableNumber: 'B2', pax: 2, phone: '', instagram: 'bud.i', customNote: 'Teman' });
    expect(issues).toHaveLength(2);
  });

  it('reads the side from words people use, and a full row in the file\'s column order', () => {
    const { guests, issues } = parseGuestRows([
      ['Nama', 'Pihak', 'Kategori', 'Instansi', 'Meja', 'Kursi', 'Telepon', 'Instagram', 'Catatan'],
      ['Ani', 'Wanita', 'Sahabat', 'CV Sinar', 'A2', '3', '0812-3456-7890', '@ani', 'Vegetarian'],
      ['Bayu', 'pihak pria', 'Keluarga', '', '', '', '', '', ''],
      ['Candra', 'perempuan', '', '', '', '', '', '', ''],
      ['Dodi', '?', '', '', '', '', '', '', ''],
    ]);
    expect(issues).toEqual([]);
    expect(guests.map((g) => g.side)).toEqual(['BRIDE', 'GROOM', 'BRIDE', '']);
    expect(guests[0]).toMatchObject({ category: 'Sahabat', organization: 'CV Sinar', tableNumber: 'A2', pax: 3, phone: '0812-3456-7890', instagram: 'ani', customNote: 'Vegetarian' });
  });

  it('still reads pasted lines', () => {
    expect(parseGuestLinesWithIssues('Nama\tKategori\nSari\tVIP\n').guests).toEqual([expect.objectContaining({ name: 'Sari', category: 'VIP' })]);
  });
});

describe('delimited text', () => {
  it('handles quotes, semicolons and tabs', () => {
    expect(parseDelimited('Nama;Kursi\n"Budi, S.T.";2\n')).toEqual([['Nama', 'Kursi'], ['Budi, S.T.', '2']]);
    expect(parseDelimited('a\tb\r\nc\t"d ""x"""\r\n')).toEqual([['a', 'b'], ['c', 'd "x"']]);
  });
});
