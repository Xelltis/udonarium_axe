import {
  asString,
  classifyScalar,
  ImportedField,
  ImportedGroup,
  ImportedSection,
} from '@axe/domain/character/import/imported-character';

/**
 * One piece of a sheet service's page, and the words the fields of its data go by there.
 *
 * Fields go by the key their value is under in the data: `.` leads into a part, `[]` is the number of an
 * entry of a list, and `#` the number a key has in it. A block is one of three: `fields` with a heading each,
 * a `grid` with a value for every row and column, or a `list` with a row for each thing, whose rows go by
 * `rows` where the page names them itself.
 */
export interface SheetBlock {
  readonly title: string;
  readonly fields?: Readonly<Record<string, string>>;
  readonly grid?: Readonly<Record<string, readonly [row: string, column: string]>>;
  readonly list?: Readonly<Record<string, string>>;
  readonly rows?: readonly string[];
  /** The words of a value picked from a list of choices, by what the data holds for it. */
  readonly choices?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** The fields that are ticked rather than filled in. */
  readonly checks?: readonly string[];
}

/** How the page of a system lays a sheet out, block by block. */
export type SheetLayout = readonly SheetBlock[];

type SheetRecord = Record<string, unknown>;

function asRecord(value: unknown): SheetRecord | null {
  return value != null && typeof value === 'object' && !Array.isArray(value) ? (value as SheetRecord) : null;
}

const GENERIC_NAME = /^(名称|名前|アイテム名|名|name)$/;

/**
 * The parts of a sheet's data something has read, by the keys a layout calls them by.
 *
 * A profile reads its sheet through {@link record}, and so says without a list of its own which parts it has
 * spoken for: every value it looked at. What it never asked for is left for the layout to put on the piece.
 */
export class SheetReads {
  readonly record: unknown;
  private readonly keys = new Set<string>();

  constructor(parsed: unknown) {
    this.record = this.watch(parsed, '');
  }

  /** Whether the value under a key of a layout has been read. */
  has(key: string): boolean {
    return this.keys.has(key);
  }

  /** Counts values as read that something else on the piece already says. */
  take(...keys: readonly string[]): void {
    for (const key of keys) this.keys.add(key);
  }

  private watch(value: unknown, path: string): unknown {
    if (value == null || typeof value !== 'object') return value;
    return new Proxy(value, {
      get: (target, name, receiver) => {
        const inside: unknown = Reflect.get(target, name, receiver);
        if (typeof name !== 'string' || typeof inside === 'function' || !Object.hasOwn(target, name)) return inside;
        if (Array.isArray(target) && name === 'length') return inside;
        const key = Array.isArray(target) ? `${path}[]` : path === '' ? name : `${path}.${name}`;
        if (inside == null || typeof inside !== 'object') this.note(key);
        return this.watch(inside, key);
      },
    });
  }

  private note(key: string): void {
    this.keys.add(key);
    const numbered = key.replace(/^([a-z][a-zA-Z]*?)\d+(?=([A-Z][a-zA-Z0-9]*)?$)/, '$1#');
    if (numbered !== key) this.keys.add(numbered);
  }
}

/** Reads the values of a sheet's data by the keys of a layout. */
export class SheetValues {
  constructor(private readonly root: SheetRecord) {}

  /** The value under a key, on one line; that of the entry numbered `row` where the key is of a list. */
  at(key: string, row?: number): string {
    return this.cells(key, row)
      .filter((cell) => cell !== '')
      .join(' / ');
  }

  /** The numbers the entries of a list go by, in order. */
  rowsOf(keys: readonly string[]): number[] {
    const rows = new Set<number>();
    for (const key of keys) {
      const hash = key.indexOf('#');
      if (hash >= 0) {
        const numbered = new RegExp(`^${key.slice(0, hash)}(\\d+)${key.slice(hash + 1)}$`);
        for (const name of Object.keys(this.root)) {
          const found = numbered.exec(name);
          if (found) rows.add(Number(found[1]));
        }
        continue;
      }
      const list = this.within(this.root, key.slice(0, key.indexOf('[]')).split('.'));
      if (Array.isArray(list)) list.forEach((_, index) => rows.add(index));
      else for (const name of Object.keys(asRecord(list) ?? {})) if (/^\d+$/.test(name)) rows.add(Number(name));
    }
    return [...rows].sort((a, b) => a - b);
  }

