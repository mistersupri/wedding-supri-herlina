/**
 * `yarn media:optimize [--dry]`: shrink the media already in the uploads folder (hero, gallery, couples, general),
 * the same way new uploads are shrunk. Needs ffmpeg. Files keep their names, so nothing in the database changes:
 * MP4 videos and JPEG/WebP photos are rewritten in place. Other formats (MOV, WebM, WAV, OGG) would get a new
 * extension, so they are listed and left alone; upload them again in the CMS to convert them.
 */
import 'dotenv/config';
import fsp from 'fs/promises';
import path from 'path';
import { config } from '../server/config.js';
import { detectFile } from '../server/http/fileType.js';
import { mediaToolsAvailable, optimizeMedia } from '../server/http/optimizeMedia.js';

const dry = process.argv.includes('--dry');
const CATEGORIES = ['hero', 'gallery', 'couples', 'general'];
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

if (!(await mediaToolsAvailable())) {
  console.error('ffmpeg dan ffprobe tidak ditemukan. Pasang keduanya lebih dulu (apt-get install ffmpeg).');
  process.exit(1);
}

let saved = 0;
let changed = 0;
let skipped = 0;
for (const category of CATEGORIES) {
  const dir = path.join(config.uploadDir, category);
  const names = await fsp.readdir(dir).catch(() => [] as string[]);
  for (const name of names) {
    const file = path.join(dir, name);
    const type = await detectFile(file).catch(() => null);
    if (!type) continue;
    const before = (await fsp.stat(file)).size;
    // Only formats that keep their extension can be rewritten without touching the database.
    const sameExt = (type.kind === 'video' && type.ext === 'mp4') || (type.kind === 'image' && ['jpg', 'webp'].includes(type.ext)) || (type.kind === 'audio' && type.ext === 'mp3');
    if (!sameExt) {
      if (type.kind !== 'image' && before > 1024 * 1024) {
        console.log(`lewati  ${category}/${name} (${type.ext}, ${mb(before)}): format berbeda dari hasil, unggah ulang lewat CMS`);
        skipped++;
      }
      continue;
    }
    if (dry) {
      console.log(`periksa ${category}/${name} (${type.kind}, ${mb(before)})`);
      continue;
    }
    const copy = `${file}.work.${type.ext}`;
    await fsp.copyFile(file, copy);
    const result = await optimizeMedia(copy, type.kind, type.ext);
    if (!result) {
      await fsp.rm(copy, { force: true });
      continue;
    }
    await fsp.rename(result.path, file);
    changed++;
    saved += before - result.size;
    console.log(`ubah    ${category}/${name}: ${mb(before)} -> ${mb(result.size)}`);
  }
}
console.log(dry ? 'Selesai (uji coba, tidak ada file diubah).' : `Selesai. ${changed} file diperkecil, hemat ${mb(saved)}. ${skipped} file dilewati.`);
