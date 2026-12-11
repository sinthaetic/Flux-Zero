const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ ...devices['iPhone 13'], isMobile: true });
  const p = await ctx.newPage();
  p.on('console', m => (m.type() === 'error') && console.log('ERR', m.text().slice(0, 300)));
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://localhost:8766/index.html');
  await p.waitForSelector('#load', { state: 'detached', timeout: 120000 });
  await p.waitForTimeout(6000);
  await p.screenshot({ path: 'p_follow.png' });
  console.log(await p.textContent('#sub'));
  await p.click('#wet'); await p.waitForTimeout(6000); await p.screenshot({ path: 'p_wet.png' });
  console.log(await p.textContent('#sub'));
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(4000); await p.screenshot({ path: 'p_land.png' });
  await b.close();
})();
