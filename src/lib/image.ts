/** Canvas helper for CMS uploads: downscale before sending. The guest camera has its own pipeline in features/moments/film. */

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gambar tidak dapat dibaca.'));
    img.src = src;
  });
}

function fitWithin(width: number, height: number, max: number) {
  if (width <= max && height <= max) return { width, height };
  const scale = max / Math.max(width, height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Peramban tidak mendukung pengolahan gambar.');
  return { canvas, ctx };
}

/** The extension that goes with an image type. */
const EXT: Record<string, string> = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' };
export const renamed = (name: string, type: string) => `${name.replace(/\.[^.]+$/, '')}.${EXT[type] ?? 'jpg'}`;

/**
 * Encode a canvas. Photos (JPEG) are saved as WebP where the browser can write it (about 30% lighter at the same look);
 * a browser that cannot (older Safari answers with PNG) gets JPEG. Transparent PNGs stay PNG.
 */
export async function encode(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg', quality: number): Promise<{ blob: Blob; type: string } | null> {
  const toBlob = (t: string, q?: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, t, q));
  if (type === 'image/jpeg') {
    const webp = await toBlob('image/webp', quality);
    if (webp && webp.type === 'image/webp') return { blob: webp, type: 'image/webp' };
  }
  const blob = await toBlob(type, quality);
  return blob ? { blob, type } : null;
}

/** Downscale an image file to `maxDimension` before upload. Falls back to the original on failure. */
export async function resizeImageFile(file: File, maxDimension = 1600, quality = 0.85): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, maxDimension);
    const { canvas, ctx } = canvasOf(width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const out = await encode(canvas, file.type === 'image/png' ? 'image/png' : 'image/jpeg', quality);
    return out && out.blob.size < file.size ? new File([out.blob], renamed(file.name, out.type), { type: out.type }) : file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}
