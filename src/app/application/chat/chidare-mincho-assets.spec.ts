import { existsSync, readFileSync } from 'node:fs';

import { CHAT_FONT_SHEETS } from '@axe/application/chat/chat-font.service';
import { CHAT_FONT_FAMILIES } from '@axe/domain/chat/chat-decoration';

const FOLDER = 'src/assets/fonts/chidare-mincho';

describe('the Mincho with blood running down it, as it comes with the tool', () => {
  const sheet = readFileSync(`${FOLDER}/400.css`, 'utf-8');
  const files = [...sheet.matchAll(/url\(\.\/(files\/[^)]+)\)/g)].map((match) => match[1]);

  it('is the sheet the chat fetches for the font', () => {
    expect(CHAT_FONT_SHEETS.blood).toBe('assets/fonts/chidare-mincho/400.css');
  });

  it('declares every slice under the family the chat and the cut-ins name it by', () => {
    const families = new Set([...sheet.matchAll(/font-family: '([^']+)'/g)].map((match) => match[1]));
    expect([...families]).toEqual([CHAT_FONT_FAMILIES.blood]);
    expect(files.length).toBeGreaterThan(100);
    expect(sheet.match(/@font-face/g)).toHaveLength(files.length);
  });

  it('holds every slice its sheet names, each a woff2 cut to some letters', () => {
    for (const file of files) {
      const bytes = readFileSync(`${FOLDER}/${file}`);
      expect(bytes.subarray(0, 4).toString('latin1'), file).toBe('wOF2');
    }
    expect(sheet.match(/unicode-range: U\+[0-9a-f]/g)).toHaveLength(files.length);
  });

  it('carries the full licence, with the notice of the font it is made from, and how it was made', () => {
    const licence = readFileSync(`${FOLDER}/OFL.txt`, 'utf-8');
    expect(licence).toContain(
      "Copyright © 2017 Adobe Systems Incorporated (http://www.adobe.com/), with Reserved Font Name 'Source'."
    );
    expect(licence).toContain('SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007');
    expect(licence).toContain('Genkai Mincho by FLOP DESIGN');
    expect(existsSync(`${FOLDER}/FONTLOG.txt`)).toBe(true);
  });

  it('is named apart from the font name reserved by the font it is made from', () => {
    expect(CHAT_FONT_FAMILIES.blood).not.toMatch(/source/i);
  });

  it('is told of in the notices that ship with the tool', () => {
    const notices = readFileSync('src/assets/copyright.txt', 'utf-8');
    expect(notices).toContain('Files: fonts/chidare-mincho/*');
  });
});
