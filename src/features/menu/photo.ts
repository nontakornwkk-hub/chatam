const MAX_SIDE = 400;
const MAX_BYTES = 100 * 1024;

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));

/** ย่อรูปในเครื่องก่อนส่ง iPad เข้ารหัส WebP ไม่ได้จึงใช้ JPEG แทน */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  for (const quality of [0.82, 0.65, 0.45, 0.25]) {
    for (const type of ['image/webp', 'image/jpeg']) {
      const blob = await encode(canvas, type, quality);
      if (blob?.type === type && blob.size <= MAX_BYTES) return blob;
    }
  }
  throw new Error('PHOTO_TOO_LARGE');
}