  private cells(key: string, row = 0): string[] {
    if (key.includes('#')) return [said(this.root[key.replace('#', String(row))])];
    const parts = key.split('[]');
    let found: unknown[] = [this.root];
    parts.forEach((part, depth) => {
      const names = part.split('.').filter((name) => name !== '');
      found = found.map((one) => (names.length > 0 ? this.within(one, names) : one));
      if (depth === parts.length - 1) return;
      found =
        depth === 0 ? found.map((one) => entry(one, row)) : found.flatMap((one) => (Array.isArray(one) ? one : []));
    });
    return found.map(said);
  }

  private within(from: unknown, names: readonly string[]): unknown {
    return names.reduce<unknown>((inside, name) => asRecord(inside)?.[name], from);
  }
}

function entry(list: unknown, row: number): unknown {
  return Array.isArray(list) ? list[row] : asRecord(list)?.[String(row)];
}

function said(value: unknown): string {
  return typeof value === 'boolean' ? (value ? '1' : '') : asString(value).trim();
}

const isTicked = (value: string): boolean => /^(1|on|true|checked)$/i.test(value);
const isNought = (value: string): boolean => value === '' || /^0+$/.test(value);

/** One thing of a list on a sheet: what it goes by, and its values by their keys. */
export interface SheetRow {
  readonly name: string;
  readonly at: (key: string) => string;
}

/** A sheet's data laid out as its page lays it out. */
export class SheetReading {
  private readonly values: SheetValues;

  constructor(
    data: SheetRecord,
    private readonly layout: SheetLayout,
    private readonly isTaken: (key: string) => boolean = () => false
  ) {
    this.values = new SheetValues(data);
  }

  /** The sections of the page that have something to show, without the values something else has taken. */
  sections(): ImportedSection[] {
    const sections: ImportedSection[] = [];
    for (const block of this.layout) {
      const title = this.titleOf(block);
      if (block.list) {
        const groups = this.listed(block, block.list);
        const isTable = Object.keys(block.list).length > 1;
        if (groups.length > 0) sections.push({ label: title, groups, ...(isTable ? { table: true } : {}) });
      } else if (block.grid) {
        const groups = this.gridded(block, block.grid);
        const isWorkings = Object.keys(block.grid).some((key) => this.isTaken(key));
        if (groups.length > 0)
          sections.push({ label: isWorkings ? `${title}${WORKINGS}` : title, groups, table: true });
      } else if (block.fields) {
        const fields = this.filled(block, block.fields);
        if (fields.length < 1) continue;
        const same = sections.find((section) => section.label === title && !section.table);
        if (same) same.groups[0].fields.push(...fields);
        else sections.push({ label: title, groups: [{ label: '基本', fields }] });
      }
    }
    const at = ({ label }: ImportedSection): number => (label.endsWith(WORKINGS) ? 2 : HISTORY.test(label) ? 1 : 0);
    return named(withoutRepeats(sections).sort((a, b) => at(a) - at(b)));
  }

  /** The value under a key as the page words it, empty where the sheet has none. */
  at(key: string): string {
    const block = this.layout.find((one) => key in (one.fields ?? one.grid ?? one.list ?? {}));
    return block ? this.words(block, key) : this.values.at(key);
  }

  /** The things of the list a key is a column of, those with no name among them only where the page names them. */
  things(key: string): SheetRow[] {
    const block = this.layout.find((one) => key in (one.list ?? {}));
    if (!block?.list) return [];
    const keys = Object.keys(block.list);
    const nameKey = block.rows ? undefined : nameKeyOf(keys);
    return this.values
      .rowsOf(keys)
      .map((row, index) => ({
        name: (nameKey ? this.words(block, nameKey, row) : block.rows?.[index]) ?? '',
        at: (column: string) => this.words(block, column, row),
      }))
      .filter((thing) => thing.name !== '');
  }

  /** The words of a value under a key of a block: those of the choice it stands for, or as it is held. */
  private words(block: SheetBlock, key: string, row?: number): string {
    const held = this.values.at(key, row);
    const choices = block.choices?.[key];
    if (!choices || held === '') return held;
    return choices[held] ?? (/^\d+$/.test(held) ? '' : held);
  }

