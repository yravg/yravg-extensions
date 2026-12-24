export function signedStack(values = []) {
  let positive = 0, negative = 0, hasData = false;
  const segments = [];
  for (const [index, value] of values.entries()) {
    if (!Number.isFinite(value)) continue;
    hasData = true;
    if (value === 0) continue;
    const start = value > 0 ? positive : negative;
    const end = start + value;
    if (!Number.isFinite(end)) throw new RangeError('Signed stack exceeds numeric range');
    segments.push({ index, value, start, end });
    if (value > 0) positive = end;
    else negative = end;
  }
  return { positive, negative, segments, hasData };
}

export function signedAxis(columns = [], { include = [], top = 0, bottom = 1, min, max } = {}) {
  if (!Number.isFinite(top) || !Number.isFinite(bottom) || bottom <= top || !Number.isFinite(bottom - top)) {
    throw new RangeError('Expected finite plot bounds with top < bottom');
  }
  let low = 0, high = 0, hasData = false;
  for (const column of columns) {
    if (!column?.hasData) continue;
    hasData = true;
    low = Math.min(low, column.negative);
    high = Math.max(high, column.positive);
  }
  for (const value of include) {
    if (!Number.isFinite(value)) continue;
    hasData = true;
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  if ((min ?? low) === 0 && (max ?? high) === 0) {
    if (max == null) high = 1;
    else if (min == null) low = -1;
  }
  min ??= low;
  max ??= high;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > 0 || max < 0 || min >= max) {
    throw new RangeError('Signed axis must include zero and have finite min < max');
  }
  // Normalize first: two finite endpoints can have an infinite difference.
  const unit = Math.max(-min, max), span = max / unit - min / unit;
  const y = value => {
    if (!Number.isFinite(value)) return null;
    if (value >= max) return top;
    if (value <= min) return bottom;
    return top + (max / unit - value / unit) / span * (bottom - top);
  };
  return { min, max, hasData, zero: y(0), y };
}

export function stackRect({ start, end }, axis) {
  const a = axis.y(start), b = axis.y(end);
  if (a == null || b == null) throw new RangeError('Expected finite segment endpoints');
  const clip = end > axis.max ? 'above' : end < axis.min ? 'below' : null;
  return { y: Math.min(a, b), height: Math.abs(a - b), clip };
}
