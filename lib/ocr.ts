// Read a receipt photo on the phone itself (Tesseract), then pick out the total and items.
// The reader (about 5 MB) downloads the first time and is cached by the browser after that.
import { compressImage } from './media';
import { parseReceipt, type ParsedReceipt } from './receipt-parse';

/** Grayscale with a little extra contrast reads much better than a raw phone photo. */
async function prep(file: Blob) {
  const small = await compressImage(file, { maxW: 1600, maxH: 2600, quality: 0.92 });
  const bmp = await createImageBitmap(small);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext('2d')!;
  x.filter = 'grayscale(1) contrast(1.35) brightness(1.05)';
  x.drawImage(bmp, 0, 0);
  bmp.close();
  return await new Promise<Blob>((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('image'))), 'image/jpeg', 0.92));
}

export async function readReceipt(file: Blob, onProgress?: (p: number) => void): Promise<ParsedReceipt & { photo: Blob }> {
  if (!navigator.onLine && !localStorage.getItem('tl.ocr.ready')) throw new Error('Connect to the internet the first time you scan, so the reader can download.');
  const photo = await compressImage(file, { maxW: 1400, maxH: 2400, quality: 0.82 });
  const img = await prep(file);
  const { createWorker } = await import('tesseract.js');
  const w = await createWorker('eng', 1, {
    logger: m => { if (m.status === 'recognizing text') onProgress?.(0.3 + m.progress * 0.7); else if (typeof m.progress === 'number') onProgress?.(m.progress * 0.3); },
  });
  try {
    const { data } = await w.recognize(img);
    try { localStorage.setItem('tl.ocr.ready', '1'); } catch { /* ignore */ }
    return { ...parseReceipt(data.text), photo };
  } finally {
    await w.terminate();
  }
}
