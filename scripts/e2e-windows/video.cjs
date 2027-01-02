// Videos on a real Windows: filmed, stopped in every way, read back by ANOTHER decoder
// (Edge), then turned into images for an AI.
const { spawn, execSync } = require('node:child_process');
const { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const { PNG } = require('pngjs');
const { evidence, sleep, photograph, powershell, pressAt, startCliche } = require('./lib.cjs');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const COLOURS = [[200, 30, 30], [30, 140, 30], [30, 30, 200], [200, 180, 30], [180, 30, 180], [30, 180, 180], [100, 100, 100], [230, 120, 20]];
const exe = process.argv[2];
const failures = [];
const measures = {};
const check = (what, ok, seen = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${seen}`);
  if (!ok) failures.push(what);
};
const near = (a, b, by) => a.every((value, at) => Math.abs(value - b[at]) <= by);

/** How much processor (100 = one core) and memory cliche.exe takes over `ms`. */
const usage = (ms) => {
  const seen = powershell(
    "$p = Get-Process cliche | Sort-Object WorkingSet64 -Descending | Select-Object -First 1; $a = $p.TotalProcessorTime.TotalMilliseconds; $w = [Diagnostics.Stopwatch]::StartNew();" +
      `Start-Sleep -Milliseconds ${ms}; $p.Refresh(); $cpu = 100 * ($p.TotalProcessorTime.TotalMilliseconds - $a) / $w.ElapsedMilliseconds;` +
      "'{0} {1}' -f [int]$cpu, [int]($p.PrivateMemorySize64 / 1MB)",
  );
  const [cpu, memoryMb] = seen.split(' ').map(Number);
  return { cpu, memoryMb };
};

(async () => {
  spawn(EDGE, [
    `--user-data-dir=${join(process.env.RUNNER_TEMP, 'edge-video')}`,
    '--no-first-run',
    '--start-maximized',
    `${pathToFileURL(join(__dirname, 'steps.html'))}`,
  ]);
  await sleep(6000);
  // The GIF tests leave a zone as large as the screen, proposed again: a drag inside it
  // would move it instead of drawing another.
  const kept = join(process.env.APPDATA, 'dev.thierryvm.cliche', 'studio-prefs.tsv');
  if (existsSync(kept)) writeFileSync(kept, readFileSync(kept, 'utf8').replace(/^film_zone\t.*\n/m, ''));
  const cliche = await startCliche(exe);
  await cliche.invoke('clear_tray');
  await cliche.invoke('set_film_dir', { video: true, dir: null });
  const { effectiveSaveDir: folder, gifSaveDir } = await cliche.invoke('get_studio_prefs');
  const unfinished = () => readdirSync(folder).filter((name) => name.endsWith('.part.mp4'));
  const videos = () => readdirSync(folder).filter((name) => /^cliche-rec-\d+\.mp4$/.test(name)).sort();
  const button = (text) => cliche.main.locator('button', { hasText: text });
  const minimised = () => cliche.main.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|is_minimized', { label: 'main' }));
  const status = () => cliche.invoke('get_recording_status');
  const recording = async () => (await status()).active;
  const waitFor = async (what, test, limit) => {
    const started = Date.now();
    while (!(await test())) {
      if (Date.now() - started > limit) return check(what, false, `after ${limit} ms`);
      await sleep(100);
    }
    check(what, true, `after ${Date.now() - started} ms`);
  };
  const badge = () => cliche.main.context().pages().find((page) => page.url().includes('film.html'));
  const badgeSays = async () => (await badge()?.locator('#text').textContent()) ?? '';
  const veilIsUp = () => cliche.veil.evaluate(() => !document.getElementById('frame').hidden);
  const shortcut = () => powershell("Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait('^+5')");
  const listed = async () => (await cliche.invoke('list_tray')).items;

  // Another reader than the one that wrote the file: Edge plays it from a local address.
  const server = createServer((request, response) => {
    const path = join(folder, decodeURIComponent(request.url.slice(1)));
    if (!path.endsWith('.mp4')) {
      response.writeHead(200, { 'Content-Type': 'text/html' }).end('<video muted></video>');
      return;
    }
    const { size } = statSync(path);
    const [from, to] = (request.headers.range ?? 'bytes=0-').slice(6).split('-').map((part) => (part ? Number(part) : undefined));
    const end = to ?? size - 1;
    response.writeHead(206, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${from}-${end}/${size}`, 'Content-Length': end - from + 1 });
    createReadStream(path, { start: from, end }).pipe(response);
  }).listen(8123);
  const player = await (await chromium.launch({ channel: 'msedge', headless: true })).newPage();
  await player.goto('http://127.0.0.1:8123/');
  /** Size, length, and the colour found at points given as fractions, in the middle. */
  const play = (name, points = []) =>
    player.evaluate(
      async ([address, places]) => {
        const video = document.querySelector('video');
        const event = (kind) => new Promise((done, fail) => {
          video.addEventListener(kind, done, { once: true });
          video.addEventListener('error', () => fail(new Error(video.error?.message)), { once: true });
        });
        const loaded = event('loadeddata');
        video.src = address;
        await loaded;
        const sought = event('seeked');
        video.currentTime = video.duration / 2;
        await sought;
        const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
        const context = canvas.getContext('2d');
        context.drawImage(video, 0, 0);
        const colours = places.map(([x, y]) => [...context.getImageData(Math.floor(x * canvas.width), Math.floor(y * canvas.height), 1, 1).data.slice(0, 3)]);
        return { width: video.videoWidth, height: video.videoHeight, duration: video.duration, colours };
      },
      [`/${encodeURIComponent(name)}`, points],
    );

  const drawZone = async (x, y, width, height) => {
    await cliche.veil.mouse.move(x, y);
    await cliche.veil.mouse.down();
    await cliche.veil.mouse.move(x + width / 2, y + height / 2, { steps: 6 });
    await cliche.veil.mouse.move(x + width, y + height, { steps: 6 });
    await cliche.veil.mouse.up();
    await sleep(300);
    await cliche.veil.keyboard.press('Enter');
  };
  const openVeil = async (name) => {
    await button('Vidéo d’une zone').click();
    await waitFor(`${name}: the veil opens`, veilIsUp, 5000);
    await sleep(800);
  };
  const collected = async (name, count) => {
    await waitFor(`${name}: the video is written`, () => videos().length === count, 20000);
    const ready = cliche.main.locator('[role=status]', { hasText: 'Vidéo prête' }).filter({ hasText: videos().at(-1) });
    await waitFor(`${name}: the « Vidéo prête » line names it`, async () => (await ready.count()) === 1, 10000);
    check(`${name}: nothing unfinished is left`, unfinished().length === 0);
    const [item] = await listed();
    check(`${name}: it is in the session tray`, item?.filename === videos().at(-1) && item.source === 'video', item?.label);
    check(`${name}: Cliché is back`, !(await minimised()));
    copyFileSync(join(folder, item.filename), join(evidence, `video-${name}.mp4`));
    return item;
  };

  // The switch, its warning, and what is remembered.
  await cliche.main.locator('.s-segmented__btn', { hasText: 'Vidéo' }).click();
  const note = await cliche.main.locator('.s-batch-bar__note').textContent();
  check('choice: the warning is on screen before filming', note.includes('Rien n’est masqué'), note);
  await cliche.main.locator('.s-segmented__btn', { hasText: 'Nette' }).click();
  await sleep(300);
  const prefs = await cliche.invoke('get_studio_prefs');
  check('choice: it is remembered', prefs.filmVideo === true && prefs.videoQuality === 'sharp');
  photograph('video-choice.png');

  // Escape films nothing, and neither does a zone too small for the encoder.
  await openVeil('escape');
  const hint = await cliche.veil.locator('#hint').textContent().catch(() => '');
  check('escape: the veil says 60 s', hint.includes('60 s'), hint);
  await cliche.veil.keyboard.press('Escape');
  await sleep(1000);
  check('escape: nothing is recorded', !(await recording()) && videos().length === 0);
  await openVeil('small');
  await drawZone(900, 500, 40, 40);
  await waitFor('small: the veil says why', async () => (await cliche.veil.locator('#toast-text').textContent()).includes('trop petite'), 4000);
  check('small: and stays, to draw a larger one', await veilIsUp());
  await cliche.veil.keyboard.press('Escape');
  await sleep(1000);
  check('small: nothing is recorded', !(await recording()) && videos().length + unfinished().length === 0);

  // A zone under Cliché's own window, ended by the shortcut.
  await openVeil('zone');
  await drawZone(640, 300, 641, 401);
  await waitFor('zone: the recording starts', recording, 5000);
  const begun = Date.now();
  await sleep(1500);
  check('zone: Cliché is in the taskbar', await minimised());
  await waitFor('zone: the window beside the zone counts', async () => /^Cliché filme · \d+ s \/ 60 s$/.test(await badgeSays()), 4000);
  const fits = () => badge().evaluate(() => { const text = document.getElementById('text'); return innerHeight >= 50 && text.scrollWidth <= text.clientWidth; });
  check('zone: its words fit in that window', await fits());
  await sleep(4000);
  // The time Cliché shows, not this script's: the first picture comes after the veil has left.
  const { elapsedMs: shown } = await status();
  measures.zoneStartMs = Date.now() - begun - shown;
  check('zone: filming starts soon after the zone is confirmed', measures.zoneStartMs < 2500, `${measures.zoneStartMs} ms`);
  shortcut();
  await waitFor('zone: the shortcut stops it', async () => !(await recording()), 3000);
  const zone = await collected('zone', 1);
  check('zone: the window asks to watch it first', (await badgeSays()).startsWith('Vidéo prête · regardez-la'), await badgeSays());
  check('zone: and those fit too', await fits());
  // The top left corner is the page's own background: Cliché was there a moment before.
  const seen = await play(zone.filename, [[0.03, 0.05], [0.5, 0.95]]);
  check('zone: Edge plays it at the size of the zone, made even', seen.width === 640 && seen.height === 400, JSON.stringify(seen));
  check('zone: its colours are those of the screen', near(seen.colours[0], [244, 241, 234], 6) && near(seen.colours[1], [244, 241, 234], 6));
  check('zone: it lasts as long as Cliché says', Math.abs(seen.duration - shown / 1000) < 1.5, `${seen.duration} s, ${shown} ms shown`);
  const card = cliche.main.locator('.s-card').first();
  const poster = await card.locator('img').evaluate(async (image) => { await image.decode(); return image.naturalWidth; }).catch(String);
  check('zone: its card shows its first picture', poster === 640, poster);
  check('zone: its card offers what a video can do, and nothing else',
    (await card.getByText('Images pour IA').count()) === 1 && (await card.getByText('Annoter').count()) === 0 &&
      (await card.locator('[aria-label="Épingler"]').count()) === 0);
  check('zone: a video alone cannot be printed', await button('Imprimer').isDisabled());
  photograph('video-ready.png');

  // Images for an AI.
  const asked = Date.now();
  await card.getByText('Images pour IA').click();
  await waitFor('sheets: they arrive in the tray', async () => (await listed())[0].source === 'sheet', 60000);
  measures.sheetsOfZoneMs = Date.now() - asked;
  await sleep(500);
  const sheets = (await listed()).filter((item) => item.source === 'sheet');
  const dropped = powershell("Add-Type -AssemblyName System.Windows.Forms; ([Windows.Forms.Clipboard]::GetFileDropList() | Measure-Object).Count").trim();
  check('sheets: they are on the clipboard as files', Number(dropped) === sheets.length, `${dropped} of ${sheets.length}`);
  const found = new Set();
  for (const [at, sheet] of sheets.entries()) {
    const bytes = await cliche.png(sheet.id);
    writeFileSync(join(evidence, `sheet-${at}.png`), bytes);
    const image = PNG.sync.read(bytes);
    const counts = COLOURS.map(() => 0);
    for (let p = 0; p < image.data.length; p += 16) {
      const pixel = [image.data[p], image.data[p + 1], image.data[p + 2]];
      const colour = COLOURS.findIndex((wanted) => near(wanted, pixel, 8));
      if (colour >= 0) counts[colour]++;
    }
    counts.forEach((count, colour) => count > 2000 && found.add(colour));
    check('sheets: within what every AI accepts', Math.max(image.width, image.height) <= 2576 && bytes.length < 10_000_000, `${image.width}x${image.height}, ${Math.round(bytes.length / 1024)} KB`);
  }
  check('sheets: every step shown on screen is on them', found.size >= Math.min(8, Math.floor(seen.duration)), `${found.size} steps in ${seen.duration.toFixed(1)} s`);
  check('sheets: they can be annotated', (await cliche.main.locator('.s-card').first().getByText('Annoter').count()) === 1);
  photograph('video-sheets.png');

  // The whole screen: the window can only stand over it, and must not be filmed.
  await button('Enregistrer vidéo').click();
  await waitFor('whole: the recording starts', recording, 5000);
  await sleep(2500);
  check('whole: Cliché leaves the screen', await minimised());
  measures.wholeSharp = { ...usage(4000), frames: (await status()).frameCount, ms: (await status()).elapsedMs };
  const at = await badge().evaluate(() => {
    const box = document.getElementById('stop').getBoundingClientRect();
    return { stop: [screenX + box.x + box.width / 2, screenY + box.y + box.height / 2].map((v) => Math.round(v * devicePixelRatio)), middle: [(screenX + 200) / screen.width, (screenY + 5) / screen.height] };
  });
  photograph('video-whole.png');
  pressAt(...at.stop);
  await waitFor('whole: the button of that window stops it', async () => !(await recording()), 3000);
  const whole = await collected('whole', 2);
  const screen = await play(whole.filename, [at.middle]);
  check('whole: it is as large as the screen', screen.width === whole.width && screen.width >= 1024, `${screen.width}x${screen.height}`);
  check('whole: that window is not in the video', screen.colours[0][0] + screen.colours[0][1] + screen.colours[0][2] > 150, screen.colours[0].join());

  // The two other qualities.
  await cliche.main.locator('.s-segmented__btn', { hasText: 'Fluide' }).click();
  await button('Enregistrer vidéo').click();
  await waitFor('smooth: the recording starts', recording, 5000);
  await sleep(1500);
  measures.wholeSmooth = { ...usage(4000), frames: (await status()).frameCount, ms: (await status()).elapsedMs };
  spawn(exe, []); // a second launch brings the first one back, as the taskbar does
  await waitFor('smooth: reopening Cliché stops it', async () => !(await recording()), 4000);
  await play((await collected('smooth', 3)).filename);
  await cliche.main.locator('.s-segmented__btn', { hasText: 'Légère' }).click();
  await button('Enregistrer vidéo').click();
  await waitFor('light: the recording starts', recording, 5000);
  await sleep(1500);
  measures.wholeLight = { ...usage(4000), frames: (await status()).frameCount, ms: (await status()).elapsedMs };

  // Held for five seconds: they must be in neither the time nor the video.
  await badge().locator('#pause').click();
  await waitFor('pause: the window says so', async () => (await badgeSays()).startsWith('En pause'), 2000);
  const heldAt = (await status()).elapsedMs;
  photograph('video-pause.png');
  await sleep(5000);
  const { paused, elapsedMs: stillAt, frameCount: heldFrames } = await status();
  check('pause: the time stands still', paused && stillAt - heldAt < 300, `${heldAt} then ${stillAt} ms, ${heldFrames} frames`);
  await badge().locator('#pause').click();
  await waitFor('pause: it goes on', async () => (await badgeSays()).startsWith('Cliché filme'), 2000);
  await sleep(1500);
  const filmedMs = (await status()).elapsedMs;
  shortcut();
  const light = await play((await collected('light', 4)).filename);
  check('pause: it is not in the video', Math.abs(light.duration - filmedMs / 1000) < 1.5, `${light.duration} s, ${filmedMs} ms filmed`);
  check('light: it is reduced', Math.max(light.width, light.height) <= 1280, `${light.width}x${light.height}`);
  await cliche.main.locator('.s-segmented__btn', { hasText: 'Nette' }).click();

  // The shortcut alone, to the 60 s limit.
  shortcut();
  await waitFor('limit: the shortcut opens the veil', veilIsUp, 5000);
  await sleep(1000);
  const drawn = await cliche.veil.evaluate(() => {
    const box = document.getElementById('selection').getBoundingClientRect();
    return [box.x, box.y, box.width, box.height].map((v) => Math.round(v * window.devicePixelRatio));
  });
  check('limit: the last zone is proposed', drawn.join() === '640,300,641,401', drawn.join());
  await cliche.veil.keyboard.press('Enter');
  await waitFor('limit: the recording starts', recording, 5000);
  await sleep(5000);
  measures.zoneAt5s = usage(3000);
  await sleep(42000);
  measures.zoneAt50s = usage(3000);
  await waitFor('limit: it stops by itself', async () => !(await recording()), 15000);
  const limit = await collected('limit', 5);
  const long = await play(limit.filename);
  check('limit: it lasts 60 s', Math.abs(long.duration - 60) < 0.5, `${long.duration} s`);
  measures.limitBytes = limit.bytes;
  const grown = measures.zoneAt50s.memoryMb - measures.zoneAt5s.memoryMb;
  check('limit: the memory does not grow with the length', grown < 60, `${grown} MB more after 45 s`);
  const before = (await listed()).length;
  const again = Date.now();
  await cliche.main.locator('[role=status]').getByRole('button', { name: 'Images pour IA' }).click();
  await waitFor('limit: its images arrive', async () => (await listed()).length > before, 90000);
  measures.sheetsOf60sMs = Date.now() - again;
  measures.sheetsOf60s = (await listed()).length - before;

  // A folder of their own, and the GIFs' left alone.
  const apart = join(process.env.RUNNER_TEMP, 'Mes vidéos');
  mkdirSync(apart, { recursive: true });
  const moved = await cliche.invoke('set_film_dir', { video: true, dir: apart });
  check('folder: the videos get their own, not the GIFs', moved.videoSaveDir === apart && moved.gifSaveDir === gifSaveDir, moved.videoSaveDir);
  await button('Enregistrer vidéo').click();
  await waitFor('folder: the recording starts', recording, 5000);
  await sleep(1500);
  shortcut();
  await waitFor('folder: the video goes there', () => readdirSync(apart).filter((name) => /^cliche-rec-\d+\.mp4$/.test(name)).length === 1, 20000);
  check('folder: and nowhere else', videos().length === 5);
  await cliche.invoke('set_film_dir', { video: true, dir: null });
  await sleep(2000);

  // « Tout vider » leaves the videos on the disk, and the cross deletes one.
  await cliche.invoke('delete_tray_item', { id: limit.id });
  await sleep(12000); // ten seconds to change one’s mind
  check('tray: the cross deletes the file', !videos().includes(limit.filename));
  await cliche.invoke('clear_tray');
  check('tray: « Tout vider » leaves the others on the disk', (await listed()).length === 0 && videos().length === 4);
  for (const name of videos()) measures[`bytes ${name}`] = statSync(join(folder, name)).size;

  console.log('measures', JSON.stringify(measures, null, 1));
  writeFileSync(join(evidence, 'video.json'), JSON.stringify({ failures, measures }));
  await cliche.stop();
  try { execSync('taskkill /F /IM msedge.exe', { stdio: 'ignore' }); } catch {}
  process.exit(failures.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  console.log('measures', JSON.stringify(measures));
  try { photograph('video-crash.png'); } catch {}
  process.exit(1);
});
