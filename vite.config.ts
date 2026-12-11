import { defineConfig } from 'vite';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';

const rootDir = dirname(fileURLToPath(import.meta.url));

// 同时输出 Chrome 扩展入口（viewer.html）与 GitHub Pages 入口（index.html），并清理无用文件
function finalizeOutput() {
  return {
    name: 'finalize-output',
    closeBundle() {
      const outDir = resolve(rootDir, 'dist');
      mkdirSync(resolve(outDir, 'assets'), { recursive: true });
      rmSync(resolve(outDir, 'assets/occt-import-js.js'), { force: true });
      copyFileSync(resolve(outDir, 'viewer.html'), resolve(outDir, 'index.html'));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [finalizeOutput()],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: {
        viewer: resolve(rootDir, 'viewer.html'),
        popup: resolve(rootDir, 'popup.html'),
        privacy: resolve(rootDir, 'privacy.html'),
        background: resolve(rootDir, 'src/background.ts'),
      },
      output: {
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
  },
});
