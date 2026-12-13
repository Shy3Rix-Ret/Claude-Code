// node render.js <outdir> [frames: "all" | "a-b" | "1,5,9"] [quality]
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
  const sel = process.argv[3] || 'all'; const q = parseFloat(process.argv[4] || '0.95');
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  p.on('pageerror', e => console.log('pageerror:', e.message));
  p.on('console', m => { const t = m.text(); if (!t.includes('GPU stall')) console.log('console:', t); });
  await p.goto('http://localhost:8123/index.html');
  await p.waitForFunction(() => window.ready === true, null, { timeout: 120000 });
  const info = await p.evaluate(() => M.info());
  let frames;
  if (sel === 'all') frames = [...Array(info.NFRAMES).keys()];
  else if (sel.includes('-')) { const [a, c] = sel.split('-').map(Number); frames = []; for (let i = a; i <= c; i++) frames.push(i); }
  else frames = sel.split(',').map(Number);
  const t0 = Date.now();
  for (const f of frames) {
    const url = await p.evaluate(([f, q]) => M.renderFrame(f, q), [f, q]);
    fs.writeFileSync(path.join(out, `f${String(f).padStart(5, '0')}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    if (f % 30 === 0) console.log('frame', f, ((Date.now() - t0) / 1000).toFixed(1) + 's');
  }
  console.log('done', frames.length, 'frames in', ((Date.now() - t0) / 1000).toFixed(1), 's');
  await b.close();
})();
