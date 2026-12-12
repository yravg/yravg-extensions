// Writes cases/screens-cases.json: the JS answers for the Screen number rules that also exist in Rust
// (crates/yravg-screens-core). Rust must give the same answers (cargo test). Run after changing js/canvas/screens.js.
import { writeFileSync } from 'node:fs';
import { normNumber, checkLock, nextFree } from '../canvas/screens.js';

const S = (n, name, after) => ({ n, name, ...(after ? { after: true } : {}) });
const base = [S('F01', 'Timeline'), S('F02', 'Gantt'), S('H01', 'Chat'), S('U01', 'Shell')];
const lockOf = list => Object.fromEntries(list.map(s => [s.n, s.name]));
const lockCase = (screens, lock, canvas = null, contiguous = true) => ({ in: { screens, lock, canvas, contiguous }, out: checkLock(screens, lock, { canvas, contiguous }) });

const cases = {
  normNumber: ['F08', 'f8', ' f08 ', 'u4', 'U 4', 'F008', 'C123', 'c1234', 'F', '8', 'grid', 'FF08', 'F0', 'F100', '', 'h07', 'F-08', 'é8',
    'F00', 'F001', 'F010', 'F999', String.fromCharCode(0x85) + 'F8', String.fromCharCode(0xfeff) + 'F8', String.fromCharCode(0xa0) + 'f8' + String.fromCharCode(0x3000)]
    .map(q => ({ in: q, out: normNumber(q) })),
  checkLock: [
    lockCase(base, lockOf(base)),
    lockCase(base, { ...lockOf(base), F03: 'Calendar' }),
    lockCase(base, { ...lockOf(base), F02: 'Gantt view' }),
    lockCase(base.concat(S('F03', 'Calendar')), lockOf(base)),
    lockCase(base.concat(S('F05', 'Later')), lockOf(base.concat(S('F05', 'Later')))),
    lockCase(base.concat(S('F05', 'Later')), lockOf(base.concat(S('F05', 'Later'))), null, false),
    lockCase([S('F01', 'A'), S('F01', 'B'), S('f2', 'C'), S('F03', '')], { F01: 'A' }),
    lockCase(base, lockOf(base), [{ screen: 'F01', title: 'Timeline' }, { screen: 'F02', title: 'Gantt chart' }, { screen: 'H01' }, { screen: 'U01' }, { screen: 'R01' }]),
    lockCase(base.concat(S('F03', 'Added', true)), lockOf(base.concat(S('F03', 'Added', true))), [{ screen: 'F01' }, { screen: 'F02' }, { screen: 'H01' }]),
    lockCase([S('F01', 'A', true), S('C123', 'Clause')], { F01: 'A', C123: 'Clause' }, [{ screen: 'F01' }], false),
    lockCase([S('F01', 'A'), S('F001', 'B'), S('F00', 'C'), S('F010', 'D')], { F01: 'A', F001: 'B' }),
  ],
  nextFree: [
    { numbers: ['F01', 'F02', 'H01'], letter: 'F', lock: [] },
    { numbers: ['F01'], letter: 'f', lock: ['F01', 'F07'] },
    { numbers: [], letter: 'C', lock: [] },
    { numbers: ['C99'], letter: 'C', lock: [] },
    { numbers: ['U12', 'bad', 'U3'], letter: 'U', lock: [] },
    { numbers: ['F999'], letter: 'F', lock: [] },
    { numbers: ['F01', 'F001', 'F010'], letter: 'F', lock: [] },
  ].map(c => ({ in: c, out: nextFree(c.numbers.map(n => ({ n })), c.letter, Object.fromEntries(c.lock.map(n => [n, 'x']))) })),
};

const f = new URL('../../cases/screens-cases.json', import.meta.url);
writeFileSync(f, JSON.stringify(cases, null, 1) + '\n');
console.log('screens cases:', Object.values(cases).reduce((n, g) => n + g.length, 0));
