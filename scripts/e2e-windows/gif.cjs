// « GIF d'une zone » on a real Windows: drawn with the mouse, filmed, stopped by
// bringing Cliché back, then proposed again.
const { spawn, execSync } = require('node:child_process');
const { copyFileSync, readdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { evidence, sleep, photograph, powershell, startCliche } = require('./lib.cjs');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const exe = process.argv[2];
const failures = [];
const check = (what, ok, seen = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${seen}`);
  if (!ok) failures.push(what);
};

(async () => {
  spawn(EDGE, [
    `--user-data-dir=${join(process.env.RUNNER_TEMP, 'edge-gif')}`,
    '--no-first-run',
    '--start-maximized',
    `${pathToFileURL(join(__dirname, 'moving.html'))}`,
  ]);
  await sleep(6000);
  const cliche = await startCliche(exe);
  const { effectiveSaveDir: folder } = await cliche.invoke('get_studio_prefs');
  const gifs = () => readdirSync(folder).filter((name) => name.endsWith('.gif')).sort();
  const button = (text) => cliche.main.locator('button', { hasText: text });
  const minimised = () => cliche.main.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|is_minimized', { label: 'main' }));
  const recording = async () => (await cliche.invoke('get_recording_status')).active;
  const waitFor = async (what, test, limit) => {
    const started = Date.now();
    while (!(await test())) {
      if (Date.now() - started > limit) return check(what, false, `after ${limit} ms`);
      await sleep(100);
    }
    check(what, true, `after ${Date.now() - started} ms`);
  };
  const collected = async (name, count) => {
    await waitFor(`${name}: the GIF is written`, () => gifs().length === count, 40000);
    // The file exists from the first encoded picture on: only the app's own line, with
    // this file's name in it, says that it is complete.
    const ready = cliche.main.locator('[role=status]', { hasText: 'GIF prêt' }).filter({ hasText: gifs().at(-1) });
    await waitFor(`${name}: the « GIF prêt » line names it`, async () => (await ready.count()) === 1, 20000);
    copyFileSync(join(folder, gifs().at(-1)), join(evidence, `${name}.gif`));
    photograph(`${name}-after.png`);
    check(`${name}: Cliché is back`, !(await minimised()));
  };
  const veilIsUp = () => cliche.veil.evaluate(() => !document.getElementById('frame').hidden);

  // Escape films nothing.
  await button('GIF d’une zone').click();
  await waitFor('escape: the veil opens', veilIsUp, 5000);
  await sleep(800);
  await cliche.veil.keyboard.press('Escape');
  await sleep(1000);
  check('escape: nothing is recorded', !(await recording()) && gifs().length === 0);

  // A zone right under Cliché's own window, filmed to the 15 s limit.
  await button('GIF d’une zone').click();
  await waitFor('limit: the veil opens', veilIsUp, 5000);
  await sleep(800);
  check('limit: no zone is proposed the first time', await cliche.veil.evaluate(() => document.getElementById('selection').hidden));
  await cliche.veil.mouse.move(640, 300);
  await cliche.veil.mouse.down();
  await cliche.veil.mouse.move(1100, 600, { steps: 8 });
  await cliche.veil.mouse.move(1280, 700, { steps: 8 });
  await cliche.veil.mouse.up();
  await sleep(300);
  photograph('limit-zone.png');
  await cliche.veil.keyboard.press('Enter');
  await waitFor('limit: the recording starts', recording, 5000);
  await sleep(1500);
  check('limit: Cliché is in the taskbar', await minimised());
  photograph('limit-during.png');
  await collected('limit', 1);

  // The same zone comes back; Cliché, reopened, ends the recording.
  await button('GIF d’une zone').click();
  await waitFor('again: the veil opens', veilIsUp, 5000);
  await sleep(1000);
  const drawn = await cliche.veil.evaluate(() => {
    const box = document.getElementById('selection').getBoundingClientRect();
    return [box.x, box.y, box.width, box.height].map((v) => Math.round(v * window.devicePixelRatio));
  });
  check('again: the last zone is proposed', drawn.join() === '640,300,640,400', drawn.join());
  photograph('again-zone.png');
  // The real keyboard: nothing was clicked on the veil, so it must have the focus itself.
  powershell("Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait('{ENTER}')");
  await waitFor('again: the recording starts', recording, 5000);
  await sleep(4000);
  const reopened = Date.now();
  spawn(exe, []); // a second launch brings the first one back, as the taskbar does
  await waitFor('again: reopening Cliché stops it', async () => !(await recording()), 4000);
  console.log('stopped after', Date.now() - reopened, 'ms');
  await collected('again', 2);

  // The whole screen, as before.
  await button('Enregistrer GIF').click();
  await sleep(3000);
  check('whole: Cliché stays on screen', !(await minimised()));
  await button('Arrêter GIF').click();
  await collected('whole', 3);

  writeFileSync(join(evidence, 'gif.json'), JSON.stringify(failures));
  await cliche.stop();
  try { execSync('taskkill /F /IM msedge.exe', { stdio: 'ignore' }); } catch {}
  process.exit(failures.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  photograph('gif-crash.png');
  process.exit(1);
});
