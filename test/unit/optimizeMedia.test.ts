import { afterAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { mediaToolsAvailable, optimizeMedia } from '../../server/http/optimizeMedia.js';

const available = await mediaToolsAvailable();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'optimize-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const ff = (...args: string[]) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'ignore' });
const probe = (file: string) => execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-of', 'csv=p=0', file]).toString().trim().split('\n');

describe.skipIf(!available)('media optimizer', () => {
  it('turns a heavy 1080p60 video into a light 720p30 H.264 MP4', async () => {
    const file = path.join(dir, 'big.mp4');
    ff('-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=60', '-f', 'lavfi', '-i', 'sine=frequency=330', '-t', '3', '-c:v', 'libx264', '-b:v', '20M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file);
    const before = fs.statSync(file).size;
    const result = await optimizeMedia(file, 'video', 'mp4');
    expect(result).not.toBeNull();
    expect(result!.size).toBeLessThan(before * 0.5);
    expect(result!.mime).toBe('video/mp4');
    const streams = probe(result!.path);
    expect(streams[0]).toBe('h264,1280,720');
    expect(streams[1]).toContain('aac');
  });

  it('keeps a portrait video portrait', async () => {
    const file = path.join(dir, 'portrait.mp4');
    ff('-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=30', '-t', '2', '-c:v', 'libx264', '-b:v', '12M', '-pix_fmt', 'yuv420p', file);
    const result = await optimizeMedia(file, 'video', 'mp4');
    expect(probe(result!.path)[0]).toBe('h264,720,1280');
  });

  it('turns a WAV into a small MP3 and leaves a light MP3 alone', async () => {
    const wav = path.join(dir, 'song.wav');
    ff('-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '5', '-ac', '2', wav);
    const before = fs.statSync(wav).size;
    const result = await optimizeMedia(wav, 'audio', 'wav');
    expect(result!.ext).toBe('mp3');
    expect(result!.size).toBeLessThan(before * 0.2);
    expect(fs.existsSync(wav)).toBe(false);
    expect(await optimizeMedia(result!.path, 'audio', 'mp3')).toBeNull();
  });

  it('shrinks an oversized photo and leaves a small one alone', async () => {
    const big = path.join(dir, 'big.jpg');
    ff('-f', 'lavfi', '-i', 'testsrc2=size=4000x3000:rate=1', '-frames:v', '1', '-q:v', '1', big);
    const result = await optimizeMedia(big, 'image', 'jpg');
    expect(result).not.toBeNull();
    expect(probe(result!.path)[0]).toBe('mjpeg,2400,1800');
    expect(await optimizeMedia(result!.path, 'image', 'jpg')).toBeNull();
  });

  it('never throws and keeps the file when it cannot be read', async () => {
    const bad = path.join(dir, 'bad.mp4');
    fs.writeFileSync(bad, 'not a video');
    expect(await optimizeMedia(bad, 'video', 'mp4')).toBeNull();
    expect(fs.existsSync(bad)).toBe(true);
  });
});
