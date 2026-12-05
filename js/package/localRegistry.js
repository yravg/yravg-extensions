// PLG-001: the local registry of installed extensions. One record per extension key (installing a newer version replaces it).
// The browser keeps it in IndexedDB (`solvarium.extensions` / `installed`), node and blocked storage keep it in memory.
//
//   const reg = openRegistry({ backend })     backend: memoryBackend() | idbBackend(); default IndexedDB when the platform has it
//   await reg.install(bytesOrPkg, { now, allowDowngrade, origin }) -> { ok, record?, previous?, errors? }   an update keeps enabled; an older version needs allowDowngrade   bytes = a .solx; pkg = { manifest, files } (validated the same way)
//   await reg.list() / reg.get(key)            -> [record] / record | null   (copies: changing one never changes the store)
//   await reg.uninstall(key) / reg.setEnabled(key, on)   -> true when something changed
//   reg.onChange(fn) -> off()                  fn({ type: 'install' | 'update' | 'uninstall' | 'enable', key })
// record: { key, version, manifest, files: { path: Uint8Array }, installedAt, enabled, origin? }   origin { org, company, verified } from the org store
const bestEffort = (why) => (e) => { if (globalThis.process?.env?.YRAVG_EXT_DEBUG) console.warn(why, e); };
import { validateManifest, filesError } from './manifest.js';

export function memoryBackend() {
  const m = new Map();
  return {
    get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : null),
    put: async (r) => { m.set(r.key, structuredClone(r)); },
    del: async (k) => m.delete(k),
    all: async () => [...m.values()].map(r => structuredClone(r)),
  };
}

export function idbBackend(name = 'solvarium.extensions', store = 'installed') {
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const rq = indexedDB.open(name, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore(store, { keyPath: 'key' });
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  }));
  const tx = (mode, fn) => db().then(d => new Promise((res, rej) => { const t = d.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }));
  return {
    get: async (k) => (await tx('readonly', s => s.get(k))) || null,
    put: (r) => tx('readwrite', s => s.put(r)).then(() => undefined),
    del: async (k) => { const had = await tx('readonly', s => s.count(k)); if (!had) return false; await tx('readwrite', s => s.delete(k)); return true; },
    all: async () => (await tx('readonly', s => s.getAll())) || [],
  };
}

// semver order of x.y.z[-pre]: a pre-release sorts before its release; pre-release labels compare as text
const semverCmp = (a, b) => {
  const [x, xp] = a.split('-'), [y, yp] = b.split('-'), xs = x.split('.').map(Number), ys = y.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (xs[i] !== ys[i]) return xs[i] - ys[i];
  return xp === yp ? 0 : xp == null ? 1 : yp == null ? -1 : xp < yp ? -1 : 1;
};

const defaultBackend = () => {
  try { if (typeof indexedDB !== 'undefined' && indexedDB) return idbBackend(); } catch (e) { bestEffort('blocked storage: memory below')(e); }
  return memoryBackend();
};

export function openRegistry({ backend } = {}) {
  const be = backend || defaultBackend();
  const subs = new Set();
  const emit = (type, key) => { for (const fn of [...subs]) { try { fn({ type, key }); } catch (e) { bestEffort('a listener never breaks the registry')(e); } } };
  return {
    async install(input, { now = Date.now(), allowDowngrade = false, origin = null } = {}) {
      let pkg;
      if (input instanceof Uint8Array || input instanceof ArrayBuffer) { // the zip reader loads only when a package is installed
        const { readSolx } = await import('./solx.js');
        pkg = readSolx(input instanceof Uint8Array ? input : new Uint8Array(input));
        if (!pkg.ok) return { ok: false, errors: pkg.errors };
      }
      else {
        const files = (input && input.files) || {}, fe = filesError(files);
        if (fe.length) return { ok: false, errors: fe };
        const v = validateManifest(input && input.manifest, { files }); if (!v.ok) return { ok: false, errors: v.errors }; pkg = input;
      }
      const key = pkg.manifest.key, old = await be.get(key);
      if (old && !allowDowngrade && semverCmp(pkg.manifest.version, old.version) < 0) return { ok: false, errors: ['version ' + pkg.manifest.version + ' is older than the installed ' + old.version + ' (pass allowDowngrade to go back)'] };
      const record = { key, version: pkg.manifest.version, manifest: pkg.manifest, files: pkg.files || {}, installedAt: now, enabled: old ? old.enabled : true, ...(origin ? { origin: { org: origin.org ?? null, company: !!origin.company, verified: !!origin.verified } } : null) }; // an update keeps the on / off switch; origin (PLG-041): where the org store said it came from
      await be.put(record);
      emit(old ? 'update' : 'install', key);
      return { ok: true, record: structuredClone(record), previous: old ? old.version : null };
    },
    list: async () => (await be.all()).sort((a, b) => a.key.localeCompare(b.key)),
    get: (key) => be.get(key),
    async uninstall(key) { const gone = await be.del(key); if (gone) emit('uninstall', key); return !!gone; },
    async setEnabled(key, on) { const r = await be.get(key); if (!r || r.enabled === !!on) return false; r.enabled = !!on; await be.put(r); emit('enable', key); return true; },
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
