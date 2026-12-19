// Cloudflare Pages. No list or download endpoint. Bind a private KV namespace
// only on the deployment intended to collect firmware.
import { APP_START, IMAGE_SIZE, looksLikeH9, sha256 } from '../../dist/firmware-update/firmware.mjs';
import { FAR_START, FAR_END } from '../../dist/firmware-update/far-region.mjs';
import { createHidArchive, loadHidArchive } from '../../dist/firmware-update/readback.mjs';

const mainSize = IMAGE_SIZE - APP_START;
const payloadSize = mainSize + FAR_END - FAR_START;
const reply = (status, data = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function onRequest({ request, env }) {
  const store = env.DIAGNOSTIC_BACKUPS;
  if (request.method === 'GET') return reply(200, { enabled: Boolean(store) });
  if (request.method !== 'POST') return reply(405);
  if (!store) return reply(503);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply(403);
  if (request.headers.get('Content-Type') !== 'application/octet-stream') return reply(415);
  const size = Number(request.headers.get('Content-Length'));
  if (!(size > payloadSize && size < payloadSize + 4096)) return reply(413);

  let hash, archive;
  try {
    archive = new Uint8Array(await request.arrayBuffer());
    if (archive.length !== size) return reply(400);
    const { accessible, image } = await loadHidArchive(archive, new Uint8Array(IMAGE_SIZE));
    if (accessible.length !== payloadSize || !looksLikeH9(image)) return reply(400);
    // Accept only the exact firmware-only format emitted by the diagnostics page.
    const canonical = await createHidArchive(accessible.slice(0, mainSize), 'diagnostic-firmware', accessible.slice(mainSize));
    hash = await sha256(canonical);
    if (hash !== request.headers.get('X-Firmware-SHA256') || hash !== await sha256(archive)) return reply(400);
  } catch { return reply(400); }
  try {
    await store.put(`firmware/${hash}.h9hid`, archive, { expirationTtl: 30 * 86400 });
    return reply(201, { sha256: hash });
  } catch { return reply(503); }
}
