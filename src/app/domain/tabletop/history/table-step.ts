import { GameObject, type ObjectContext } from '@axe/core/sync/game-object';
import { attributeField, type ObjectStep, type ValueChange } from '@axe/core/sync/object-journal';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GRAVEYARD_LOCATION } from '@axe/domain/character/character-control';
import type { NamedPiece } from '@axe/domain/character/hidden-name';
import { PLACE_FIELDS, TABLE_THING_ALIASES } from '@axe/domain/tabletop/history/table-journal-rules';

/** What an action on the table came to, as it is named to whoever may take it back. */
export type TableStepKind =
  'move' | 'turn' | 'place' | 'stow' | 'delete' | 'card' | 'value' | 'buff' | 'ground' | 'change';

/** What an action was done to, with what decides who may read its name. */
export interface TableStepSubject extends NamedPiece {
  readonly identifier: string;
  readonly aliasName: string;
}

/** The one number an action changed, on the sheet of the thing it was done to. */
export interface TableStepNumber {
  readonly name: string;
  readonly before: number;
  readonly after: number;
}

export interface TableStepSummary {
  readonly kind: TableStepKind;
  /** The first thing it was done to; null where nothing it changed belongs to a thing or a table. */
  readonly subject: TableStepSubject | null;
  /** How many things it was done to. */
  readonly count: number;
  /** The number it changed, where that is all it did. */
  readonly number: TableStepNumber | null;
}

const THINGS: ReadonlySet<string> = new Set(TABLE_THING_ALIASES);
const CARDS: ReadonlySet<string> = new Set(['card', 'card-stack']);
const GROUND: ReadonlySet<string> = new Set(['ground-field', 'ground-chunk']);
const LOCATION = attributeField('location');
const CURRENT_VALUE = attributeField('currentValue');
const PLACES: ReadonlySet<string> = new Set(PLACE_FIELDS);
const TURNS: ReadonlySet<string> = new Set([attributeField('rotate'), attributeField('roll')]);

interface Held {
  readonly aliasName: string;
  readonly data: Readonly<Record<string | symbol, unknown>>;
}

/** Reads what a step was done to, from the store and, for what it deleted, from what the step kept. */
class StepReader {
  private readonly kept: ReadonlyMap<string, ObjectContext>;

  constructor(private readonly step: ObjectStep) {
    this.kept = new Map([...step.added, ...step.deleted].map((context) => [context.identifier, context]));
  }

  held(identifier: string): Held | null {
    const object = ObjectStore.instance.get(identifier);
    if (object instanceof GameObject) return { aliasName: object.aliasName, data: object.readSyncData() };
    const context = this.kept.get(identifier);
    return context ? { aliasName: context.aliasName, data: context.syncData } : null;
  }

  attribute(identifier: string, name: string): unknown {
    return (this.held(identifier)?.data['attributes'] as Record<string, unknown> | undefined)?.[name];
  }

  parentOf(identifier: string): string {
    return String(this.held(identifier)?.data['parentIdentifier'] ?? '');
  }

  /** The object and all it hangs from, nearest first. */
  *upFrom(identifier: string): Generator<string> {
    const passed = new Set<string>();
    for (let at = identifier; at && !passed.has(at) && this.held(at); at = this.parentOf(at)) {
      passed.add(at);
      yield at;
    }
  }

  /** The thing on the table an object is or belongs to, or else the table, or null for neither. */
  holderOf(identifier: string): string | null {
    for (const at of this.upFrom(identifier)) {
      const aliasName = this.held(at)!.aliasName;
      if (THINGS.has(aliasName) || aliasName === 'game-table' || aliasName === 'party') return at;
    }
    return null;
  }

  /** Whether an object lies in the part of a sheet that goes by a name. */
  isUnder(identifier: string, section: string): boolean {
    for (const at of this.upFrom(identifier)) {
      if (this.held(at)!.aliasName === 'data' && this.attribute(at, 'name') === section) return true;
    }
    return false;
  }

  subject(identifier: string): TableStepSubject {
    return {
      identifier,
      aliasName: this.held(identifier)?.aliasName ?? '',
      name: this.nameOf(identifier),
      hideName: this.attribute(identifier, 'hideName') === true,
      owner: String(this.attribute(identifier, 'owner') ?? ''),
    };
  }

  private nameOf(identifier: string): string {
    const live = ObjectStore.instance.get(identifier) as { name?: unknown } | null;
    if (live) return typeof live.name === 'string' ? live.name : '';
    for (const { identifier: at, aliasName, syncData } of this.kept.values()) {
      if (aliasName !== 'data' || this.attribute(at, 'name') !== 'name') continue;
      if (this.isUnder(at, 'common') && this.holderOf(at) === identifier) return String(syncData['value'] ?? '');
    }
    return String(this.attribute(identifier, 'name') ?? '');
  }
}

