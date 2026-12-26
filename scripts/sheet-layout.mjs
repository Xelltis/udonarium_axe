// Reads how a sheet service lays its form out: which heading of the page each field comes under, which row and
// column of its table it stands in, and which fields are a table with a row for each thing. A field is told by
// the words a person filling the form in goes by, so the reading follows the grid the browser lays a table out
// on, with a cell that spans rows and columns taking up all of its places.

const HEADINGS = 'h1,h2,h3,h4,h5,caption,summary,legend,.header';

/** The words of a node on one line, half width kana and full width letters evened out, without the marks around a heading. */
export function words(text) {
  return (text ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .replace(/[【】]/g, '')
    .replace(/^[\s〈《「■◆●・:▼▲□※、]+|[\s〉》」:▼▲、]+$/g, '')
    .replace(/^○\s*(?=.)/, '')
    .trim();
}

function wordsIn(node) {
  const parts = [];
  const walk = (from) => {
    for (const child of from.childNodes) {
      if (child.nodeType === 3) parts.push(child.textContent);
      else if (
        child.nodeType === 1 &&
        !/^(INPUT|SELECT|TEXTAREA|BUTTON|SCRIPT|STYLE|TEMPLATE|TABLE|DD)$/.test(child.tagName)
      )
        walk(child);
    }
  };
  walk(node);
  return words(parts.join('').replace(/\s*\n\s*/g, ''));
}

/** The cells of a table by the place they take up, a cell that spans several standing at each of them. */
export function gridOf(table) {
  const rows = [...table.querySelectorAll('tr')].filter((row) => row.closest('table') === table);
  const grid = rows.map(() => []);
  rows.forEach((row, y) => {
    let x = 0;
    for (const cell of row.children) {
      if (!/^T[DH]$/.test(cell.tagName)) continue;
      while (grid[y][x]) x++;
      const wide = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10) || 1);
      const tall = Math.max(1, parseInt(cell.getAttribute('rowspan') || '1', 10) || 1);
      for (let dy = 0; dy < tall && y + dy < rows.length; dy++)
        for (let dx = 0; dx < wide; dx++) grid[y + dy][x + dx] = cell;
      x += wide;
    }
  });
  return grid;
}

const FILLED_IN = 'input:not([type=button]):not([type=hidden]),select,textarea';
// A heading may show a sum worked out beside its words, which is not filled in.
const holdsField = (cell) =>
  [...cell.querySelectorAll(FILLED_IN)].some((field) => cell.tagName !== 'TH' || !field.hasAttribute('readonly'));
const isHeading = (cell) =>
  cell != null &&
  cell.matches('th,td.item') &&
  !holdsField(cell) &&
  // Words behind an arrow point at another cell.
  /^[^←→]*[\p{L}\p{N}]/u.test(wordsIn(cell)) &&
  wordsIn(cell).length <= 24;

/** Whether a cell of plain words, in a table that marks no heading for the row, says what the row is. */
const namesRow = (cell) =>
  cell?.tagName === 'TD' &&
  !holdsField(cell) &&
  !cell.querySelector('span[id]') &&
  !cell.id &&
  !saysNothing(wordsIn(cell)) &&
  wordsIn(cell).length <= 10;

function isHeadingRow(line) {
  const cells = [...new Set(line)].filter(Boolean);
  return (
    cells.some(isHeading) &&
    !cells.some(
      (cell) => cell.tagName === 'TD' && !isHeading(cell) && (holdsField(cell) || cell.querySelector('span[id]'))
    )
  );
}

/** The words right before a field inside its own cell, as `技` before the field that follows it, or the term it is given under. */
function wordsBeside(field, cell) {
  const given = field.closest('dd');
  if (given && (!cell || cell.contains(given))) {
    let term = given.previousElementSibling;
    while (term && term.tagName !== 'DT') term = term.previousElementSibling;
    const before = runBefore(field, given);
    const name = term ? wordsIn(term) : '';
    return before && before.length <= 10 && !/^[-+/=x×(（)）]$/.test(before)
      ? [name, before].filter(Boolean).join(' ')
      : name;
  }
  return cell ? runBefore(field, cell) : '';
}

