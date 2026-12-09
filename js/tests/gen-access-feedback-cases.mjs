// Writes cases/access-feedback-cases.json: the JS answers for every People & Access and Feedback rule that also exists
// in Rust (crates/yravg-access-core, crates/yravg-feedback-core). Rust must give the same answers (cargo test).
import { writeFileSync } from 'node:fs';
import {
  adminOnly, cleanHidden, guestAllows, isPasscodeShape, logLimit, normEmails, seesProject, validUserId,
} from '../access/rules.js';
import { clip, summaryOf, validCommit, validId, validStatus } from '../feedback/rules.js';

const GUEST = { get_prefixes: ['/api/projects', '/api/letters'], post_exact: ['/api/feedback'] };
const ADMIN = { prefixes: ['/api/admin', '/api/fs'], exempt: ['/api/fs/upload'], write_prefixes: ['/api/settings'] };

const map = (inputs, fn) => inputs.map(i => ({ in: i, out: fn(i) }));

const cases = {
  userId: map(['ana', 'a-1', 'x'.repeat(32), 'x'.repeat(33), '', 'Ana', 'a_b', 'a b', 'a.b', '-', '9'], validUserId),
  emails: map([
    ['Ana@Example.test'], [' a@x.test ', '', 'B@Y.test'], ['no-at'], [], ['a@b', 'a b@c'], ['x'.repeat(250) + '@y.test'],
  ], normEmails),
  seesProject: map([
    { access: 'admin', projects: [], id: 'p1' }, { access: 'top', projects: ['p2'], id: 'p1' },
    { access: 'member', projects: ['P1'], id: 'p1' }, { access: 'member', projects: ['p2'], id: 'p1' },
    { access: 'member', projects: ['*'], id: 'any' }, { access: 'member', projects: [], id: 'p1' },
  ], c => seesProject(c.access, c.projects, c.id)),
  guestAllows: map([
    ['GET', '/api/projects'], ['GET', '/api/projects/p1/files'], ['HEAD', '/api/letters'], ['GET', '/api/projectsx'],
    ['POST', '/api/projects'], ['POST', '/api/feedback'], ['GET', '/api/feedback'], ['PATCH', '/api/feedback/FB-1'],
    ['POST', '/api/feedback/x'], ['get', '/api/letters/1'], ['GET', '/api/admin/users'],
  ], ([m, p]) => guestAllows(GUEST, m, p)).map(c => ({ ...c, rules: GUEST })),
  adminOnly: map([
    ['GET', '/api/admin'], ['DELETE', '/api/admin/users/x'], ['POST', '/api/fs/upload'], ['GET', '/api/fs/list'],
    ['GET', '/api/settings'], ['PUT', '/api/settings/theme'], ['GET', '/api/administrator'], ['GET', '/api/projects'],
  ], ([m, p]) => adminOnly(ADMIN, m, p)).map(c => ({ ...c, rules: ADMIN })),
  logLimit: map([null, '', '10', '0', '5000', 'abc', ' 42 ', '-3', '2000', '1'], logLimit),
  hidden: map([
    { list: ['Money', ' money ', 'none', ''], known: [] }, { list: ['money@P1', 'money'], known: [] },
    { list: ['icp@b4', 'icp@b3'], known: ['icp'] }, { list: ['nope'], known: ['icp'] }, { list: ['a b'], known: [] },
    { list: ['x@'], known: [] }, { list: ['price_model@p-2'], known: [] },
  ], c => cleanHidden(c.list, c.known)),
  passcodeShape: map(['abcdefghjkmn', 'abcdefghjkm', 'abcdefghjkm0', 'ABCDEFGHJKMN', '23456789abcd', 'abcdefghjkmnp'], isPasscodeShape),
  fbId: map(['FB-20261201-093000-0a1f', 'FB-20261201-093000-0A1F', 'FB-2026120-093000-0a1f', 'fb-20261201-093000-0a1f',
    'FB-20261201-093000-0a1g', '../x', '', 'FB-20261201-093000-0a1f0'], validId),
  fbStatus: map(['open', 'in_progress', 'fixed', 'wont_fix', 'closed', '', 'Open'], validStatus),
  fbCommit: map(['', 'abc1234', 'abc123', 'ABCDEF0', 'g123456', 'a'.repeat(40), 'a'.repeat(41)], validCommit),
  fbClip: map([{ s: 'hello', n: 5 }, { s: 'hello!', n: 5 }, { s: 'héllo wörld', n: 4 }, { s: '', n: 3 }, { s: 'ab', n: 1 }],
    c => clip(c.s, c.n)),
  fbSummary: map([
    '# Design Feedback\n\n**Feedback:** The Save button is cut off\n', '# T\n**Screen:** x\nplain line',
    '**Feedback:**\nfallback line', '', '# only heading', '**Feedback:** ' + 'y'.repeat(200), 'a\r\nb',
  ], summaryOf),
};

const f = new URL('../../cases/access-feedback-cases.json', import.meta.url);
writeFileSync(f, JSON.stringify(cases, null, 1) + '\n');
console.log('access-feedback cases:', Object.values(cases).reduce((n, g) => n + g.length, 0));
