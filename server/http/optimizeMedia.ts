import { execFile } from 'child_process';
import fsp from 'fs/promises';
import path from 'path';
import { promisify } from 'util';

const run = promisify(execFile);

/**
 * Shrinks what the couple uploads so guests download less (and so the offline copy stays small): video becomes H.264/AAC
 * MP4 (720p long edge 1280, fast start), music becomes a modest MP3, and oversized JPEG/WebP photos are scaled down.
 * It needs `ffmpeg` and `ffprobe`; without them (or on any failure, or when the result is not smaller) the original is kept as it is.
 */

export interface Optimized {
  path: string;
  ext: string;
  mime: string;
  size: number;
  /** Size before optimizing, when the file changed. */
  before?: number;
}

const TOOLS_OK: { value?: Promise<boolean> } = {};
/** True when ffmpeg and ffprobe can be run. Checked once. */
export function mediaToolsAvailable(): Promise<boolean> {
  TOOLS_OK.value ??= Promise.all([run('ffmpeg', ['-version'], { timeout: 5000 }), run('ffprobe', ['-version'], { timeout: 5000 })]).then(
    () => true,
    () => false,
  );
  return TOOLS_OK.value;
}

const MAX_VIDEO_EDGE = 1280;
const MAX_IMAGE_EDGE = 2400;
/** Longest the optimizer may take for one file; after that the original stands. */
const TIME_LIMIT_MS = 150_000;

interface Probe {
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  bitrate: number;
  audioBitrate: number;
}

async function probe(file: string): Promise<Probe | null> {
  try {
    const { stdout } = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file], { timeout: 15_000, maxBuffer: 4 * 1024 * 1024 });
    const info = JSON.parse(stdout) as {
      streams?: { codec_type: string; width?: number; height?: number; avg_frame_rate?: string; bit_rate?: string; tags?: { rotate?: string }; side_data_list?: { rotation?: number }[] }[];
      format?: { bit_rate?: string };
    };
    const video = info.streams?.find((s) => s.codec_type === 'video');
    const audio = info.streams?.find((s) => s.codec_type === 'audio');
    const [n, d] = (video?.avg_frame_rate || '0/1').split('/').map(Number);
    let width = video?.width ?? 0;
    let height = video?.height ?? 0;
    // A phone video stored sideways with a rotation flag: ffmpeg turns it upright, so the shape swaps.
    const rotation = Math.abs(Number(video?.side_data_list?.find((x) => x.rotation !== undefined)?.rotation ?? video?.tags?.rotate ?? 0));
    if (rotation === 90 || rotation === 270) [width, height] = [height, width];
    return {
      width,
      height,
      fps: d ? n / d : 0,
      hasAudio: Boolean(audio),
      bitrate: Number(info.format?.bit_rate) || 0,
      audioBitrate: Number(audio?.bit_rate) || 0,
    };
  } catch {
    return null;
  }
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Scale so the long edge is at most `max`, keeping the shape (and even sizes, which H.264 needs). */
function fit(width: number, height: number, max: number) {
  const k = Math.min(1, max / Math.max(width, height));
  return { w: even(width * k), h: even(height * k), shrunk: k < 1 };
}

async function ffmpeg(args: string[]) {
  await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-nostdin', ...args], { timeout: TIME_LIMIT_MS, maxBuffer: 8 * 1024 * 1024 });
}

async function sizeOf(file: string) {
  return (await fsp.stat(file)).size;
}

async function keepIfSmaller(original: string, candidate: string, ext: string, mime: string, finalPath: string): Promise<Optimized | null> {
  const [before, after] = await Promise.all([sizeOf(original), sizeOf(candidate)]);
  // A saving under 8% is not worth swapping the file for.
  if (after <= 0 || after > before * 0.92) {
    await fsp.rm(candidate, { force: true });
    return null;
  }
  await fsp.rename(candidate, finalPath);
  if (finalPath !== original) await fsp.rm(original, { force: true });
  return { path: finalPath, ext, mime, size: after, before };
}

async function optimizeVideo(file: string): Promise<Optimized | null> {
  const info = await probe(file);
  if (!info || !info.width || !info.height) return null;
  const { w, h } = fit(info.width, info.height, MAX_VIDEO_EDGE);
  const out = `${file}.opt.mp4`;
  const filters = [`scale=${w}:${h}:flags=lanczos`, ...(info.fps > 30.5 ? ['fps=30'] : [])];
  try {
    await ffmpeg([
      '-i', file,
      '-map', '0:v:0', ...(info.hasAudio ? ['-map', '0:a:0'] : []),
      '-vf', filters.join(','),
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '27', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
      // A cap on the bit rate, so a busy scene cannot blow the file up.
      '-maxrate', '3500k', '-bufsize', '7000k',
      ...(info.hasAudio ? ['-c:a', 'aac', '-b:a', '96k', '-ac', '2'] : ['-an']),
      // Metadata at the front, so playback (and seeking) starts before the file has fully downloaded.
      '-movflags', '+faststart',
      out,
    ]);
    const base = file.replace(/\.[^.]+$/, '');
    return await keepIfSmaller(file, out, 'mp4', 'video/mp4', `${base}.mp4`);
  } catch {
    await fsp.rm(out, { force: true });
    return null;
  }
}

async function optimizeAudio(file: string, ext: string): Promise<Optimized | null> {
  const info = await probe(file);
  // A small MP3 or M4A is fine as it is.
  if (info && ['mp3', 'm4a'].includes(ext) && info.bitrate > 0 && info.bitrate <= 135_000) return null;
  const out = `${file}.opt.mp3`;
  try {
    await ffmpeg(['-i', file, '-vn', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '112k', '-ac', '2', out]);
    const base = file.replace(/\.[^.]+$/, '');
    return await keepIfSmaller(file, out, 'mp3', 'audio/mpeg', `${base}.mp3`);
  } catch {
    await fsp.rm(out, { force: true });
    return null;
  }
}

async function optimizeImage(file: string, ext: string): Promise<Optimized | null> {
  if (ext !== 'jpg' && ext !== 'webp') return null;
  const info = await probe(file);
  if (!info || !info.width) return null;
  const { w, h, shrunk } = fit(info.width, info.height, MAX_IMAGE_EDGE);
  const before = await sizeOf(file);
  // Already small enough in both pixels and bytes.
  if (!shrunk && before < 700 * 1024) return null;
  const out = `${file}.opt.${ext}`;
  try {
    await ffmpeg(['-i', file, '-vf', shrunk ? `scale=${w}:${h}:flags=lanczos` : 'null', '-frames:v', '1', ...(ext === 'jpg' ? ['-q:v', '4'] : ['-quality', '82']), '-map_metadata', '-1', out]);
    return await keepIfSmaller(file, out, ext, ext === 'jpg' ? 'image/jpeg' : 'image/webp', file);
  } catch {
    await fsp.rm(out, { force: true });
    return null;
  }
}

/** Optimize one stored file. Returns the new file's details, or null when it was left as it was. Never throws. */
export async function optimizeMedia(file: string, kind: 'image' | 'video' | 'audio', ext: string): Promise<Optimized | null> {
  try {
    if (!(await mediaToolsAvailable())) return null;
    if (kind === 'video' && ['mp4', 'mov', 'webm'].includes(ext)) return await optimizeVideo(file);
    if (kind === 'audio' && ['mp3', 'm4a', 'wav', 'ogg'].includes(ext)) return await optimizeAudio(file, ext);
    if (kind === 'image') return await optimizeImage(file, ext);
    return null;
  } catch {
    return null;
  }
}

export const extOf = (file: string) => path.extname(file).slice(1).toLowerCase();