function runBefore(field, inside) {
  const label = field.closest('label');
  if (label && inside.contains(label) && wordsIn(label)) return wordsIn(label);
  const parts = [];
  for (let node = field; node && node !== inside; node = node.parentElement) {
    for (let before = node.previousSibling; before; before = before.previousSibling) {
      if (
        before.nodeType === 1 &&
        (before.matches('input,select,textarea,br,table,button') || before.querySelector('input,select,textarea'))
      )
        return words(parts.join(''));
      if (before.nodeType === 3 || before.nodeType === 1) parts.unshift(before.textContent);
    }
  }
  return words(parts.join(''));
}

/** A field standing with others in one cell under words like `能力値/制御値` goes by the part in its place. */
function sharedPart(field, cell, heading) {
  const together = [...cell.querySelectorAll(FILLED_IN)];
  const lines = linesIn(heading);
  const at = lines.findIndex((line) => line.split('/').length === together.length);
  if (together.length < 2 || at < 0) return null;
  const parts = lines[at].split('/').map(words);
  const place = together.indexOf(field);
  const shared = place > 0 ? parts[0].split(' ').slice(0, -1) : [];
  return [...lines.slice(0, at), ...shared, parts[place]].filter(Boolean).join(' ');
}

/** The words of a heading by the lines it is broken into. */
function linesIn(heading) {
  const lines = [''];
  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) lines[lines.length - 1] += child.textContent;
      else if (child.nodeName === 'BR') lines.push('');
      else if (child.nodeType === 1) walk(child);
    }
  };
  walk(heading);
  return lines.map(words).filter(Boolean);
}

/** The headings a field goes by: that of its row, those over its column from the top down, and the words beside it. */
export function headingsOf(field, grids) {
  const cell = field.closest('td,th');
  const table = cell?.closest('table') ?? null;
  const none = { row: '', columns: [], beside: wordsBeside(field, cell), table, cell };
  if (!table) return none;
  if (!grids.has(table)) grids.set(table, gridOf(table));
  const grid = grids.get(table);
  const y = grid.findIndex((line) => line.includes(cell));
  if (y < 0) return none;
  const x = grid[y].indexOf(cell);
  const across = grid[y].slice(0, x).findLast((other) => other !== cell && (isHeading(other) || namesRow(other)));
  const above = grid[y - 1]?.[x];
  const over = [];
  for (let up = y - 1; up >= 0; up--) {
    const higher = grid[up][x];
    if (!higher || higher === cell || !isHeading(higher) || over.includes(higher)) continue;
    if (isHeadingRow(grid[up])) over.unshift(higher);
    else if (over.length > 0) break;
  }
  // A heading right beside the cell is its own, unless it goes on from the row above and heads the headings there too.
  const goesOn = across != null && across === grid[y - 1]?.[x - 1];
  const beside = x > 0 && across === grid[y][x - 1] && !goesOn;
  if (isHeading(above) && !beside && (goesOn || !isHeadingRow(grid[y - 1])))
    return { ...none, row: goesOn ? wordsIn(across) : '', columns: [saidFor(field, cell, above)], goesOn };
  if (!across && over.length === 0) {
    const nearest = grid
      .slice(0, y)
      .map((line) => line[x])
      .findLast(isHeading);
    if (nearest) over.push(nearest);
  }
  return {
    ...none,
    row: across ? saidFor(field, cell, across) : '',
    columns: over.map((heading, at) =>
      at === over.length - 1 ? saidFor(field, cell, heading) : tidied(wordsIn(heading))
    ),
  };
}

const saidFor = (field, cell, heading) => tidied(sharedPart(field, cell, heading) ?? wordsIn(heading));

/** A heading without what the page counts in it, as `成長での修正(残り 3点)`. */
function tidied(heading) {
  const said = heading
    .replace(/\((残り?|合計|計|使用|現在|Lv|\/)[^)]*(\).*)?$/, '')
    .replace(/\s*[:/]?\s*(成長点)?\s*[/:]?\s*計?点?\s*←$/, '')
    .replace(/[\s:/(]+$/, '');
  return said === '' ? heading : said;
}

