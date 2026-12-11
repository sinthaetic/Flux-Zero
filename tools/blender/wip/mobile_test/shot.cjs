const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const [name, w, h, q] of [['desk', 1600, 900, ''], ['phone', 844, 390, '&dpr=2'], ['ships', 1600, 900, '&cam=ships'], ['ships_wet', 1600, 900, '&cam=ships&wet=1&exp=0.5&bloom=0.5&env=0.35&bgk=0.35&sky=overcast_1k.hdr'], ['front', 1600, 900, '&cam=front'], ['wet', 1600, 900, '&wet=1&exp=0.5&bloom=0.5&env=0.35&bgk=0.35&sky=overcast_1k.hdr']]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    p.on('console', m => m.type() === 'error' && console.log('ERR', m.text()));
    await p.goto('http://localhost:8765/index.html?x=1' + q);
    await p.waitForFunction(() => window.RESULT, null, { timeout: 180000 });
    console.log(name, JSON.stringify(await p.evaluate(() => window.RESULT)));
    await p.screenshot({ path: `three_${name}.png` });
    await p.close();
  }
  await b.close();
})();