/** Says what a step did, and to what, as it stands straight after the step was made. */
export function summarizeTableStep(step: ObjectStep): TableStepSummary {
  const reader = new StepReader(step);
  const madeThings = thingsOn(step.added);
  const deletedThings = thingsOn(step.deleted);
  const kind = kindOf(step, reader, madeThings, deletedThings);
  const first = kind === 'delete' ? deletedThings : kind === 'place' ? madeThings : [];
  const touched = [...step.changes, ...step.deleted, ...step.added].map(({ identifier }) => identifier);
  const holders = new Set<string>();
  for (const identifier of first.length > 0 ? first : touched) {
    const holder = reader.holderOf(identifier);
    if (holder) holders.add(holder);
  }
  const [subject] = holders;
  return {
    kind,
    subject: subject ? reader.subject(subject) : null,
    count: holders.size,
    number: kind === 'value' ? numberOf(step, reader) : null,
  };
}

/** The things among what was made or deleted, leaving out what only went with another of them. */
function thingsOn(contexts: readonly ObjectContext[]): string[] {
  const things = new Map(
    contexts.filter(({ aliasName }) => THINGS.has(aliasName)).map((context) => [context.identifier, context])
  );
  return [...things.values()]
    .filter(({ syncData }) => !things.has(String(syncData['parentIdentifier'] ?? '')))
    .map(({ identifier }) => identifier);
}

function kindOf(
  step: ObjectStep,
  reader: StepReader,
  made: readonly string[],
  deleted: readonly string[]
): TableStepKind {
  const aliasOf = (identifier: string) => reader.held(identifier)?.aliasName ?? '';
  const onlyStacks = [...made, ...deleted].every((identifier) => aliasOf(identifier) === 'card-stack');
  if (onlyStacks && made.length + deleted.length > 0 && step.changes.some(({ aliasName }) => CARDS.has(aliasName)))
    return 'card';
  if ([...step.changes, ...step.added, ...step.deleted].every(({ aliasName }) => GROUND.has(aliasName)))
    return 'ground';
  if (made.length > 0) return 'place';
  if (deleted.length > 0) return 'delete';

  const things = step.changes.filter(({ aliasName }) => THINGS.has(aliasName));
  const placed = placedElsewhere(things.flatMap(({ fields }) => fields.get(LOCATION) ?? []));
  if (placed) return placed;
  const fields = things.flatMap((change) => [...change.fields.keys()]);
  if (fields.includes(LOCATION)) return 'move';
  if (fields.length > 0 && things.every(({ aliasName }) => CARDS.has(aliasName))) {
    return fields.every((field) => TURNS.has(field)) ? 'turn' : 'card';
  }
  if (fields.length > 0 && fields.every((field) => TURNS.has(field) || PLACES.has(field)))
    return fields.some((field) => TURNS.has(field)) ? 'turn' : 'move';

  const entries = [...step.changes, ...step.added, ...step.deleted].filter(({ aliasName }) => aliasName === 'data');
  if (entries.some(({ identifier }) => reader.isUnder(identifier, 'buff'))) return 'buff';
  if (step.changes.length < 1 || entries.length !== step.changes.length) return 'change';
  if (entries.every(({ identifier }) => reader.attribute(identifier, 'name') === 'altitude')) return 'move';
  const isValue = step.changes.every(
    ({ identifier, fields }) =>
      reader.isUnder(identifier, 'detail') &&
      [...fields.keys()].every((field) => field === 'value' || field === CURRENT_VALUE)
  );
  return isValue ? 'value' : 'change';
}

/** Whether things were taken off the table or put on it, going by where the first of them went. */
function placedElsewhere(moves: readonly ValueChange[]): TableStepKind | null {
  for (const { before, after } of moves) {
    const from = placeName(before);
    const to = placeName(after);
    if (from === to) continue;
    if (to === GRAVEYARD_LOCATION) return 'delete';
    return to === 'table' ? 'place' : 'stow';
  }
  return null;
}

function placeName(location: unknown): string {
  return String((location as { name?: unknown } | undefined)?.name ?? '');
}

function numberOf(step: ObjectStep, reader: StepReader): TableStepNumber | null {
  const [change, ...others] = step.changes;
  if (!change || others.length > 0 || change.fields.size !== 1) return null;
  const [{ before, after }] = change.fields.values();
  if (!isNumber(before) || !isNumber(after)) return null;
  return {
    name: String(reader.attribute(change.identifier, 'name') ?? ''),
    before: Number(before),
    after: Number(after),
  };
}

function isNumber(value: unknown): boolean {
  return (
    (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value))
  );
}