/**
 * The heading of the page each field comes under: the last one before it that is not inside a table's cell, and
 * that stands in the same part of the page where the page is made of parts (`partOf`).
 */
function titlesOf(document, fields, partOf) {
  const wanted = new Set(fields);
  const titles = new Map();
  const headings = [];
  for (const element of document.querySelectorAll('*')) {
    if (wanted.has(element)) {
      const own = words(element.closest('[data-content-title]')?.getAttribute('data-content-title'));
      titles.set(element, own || (headings.findLast(({ part }) => !part || part.contains(element))?.said ?? ''));
    } else if (element.matches(HEADINGS) && !element.closest('td') && wordsIn(element) !== '') {
      headings.push({ said: wordsIn(element), part: partOf(element) });
    }
  }
  return titles;
}

/**
 * The words of the choices a field is picked from, by the value each stands for. Null where the choices are
 * numbers that stand for themselves, as levels are: the data holds the words of those as they are.
 */
function choicesOf(field) {
  if (field?.tagName !== 'SELECT') return null;
  const choices = {};
  for (const option of field.querySelectorAll('option')) {
    const value = option.getAttribute('value') ?? '';
    const said = words(option.textContent);
    if (value !== '' && said !== '') choices[value] = said;
  }
  const own = Object.entries(choices).filter(([value, said]) => said === value).length;
  return own < 2 && Object.keys(choices).length > own ? choices : null;
}

/**
 * What the buttons to pick one of stand for, by the key their value is under: the words of each by its value, or
 * null where they only work the form, holding nothing or no more than the place of the one picked. Buttons that
 * are neither, as one alone or those whose value is a word, are left out and read as any other field.
 */
function picksOf(fields, keyOf) {
  const buttons = new Map();
  for (const field of fields) {
    if (field.getAttribute('type') !== 'radio' || keyOf(field) === null) continue;
    const label = field.closest('label');
    const one = { value: field.getAttribute('value') ?? '', said: label ? wordsIn(label) : '' };
    buttons.set(keyOf(field), [...(buttons.get(keyOf(field)) ?? []), one]);
  }
  const picks = new Map();
  for (const [key, several] of buttons) {
    if (several.every(({ value, said }) => value === '' || (said === '' && /^\d+$/.test(value)))) picks.set(key, null);
    else if (several.length > 1 && several.every(({ value, said }) => /^\d+$/.test(value) && said !== '')) {
      const said = several.filter((one) => one.said !== '選択なし');
      picks.set(key, Object.fromEntries(said.map((one) => [one.value, one.said])));
    }
  }
  return picks;
}

const unique = (list) => [...new Set(list)];
const isName = (heading) => heading !== '' && !/^[\d.]+$/.test(heading);
const saysNothing = (beside) => /^([-+/=x×~()*%\d.,→←]*|第)$/.test(beside) || beside.length > 14;

/**
 * The blocks of a form in the order the page has them. `keyOf` answers the key a field's value is found under
 * in the data, with `[]` or `#` for the number of the thing in a table with a row for each, or null for a field
 * that only works the form; `controlOf` the field a person picks the value of a hidden one with; `titleOf` what
 * a block goes by whose place on the page has no heading; and `partOf` the part of the page a heading is for.
 *
 * A block is a table with a row for each thing (`list`), a table with a value for every row and column
 * (`grid`), or fields with a heading each (`fields`). A key with no words to go by is left out.
 */
