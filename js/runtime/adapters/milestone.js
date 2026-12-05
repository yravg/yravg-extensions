// PLG-061: the reference adapter of the shared runtime (core.js) for a small milestone tracker, the shape the Milestone app implements.
// In-memory; the real app hands its own store. Methods: milestones.list (milestones:read), milestones.add and milestones.complete
// (milestones:write). Errors use the core codes.
export function milestoneAdapter(store = { items: [] }) {
  const fail = (code, message) => { throw { code, message }; };
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const RUN = {
    'milestones.list': () => store.items.map(x => ({ ...x })),
    'milestones.add': (m) => {
      if (!m || typeof m.name !== 'string' || !m.name.trim() || m.name.length > 120 || !ISO.test(m.date || '')) fail('VALIDATION', 'a milestone is { name, date: yyyy-mm-dd }');
      const x = { id: 'M' + (store.items.length + 1), name: m.name.trim(), date: m.date, done: false };
      store.items.push(x); return { ...x };
    },
    'milestones.complete': (id) => { const x = store.items.find(i => i.id === id); if (!x) fail('NOT_FOUND', 'no milestone ' + id); x.done = true; return { ...x }; },
  };
  return {
    app: 'milestone',
    scopes: ['milestones:read', 'milestones:write'],
    methods: { 'milestones.list': { scope: 'milestones:read' }, 'milestones.add': { scope: 'milestones:write' }, 'milestones.complete': { scope: 'milestones:write' } },
    run: (method, args) => RUN[method](...args),
  };
}
