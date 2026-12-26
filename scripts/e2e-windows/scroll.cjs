// « Page défilante (Auto) » on a real Windows: a browser, a real wheel, the real button.
const { spawn } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { evidence, sleep, pointAt, photograph, startCliche, rowNumbers } = require('./lib.cjs');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const CASES = [
  { kind: 'article', rows: 60 },
  { kind: 'code', rows: 150 },
  { kind: 'sticky', rows: 90 },
  { kind: 'lazy', rows: 70 },
  { kind: 'short', rows: 5 },
  // Longer than one picture may be: it must say that the bottom is missing.
  { kind: 'code', rows: 900 },
];

(async () => {
  const cliche = await startCliche(process.argv[2]);
  const report = [];
  for (const { kind, rows } of CASES) {
    const name = `scroll-${kind}-${rows}`;
    const url = `${pathToFileURL(join(__dirname, 'page.html'))}?kind=${kind}&rows=${rows}`;
    const edge = spawn(EDGE, [
      `--user-data-dir=${join(process.env.RUNNER_TEMP, `edge-${name}`)}`,
      '--no-first-run',
      '--start-maximized',
      url,
    ]);
    await sleep(7000);
    pointAt(700, 500);
    photograph(`${name}-before.png`);
    const before = (await cliche.newest())?.id;
    const started = Date.now();
    await cliche.main.locator('button', { hasText: 'Page défilante (Auto)' }).evaluate((button) => button.click());
    await sleep(1000);
    photograph(`${name}-during.png`);
    let message = null;
    let created = null;
    for (;;) {
      message = (await cliche.main.locator('.s-toast, [role=alert], [role=status]').allTextContents()).join(' | ') || message;
      const busy = await cliche.main.locator('button', { hasText: 'Défilement…' }).count();
      if (!busy && Date.now() - started > 3000) break;
      if (Date.now() - started > 90000) break;
      await sleep(150);
    }
    const took = Date.now() - started;
    message = (await cliche.main.locator('.s-toast, [role=alert], [role=status]').allTextContents()).join(' | ') || message;
    const newest = await cliche.newest();
    if (newest && newest.id !== before) created = newest;
    let read = null;
    if (created) {
      const png = await cliche.png(created.id);
      writeFileSync(join(evidence, `${name}.png`), png);
      read = rowNumbers(png);
    }
    const jumps = read ? read.found.flatMap((v, i, all) => (i && v !== all[i - 1] + 1 ? [`${all[i - 1]}→${v}`] : [])) : [];
    report.push({
      name, took, message, label: created?.label ?? null,
      size: read && `${read.width}x${read.height}`,
      rows: read?.found.length ?? 0, first: read?.found[0], last: read?.found.at(-1),
      jumps, damaged: read?.damaged ?? [],
    });
    console.log(JSON.stringify(report.at(-1)));
    edge.kill();
    try { require('node:child_process').execSync('taskkill /F /IM msedge.exe', { stdio: 'ignore' }); } catch {}
    await sleep(1500);
  }
  const failures = report.filter(({ name, rows, first, jumps, message, size }) => {
    if (name.includes('short')) return size !== null || !message.includes("n'a pas défilé");
    const asked = Number(name.split('-').at(-1));
    const cut = message.includes('Il manque peut-être');
    // The longest page does not fit: it must be exact as far as it goes, and say so.
    if (asked > 500) return !cut || first !== 0 || jumps.length > 0 || rows < 400;
    return cut || rows !== asked || first !== 0 || jumps.length > 0;
  });
  for (const { name } of failures) console.log(`FAIL ${name}`);
  writeFileSync(join(evidence, 'scroll.json'), JSON.stringify(report, null, 2));
  await cliche.stop();
  process.exit(failures.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
