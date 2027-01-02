// Drives the real cliche.exe on a real Windows desktop: WebView2 opens a debugging port
// when the environment asks for it, and Playwright clicks the application's own buttons.
const { spawn, execFileSync } = require('node:child_process');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const { PNG } = require('pngjs');

const evidence = process.env.EVIDENCE ?? 'evidence';
mkdirSync(evidence, { recursive: true });

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const powershell = (script) =>
  execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim();

const FORMS = 'Add-Type -AssemblyName System.Windows.Forms, System.Drawing;';

/** Puts the REAL pointer somewhere: the wheel goes to whatever is under it. */
const pointAt = (x, y) =>
  powershell(`${FORMS} [Windows.Forms.Cursor]::Position = New-Object Drawing.Point(${x}, ${y})`);

/** A press of the REAL left button there, which goes through Windows and not the page. */
const pressAt = (x, y) =>
  powershell(
    "Add-Type -Name M -Namespace U -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);';" +
      `${FORMS} [Windows.Forms.Cursor]::Position = New-Object Drawing.Point(${x}, ${y});` +
      'Start-Sleep -Milliseconds 200; [U.M]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero);' +
      'Start-Sleep -Milliseconds 80; [U.M]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)',
  );

/** What a person would see, whole screen. */
const photograph = (name) =>
  powershell(
    `${FORMS} $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds;` +
      '$i = New-Object Drawing.Bitmap $b.Width, $b.Height;' +
      '[Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size);' +
      `$i.Save('${join(process.cwd(), evidence, name)}')`,
  );

/**
 * Opens the debugging port. The environment variable alone is not enough on a runner:
 * its account is an administrator, and WebView2 did not follow it there. The machine-wide
 * policy is.
 */
const PORT = '--remote-debugging-port=9222';
const openPort = () =>
  powershell(
    "$k = 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments';" +
      `New-Item -Path $k -Force | Out-Null; Set-ItemProperty -Path $k -Name 'cliche.exe' -Value '${PORT}'`,
  );
const commandLines = () =>
  powershell(
    `Get-CimInstance Win32_Process -Filter "name='msedgewebview2.exe'" | Select-Object -First 2 -ExpandProperty CommandLine`,
  );

/**
 * A first start follows the language of Windows, English on a runner. The scripts look
 * for the French buttons, so they choose French the way the settings do. What this proves
 * on the way: the first start really was in English, and the choice is obeyed.
 */
async function speakFrench(main) {
  const language = () => main.evaluate(() => document.documentElement.lang);
  const prefs = await main.evaluate(() => window.__TAURI_INTERNALS__.invoke('get_studio_prefs'));
  if ((await language()) !== prefs.interfaceLanguage) {
    throw new Error(`Rust speaks ${prefs.interfaceLanguage} and the window ${await language()}`);
  }
  if (prefs.interfaceLanguage === 'fr') return;

  await main.evaluate(() => window.__TAURI_INTERNALS__.invoke('set_language', { language: 'fr' }));
  await main.reload();
  await main.waitForSelector('.s-capture-grid', { timeout: 30000 });
  if ((await language()) !== 'fr') throw new Error('French was chosen, and the window did not follow');
}

async function startCliche(exe) {
  openPort();
  const child = spawn(exe, [], {
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: PORT },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const log = [];
  child.stdout.on('data', (text) => log.push(String(text)));
  child.stderr.on('data', (text) => log.push(String(text)));

  let browser;
  for (let attempt = 0; !browser; attempt++) {
    await sleep(1000);
    browser = await chromium.connectOverCDP('http://127.0.0.1:9222').catch((error) => {
      if (attempt > 25) {
        throw new Error(`Cliché never answered: ${error}\n${log.join('')}\n${commandLines()}`);
      }
    });
  }
  const pages = () => browser.contexts().flatMap((context) => context.pages());
  // Two pages may be listed before the veil has loaded its address.
  const findVeil = () => pages().find((page) => page.url().includes('veil.html'));
  while (pages().length < 2 || !findVeil()) await sleep(300);
  const veil = findVeil();
  const main = pages().find((page) => !page.url().includes('veil.html'));
  await main.waitForSelector('.s-capture-grid', { timeout: 30000 });
  await speakFrench(main);
  await sleep(1500);
  const close = main.locator('.s-modal__footer .s-btn-compact--primary');
  if (await close.count()) await close.click();

  const invoke = (command, args = {}) =>
    main.evaluate(([name, value]) => window.__TAURI_INTERNALS__.invoke(name, value), [command, args]);
  const newest = async () => (await invoke('list_tray')).items[0];
  const png = async (id) => {
    const bytes = await main.evaluate(
      async (wanted) => Array.from(new Uint8Array(await window.__TAURI_INTERNALS__.invoke('read_tray_png', { id: wanted }))),
      id,
    );
    return Buffer.from(bytes);
  };
  return {
    main,
    veil,
    invoke,
    newest,
    png,
    /** What Cliché has written on its console so far. */
    log: () => log.join(''),
    async stop() {
      writeFileSync(join(evidence, 'cliche.log'), log.join(''));
      await browser.close().catch(() => {});
      child.kill();
    },
  };
}

/** Reads the row numbers back, top to bottom. */
function rowNumbers(buffer) {
  const image = PNG.sync.read(buffer);
  const at = (x, y) => {
    const p = (y * image.width + x) * 4;
    return [image.data[p], image.data[p + 1], image.data[p + 2]];
  };
  const pink = ([r, g, b]) => r > 200 && g < 60 && b > 200;
  const found = [];
  // The first column that is pink most often is the left border of the codes.
  let left = 0;
  let best = 0;
  for (let x = 0; x < Math.min(image.width, 400); x++) {
    let count = 0;
    for (let y = 0; y < image.height; y += 3) if (pink(at(x, y))) count++;
    if (count > best * 1.05) [best, left] = [count, x];
  }
  const damaged = [];
  for (let y = 0; y < image.height; y++) {
    if (!pink(at(left, y))) continue;
    let end = y;
    while (end < image.height && pink(at(left, end))) end++;
    if (end - y === 32) {
      let value = 0;
      for (let bit = 0; bit < 12; bit++) {
        value = value * 2 + (at(left + 4 + bit * 12 + 6, y + 16)[0] < 128 ? 1 : 0);
      }
      found.push(value);
    } else {
      damaged.push({ y, height: end - y });
    }
    y = end;
  }
  return { found, damaged, width: image.width, height: image.height };
}

module.exports = { evidence, sleep, powershell, pointAt, pressAt, photograph, startCliche, rowNumbers };
