/** The English of every sentence `t()` can be asked for. French is the key. */

import { APP } from './app';
import { CAPTURE } from './capture';
import { EDITOR } from './editor';
import { HELP } from './help';
import { SETTINGS } from './settings';
import { SHARING } from './sharing';

export const ENGLISH = { ...APP, ...CAPTURE, ...EDITOR, ...HELP, ...SETTINGS, ...SHARING } as const;