export function layoutOf(document, { fields, keyOf, controlOf = () => null, titleOf = () => '', partOf = () => null }) {
  const grids = new Map();
  const found = [...document.querySelectorAll(fields)].filter((field) => !field.closest('template'));
  const titles = titlesOf(document, found, partOf);
  const read = [];
  const byKey = new Map();
  const controls = new Set(found.map(controlOf).filter(Boolean));
  const picks = picksOf(found, keyOf);
  for (const field of found) {
    const key = keyOf(field);
    if (key === null || controls.has(field)) continue;
    const pick = picks.get(key);
    const seen = byKey.get(key);
    if (pick === null || (pick && seen)) continue;
    const heading = headingsOf(field, grids);
    if (seen) {
      seen.rows.push(heading.row);
      continue;
    }
    // The words of a button are the choice it stands for, not what the choice is of.
    const beside = pick ? heading.beside.slice(0, -wordsIn(field.closest('label')).length).trim() : heading.beside;
    const entry = {
      key,
      title: titles.get(field) ?? '',
      heading,
      rows: [heading.row],
      line: field.closest('tr'),
      check: field.getAttribute('type') === 'checkbox',
      memo: field.tagName === 'TEXTAREA',
      choices: pick ?? choicesOf(field) ?? choicesOf(controlOf(field)),
      over: heading.columns.at(-1) ?? '',
      beside: saysNothing(beside) ? '' : beside,
    };
    byKey.set(key, entry);
    read.push(entry);
  }

  const known = knownColumns(read);
  const blocks = [];
  for (const entry of read) {
    const kind = /\[\]|#/.test(entry.key) ? 'list' : 'plain';
    const names = entry.rows.filter(isName).length > 1 && unique(entry.rows).length > 1 ? entry.rows.join('\t') : '';
    const id =
      kind === 'list' ? names || familyOf(entry.key) : (/^\w+(?=\.)/.exec(entry.key)?.[0] ?? entry.heading.table);
    const beside = (other) =>
      kind === 'list' &&
      entry.line !== null &&
      names === '' &&
      other.entries.some((one) => one.line === entry.line && one.rows.length === entry.rows.length);
    const block = blocks.find(
      (other) => other.title === entry.title && other.kind === kind && (other.id === id || beside(other))
    );
    if (block) block.entries.push(entry);
    else blocks.push({ title: entry.title, kind, id, entries: [entry] });
  }
  return blocks
    .flatMap((block) => (block.kind === 'list' ? [listBlock(block, known)] : plainBlocks(block, known)))
    .filter(Boolean)
    .map((block) => ({
      ...block,
      title:
        titleWords(block.title) || titleOf(Object.keys(block.list ?? block.grid ?? block.fields)[0], block) || 'その他',
    }));
}

/** A title without what the page counts beside it, as `[残り成長点:0]`. */
const titleWords = (title) =>
  title
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/[(:/\s]+$/, '')
    .trim();

