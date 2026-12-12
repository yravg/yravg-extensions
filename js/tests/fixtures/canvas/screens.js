// A two-screen registry for the canvas tests (an app keeps its own like this).
export const SCREENS = [
  { n: 'X01', en: 'Demo list', id: 'Daftar demo', kw: 'list demo', open: { view: 'list' } },
  { n: 'X02', en: 'Demo detail', id: 'Detail demo', kw: 'detail', open: { view: 'detail' } },
  { n: 'X04', en: 'Devices', kw: 'tablet phone device', open: { view: 'devices' } },
  { n: 'X03', en: 'Settings added after the canvas', kw: 'settings', open: { route: 'settings' }, after: true },
];
