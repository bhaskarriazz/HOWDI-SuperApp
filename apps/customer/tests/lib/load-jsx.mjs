// Test-only: import one of the customer app's JSX modules in plain Node through Vite's own transform pipeline (the same
// @vitejs/plugin-react the build uses), so a test can mount the real component with react-dom. Stylesheet imports are
// replaced by empty modules (there is no page to style). Bare imports (react, react-dom) are externalised to Node and
// therefore resolve to the same React instance as the test itself.
import { runnerImport } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url)); // apps/customer
const NO_CSS = '\0test-no-css';
const noStylesheets = { name: 'test-no-css', enforce: 'pre', resolveId: id => (/\.css(\?|$)/.test(id) ? NO_CSS : null), load: id => (id === NO_CSS ? 'export default ""' : null) };

export async function loadModule(relativePath) {
  const { module } = await runnerImport(relativePath, {
    root, logLevel: 'error', plugins: [noStylesheets, react()],
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  return module;
}
