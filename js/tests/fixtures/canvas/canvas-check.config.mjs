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
  seed: ({ project }) => { localStorage.setItem('fx.project', JSON.stringify(project)); },
};
