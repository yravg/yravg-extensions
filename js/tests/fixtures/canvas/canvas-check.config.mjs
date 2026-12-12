// The fixture app's canvas check settings (an app keeps one like this at its root).
export default {
  manifest: 'canvas-states.json',
  boards: 'boards',
  registry: 'screens.js',
  lock: 'screens.lock.json',
  start: 'app/index.html',
  ready: '#main',
  demo: 'demo.json',
  variants: 'variants',
  scenes: 'scenes',
  out: '.out/board-diff',
  // X04 draws a tablet and a phone frame (.devframe), scaled to half: each state is measured at the frame's own size
  frames: { selector: '.devframe', hide: '.sbar', of: (id, state) => (id === 'X04' ? (state === 'phone' ? 1 : 0) : null) },
  seed: ({ project }) => { localStorage.setItem('fx.project', JSON.stringify(project)); },
};
