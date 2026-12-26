// Puts the app together in dist/: the main process, its bridge to the window, and the window itself.
import { build } from 'esbuild';
import fs from 'node:fs';

const common = { bundle: true, logLevel: 'warning', absWorkingDir: import.meta.dirname };
fs.rmSync(`${import.meta.dirname}/dist`, { recursive: true, force: true });
await Promise.all([
  build({ ...common, entryPoints: ['main/main.js'], outfile: 'dist/main.cjs', platform: 'node', format: 'cjs', target: 'node22', external: ['electron'] }),
  build({ ...common, entryPoints: ['main/preload.js'], outfile: 'dist/preload.cjs', platform: 'node', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: ['ui/worker.js'], outfile: 'dist/worker.js', format: 'iife', target: 'chrome140', minify: true }),
  build({ ...common, entryPoints: ['ui/main.jsx'], outfile: 'dist/window.js', format: 'esm', target: 'chrome140', jsx: 'automatic', minify: true, define: { 'process.env.NODE_ENV': '"production"' } }),
]);
for (const f of ['index.html', 'style.css']) fs.copyFileSync(`${import.meta.dirname}/ui/${f}`, `${import.meta.dirname}/dist/${f}`);

// Code from others is bundled into the files above. Their licences ask that these texts go along with every copy of the app.
const OTHERS = { 'ss-designer': '../poc/vendor/ss-designer', react: 'node_modules/react', 'react-dom': 'node_modules/react-dom', scheduler: 'node_modules/scheduler' };
fs.writeFileSync(`${import.meta.dirname}/dist/licenses.txt`, Object.entries(OTHERS).map(([name, dir]) => `${name}\n\n${fs.readFileSync(`${import.meta.dirname}/${dir}/LICENSE`, 'utf8').trim()}\n`).join(`\n${'-'.repeat(80)}\n\n`));
