// X02 in the shape Milestonium's scenes/_lib.mjs defineScene makes: default(page, h) carries .states keyed by state,
// and wraps the page it gets in its own input-only page again (here the shared one), as Milestonium's does.
import { inputOnly } from '../../../../canvas/input-only.js';

const def = { one: async s => { await s.palette('X02'); await s.waitFor('#main *'); } };
const run = async (page, h) => {
  const st = (h && h.state) || 'one';
  if (!def[st]) throw new Error('scene X02 does not drive state ' + st);
  await def[st](inputOnly(page, { id: 'X02', palette: h.palette }));
};
run.states = def;
export default run;
export const states = Object.keys(def).slice(1);
