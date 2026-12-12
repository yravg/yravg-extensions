// The r=<number> link (Solvarium's view link): the front window's Screen number in the hash, so a reload reopens it.
export const rOf = (hash = '') => new URLSearchParams(String(hash).split('?')[1] || '').get('r') || '';
export function withR(hash, n) {
  const [h, q] = String(hash).split('?'), parts = (q || '').split('&').filter(Boolean);
  const i = parts.findIndex(p => p.startsWith('r='));
  if (n) { if (i >= 0) parts[i] = 'r=' + n; else parts.push('r=' + n); } else if (i >= 0) parts.splice(i, 1);
  return h + (parts.length ? '?' + parts.join('&') : '');
}
