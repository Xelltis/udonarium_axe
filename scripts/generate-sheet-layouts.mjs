// Generates how the sheet services lay their forms out, src/app/domain/character/import/layouts/*.generated.ts:
// for each system, the headings the fields of its data go by. The forms come without CORS headers, so they
// cannot be fetched at run time; they are made static here.
//
//   node scripts/generate-sheet-layouts.mjs [archive|warehouse|ytsheet ...] [--from <folder of saved forms>]
//
// `--from` reads `<folder>/<service>/<system>.html` where there is one, and saves what it fetches there, so that
// trying the reading out again asks nothing of the services.
import { Window } from 'happy-dom';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { format, resolveConfig } from 'prettier';

import { layoutOf } from './sheet-layout.mjs';

const SYSTEMS_SOURCE = readFileSync('src/app/domain/character/import/import-systems.ts', 'utf8');
const systemsUnder = (name) =>
  [
    ...SYSTEMS_SOURCE.split(`export const ${name}`)[1]
      .split('];')[0]
      .matchAll(/id: '([^']+)'/g),
  ].map((match) => match[1]);

// What only works the form or keeps its accounts, by service. None of it is said on the page of a finished sheet.
const ARCHIVE_WORKINGS =
  /^(_token|is_disp|V_|SL_|S_|sl_|s_|chk|dodontof|message$|mode$|game$|data_|phrase|is_readed|save_|isInput_|deathcheck|ボタン|pc_name$|pc_tags$|not_sel_)|^ST_(id|name)_|passcode|ID$|_(id|header|input|Input|rows|ShowBox|Auto_Select|chk)(\[\])?$|_(input|Input)(\[\d+\])?$|^save_limitate/;
const WAREHOUSE_WORKINGS =
  /(^|\.)(up|down|delete|add|copy|edit|update|selected|changebutton|open)$|^(div|exp\.header|dodontof|tekey|discord|ccfolia|bcdice|display|cond\.span)\b|\.span\b|disp$|^base\.name$|\.url$|\.include|^skills\.(row\d|\w(span)?$)|learned(\[\])?\.(send|id)$|^judge\.skill/;
const YTSHEET_WORKINGS =
  /^(history0|mode|protect|pass|id$|_token|group|hide|ver$|type$|palette|color|image|words|characterName$|chat|forbidden|session|sheetURL|unitStatus|tool|tags$|editing|namePlate|nameColor|deathcheck)|Num$|View$|Open$|Close$/;

// What a part of the warehouse's data is, for the parts its pages show with no heading over them.
const WAREHOUSE_PARTS = {
  base: 'プロフィール',
  partner: 'パートナー',
  ability: '能力値',
  abl: '能力値',
  baseAbility: '能力値',
  subAbility: '副能力値',
  subability: '副能力値',
  skills: '技能',
  classes: 'クラス',
  specials: '加護',
  items: 'アイテム',
  itemstotal: 'アイテム',
  itemsfoot: 'アイテム',
  weapons: '武器',
  weaponstotal: '武器',
  armours: '防具',
  armourstotal: '防具',
  outfits: '装備',
  battle: '戦闘値',
  battlemod: '戦闘値',
  battlebase: '戦闘値',
  battlesubtotal: '戦闘値',
  combo: 'コンボ',
  arts: '特技',
  power: 'パワー',
  lifepath: 'ライフパス',
  lois: 'ロイス',
  memory: 'メモリー',
  connection: 'コネクション',
  connections: 'コネクション',
  history: '履歴',
  exp: '経験点',
  exptotal: '経験点',
  mental: 'メンタル',
  anxiety: 'メンタル',
  hitpoint: '生命力',
};
const warehouseTitle = (key, block) => {
  const names = Object.entries(block.list ?? {}).find(([column]) => /\.name$/.test(column))?.[1];
  return names && /^.+名$/.test(names) && !/^(人物)?名前?$/.test(names)
    ? names.slice(0, -1)
    : (WAREHOUSE_PARTS[key.split(/\W/)[0]] ?? '');
};

