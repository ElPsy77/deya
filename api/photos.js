// Фото «новых воспоминаний»: именинница сама добавляет их с телефона.
// Хранятся в Vercel Blob (ключ BLOB_READ_WRITE_TOKEN Vercel подставляет сам,
// когда хранилище подключено к проекту — в коде его нет).
//
// GET  /api/photos        → { photos: [{ url, uploadedAt }] }, новые сверху
// POST /api/photos        → тело запроса — картинка (image/jpeg, png, webp, heic)
// POST /api/photos?dry=1  → то же, но в служебную папку: для проверки, на сайте не видно
// GET  /api/photos?dry=1  → список фото из служебной папки
import { list, put } from '@vercel/blob';

const PREFIX = 'memories/';
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_PHOTOS = 300;
const TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

async function listPhotos(prefix = PREFIX) {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs
    .map((b) => ({ url: b.url, uploadedAt: new Date(b.uploadedAt).toISOString() }))
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

export async function GET(request) {
  const dry = new URL(request.url).searchParams.has('dry');
  try {
    return json({ photos: await listPhotos(dry ? 'test/' : PREFIX) });
  } catch (err) {
    console.error(err);
    return json({ error: 'Не удалось получить фото' }, 500);
  }
}

export async function POST(request) {
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const ext = TYPES[type];
  if (!ext) return json({ error: 'Можно загружать только фото' }, 415);

  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_BYTES) return json({ error: 'Фото слишком большое' }, 413);

  const body = await request.arrayBuffer();
  if (!body.byteLength) return json({ error: 'Пустой файл' }, 400);
  if (body.byteLength > MAX_BYTES) return json({ error: 'Фото слишком большое' }, 413);

  const dry = new URL(request.url).searchParams.has('dry');
  try {
    if (!dry) {
      const existing = await listPhotos();
      if (existing.length >= MAX_PHOTOS) return json({ error: 'Галерея заполнена' }, 409);
    }
    const blob = await put(`${dry ? 'test/' : PREFIX}${Date.now()}.${ext}`, body, {
      access: 'public',
      contentType: type,
      addRandomSuffix: true,
    });
    return json({ url: blob.url, uploadedAt: new Date().toISOString() }, 201);
  } catch (err) {
    console.error(err);
    return json({ error: 'Не удалось сохранить фото' }, 500);
  }
}
