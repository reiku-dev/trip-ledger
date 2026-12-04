// Turn a card on the page into a JPEG, and save it to the phone.
export async function toJpeg(el: HTMLElement, bg = '#0b1018') {
  const { toCanvas } = await import('html-to-image');
  const c = await toCanvas(el, { pixelRatio: 1080 / el.offsetWidth, cacheBust: true, backgroundColor: bg });
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.92));
  if (!blob) throw new Error('image');
  return blob;
}

export function saveImage(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Save the image, then open the share sheet if the phone has one. */
export async function saveAndShare(blob: Blob, name: string, title: string) {
  saveImage(blob, name);
  const file = new File([blob], name, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); } catch { /* closed */ }
  }
}
