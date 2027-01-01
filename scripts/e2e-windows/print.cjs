// « Imprimer » on a real Windows: a mask drawn and not saved, the real print window, and
// a real printer that writes a PDF. What is checked first is what must never be printed.
const { existsSync, readFileSync, statSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { PNG } = require('pngjs');
const { evidence, sleep, photograph, powershell, startCliche } = require('./lib.cjs');

const failures = [];
const check = (what, ok, seen = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${seen}`);
  if (!ok) failures.push(what);
};

/** White, with a red block standing for the secret. */
const SECRET = { x: 200, y: 150, width: 300, height: 60 };
function picture(width, height) {
  const image = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inside = x >= SECRET.x && x < SECRET.x + SECRET.width && y >= SECRET.y && y < SECRET.y + SECRET.height;
      image.data.set(inside ? [255, 0, 0, 255] : [255, 255, 255, 255], (y * width + x) * 4);
    }
  }
  return PNG.sync.write(image);
}

/** A printer whose port is a file: Windows prints there without asking for a name. */
const PAPER = join(process.env.RUNNER_TEMP, 'cliche-print.pdf');
const installPrinter = () =>
  powershell(
    "$ErrorActionPreference = 'Stop'; Start-Service Spooler;" +
      "Add-PrinterDriver -Name 'Microsoft Print To PDF';" +
      `Add-PrinterPort -Name '${PAPER}';` +
      `Add-Printer -Name 'Cliche test' -DriverName 'Microsoft Print To PDF' -PortName '${PAPER}';` +
      "(New-Object -ComObject WScript.Network).SetDefaultPrinter('Cliche test')",
  );

/**
 * The buttons Windows sees in Cliché's window, the print preview included. The preview
 * speaks the language of Windows, English on a runner: its button is « Print », ours is
 * « Imprimer ». With `push`, that one is pressed.
 */
const buttons = (push) =>
  powershell(
    "Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes; $A = [Windows.Automation.AutomationElement];" +
      "$owners = @(Get-Process cliche, msedgewebview2 -ErrorAction SilentlyContinue).Id;" +
      '$isButton = New-Object Windows.Automation.PropertyCondition($A::ControlTypeProperty, [Windows.Automation.ControlType]::Button);' +
      '$found = @($A::RootElement.FindAll([Windows.Automation.TreeScope]::Children, [Windows.Automation.Condition]::TrueCondition) |' +
      ' Where-Object { $owners -contains $_.Current.ProcessId } |' +
      ' ForEach-Object { $_.FindAll([Windows.Automation.TreeScope]::Descendants, $isButton) });' +
      (push
        ? "$one = $found | Where-Object { $_.Current.Name -eq 'Print' -and $_.Current.IsEnabled } | Select-Object -First 1;" +
          "if ($one) { $one.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke(); 'pushed' }"
        : "($found | ForEach-Object { $_.Current.Name }) -join ' | '"),
  );

// An open print window holds the page, and Playwright with it, for ever.
setTimeout(() => {
  console.error('FAIL still not finished after 3 minutes');
  photograph('print-stuck.png');
  process.exit(1);
}, 180000).unref();

(async () => {
  installPrinter();
  console.log('printer installed');
  const cliche = await startCliche(process.argv[2]);
  const { main, invoke } = cliche;
  const add = (png, label) => invoke('import_tray_png', { pngBytes: Array.from(png), label, alsoCopy: false });
  const print = main.getByRole('button', { name: 'Imprimer', exact: true });
  const sheets = () => main.locator('.s-print__page').count();
  /** How many red, and how many white pixels are in the pages handed to the printer. */
  const pixels = () =>
    main.locator('.s-print img').evaluateAll((images) =>
      images.reduce((total, image) => {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] > 200 && data[i + 1] < 60 && data[i + 2] < 60) total.red++;
          if (data[i] > 250 && data[i + 1] > 250 && data[i + 2] > 250 && data[i + 3] === 255) total.white++;
        }
        return total;
      }, { red: 0, white: 0 }),
    );
  const red = async () => (await pixels()).red;

  await add(picture(700, 6000), 'Longue');
  await add(picture(1280, 800), 'Secret');
  await main.reload();
  await main.waitForSelector('.s-card');

  // First without the window, to read the pages: it would hold the page still.
  await main.evaluate(() => {
    window.realPrint = window.print;
    window.prints = 0;
    window.print = () => { window.prints++; };
  });
  const printed = async (count) => main.waitForFunction((n) => window.prints === n, count, { timeout: 20000 });

  await main.locator('.s-card__select').nth(0).click();
  await main.locator('.s-card__select').nth(1).click();
  await main.keyboard.press('Control+p');
  await printed(1);
  check('batch: one sheet for the wide one, several for the long one', (await sheets()) === 1 + 7, `${await sheets()} sheets`);
  check('batch: an unmasked capture is printed as it was saved', (await red()) > 0);

  const before = JSON.stringify((await invoke('list_tray')).items);
  await main.getByRole('button', { name: 'Annoter' }).nth(0).click();
  await main.waitForSelector('.s-editor__canvas');
  await sleep(1500);
  await main.keyboard.press('b');
  const box = await main.locator('.s-editor__canvas').boundingBox();
  const scale = box.width / 1280;
  await main.mouse.move(box.x + (SECRET.x - 10) * scale, box.y + (SECRET.y - 10) * scale);
  await main.mouse.down();
  await main.mouse.move(box.x + (SECRET.x + SECRET.width + 10) * scale, box.y + (SECRET.y + SECRET.height + 10) * scale, { steps: 6 });
  await main.keyboard.press('Control+p');
  await sleep(1500);
  check('editor: nothing is printed while a mask is being drawn', (await main.evaluate(() => window.prints)) === 1);
  await main.mouse.up();
  await print.click();
  await printed(2);
  check('editor: one sheet, the batch before it is gone', (await sheets()) === 1);
  check('editor: nothing of the secret is on the sheet, mask not saved', (await red()) === 0, `${await red()} red pixels`);
  const { white } = await pixels();
  check('editor: the rest of the image is on the sheet', white > 900000, `${white} white pixels`);
  check('editor: printing saves nothing', JSON.stringify((await invoke('list_tray')).items) === before);

  // Then the real window, by the real button, onto the real printer.
  await main.evaluate(() => { window.print = window.realPrint; });
  print.click({ noWaitAfter: true }).catch(() => {});
  await sleep(6000);
  photograph('print-window.png');
  check('window: nothing is printed before the person agrees', !existsSync(PAPER) || statSync(PAPER).size === 0);
  let pushed = '';
  for (let i = 0; i < 10 && pushed !== 'pushed'; i++) {
    pushed = buttons(true);
    if (pushed !== 'pushed') await sleep(1500);
  }
  check('window: the print window is open, with its own button', pushed === 'pushed');
  if (pushed !== 'pushed') console.log('buttons:', buttons(false));
  let bytes = 0;
  for (let i = 0; i < 40 && bytes < 1000; i++) {
    await sleep(500);
    bytes = existsSync(PAPER) ? statSync(PAPER).size : 0;
  }
  await sleep(1500);
  photograph('print-after.png');
  check('window: Windows printed it', bytes >= 1000, `${bytes} bytes`);
  if (bytes >= 1000) {
    const pdf = readFileSync(PAPER);
    writeFileSync(join(evidence, 'printed.pdf'), pdf);
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length;
    check('window: a single sheet', pages === 1, `${pages} pages`);
  }
  if (bytes < 1000) console.log('buttons:', buttons(false));
  await main.mouse.click(5, 400);
  check('window: Cliché answers again, and kept no page', (await sheets()) === 0);

  writeFileSync(join(evidence, 'print.json'), JSON.stringify(failures));
  await cliche.stop();
  process.exit(failures.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  photograph('print-crash.png');
  process.exit(1);
});