/** What the columns of one table with a row for each thing share in their keys. */
function familyOf(key) {
  if (key.endsWith('[]')) return key.slice(0, -2).split('_')[0];
  return /^(.*?)(\[\]|#)/.exec(key)?.[1] ?? key;
}

const lastPart = (key) =>
  key
    .replace(/\[\]$/, '')
    .split(/\.|#|_/)
    .at(-1);

/** What a column goes by in a table that has no heading over it, nor another table of the form one like it. */
const PLAIN_COLUMNS = {
  name: '名称',
  Name: '名称',
  memo: '備考',
  cost: 'コスト',
  page: 'ページ',
  lv: 'レベル',
  num: '個数',
};

/** The words each kind of column goes by in the tables of the form, for one like them that has no heading of its own. */
function knownColumns(entries) {
  const known = new Map();
  for (const { key, over } of entries) {
    if (over === '' || !/\[\]|#/.test(key)) continue;
    const part = lastPart(key);
    known.set(part, known.has(part) && known.get(part) !== over ? '' : over);
  }
  return known;
}

function withChoices(block, entries) {
  const shown = Object.keys(block.list ?? block.grid ?? block.fields);
  const picked = entries.filter((entry) => shown.includes(entry.key));
  const choices = Object.fromEntries(
    picked.filter((entry) => entry.choices).map((entry) => [entry.key, entry.choices])
  );
  const checks = picked.filter((entry) => entry.check).map((entry) => entry.key);
  return {
    ...block,
    ...(Object.keys(choices).length > 0 ? { choices } : {}),
    ...(checks.length > 0 ? { checks } : {}),
  };
}

function listBlock({ title, entries }, known) {
  const rows = entries.map((entry) => entry.rows).find((names) => unique(names).filter(isName).length > 1);
  const heads = entries.map((entry) => (rows ? '' : entry.heading.row));
  const list = {};
  const cells = new Map();
  entries.forEach((entry, index) => {
    const { columns, cell } = entry.heading;
    const row = isName(heads[index]) && heads.filter((head) => head === heads[index]).length === 1 ? heads[index] : '';
    const label =
      row || entry.over || entry.beside || known.get(lastPart(entry.key)) || PLAIN_COLUMNS[lastPart(entry.key)] || '';
    if (label === '') return;
    const taken = Object.keys(list).find((key) => list[key] === label);
    const wider = [
      entry.beside && entry.beside !== label ? `${label} ${entry.beside}` : '',
      columns.length > 1 ? `${columns.at(-2)} ${label}` : '',
    ].find((one) => one && !Object.values(list).includes(one));
    const apart = taken && cells.get(taken) !== cell;
    list[entry.key] = taken && wider ? wider : apart ? numbered(label, Object.values(list)) : label;
    cells.set(entry.key, cell);
  });
  if (Object.keys(list).length === 0) return null;
  const thing = heads.find((head) => isName(head) && heads.filter((other) => other === head).length > 1);
  return withChoices(
    { title: [title || overAll(entries), thing].filter(Boolean).join(' '), list, ...(rows ? { rows } : {}) },
    entries
  );
}

/** The heading that stands over the whole of a table, above those of its columns. */
function overAll(entries) {
  const over = unique(
    entries.map((entry) => (entry.heading.columns.length > 1 ? entry.heading.columns[0] : '')).filter(Boolean)
  );
  return over.length === 1 ? over[0] : '';
}

function plainBlocks({ title, entries: found }, known) {
  const entries = found.map((entry) => likeKnown(entry, found, known));
  const table = crossed(entries);
  const whole = table.rest.every((entry) => entry.key.split('.').length !== 3);
  const { grid, rest } = (whole ? null : structured(entries)) ?? table;
  const labels = {};
  const cells = new Map();
  const isShared = (row) => rest.filter((entry) => entry.heading.row === row).length > 1;
  const shortest = ({ beside, over, heading: { row, goesOn } }) =>
    beside || (over && (goesOn || isShared(row)) ? over : row || over);
  for (const entry of rest) {
    const { row, columns, cell } = entry.heading;
    const parts = unique([...columns.slice(0, -1), row, entry.over, entry.beside].filter(Boolean));
    const shared = rest.some(
      (other) => other !== entry && shortest(other) === shortest(entry) && other.heading.cell !== cell
    );
    const together = Object.keys(labels).find(
      (key) => cells.get(key) === cell && labels[key].endsWith(shortest(entry))
    );
    const label = together
      ? labels[together]
      : [
          shared ? '' : shortest(entry),
          unique([row, entry.over, entry.beside].filter(Boolean)).join(' '),
          parts.join(' '),
        ].find((one) => one && !Object.values(labels).includes(one));
    if (together && entry.check) continue;
    const said =
      label ??
      (shortest(entry)
        ? numbered(shortest(entry), Object.values(labels))
        : entry.memo && !Object.values(labels).includes(title)
          ? title
          : '');
    if (!said) continue;
    labels[entry.key] = said;
    cells.set(entry.key, cell);
  }
  const named = title || overAll(entries);
  return [
    ...(Object.keys(grid).length > 0 ? [withChoices({ title: named, grid }, entries)] : []),
    ...(Object.keys(labels).length > 0 ? [withChoices({ title: named, fields: labels }, entries)] : []),
  ];
}

/**
 * A field with no heading over it, in a row whose own heading several fields share: it is called what the column
 * like it is called in the other tables of the form, as the hit total of all the equipment is.
 */
function likeKnown(entry, entries, known) {
  const { row } = entry.heading;
  if (entry.over !== '' || entry.beside !== '' || !isName(row)) return entry;
  if (entries.filter((other) => other.heading.row === row).length < 3) return entry;
  const part = lastPart(entry.key);
  if (known.get(part)) return { ...entry, beside: known.get(part), heading: { ...entry.heading, row: '' } };
  const end = [...known.keys()]
    .filter((one) => known.get(one) && part.endsWith(one))
    .sort((a, b) => b.length - a.length)[0];
  return end ? { ...entry, over: known.get(end) } : entry;
}

/** Words already taken, told apart by a number; nothing for no words. */
function numbered(label, taken) {
  if (!label) return '';
  let count = 2;
  while (taken.includes(`${label} ${count}`)) count++;
  return `${label} ${count}`;
}

/** The fields of a table with a heading for each of its rows and for each of its columns, and the rest. */
function crossed(entries) {
  const inside = entries.filter((entry) => entry.heading.row !== '' && entry.over !== '');
  const many = (of) => unique(inside.map(of)).length > 1;
  if (!many((entry) => entry.heading.row) || !many((entry) => entry.over)) return { grid: {}, rest: entries };
  const grid = {};
  const places = new Set();
  const rest = entries.filter((entry) => !inside.includes(entry));
  for (const entry of inside) {
    const place = [entry.heading.row, [entry.over, entry.beside].filter(Boolean).join(' ')];
    const wider = [place[0], [entry.heading.columns.at(-2), place[1]].filter(Boolean).join(' ')];
    const free = [place, wider].find((one) => !places.has(one.join('\t')));
    if (!free) {
      rest.push(entry);
      continue;
    }
    places.add(free.join('\t'));
    grid[entry.key] = free;
  }
  const rows = new Set(Object.values(grid).map(([row]) => row));
  const names = rest.filter((entry) => /name$/i.test(entry.key) && rows.has(entry.heading.row) && entry.over === '');
  for (const entry of names)
    if (!places.has(`${entry.heading.row}\t名称`)) grid[entry.key] = [entry.heading.row, '名称'];
  return { grid, rest: rest.filter((entry) => !(entry.key in grid)) };
}

/**
 * Fields whose keys say which thing and which of its values they are, as `ability.brave.dice` does beside
 * `ability.love.dice`: the words every thing has over a value are the value's, and the words only one thing has
 * are its own. Null for keys that say no such thing, or whose things have no words of their own.
 */
function structured(entries) {
  const split = entries
    .map((entry) => ({ entry, parts: entry.key.split('.') }))
    .filter(({ parts }) => parts.length === 3);
  const things = unique(split.map(({ parts }) => parts[1]));
  const values = unique(split.map(({ parts }) => parts[2])).filter((value) =>
    things.every((thing) => split.some(({ parts }) => parts[1] === thing && parts[2] === value))
  );
  if (things.length < 2 || values.length < 2) return null;
  const inside = split.filter(({ parts }) => values.includes(parts[2]));
  const said = ({ heading, over, beside }) => unique([heading.row, over, beside, ...heading.columns].filter(isName));
  const valueWords = new Map(
    values.map((value) => {
      const each = inside.filter(({ parts }) => parts[2] === value).map(({ entry }) => said(entry));
      return [value, each[0].filter((word) => each.every((list) => list.includes(word)))];
    })
  );
  const common = new Set([...valueWords.values()].flat());
  const thingWords = new Map(
    things.map((thing) => {
      const own = inside
        .filter(({ parts }) => parts[1] === thing)
        .flatMap(({ entry }) => said(entry))
        .filter((word) => !common.has(word));
      return [
        thing,
        unique(own).sort(
          (a, b) => own.filter((word) => word === b).length - own.filter((word) => word === a).length
        )[0] ?? '',
      ];
    })
  );
  const names = [...thingWords.values()];
  if (names.includes('') || unique(names).length < names.length) return null;
  if ([...valueWords.values()].filter((list) => list.length === 0).length > 1) return null;
  const labels = new Map();
  for (const value of values) {
    const label = valueWords.get(value).at(-1) || '値';
    labels.set(value, [...labels.values()].includes(label) ? '' : label);
  }
  const grid = Object.fromEntries(
    inside
      .filter(({ parts }) => labels.get(parts[2]))
      .map(({ entry, parts }) => [entry.key, [thingWords.get(parts[1]), labels.get(parts[2])]])
  );
  return { grid, rest: entries.filter((entry) => !(entry.key in grid)) };
}
