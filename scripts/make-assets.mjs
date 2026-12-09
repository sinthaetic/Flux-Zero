// Genererar PLATSHÅLLARE: hemskärmsikon (512/192/180, ogenomskinlig) och Open Graph-bild (1200x630).
// Kör:  npm run assets   (kräver Playwright, finns inte som beroende i projektet)
// Byt ut filerna i public/ mot riktig grafik när du har den.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const font = `file://${root}/node_modules/@fontsource/orbitron/files/orbitron-latin-900-normal.woff2`;

const bg = `
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#04050f"/><stop offset=".6" stop-color="#140a3a"/><stop offset="1" stop-color="#ff2bd6"/></linearGradient>
    <linearGradient id="road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#19e6ff" stop-opacity=".0"/><stop offset="1" stop-color="#19e6ff" stop-opacity=".9"/></linearGradient>
  </defs>`;
const lines = (w, h, horizon) => {
  let s = '';
  for (let i = -8; i <= 8; i++) s += `<line x1="${w / 2 + i * w * 0.02}" y1="${horizon}" x2="${w / 2 + i * w * 0.2}" y2="${h}" stroke="#19e6ff" stroke-width="${Math.max(2, w / 300)}" opacity=".55"/>`;
  for (let k = 1; k < 8; k++) { const y = horizon + (h - horizon) * (k / 8) ** 1.8; s += `<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="#ff2bd6" stroke-width="${Math.max(1.5, w / 400)}" opacity=".5"/>`; }
  return s;
};
const icon = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">${bg}
  <rect width="512" height="512" fill="url(#sky)"/>
  <rect y="300" width="512" height="212" fill="#04050f"/>${lines(512, 512, 300).replace(/<line/g, '<line')}
  <polygon points="256,120 372,300 256,262 140,300" fill="#dfe8ff" stroke="#19e6ff" stroke-width="6"/>
  <polygon points="256,150 300,262 256,250 212,262" fill="#ff2bd6"/>
  <text x="256" y="440" text-anchor="middle" font-family="Orb" font-weight="900" font-size="64" fill="#fff" letter-spacing="6">FLUX ZERO</text></svg>`;
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">${bg}
  <rect width="1200" height="630" fill="url(#sky)"/><rect y="330" width="1200" height="300" fill="#04050f"/>${lines(1200, 630, 330)}
  <polygon points="860,170 1010,330 860,300 710,330" fill="#dfe8ff" stroke="#19e6ff" stroke-width="5"/><polygon points="860,200 905,300 860,290 815,300" fill="#ff2bd6"/>
  <text x="70" y="270" font-family="Orb" font-weight="900" font-size="110" fill="#fff" letter-spacing="8">FLUX</text>
  <text x="70" y="390" font-family="Orb" font-weight="900" font-size="110" fill="#19e6ff" letter-spacing="8">ZERO</text>
  <text x="74" y="450" font-family="Orb" font-weight="900" font-size="26" fill="#ff2bd6" letter-spacing="10">ANTIGRAVITATIONSRACING</text></svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
async function render(svg, w, h, out) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>@font-face{font-family:Orb;src:url(${font})}body{margin:0;background:#04050f}</style>${svg}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(root, 'public', out), omitBackground: false });
}
await render(icon(512), 512, 512, 'icons/icon-512.png');
await render(icon(192), 192, 192, 'icons/icon-192.png');
await render(icon(180), 180, 180, 'icons/apple-touch-icon.png');
await render(og, 1200, 630, 'og-image.png');
await browser.close();
console.log('klart');
