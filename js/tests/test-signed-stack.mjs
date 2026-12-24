import assert from 'node:assert/strict';
import { signedStack, signedAxis, stackRect } from '@yravg/extensions/charts';

const close = (a, b) => assert(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const mixed = signedStack(Object.freeze([5, -3, -4, 0]));
assert.deepEqual(mixed.segments.map(s => [s.index, s.start, s.end]), [[0, 0, 5], [1, 0, -3], [2, -3, -7]]);
const fixed = signedAxis([mixed], { min: -5, max: 6, bottom: 110 });
const clipped = stackRect(mixed.segments[2], fixed);
assert.equal(clipped.clip, 'below');
close(clipped.height, 20);
assert.equal(fixed.y(null), null);
assert.equal(fixed.y(NaN), null);
const missing = signedStack([undefined, , null, NaN, Infinity, -Infinity, false, '4']);
assert.deepEqual(missing, { hasData: false, positive: 0, negative: 0, segments: [] });
const zero = signedStack([-0, 0]);
assert(zero.hasData && !zero.segments.length);
for (const [columns, options, expected] of [
  [[], {}, [0, 1, false]], [[missing], {}, [0, 1, false]], [[zero], {}, [0, 1, true]],
  [[signedStack([-3, -4])], {}, [-7, 0, true]], [[signedStack([3, 4])], {}, [0, 7, true]],
  [[mixed], { include: [-9, 8, null, Infinity] }, [-9, 8, true]],
  [[mixed], { max: 0 }, [-7, 0, true]], [[], { max: 0 }, [-1, 0, false]],
  [[], { include: [-6] }, [-6, 0, true]],
]) {
  const a = signedAxis(columns, options);
  assert.deepEqual([a.min, a.max, a.hasData], expected);
  assert.equal(a.y(a.min), 1);
  assert.equal(a.y(a.max), 0);
}
for (const options of [{ min: 1 }, { max: -1 }, { min: 0, max: 0 }, { bottom: 0 }, { min: NaN }, { top: Infinity }]) {
  assert.throws(() => signedAxis([mixed], options), RangeError);
}
assert.throws(() => signedStack([Number.MAX_VALUE, Number.MAX_VALUE]), RangeError);
for (const v of [Number.MAX_VALUE, Number.MIN_VALUE]) assert.equal(signedAxis([signedStack([v, -v])]).zero, .5);
const hidden = signedStack([4, 2, -4, -2]);
const bounded = signedAxis([hidden], { min: -3, max: 3 });
assert.deepEqual(hidden.segments.map(s => stackRect(s, bounded).clip), ['above', 'above', 'below', 'below']);
assert.equal(stackRect(hidden.segments[1], bounded).height, 0);

let state = 0x524f5753;
const int = n => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) >>> 8) % n;
for (let trial = 0; trial < 5000; trial++) {
  const inputs = Array.from({ length: 1 + int(8) }, () => Array.from({ length: int(20) }, () =>
    int(4) ? (int(201) - 100) / 8 : [null, undefined, NaN, 0][int(4)]));
  const columns = inputs.map(signedStack);
  const top = int(40), bottom = top + 1 + int(800);
  const axis = signedAxis(columns, { top, bottom });
  const total = (list, sign) => list.filter(v => Number.isFinite(v) && Math.sign(v) === sign).reduce((a, b) => a + b, 0);
  const low = Math.min(...inputs.map(row => total(row, -1))), high = Math.max(...inputs.map(row => total(row, 1)));
  assert.equal(axis.min, low);
  assert.equal(axis.max, high || (low ? 0 : 1));
  assert.equal(axis.hasData, inputs.some(row => row.some(Number.isFinite)));
  columns.forEach(({ segments }, i) => {
    const row = inputs[i];
    assert.deepEqual(segments.map(s => s.index), row.flatMap((v, j) => Number.isFinite(v) && v ? [j] : []));
    const edge = { positive: axis.zero, negative: axis.zero };
    for (const s of segments) {
      const { y, height, clip } = stackRect(s, axis);
      assert.equal(clip, null);
      assert(y >= top && y + height <= bottom + 1e-8 && height > 0);
      assert.equal(s.value, row[s.index]);
      assert.equal(s.start, total(row.slice(0, s.index), Math.sign(s.value)));
      assert.equal(s.end, s.start + s.value);
      close(height, Math.abs(s.value) * (bottom - top) / (high - low));
      if (s.value > 0) { close(y + height, edge.positive); edge.positive = y; }
      else { close(y, edge.negative); edge.negative = y + height; }
    }
  });
}
console.log('Signed stack regression, missing/zero, fixed bounds and 5000 seeded datasets PASS');
