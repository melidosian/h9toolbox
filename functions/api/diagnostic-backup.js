// Cloudflare Pages. No list or download endpoint. Bind a private KV namespace
// only on the deployment intended to collect firmware.
import { APP_START, IMAGE_SIZE, sha256 } from '../../dist/firmware-update/firmware.mjs';
import { FAR_START, FAR_END } from '../../dist/firmware-update/far-region.mjs';
import { createHidArchive, loadHidArchive } from '../../dist/firmware-update/readback.mjs';
import { identifyFirmware } from '../../dist/diagnostic-backup/version.mjs';
import { CONFIG_SIZE, PAIRED_TYPE, validConfig } from '../../dist/diagnostic-backup/config.mjs';

const mainSize = IMAGE_SIZE - APP_START;
const payloadSize = mainSize + FAR_END - FAR_START;
const reply = (status, data = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function onRequest({ request, env }) {
  const store = env.DIAGNOSTIC_BACKUPS;
  if (request.method === 'GET') return reply(200, { enabled: Boolean(store) });
  if (request.method !== 'POST') return reply(405);
  if (!store) return reply(503);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply(403);
  const type = request.headers.get('Content-Type');
  const paired = type === PAIRED_TYPE;
  if (!paired && type !== 'application/octet-stream') return reply(415);
  if (paired !== request.headers.has('X-Settings-SHA256')) return reply(400);
  const size = Number(request.headers.get('Content-Length'));
  const archiveSize = size - (paired ? CONFIG_SIZE : 0);
  if (!(archiveSize > payloadSize && archiveSize < payloadSize + 4096)) return reply(413);

  let hash, archive, config, settingsSha256, versions;
  try {
    const body = new Uint8Array(await request.arrayBuffer());
    if (body.length !== size) return reply(400);
    archive = paired ? body.slice(0, archiveSize) : body;
    if (paired) {
      config = body.slice(archiveSize);
      if (!validConfig(config)) return reply(400);
      settingsSha256 = await sha256(config);
      if (settingsSha256 !== request.headers.get('X-Settings-SHA256')) return reply(400);
    }
    const { accessible, image } = await loadHidArchive(archive, new Uint8Array(IMAGE_SIZE));
    if (accessible.length !== payloadSize) return reply(400);
    // Derive metadata from the verified archive, never from user input.
    versions = identifyFirmware(image);
    if (!versions) return reply(400);
    // Accept only the exact firmware-only format emitted by the diagnostics page.
    const canonical = await createHidArchive(accessible.slice(0, mainSize), 'diagnostic-firmware', accessible.slice(mainSize));
    hash = await sha256(canonical);
    if (hash !== request.headers.get('X-Firmware-SHA256') || hash !== await sha256(archive)) return reply(400);
  } catch { return reply(400); }
  try {
    const options = { expirationTtl: 30 * 86400, metadata: versions };
    await store.put(`firmware/${hash}.h9hid`, archive, options);
    if (paired) {
      await store.put(`settings/${hash}/${settingsSha256}.img`, config, options);
    }
    return reply(201, { sha256: hash, settingsSha256 });
  } catch { return reply(503); }
}
