// tools/icons.mjs — PNG-иконки из assets/icon.svg (iOS требует PNG без прозрачности).
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';
const svg = await readFile('assets/icon.svg', 'utf8'), b = await chromium.launch({ channel: 'chrome', headless: true });
for (const [name, size, pad] of [['icon-180', 180, 0], ['icon-192', 192, 0], ['icon-512', 512, 0], ['icon-maskable', 512, 0.1]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>body{margin:0;background:#e4d9c2}svg{display:block;width:${100 - pad * 200}vw;height:${100 - pad * 200}vh;margin:${pad * 100}vh ${pad * 100}vw}</style>${svg}`); await p.screenshot({ path: `assets/${name}.png` }); await p.close();
}
await b.close();
