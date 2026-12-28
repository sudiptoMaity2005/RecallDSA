import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { createManifest } from './manifest.mjs';
import { generateIconsToDir } from './generate-icons.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const arg = process.argv[2] ?? 'all';
const targets = arg === 'all' ? ['chromium', 'firefox'] : [arg];

for (const t of targets) {
  if (t !== 'chromium' && t !== 'firefox') {
    console.error(`Unknown build target: ${t}. Expected chromium, firefox, or all.`);
    process.exit(1);
  }
}

async function buildTarget(target) {
  const outDir = path.join(rootDir, 'dist', target);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`\n[RecallDSA] Building ${target} -> dist/${target}/`);

  // 1. Build HTML extension pages (popup.html & dashboard.html)
  await build({
    configFile: false,
    root: rootDir,
    base: './',
    plugins: [react()],
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    build: {
      outDir,
      emptyOutDir: false,
      sourcemap: false,
      rollupOptions: {
        input: {
          popup: path.join(rootDir, 'popup.html'),
          dashboard: path.join(rootDir, 'dashboard.html'),
        },
      },
    },
  });

  // 2. Build standalone IIFE background script (zero external chunk imports)
  await build({
    configFile: false,
    root: rootDir,
    plugins: [],
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    build: {
      outDir,
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: path.join(rootDir, 'src/background/index.ts'),
        name: 'RecallDSABackground',
        formats: ['iife'],
        fileName: () => 'background.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 3. Build standalone IIFE content script (React + Shadow DOM CSS inlined)
  await build({
    configFile: false,
    root: rootDir,
    plugins: [react()],
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    build: {
      outDir,
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: path.join(rootDir, 'src/content/index.tsx'),
        name: 'RecallDSAContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 4. Generate icons & write target manifest.json
  generateIconsToDir(outDir);
  const manifest = createManifest(target);
  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
    'utf-8'
  );

  console.log(`[RecallDSA] Finished ${target} build cleanly.`);
}

for (const target of targets) {
  await buildTarget(target);
}
