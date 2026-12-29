// « GIF d'une zone » on a real Windows: drawn with the mouse, filmed, stopped by
// bringing Cliché back, then proposed again.
const { spawn, execSync } = require('node:child_process');
const { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { PNG } = require('pngjs');
const { evidence, sleep, photograph, powershell, pressAt, startCliche } = require('./lib.cjs');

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
    const past = await ready.evaluate((bar) => Math.max(...[...bar.querySelectorAll('*')].map((el) => el.getBoundingClientRect().right)) - bar.getBoundingClientRect().right);
    check(`${name}: that line stays inside its frame`, past <= 0, `${Math.round(past)} px past the edge`);
    copyFileSync(join(folder, gifs().at(-1)), join(evidence, `${name}.gif`));
    photograph(`${name}-after.png`);
    const { items } = await cliche.invoke('list_tray');
    check(`${name}: the GIF is in the session tray`, items[0]?.filename === gifs().at(-1), items[0]?.label);
    const card = cliche.main.locator('.s-card').first();
    check(`${name}: its card copies a GIF and does not annotate it`,
      (await card.getByText('Copier le GIF').count()) === 1 && (await card.getByText('Annoter').count()) === 0);
    check(`${name}: Cliché is back`, !(await minimised()));
  };
  // The window beside the zone. No capture shows it, a photograph of the screen included:
  // it is asked to Windows whether it is there, and to the page what it says.
  const badge = () => cliche.main.context().pages().find((page) => page.url().includes('film.html'));
  const badgeSays = async () => (await badge()?.locator('#text').textContent()) ?? '';
  const badgeIsUp = () =>
    powershell(
      "Add-Type -Name W -Namespace U -MemberDefinition '[DllImport(\"user32.dll\", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t); [DllImport(\"user32.dll\")] public static extern bool IsWindowVisible(IntPtr h);';" +
        "[U.W]::IsWindowVisible([U.W]::FindWindow([NullString]::Value, ('Clich' + [char]0xE9 + ' ' + [char]0xB7 + ' GIF')))",
    ) === 'True';
  /** How much of the window's own background the GIF's middle picture has where the window stands, just above the taskbar. */
  const covered = (name) => {
    const png = join(process.cwd(), evidence, `${name}-frame.png`);
    powershell(
      `Add-Type -AssemblyName System.Drawing; $g = [Drawing.Image]::FromFile('${join(process.cwd(), evidence, `${name}.gif`)}');` +
        '$d = New-Object Drawing.Imaging.FrameDimension $g.FrameDimensionsList[0];' +
        `[void]$g.SelectActiveFrame($d, [int]($g.GetFrameCount($d) / 2)); $g.Save('${png}', [Drawing.Imaging.ImageFormat]::Png)`,
    );
    const image = PNG.sync.read(readFileSync(png));
    let dark = 0;
    let seen = 0;
    for (let y = Math.floor(image.height * 0.925); y < image.height * 0.955; y++) {
      for (let x = Math.floor(image.width * 0.82); x < image.width * 0.98; x++) {
        const at = (y * image.width + x) * 4;
        // `--surface` of the dark theme, give or take the colours of a GIF.
        if ([0x13, 0x18, 0x20].every((wanted, c) => Math.abs(image.data[at + c] - wanted) < 14)) dark++;
        seen++;
      }
    }
    return dark / seen;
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
  await waitFor('limit: the window beside the zone counts', async () => /^Cliché filme · \d+ s \/ 15 s$/.test(await badgeSays()), 4000);
  check('limit: that window is on screen', badgeIsUp());
  await badge().screenshot({ path: join(evidence, 'badge-filming.png') });
  await collected('limit', 1);
  check('limit: the window says the GIF is ready', (await badgeSays()).startsWith('GIF prêt'), await badgeSays());
  await badge().screenshot({ path: join(evidence, 'badge-ready.png') });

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

  // The largest zone there is: the window can only stand over it, and must not be filmed.
  await button('GIF d’une zone').click();
  await waitFor('large: the veil opens', veilIsUp, 5000);
  check('large: « GIF prêt » is gone before the zone is drawn', !badgeIsUp());
  await sleep(1000);
  const [across, down] = await cliche.veil.evaluate(() => [innerWidth, innerHeight]);
  await cliche.veil.mouse.move(2, 2);
  await cliche.veil.mouse.down();
  await cliche.veil.mouse.move(400, 400, { steps: 4 });
  await cliche.veil.mouse.move(across - 2, down - 2, { steps: 8 });
  await cliche.veil.mouse.up();
  await sleep(300);
  await cliche.veil.keyboard.press('Enter');
  await waitFor('large: the recording starts', recording, 5000);
  await sleep(3000);
  check('large: the window is on screen', badgeIsUp());
  const [stopX, stopY] = await badge().evaluate(() => {
    const box = document.getElementById('stop').getBoundingClientRect();
    return [screenX + box.x + box.width / 2, screenY + box.y + box.height / 2].map((v) => Math.round(v * devicePixelRatio));
  });
  pressAt(stopX, stopY);
  await waitFor('large: its button stops the recording', async () => !(await recording()), 2000);
  await collected('large', 3);
  const share = covered('large');
  check('large: that window is not in the GIF', share < 0.05, `${(share * 100).toFixed(1)} % of its colour`);

  // The whole screen, as before.
  await button('Enregistrer GIF').click();
  await sleep(3000);
  check('whole: Cliché stays on screen', !(await minimised()));
  await button('Arrêter GIF').click();
  await collected('whole', 4);

  // A folder of its own for the GIFs, inside the one of the captures.
  const apart = join(folder, 'GIF');
  const same = await cliche.invoke('set_film_dir', { video: false, dir: `"${folder}"` });
  check('folder: the one of the captures stays written once applied', same.gifSaveDir === folder, same.gifSaveDir);
  await cliche.invoke('set_film_dir', { video: false, dir: apart });
  const listed = async () => (await cliche.invoke('list_tray')).items;
  const before = (await listed()).length; // the scrolling captures of the other script too
  await button('Enregistrer GIF').click();
  await sleep(2000);
  await button('Arrêter GIF').click();
  await waitFor('folder: the GIF is listed', async () => (await listed()).length === before + 1, 20000);
  const [newest] = await listed();
  check('folder: it is in the folder chosen', newest.path === join(apart, newest.filename) && existsSync(newest.path), newest.path);
  // Its card opens it in the application Windows plays GIFs with.
  const windowsNow = () => powershell("(Get-Process | Where-Object { $_.MainWindowTitle }).MainWindowTitle -join '|'");
  await cliche.main.locator('.s-card__media').first().dblclick();
  await waitFor('folder: a double-click opens the GIF', async () => windowsNow().includes(newest.id), 20000);
  console.log('windows:', windowsNow());
  photograph('gif-opened.png');
  await cliche.invoke('clear_tray');
  check('folder: « Tout vider » empties the tray', (await listed()).length === 0);
  const box = cliche.main.locator('[role=status]', { hasText: 'GIF prêt' });
  await waitFor('folder: the « GIF prêt » line leaves with the GIF', async () => (await box.count()) === 0, 5000);
  check('folder: and leaves every GIF on the disk', existsSync(newest.path) && gifs().length === 4);

  writeFileSync(join(evidence, 'gif.json'), JSON.stringify(failures));
  await cliche.stop();
  try { execSync('taskkill /F /IM msedge.exe', { stdio: 'ignore' }); } catch {}
  process.exit(failures.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  photograph('gif-crash.png');
  process.exit(1);
});
