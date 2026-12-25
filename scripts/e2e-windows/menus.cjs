// Does a menu that is open on screen appear in the picture? Real mouse, real keyboard,
// every way of starting a capture. The screen is photographed without the menu, then
// with it: what differs IS the menu, and the capture must hold the same pixels there.
const { spawn, execSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const { PNG } = require('pngjs');
const { evidence, sleep, startCliche } = require('./lib.cjs');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const file = (name) => join(process.cwd(), evidence, name);

/** One PowerShell kept open: starting one takes longer than the 3 s countdown allows. */
function startHands() {
  const shell = spawn('powershell', ['-NoProfile', '-NoLogo', '-Command', '-'], { stdio: ['pipe', 'pipe', 'inherit'] });
  let heard = '';
  shell.stdout.on('data', (text) => (heard += text));
  let turn = 0;
  const run = async (script) => {
    const mark = `done-${++turn}-`;
    heard = '';
    shell.stdin.write(`${script}\nWrite-Output "${mark}"\n`);
    for (let waited = 0; !heard.includes(mark); waited += 10) {
      if (waited > 60000) throw new Error(`PowerShell did not answer: ${script}`);
      await sleep(10);
    }
    return heard.slice(0, heard.indexOf(mark)).trim();
  };
  const press = (codes) =>
    run(
      codes.map((c) => `[W.U]::keybd_event(${c},0,0,[UIntPtr]::Zero)`).join(';') +
        ';Start-Sleep -Milliseconds 60;' +
        [...codes].reverse().map((c) => `[W.U]::keybd_event(${c},0,2,[UIntPtr]::Zero)`).join(';'),
    );
  const click = (down, up) => run(`[W.U]::mouse_event(${down},0,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 40;[W.U]::mouse_event(${up},0,0,0,[UIntPtr]::Zero)`);
  return {
    run,
    press,
    move: (x, y) => run(`[void][W.U]::SetCursorPos(${Math.round(x)}, ${Math.round(y)})`),
    left: () => click(2, 4),
    right: () => click(8, 16),
    photograph: (name) =>
      run(
        `$i = New-Object Drawing.Bitmap 1920, 1080; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${file(name)}'); $i.Dispose()`,
      ),
    // A press of Alt is what lets a background process choose the foreground window.
    front: (hwnd, show = 5) =>
      run(
        `[W.U]::keybd_event(18,0,0,[UIntPtr]::Zero);[W.U]::keybd_event(18,0,2,[UIntPtr]::Zero);[void][W.U]::ShowWindow([IntPtr]${hwnd},${show});[void][W.U]::SetForegroundWindow([IntPtr]${hwnd})`,
      ),
    windowOf: async (name) => run(`(Get-Process ${name} | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).MainWindowHandle.ToInt64()`),
    stop: () => shell.kill(),
  };
}

/** Where the page's corner is on the screen, asked from a real mouse move. */
async function cornerOf(page, hands, x, y) {
  await page.evaluate(() => {
    window.addEventListener('mousemove', (e) => (window.__corner = [e.screenX - e.clientX, e.screenY - e.clientY]));
  });
  await hands.move(x, y);
  await sleep(150);
  await hands.move(x + 4, y + 4);
  await sleep(300);
  const corner = await page.evaluate(() => window.__corner);
  if (!corner) throw new Error('the page never saw the mouse');
  return corner;
}

/** Share of the menu's own pixels that the capture holds. */
function menuKept(before, during, capture) {
  const [a, b, c] = [before, during, capture].map((buffer) => PNG.sync.read(buffer));
  const far = (p, i, q, j) => Math.abs(p[i] - q[j]) + Math.abs(p[i + 1] - q[j + 1]) + Math.abs(p[i + 2] - q[j + 2]) > 30;
  let menu = 0;
  let kept = 0;
  let outside = 0;
  for (let y = 0; y < Math.min(a.height, 1030); y++) {
    for (let x = 0; x < a.width; x++) {
      const i = (y * a.width + x) * 4;
      if (!far(a.data, i, b.data, i)) continue;
      menu++;
      if (x >= c.width || y >= c.height) { outside++; continue; }
      if (!far(b.data, i, c.data, (y * c.width + x) * 4)) kept++;
    }
  }
  return { menuPixels: menu, kept: menu ? Math.round((100 * kept) / menu) : null, outside, size: `${c.width}x${c.height}` };
}

(async () => {
  const cliche = await startCliche(process.argv[2]);
  const hands = startHands();
  await hands.run('Add-Type -AssemblyName System.Drawing');
  await hands.run(
    `Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n); [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool r);'`,
  );

  const edge = spawn(EDGE, [
    `--user-data-dir=${join(process.env.RUNNER_TEMP, 'edge-menus')}`,
    '--remote-debugging-port=9333', '--no-first-run', '--start-maximized',
    pathToFileURL(join(__dirname, 'menus.html')).href,
  ]);
  spawn('notepad.exe', [], { detached: true });
  await sleep(8000);
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
  const page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().includes('menus.html'));
  const windows = { edge: await hands.windowOf('msedge'), notepad: await hands.windowOf('notepad'), cliche: await hands.windowOf('cliche') };
  console.log('windows', windows);
  await hands.front(windows.edge, 3);
  await sleep(800);
  const [cx, cy] = await cornerOf(page, hands, 900, 700);
  console.log('page corner', cx, cy);
  const box = async (selector) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, selector);
  const at = async (selector) => { const [x, y] = await box(selector); return [cx + x, cy + y]; };
  const [clickX, clickY] = await at('#click button');
  const [hoverX, hoverY] = await at('#hover button');
  const [selectX, selectY] = await at('#select');

  // The second row of the menus is 100 px under the middle of their button.
  const submenu = async (x, y) => {
    await hands.move(x, y + 40);
    await sleep(120);
    await hands.move(x, y + 82);
    await sleep(80);
    await hands.move(x + 6, y + 84);
  };
  const menus = {
    'web-click': { window: 'edge', open: async () => { await hands.move(clickX, clickY); await hands.left(); await sleep(150); await submenu(clickX, clickY); } },
    'web-hover': { window: 'edge', open: async () => { await hands.move(hoverX, hoverY); await sleep(150); await submenu(hoverX, hoverY); } },
    'web-select': { window: 'edge', open: async () => { await hands.move(selectX, selectY); await hands.left(); } },
    'edge-right-click': { window: 'edge', open: async () => { await hands.move(900, 600); await hands.right(); } },
    'notepad-file': { window: 'notepad', open: async () => { await hands.press([0x12, 0x46]); } },
    'notepad-small': { window: 'notepad', small: [420, 200], open: async () => { await hands.press([0x12, 0x46]); } },
    'edge-small': { window: 'edge', small: [700, 300], open: async () => { await hands.move(400, 200); await hands.right(); } },
  };

  const button = (text) => cliche.main.locator('button', { hasText: text }).first();
  const labels = await cliche.main.locator('.s-capture-card').allTextContents();
  console.log('cards', JSON.stringify(labels));

  /** Presses one of Cliché's buttons with the real mouse, Cliché in front. */
  const clickCliche = async (locator) => {
    const r = await locator.boundingBox();
    await hands.move(corner[0] + r.x + r.width / 2, corner[1] + r.y + r.height / 2);
    await sleep(80);
    await hands.left();
  };
  await hands.run(`[void][W.U]::MoveWindow([IntPtr]${windows.cliche}, 700, 200, 1120, 740, $true)`);
  await hands.front(windows.cliche);
  await sleep(1000);
  const corner = await cornerOf(cliche.main, hands, 1200, 600);

  const modes = {
    'shortcut-region': { keys: [0x11, 0x10, 0x32], veil: true },
    'shortcut-screen': { keys: [0x11, 0x10, 0x33] },
    'delay-region': { card: 0, veil: true },
    'delay-screen': { card: 1 },
    'delay-window': { window: true },
  };
  writeFileSync(file('cards.json'), JSON.stringify(labels));

  const report = [];
  for (const [menuName, menu] of Object.entries(menus)) {
    for (const [modeName, mode] of Object.entries(modes)) {
      if (menu.small && !mode.window) continue;
      const name = `${menuName}--${modeName}`;
      try {
        const target = windows[menu.window];
        if (menu.window === 'notepad') {
          await hands.front(target, menu.small ? 9 : 3);
        } else {
          await hands.run(`[void][W.U]::ShowWindow([IntPtr]${windows.notepad}, 6)`);
          await hands.front(target, menu.small ? 9 : 3);
        }
        // Windows adds an invisible border of 7 px: at -7, what is drawn starts at 0.
        if (menu.small) {
          await hands.run(`[void][W.U]::MoveWindow([IntPtr]${target}, -7, 0, ${menu.small[0]}, ${menu.small[1]}, $true)`);
          await sleep(900);
        }
        await hands.move(1500, 900);
        await sleep(700);
        await hands.photograph(`${name}-1-before.png`);
        const previous = (await cliche.newest())?.id;

        let pending = null;
        let started = Date.now();
        if (mode.keys) {
          await menu.open();
          await sleep(700);
          await hands.photograph(`${name}-2-menu.png`);
          await hands.press(mode.keys);
        } else {
          await hands.front(windows.cliche);
          await sleep(600);
          await clickCliche(button('3 s'));
          await sleep(200);
          started = Date.now();
          if (mode.window) {
            const list = await cliche.invoke('list_capture_windows');
            const wanted = list.find((w) => (menu.window === 'edge' ? /Page a menus/ : /Notepad/).test(w.title));
            if (!wanted) throw new Error(`window not listed: ${JSON.stringify(list)}`);
            pending = cliche.invoke('capture_window', { windowId: wanted.id, delayMs: 3000 });
            pending.catch(() => {});
          } else {
            await clickCliche(cliche.main.locator('.s-capture-card').nth(mode.card));
          }
          await sleep(600);
          // Around a small window Cliché itself was visible, and it has just hidden.
          if (menu.small) await hands.photograph(`${name}-1-before.png`);
          await menu.open();
          await sleep(Math.max(0, 2200 - (Date.now() - started)));
          await hands.photograph(`${name}-2-menu.png`);
        }
        const photographedAt = Date.now() - started;

        let capture;
        if (mode.veil) {
          await sleep(mode.keys ? 1200 : 3600 - (Date.now() - started));
          await hands.photograph(`${name}-3-capture.png`);
          capture = readFileSync(file(`${name}-3-capture.png`));
          await cliche.veil.evaluate(() => window.__TAURI_INTERNALS__.invoke('veil_dismissed'));
        } else {
          if (pending) await pending;
          let newest = null;
          for (let waited = 0; waited < 8000; waited += 200) {
            newest = await cliche.newest();
            if (newest && newest.id !== previous) break;
            await sleep(200);
          }
          if (!newest || newest.id === previous) throw new Error('no capture came');
          capture = await cliche.png(newest.id);
          writeFileSync(file(`${name}-3-capture.png`), capture);
        }
        const result = menuKept(readFileSync(file(`${name}-1-before.png`)), readFileSync(file(`${name}-2-menu.png`)), capture);
        report.push({ name, photographedAt, ...result });
      } catch (error) {
        report.push({ name, error: String(error).slice(0, 400) });
      }
      console.log(JSON.stringify(report.at(-1)));
      await hands.press([0x1b]);
      await hands.press([0x1b]);
      await sleep(500);
    }
  }
  writeFileSync(file('menus.json'), JSON.stringify(report, null, 2));
  hands.stop();
  await browser.close().catch(() => {});
  edge.kill();
  try { execSync('taskkill /F /IM msedge.exe /IM notepad.exe', { stdio: 'ignore' }); } catch {}
  await cliche.stop();
  const lost = report.filter(({ error, menuPixels, kept }) => error || menuPixels < 1000 || kept < 95);
  if (lost.length) console.error('MENUS LOST', JSON.stringify(lost, null, 2));
  process.exit(lost.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
