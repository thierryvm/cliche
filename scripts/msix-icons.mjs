/**
 * The taskbar and Start menu icons of the MSIX package.
 *
 * With a single 44x44 logo, Windows shrinks the icon and puts it on a plate.
 * It draws it plainly when the package offers "unplated" files at exact sizes,
 * listed in a resource index. Used by `scripts/build-msix.mjs`.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

/** The minimum Microsoft asks for, all of them already inside `icon.ico`. */
export const ICON_SIZES = Object.freeze([16, 24, 32, 48, 256]);

/** One theme each: Windows does not fall back from one to the other. */
const ICON_FORMS = Object.freeze(['unplated', 'lightunplated']);

/** The PNG images of an `.ico` file, by width. */
export function readIcoImages(ico) {
  if (ico.length < 6 || ico.readUInt16LE(0) !== 0 || ico.readUInt16LE(2) !== 1) {
    throw new Error('Not an .ico file');
  }
  const images = new Map();
  for (let index = 0; index < ico.readUInt16LE(4); index += 1) {
    const entry = 6 + 16 * index;
    // One byte holds the width, so 256 is written as 0.
    const width = ico.readUInt8(entry) || 256;
    const start = ico.readUInt32LE(entry + 12);
    const png = ico.subarray(start, start + ico.readUInt32LE(entry + 8));
    if (!png.subarray(0, 4).equals(PNG_MAGIC)) throw new Error(`The ${width}px icon is not a PNG`);
    images.set(width, png);
  }
  return images;
}

/** File name to content, for every size and theme. */
export function unplatedIcons(ico) {
  const images = readIcoImages(ico);
  return ICON_SIZES.flatMap((size) => {
    const png = images.get(size);
    if (!png) throw new Error(`The .ico file has no ${size}px image`);
    return ICON_FORMS.map((form) => [`Square44x44Logo.targetsize-${size}_altform-${form}.png`, png]);
  });
}

export function writeUnplatedIcons(icoPath, assets) {
  for (const [name, png] of unplatedIcons(readFileSync(icoPath))) {
    writeFileSync(join(assets, name), png);
  }
}

/**
 * Writes `resources.pri`, without which Windows ignores the files above. Run it
 * while `layout` holds only the manifest and the images: it indexes every file.
 */
export function writeResourceIndex({ makepri, layout, config }) {
  const run = (args) => execFileSync(makepri, args, { stdio: 'inherit' });
  run(['createconfig', '/cf', config, '/dq', 'lang-fr-FR', '/o']);
  // The default splits the index by scale and language, for app bundles only.
  const xml = readFileSync(config, 'utf8');
  writeFileSync(config, xml.replace(/<packaging>[\s\S]*?<\/packaging>/, ''));
  run([
    'new',
    ...['/pr', layout],
    ...['/cf', config],
    ...['/mn', join(layout, 'AppxManifest.xml')],
    ...['/of', join(layout, 'resources.pri')],
    '/o',
  ]);
  rmSync(config);
}
