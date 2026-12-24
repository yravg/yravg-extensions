import assert from 'node:assert/strict';
import { isCurrentProjectVisit as visit, isCurrentProjectRequest as request } from '@yravg/extensions/project-scope';

const a = Object.freeze({ scope: 'real:01', visit: Object.freeze({}), request: 1, label: 'Shared' });
assert(request(a, { ...a, label: 'Renamed' }));
for (const scope of ['real:02', 'demo:01', 'real:1', 'real:01 ', 'REAL:01']) {
  const other = { ...a, scope };
  assert.equal(visit(a, other), false);
  assert.equal(request(a, other), false);
}
for (const invalid of [null, undefined, {}, false, '']) {
  assert.equal(visit(invalid, invalid), false);
  assert.equal(request(a, invalid), false);
  assert.equal(request(invalid, a), false);
}
for (const scope of ['', '   ', '\t\n', '\u00a0', null, undefined, 1, false, {}, ['real:01']]) {
  const invalid = { ...a, scope };
  assert.equal(visit(invalid, invalid), false);
  assert.equal(request(invalid, invalid), false);
}
for (const token of [null, undefined, false, true, '', '1', -1, .5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
  const badVisit = { ...a, visit: token }, badRequest = { ...a, request: token };
  assert.equal(visit(badVisit, badVisit), false);
  assert.equal(request(badVisit, badVisit), false);
  assert.equal(request(badRequest, badRequest), false);
}
const narrow = { scope: a.scope, visit: a.visit };
assert(visit(narrow, narrow));
assert.equal(request(narrow, narrow), false);
assert(visit(a, { ...a, request: 2 }));
assert.equal(request(a, { ...a, request: 2 }), false);
const turn = { scope: '01', visit: 0, request: {} };
assert(request(turn, { ...turn }));
assert.equal(request(turn, { ...turn, visit: 2 }), false);
assert.equal(request(turn, { ...turn, request: {} }), false);
assert.equal(request(a, { ...a, visit: null }), false);

// Resolve manually, without timing assumptions, and read the latest snapshot after the await.
let current = a;
const pending = () => {
  const captured = { ...current };
  let finish;
  const work = new Promise(resolve => { finish = resolve; });
  const result = work.then(() => request(captured, current));
  return () => { finish(); return result; };
};
const first = pending();
current = { ...a, request: 2 };
const second = pending();
assert.equal(await second(), true);
assert.equal(await first(), false);
const beforeSwitch = pending(), beforeReturn = pending();
current = { ...current, scope: 'demo:01', visit: {} };
assert.equal(await beforeSwitch(), false);
current = { ...a, visit: {}, request: 2 };
assert.equal(await beforeReturn(), false);
assert.equal(await pending()(), true);
const beforeUnmount = pending();
current = null;
assert.equal(await beforeUnmount(), false);

const lifetime = {}, liveScope = { current: lifetime }, readSeq = { current: 0 };
const scopeKey = 'real:01';
let snapshot = { projectKey: scopeKey, sessionId: 'first' };
const homeChatStore = { getSnapshot: () => snapshot };
const currentRead = ticket => request(
  { scope: scopeKey, visit: lifetime, request: ticket },
  { scope: homeChatStore.getSnapshot().projectKey, visit: liveScope.current, request: readSeq.current },
);
const target = snapshot.sessionId, mergeTicket = ++readSeq.current;
const validMerge = () => currentRead(mergeTicket) && homeChatStore.getSnapshot().sessionId === target;
assert(validMerge());
snapshot = { ...snapshot, sessionId: 'next' };
assert(currentRead(mergeTicket));
assert.equal(validMerge(), false);
const openTicket = ++readSeq.current;
assert.equal(currentRead(mergeTicket), false);
assert(currentRead(openTicket));
snapshot = { ...snapshot, projectKey: 'demo:01' };
assert.equal(currentRead(openTicket), false);
snapshot = { ...snapshot, projectKey: scopeKey };
liveScope.current = {};
assert.equal(currentRead(openTicket), false);
console.log('Project scope: opaque IDs, demo/real, invalid inputs, request races, switch-back, unmount and Home adapter PASS');
