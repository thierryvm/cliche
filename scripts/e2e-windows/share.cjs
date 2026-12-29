// « Partager » on a real Windows: a readable key stops it, clean captures open the real
// share window with every file. No application is chosen there: nothing is sent.
const { sleep, photograph, powershell, startCliche } = require('./lib.cjs');

const failures = [];
const check = (what, ok, seen = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${seen}`);
  if (!ok) failures.push(what);
};

/** Every text Windows shows in the windows that belong to the system, not to Cliché. */
const systemTexts = () =>
  powershell(
    'Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes; $A = [Windows.Automation.AutomationElement];' +
      '$all = [Windows.Automation.Condition]::TrueCondition;' +
      '$own = @(Get-Process cliche, msedgewebview2, explorer -ErrorAction SilentlyContinue).Id;' +
      '$A::RootElement.FindAll([Windows.Automation.TreeScope]::Children, $all) |' +
      ' Where-Object { $own -notcontains $_.Current.ProcessId } | ForEach-Object {' +
      " $p = (Get-Process -Id $_.Current.ProcessId -ErrorAction SilentlyContinue).ProcessName;" +
      " $t = @($_.FindAll([Windows.Automation.TreeScope]::Descendants, $all) | ForEach-Object { $_.Current.Name } | Where-Object { $_ }) -join ' | ';" +
      ' "$p <$($_.Current.Name)> $t" }',
  );

setTimeout(() => {
  console.error('FAIL still not finished after 4 minutes');
  photograph('share-stuck.png');
  process.exit(1);
}, 240000).unref();

(async () => {
  const cliche = await startCliche(process.argv[2]);
  const { main, invoke } = cliche;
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

  await add('Propre 1', ['The meeting starts on Monday', 'Bring the blue folder']);
  await add('Propre 2', ['The garden is open all summer', 'Tickets at the front desk']);
  const secret = await add('Secret', ['Contact: jane.martin@example.com', 'The garden is open']);
  await main.reload();
  await main.waitForSelector('.s-card');
  const before = systemTexts();

  await tick(0);
  await share.click();
  await warning.waitFor({ timeout: 40000 });
  const said = await warning.innerText();
  check('a readable address stops the sharing', /1 capture/.test(said) && /Repéré/.test(said), said.replace(/\s+/g, ' '));
  await sleep(1500);
  check('no window of Windows opened behind the warning', systemTexts() === before);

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
  await main.bringToFront();
  const started = Date.now();
  await main.keyboard.press('Control+e');
  await main.waitForFunction(() => document.body.innerText.includes('Relecture…'), null, { timeout: 5000 });
  await main.waitForFunction(() => !document.body.innerText.includes('Relecture…'), null, { timeout: 60000 });
  console.log(`read again and opened in ${Date.now() - started} ms`);
  check('clean captures raise no warning', (await warning.count()) === 0);
  const error = await main.locator('.c-toast--danger, [role=alert]').allInnerTexts();
  check('Windows accepted to open its window', error.length === 0, error.join(' '));
  let seen = '';
  for (let i = 0; i < 8; i++) {
    await sleep(1500);
    seen = systemTexts();
    if (seen !== before) break;
  }
  await sleep(2000);
  seen = systemTexts();
  photograph('share-window.png');
  console.log(`--- before\n${before}\n--- after\n${seen}\n---`);
  check('the share window of Windows is there', seen !== before);

  // One file alone, straight after: the answer kept from the last time must not come back.
  powershell("(New-Object -ComObject WScript.Shell).SendKeys('{ESC}')");
  await sleep(1000);
  const ids = (await invoke('list_tray')).items.map((item) => item.id);
  check('a second sharing opens too', (await invoke('share_tray_items', { ids: [ids[1]] })) === 1);
  await sleep(4000);
  console.log(`--- second\n${systemTexts()}\n---`);
  photograph('share-window-one.png');

  await cliche.stop();
  process.exit(failures.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  photograph('share-crash.png');
  process.exit(1);
});