  private field(block: SheetBlock, key: string, label: string, row?: number): ImportedField | null {
    const words = this.words(block, key, row);
    if (block.checks?.includes(key)) return isTicked(words) ? { label, value: 1, kind: 'check' } : null;
    if (words === '') return null;
    return { label, ...classifyScalar(words) };
  }

  private filled(block: SheetBlock, labels: Readonly<Record<string, string>>): ImportedField[] {
    const fields: ImportedField[] = [];
    for (const [key, label] of Object.entries(labels)) {
      if (!this.isTaken(key)) put(fields, this.field(block, key, label));
    }
    return fields;
  }

  private gridded(block: SheetBlock, grid: Readonly<Record<string, readonly [string, string]>>): ImportedGroup[] {
    const groups = new Map<string, ImportedField[]>();
    const names = new Map(
      Object.entries(grid).flatMap(([key, [row]]) => (/^\d+$/.test(row) && /name$/i.test(key) ? [[row, key]] : []))
    );
    for (const [key, [row, column]] of Object.entries(grid)) {
      if (this.isTaken(key) || names.get(row) === key) continue;
      const fields = groups.get(row) ?? [];
      put(fields, this.field(block, key, column));
      groups.set(row, fields);
    }
    return [...groups]
      .filter(([, fields]) => fields.some((field) => !isNought(String(field.value))))
      .map(([row, fields]) => ({ label: (names.has(row) && this.values.at(names.get(row)!)) || row, fields }));
  }

  private listed(block: SheetBlock, list: Readonly<Record<string, string>>): ImportedGroup[] {
    const keys = Object.keys(list);
    const nameKey = block.rows ? undefined : nameKeyOf(keys);
    const nameKeys = keys.filter((key) => nameKey && list[key] === list[nameKey]);
    const shown = keys.filter((key) => !nameKeys.includes(key) && !this.isTaken(key));
    if (keys.length === 1 && !block.rows) return this.told(block, keys[0], list[keys[0]]);
    const groups: ImportedGroup[] = [];
    for (const [index, row] of this.values.rowsOf(keys).entries()) {
      const name =
        nameKeys.map((key) => this.words(block, key, row)).find((words) => words !== '') ?? block.rows?.[index] ?? '';
      const fields: ImportedField[] = [];
      for (const key of shown) put(fields, this.field(block, key, list[key], row));
      const isSaid = (field: ImportedField): boolean =>
        field.kind !== 'check' && !isNought(String(field.value)) && !block.choices?.[keyOf(list, field.label)];
      // A thing with no name is one all the same where words are written of it; a count or a price alone is not.
      const isThing = fields.some((field) => isSaid(field) && (nameKeys.length === 0 || field.kind !== 'number'));
      if (name === '' ? !isThing : nameKeys.length === 0 && !isThing) continue;
      if (shown.length < 1 && this.isTaken(nameKeys[0])) continue;
      groups.push({ label: name === '' ? String(groups.length + 1) : name, fields });
    }
    return groups;
  }

  /** A list of nothing but one value each, such as the spells somebody learnt: a field for each of them. */
  private told(block: SheetBlock, key: string, label: string): ImportedGroup[] {
    if (this.isTaken(key)) return [];
    const fields = this.values
      .rowsOf([key])
      .map((row) => this.field(block, key, label, row))
      .filter((field): field is ImportedField => field !== null && !isNought(String(field.value)))
      .map((field, index) => ({ ...field, label: `${label}${index + 1}` }));
    return fields.length > 0 ? [{ label: '基本', fields }] : [];
  }

  /** The heading of a block: that of the page, or what its things are called where the page has several under one. */
  private titleOf(block: SheetBlock): string {
    if (!block.list || this.layout.filter((other) => other.title === block.title).length < 2) return block.title;
    const nameKey = nameKeyOf(Object.keys(block.list));
    const things = nameKey ? block.list[nameKey].replace(/名$/, '') : '';
    return things === '' || GENERIC_NAME.test(things) || things.length > 12 ? block.title : things;
  }
}

const keyOf = (list: Readonly<Record<string, string>>, label: string): string =>
  Object.keys(list).find((key) => list[key] === label) ?? '';