const SERVICES = {
  archive: {
    systems: systemsUnder('CHARASHEET_SYSTEMS').map((slug) => ({
      slug: slug === 'cthulhu' ? 'coc' : slug,
      game: slug === 'cthulhu' ? 'coc' : slug,
    })),
    url: (slug) => `https://charasheet.vampire-blood.net/${slug}_pc_making.html`,
    wait: 1200,
    out: 'charasheet',
    fields: 'input[name]:not([type=button]):not([type=submit]),select[name],textarea[name]',
    keyOf: (field) => {
      const name = field.getAttribute('name');
      return ARCHIVE_WORKINGS.test(name) ? null : name;
    },
    controlOf: (field) =>
      field.getAttribute('type') === 'hidden' &&
      !ARCHIVE_WORKINGS.test(field.getAttribute('name')) &&
      !/_name(\[\])?$/.test(field.getAttribute('name'))
        ? (field.closest('td,th')?.querySelector('select') ?? null)
        : null,
  },
  warehouse: {
    systems: systemsUnder('APPSPOT_SYSTEMS').map((slug) => ({ slug, game: slug })),
    url: (slug) => `https://character-sheets.appspot.com/${slug}/edit.html`,
    wait: 1200,
    out: 'appspot',
    fields: 'input[id]:not([type=button]):not([type=file]),select[id],textarea[id],span[id],td[id]',
    keyOf: (field) => {
      const id = field.getAttribute('id');
      if (!id.includes('.') || (field.matches('td,span') && field.querySelector('input,select,textarea'))) return null;
      const key = id.replace(/\.\d+(?=\.|$)/g, '[]');
      return WAREHOUSE_WORKINGS.test(key) ? null : key;
    },
    titleOf: warehouseTitle,
    // A heading that stands before a part of the page, rather than in one, is for that part alone.
    partOf: (heading) => {
      const inside = heading.closest('[id^="div."]');
      if (inside) return inside;
      let next = heading.nextElementSibling;
      while (next && next.tagName === 'BR') next = next.nextElementSibling;
      return next?.matches('[id^="div."]') ? next : null;
    },
  },
  ytsheet: {
    systems: ['ar2e', 'gs', 'vc', 'gc', 'blp', 'kiz', 'ms', 'sw2.0'].map((slug) => ({ slug, game: slug })),
    url: (slug) => `https://yutorize.work/ytsheet/${slug}/?mode=blanksheet`,
    wait: 5000,
    out: 'ytsheet',
    fields: 'input[name]:not([type=button]):not([type=submit]):not([type=hidden]),select[name],textarea[name]',
    keyOf: (field, families) => {
      const name = field.getAttribute('name').replace('TMPL', '#');
      if (YTSHEET_WORKINGS.test(name)) return null;
      const [, family, end] = /^([a-z][a-zA-Z]*?)\d+(?=([A-Z][a-zA-Z]*)?$)/.exec(name) ?? [];
      return family && families.has(`${family}#${end ?? ''}`) ? `${family}#${end ?? ''}` : name;
    },
    familiesOf: (document) => {
      const counts = new Map();
      for (const field of document.querySelectorAll('[name]')) {
        const name = field.getAttribute('name');
        const key = name.replace(/^([a-z][a-zA-Z]*?)(?:\d+|TMPL)(?=([A-Z][a-zA-Z]*)?$)/, '$1#');
        if (key !== name) counts.set(key, (counts.get(key) ?? new Set()).add(name));
      }
      return new Set([...counts].filter(([, names]) => names.size > 1).map(([key]) => key));
    },
  },
};

const saved = process.argv.includes('--from') ? process.argv[process.argv.indexOf('--from') + 1] : null;
const chosen = process.argv.slice(2).filter((name) => name in SERVICES);

async function formOf(service, { url, wait }, slug) {
  const file = saved ? join(saved, service, `${slug}.html`) : null;
  if (file && existsSync(file)) return readFileSync(file, 'utf8');
  const response = await fetch(url(slug));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const html = await response.text();
  if (file) {
    mkdirSync(join(saved, service), { recursive: true });
    writeFileSync(file, html);
  }
  await new Promise((done) => setTimeout(done, wait));
  return html;
}

mkdirSync('src/app/domain/character/import/layouts', { recursive: true });
for (const service of chosen.length > 0 ? chosen : Object.keys(SERVICES)) {
  const definition = SERVICES[service];
  const layouts = {};
  for (const { slug, game } of definition.systems) {
    try {
      const html = (await formOf(service, definition, slug))
        .replace(/<script[\s\S]*?<\/script>/g, '')
        // A page may write its words between the marks of a tag, as `<白兵>`.
        .replace(/<([^\x00-\x7f][^<>]*)>/g, '〈$1〉');
      const document = new new Window().DOMParser().parseFromString(html, 'text/html');
      const families = definition.familiesOf?.(document);
      const layout = layoutOf(document, { ...definition, keyOf: (field) => definition.keyOf(field, families) });
      if (layout.length > 0) layouts[game] = layout;
      console.error(service, slug, layout.length, 'blocks');
    } catch (error) {
      console.error(service, slug, 'ERR', error.message);
    }
  }
  const lines = Object.entries(layouts).map(
    ([game, layout]) =>
      `  ${JSON.stringify(game)}: [\n${layout.map((block) => `    ${JSON.stringify(block)},\n`).join('')}  ],\n`
  );
  const file = `src/app/domain/character/import/layouts/${definition.out}-layouts.generated.ts`;
  const source = `// Generated by scripts/generate-sheet-layouts.mjs. Not to be edited by hand.\nimport { SheetLayout } from '@axe/domain/character/import/sheet-layout';\n\nexport const LAYOUTS: Readonly<Record<string, SheetLayout>> = {\n${lines.join('')}};\n`;
  writeFileSync(file, await format(source, { ...(await resolveConfig(file)), filepath: file }));
}
