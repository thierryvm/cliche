// « Partager » on a real Windows: a readable key stops it, clean captures open the real
// share window with every file. No application is chosen there: nothing is sent.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { evidence, sleep, photograph, powershell, pressAt, startCliche } = require('./lib.cjs');

const failures = [];
const check = (what, ok, seen = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${seen}`);
  if (!ok) failures.push(what);
};

/** Which window has the keyboard: the share window takes it when it opens. */
const inFront = () =>
  powershell(
    "Add-Type -Name F -Namespace U -MemberDefinition '[DllImport(\"user32.dll\")] public static extern System.IntPtr GetForegroundWindow(); [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint p);';" +
      '$p = [uint32]0; [void][U.F]::GetWindowThreadProcessId([U.F]::GetForegroundWindow(), [ref]$p); (Get-Process -Id $p).ProcessName',
  );

setTimeout(() => {
  console.error('FAIL still not finished after 4 minutes');
  photograph('share-stuck.png');
  process.exit(1);
}, 240000).unref();

(async () => {
  const cliche = await startCliche(process.argv[2]);
  const { main, invoke } = cliche;
  /** How many files Windows received, each time it asked. */
  const asked = () => [...cliche.log().matchAll(/share: Windows asked for the files and got (\d+)/g)].map((one) => Number(one[1]));
  /** A picture with these lines, drawn by the page itself. */
  const add = async (label, lines) => {
    const bytes = await main.evaluate(async (text) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1000;
      canvas.height = 300;
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, 1000, 300);
      context.fillStyle = '#000';
      context.font = '28px Consolas';
      text.forEach((line, i) => context.fillText(line, 40, 70 + i * 60));
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }, lines);
    return invoke('import_tray_png', { pngBytes: bytes, label, alsoCopy: false });
  };
  const share = main.getByRole('button', { name: 'Partager', exact: true });
  const warning = main.getByRole('alertdialog', { name: 'À vérifier avant de partager' });
  const tick = (n) => main.locator('.s-card__select').nth(n).click();

  /** Brings Cliché back in front, whatever covers it, and says where its button is. */
  const readyToPress = async () => {
    powershell('[void](New-Object -ComObject WScript.Shell).AppActivate((Get-Process cliche | Select-Object -First 1).Id)');
    await sleep(700);
    console.log('before the press, in front:', inFront());
    const place = await main.evaluate(() => {
      const button = [...document.querySelectorAll('button')].find((one) => one.innerText.trim() === 'Partager');
      button.scrollIntoView({ block: 'center', behavior: 'instant' });
      const box = button.getBoundingClientRect();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      const scale = window.devicePixelRatio;
      return {
        reachable: button.contains(document.elementFromPoint(x, y)) && !button.disabled,
        at: [Math.round((window.screenX + x) * scale), Math.round((window.screenY + y) * scale)],
      };
    });
    if (!place.reachable) throw new Error('« Partager » is not under the pointer');
    return place.at;
  };

  await add('Propre 1', ['The meeting starts on Monday', 'Bring the blue folder']);
  await add('Propre 2', ['The garden is open all summer', 'Tickets at the front desk']);
  const secret = await add('Secret', ['Contact: jane.martin@example.com', 'The garden is open']);
  await main.reload();
  await main.waitForSelector('.s-card');

  await tick(0);
  await share.click();
  await warning.waitFor({ timeout: 40000 });
  const said = await warning.innerText();
  check('a readable address stops the sharing', /1 capture/.test(said) && /Repéré/.test(said), said.replace(/\s+/g, ' '));
  await sleep(1500);
  check('Windows was not asked for anything behind the warning', !asked().length);

  await main.getByRole('button', { name: 'Masquer d’abord' }).click();
  await main.waitForSelector('.s-editor__canvas');
  await invoke('set_unsaved_capture', { id: secret.id });
  const refused = await invoke('share_tray_items', { ids: [secret.id] }).then(() => '', String);
  check('a capture with unsaved masks is refused', /Rien n'est partagé/.test(refused), refused);
  await invoke('set_unsaved_capture', { id: null });
  await main.getByRole('button', { name: 'Retour au bac' }).click();
  await main.waitForSelector('.s-card');

  if ((await main.locator('.s-card__select').nth(0).getAttribute('aria-pressed')) === 'true') await tick(0);
  await tick(1);
  await tick(2);

  // The REAL mouse: Windows opens its window only for the application the person is using.
  const at = await readyToPress();
  const started = Date.now();
  pressAt(...at);
  for (let i = 0; i < 40 && !asked().length; i++) await sleep(500);
  console.log(`about ${Date.now() - started} ms, the time to move the mouse included`);
  check('clean captures raise no warning', (await warning.count()) === 0);
  check('Windows asked for the files and got both', asked()[0] === 2, `${asked()}`);
  await sleep(3000);
  console.log('in front:', inFront());
  photograph('share-window.png');
  // What a person reads on the screen, read by Cliché itself. The runner's Windows Server
  // answers « Try that again » to every program, even to one that shares three words of
  // plain text: the applications offered there cannot be checked here.
  const readScreen = async (picture) => {
    const pngBytes = Array.from(readFileSync(join(evidence, picture)));
    const seen = await invoke('import_tray_png', { pngBytes, label: 'Ecran', alsoCopy: false });
    const read = await invoke('ocr_tray_item', { id: seen.id, copyToClipboard: false, hidden: [] }).catch(String);
    console.log(`--- ${picture}\n${read.fullText ?? read}\n---`);
  };
  await readScreen('share-window.png');

  // One file alone, straight after, as a person does it: close, tick one, press again.
  // The answer kept from the last time must not come back.
  // Alt+F4: Escape does not close that window here, and while it is open Windows blocks the
  // one of the program that asked for it, whichever program that is.
  if (inFront() === 'explorer') powershell("(New-Object -ComObject WScript.Shell).SendKeys('%{F4}')");
  await sleep(2500);
  const back = inFront();
  check('closing the share window gives Cliché back', back === 'cliche', back);
  const ticked = main.locator('.s-card__select[aria-pressed="true"]');
  while ((await ticked.count()) > 0) await ticked.first().click();
  await main.locator('.s-card').filter({ hasText: 'Propre 1' }).locator('.s-card__select').click();
  const again = await readyToPress();
  pressAt(...again);
  for (let i = 0; i < 40 && asked().length < 2; i++) await sleep(500);
  photograph('share-again.png');
  check('a second sharing gives its own file, and only it', asked()[1] === 1, `${asked()}; in front: ${inFront()}`);
  if (failures.length) {
    await readScreen('share-again.png');
    console.log(cliche.log());
  }

  await cliche.stop();
  process.exit(failures.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  photograph('share-crash.png');
  process.exit(1);
});