/** The column that says what each thing of a list is. */
function nameKeyOf(keys: readonly string[]): string | undefined {
  return (
    keys.find((key) => /(^|[._#])name(\[\])?$|#(Label)?$/i.test(key)) ??
    (keys.length === 1 ? undefined : keys.find((key) => /title(\[\])?$/i.test(key)))
  );
}

/** The sections without the fields that say again what a table under the same heading of the page says. */
function withoutRepeats(sections: ImportedSection[]): ImportedSection[] {
  return sections.flatMap((section) => {
    if (section.table) return [section];
    const said = new Set(
      sections
        .filter((other) => other.table && other.label === section.label)
        .flatMap((other) =>
          other.groups.flatMap((group) => group.fields.map((field) => `${group.label}\t${field.value}`))
        )
    );
    const groups = section.groups
      .map((group) => ({
        ...group,
        fields: group.fields.filter((field) => !said.has(`${field.label}\t${field.value}`)),
      }))
      .filter((group) => group.fields.length > 0);
    return groups.length > 0 ? [{ ...section, groups }] : [];
  });
}

/** Adds a field, or its value to that of the one under the same heading. */
function put(fields: ImportedField[], field: ImportedField | null): void {
  if (!field) return;
  const same = fields.find((other) => other.label === field.label);
  if (!same) fields.push(field);
  else if (same.kind === 'check') Object.assign(same, field);
  else if (field.kind !== 'check' && !String(same.value).split(' ').includes(String(field.value)))
    Object.assign(same, classifyScalar(`${same.value} ${field.value}`));
}

/**
 * Tells apart the sections the page has under one heading: a list of things goes by the heading, a table of sums
 * and what is told beside them by what they are to it.
 */
function named(sections: ImportedSection[]): ImportedSection[] {
  const taken = new Set<string>();
  const labels = new Map<ImportedSection, string>();
  for (const isFirst of [true, false]) {
    for (const section of sections) {
      const isList = section.table === true && !isOfSums(section);
      if (isList !== isFirst) continue;
      let label = section.label;
      if (taken.has(label)) label = `${section.label}の${section.table ? '表' : '補足'}`;
      for (let count = 2; taken.has(label); count++) label = `${section.label} ${count}`;
      taken.add(label);
      labels.set(section, label);
    }
  }
  return sections.map((section) => ({ ...section, label: labels.get(section)! }));
}

/** Whether a table adds something up rather than listing things: every row of it is a sum. */
const isOfSums = (section: ImportedSection): boolean =>
  section.groups.every(({ label }) => /合計|総計|小計|修正|サポート/.test(label));

/** What a table of a page is called when only what went into its sums is left of it. */
const WORKINGS = 'の内訳';

/** What tells of the sessions behind a piece rather than of the piece, and comes after what is played with. */
const HISTORY = /履歴|レギュレーション|成長記録|レベルアップ|セッション記録/;

/**
 * Puts the sections of the page on a character something else has begun, with nothing of the page left out.
 *
 * Rows the character already lists, such as weapons a profile made a section of, take the columns it did not
 * have; every other section comes after the character's own.
 */
export function addSections(own: readonly ImportedSection[], page: readonly ImportedSection[]): ImportedSection[] {
  const sections = own.map((section) => ({
    ...section,
    groups: section.groups.map((group) => ({ ...group, fields: [...group.fields] })),
  }));
  const rest: ImportedSection[] = [];
  for (const section of page) {
    const same = section.table
      ? sections.find((other) => listsAll(other, section))
      : sections.find((other) => other.label === section.label && !section.table && other.groups.length === 1);
    if (!same) {
      rest.push(section);
      continue;
    }
    const left = [...same.groups];
    for (const group of section.groups) {
      const at = section.table ? left.findIndex((other) => other.label === group.label) : 0;
      if (at < 0) continue;
      const [row] = section.table ? left.splice(at, 1) : [left[0]];
      for (const field of group.fields)
        if (!row.fields.some((other) => other.label === field.label)) row.fields.push(field);
    }
  }
  const labels = new Set(sections.map((section) => section.label));
  return [
    ...sections,
    ...rest.map((section) => (labels.has(section.label) ? { ...section, label: `${section.label}の詳細` } : section)),
  ];
}

/** Whether every row of a section of the page is a row of another section, the same number of times or more. */
function listsAll(section: ImportedSection, page: ImportedSection): boolean {
  const left = section.groups.map((group) => group.label);
  return (
    page.groups.length > 0 &&
    page.groups.every((group) => {
      const at = left.indexOf(group.label);
      if (at < 0) return false;
      left.splice(at, 1);
      return true;
    })
  );
}
