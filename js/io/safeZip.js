// Zip-bomb guard (QA-02): every XLSX/ZIP reader unzips through here instead of fflate's bare unzipSync.
// fflate allocates each entry from the size the archive declares (originalSize) and never writes past it,
// so checking the declared sizes in the filter, before anything is inflated, bounds the memory a file can take.
// Measured 5 Oct 2026 on the owner's client books: largest 18 MB unpacked, largest entry 10.6 MB, ratio <= 5.5.
import { unzipSync } from 'fflate';
const tr = (_k, { mb, max }) => `Archive too large: ${mb} MB unpacked (limit ${max} MB).`;

export const MAX_UNZIP_MB = 256;            // whole package, unpacked
export const MAX_ENTRY_MB = 128;            // one part, unpacked
export const MAX_RATIO = 100;               // unpacked / packed, checked once the package passes 32 MB
const MB = 1024 * 1024;

/** unzipSync with a decompressed-size cap. Throws a user-facing Error (err.code = 'zip_bomb') before inflating. */
export function safeUnzip(bytes, opts = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const maxTotal = (opts.maxMB || MAX_UNZIP_MB) * MB, maxEntry = (opts.maxEntryMB || MAX_ENTRY_MB) * MB;
  let total = 0, packed = 0, bad = null;
  const keep = opts.filter;
  // First pass: sizes only, nothing is inflated.
  unzipSync(u8, { filter: (f) => {
    if (keep && !keep(f)) return false;
    total += f.originalSize; packed += f.size;
    if (!bad && f.originalSize > maxEntry) bad = f.name;
    return false;
  } });
  if (bad || total > maxTotal || (total > 32 * MB && total > packed * MAX_RATIO)) {
    const e = new Error(tr('import.guard_zip_bomb', { mb: (total / MB).toFixed(0), max: Math.round(maxTotal / MB) }));
    e.code = 'zip_bomb';
    throw e;
  }
  return keep ? unzipSync(u8, { filter: keep }) : unzipSync(u8);
}
