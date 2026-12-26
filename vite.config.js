import fs from 'node:fs';
import { defineConfig } from 'vite';
import { de } from './src/i18n/de.js';

const lookUp = (key) => key.split('.').reduce((node, part) => node?.[part], de);
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

// Writes the German texts into index.html, so that the page can be read before (and
// without) JavaScript: <span data-t="mode.route"></span> becomes <span …>Route</span>.
const germanTexts = {
  name: 'german-texts',
  transformIndexHtml(html) {
    const text = (key) => {
      const value = lookUp(key);
      if (typeof value !== 'string') throw new Error(`No German text for "${key}"`);
      return escape(value);
    };
    return html
      .replace(/(data-t="([\w.]+)"[^>]*>)(?=<\/)/g, (_, tag, key) => tag + text(key))
      .replace(/data-t-label="([\w.]+)"/g, (mark, key) => `${mark} aria-label="${text(key)}"`)
      .replace(/data-t-placeholder="([\w.]+)"/g, (mark, key) => `${mark} placeholder="${text(key)}"`);
  },
};

// The licences of what we ship have to come along: dist/licences.txt
const LICENCES = {
  'MapLibre GL JS': 'node_modules/maplibre-gl/LICENSE.txt',
  'three.js': 'node_modules/three/LICENSE',
  'Atkinson Hyperlegible Next': 'node_modules/@fontsource-variable/atkinson-hyperlegible-next/LICENSE',
  'Tabler Icons': 'src/assets/LICENSE-tabler-icons.txt',
};
const licences = {
  name: 'licences',
  generateBundle() {
    const texts = Object.entries(LICENCES).map(
      ([name, file]) => `${name}\n\n${fs.readFileSync(file, 'utf8')}`,
    );
    this.emitFile({ type: 'asset', fileName: 'licences.txt', source: texts.join(`\n${'='.repeat(80)}\n\n`) });
  },
};

export default defineConfig({
  plugins: [germanTexts, licences],
  build: {
    target: 'es2023',
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      checks: { pluginTimings: false },
      input: [
        'index.html',
        'impressum.html',
        'datenschutz.html',
        'schattige-wege.html',
        'rollstuhl-routen.html',
        'wege-ohne-treppen.html',
        'en/shady-walks.html',
        'en/wheelchair-routes.html',
        'en/step-free-routes.html',
        '404.html',
        'maintenance.html',
        'admin/index.html',
        'admin/login.html',
      ],
      // Its own file, because it changes less often than the app.
      output: { codeSplitting: { groups: [{ name: 'maplibre', test: /node_modules[\\/]maplibre-gl/ }] } },
    },
  },
  worker: { format: 'es' },
});
