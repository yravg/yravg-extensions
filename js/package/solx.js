// PLG-001: the `.solx` package (PRD 6.1): a zip with solvarium-extension.json at its root and the files beside it. Read through io/safeZip.js
// (zip-bomb guard), so a package can never inflate past its declared caps. Pure (no DOM).
//
//   readSolx(bytes)            -> { ok, manifest?, files?: { path: Uint8Array }, errors }   validated, every entry path checked
//   writeSolx(manifest, files) -> Uint8Array   deterministic (sorted entries, fixed time): the same input gives the same bytes; throws on an invalid manifest
import { zipSync } from 'fflate';
import { safeUnzip } from '../io/safeZip.js';
import { MANIFEST_FILE, MAX_ENTRIES, MAX_PACKAGE_BYTES, MAX_FILE_BYTES, parseManifest, validateManifest, pathError } from './manifest.js';

const FIXED_TIME = new Date(2026, 0, 1); // local time on purpose: fflate writes local hours, so a UTC date gives other bytes in another time zone

export function readSolx(bytes) {
  const bad = new Set(), names = new Set(); // safeUnzip calls the filter twice (sizes, then data): count each entry once
  let raw;
  try {
    raw = safeUnzip(bytes, {
      maxMB: MAX_PACKAGE_BYTES / 1048576, maxEntryMB: MAX_FILE_BYTES / 1048576,
      filter: (f) => {
        if (f.name.endsWith('/')) return false; // folder entries carry no data
        names.add(f.name);
        if (names.size > MAX_ENTRIES) { bad.add('the package has more than ' + MAX_ENTRIES + ' files'); return false; }
        const pe = pathError(f.name);
        if (pe) { bad.add(f.name + ': ' + pe); return false; }
        return true;
      },
    });
  } catch (err) {
    return { ok: false, errors: [err && err.code === 'zip_bomb' ? err.message : 'not a .solx package (the zip cannot be read)'] };
  }
  if (bad.size) return { ok: false, errors: [...bad] };
  if (!raw[MANIFEST_FILE]) return { ok: false, errors: ['the package has no ' + MANIFEST_FILE + ' at its root'] };
  const parsed = parseManifest(raw[MANIFEST_FILE]);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const files = {};
  for (const k of Object.keys(raw).sort()) if (k !== MANIFEST_FILE) files[k] = raw[k];
  const v = validateManifest(parsed.manifest, { files });
  return v.ok ? { ok: true, manifest: parsed.manifest, files, errors: [] } : { ok: false, errors: v.errors };
}

export function writeSolx(manifest, files = {}) {
  const v = validateManifest(manifest, { files });
  if (!v.ok) throw new Error('invalid manifest: ' + v.errors.join('; '));
  const entries = { [MANIFEST_FILE]: [new TextEncoder().encode(JSON.stringify(manifest, null, 2)), { mtime: FIXED_TIME }] };
  for (const k of Object.keys(files).sort()) entries[k] = [files[k], { mtime: FIXED_TIME }];
  return zipSync(entries, { level: 6 });
}
