import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { copySyncData } from '@axe/core/sync/copy-sync-data';
import { GameObject, ObjectContext, ObjectWatcher } from '@axe/core/sync/game-object';
import { objectChanged$ } from '@axe/core/sync/object-event-extension';
import { ObjectFactory } from '@axe/core/sync/object-factory';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { sameSyncData } from '@axe/core/sync/same-sync-data';

const ATTRIBUTES = 'attributes';
const PARENT = 'parentIdentifier';

/** The mark an attribute's name carries among the fields, to tell it from a value of the same name. */
const ATTRIBUTE_MARK = '@';

/** The name a journal knows an attribute of a node by, as a synced field of a kind of node is one. */
export function attributeField(name: string): string {
  return `${ATTRIBUTE_MARK}${name}`;
}

/** What a journal keeps of the objects it watches. An attribute is named by {@link attributeField}. */
export interface JournalRules {
  /** The kinds of object whose changes are kept, by alias. */
  readonly aliases: ReadonlySet<string>;
  /**
   * The fields changed in place rather than assigned, whose old value cannot be read as they are
   * written, and the kinds that have them. Their values are taken down as a recording begins.
   */
  readonly inPlace: { readonly aliases: readonly string[]; readonly fields: readonly string[] };
  /** The fields that follow from handling an object rather than being what was done to it; never kept. */
  readonly incidental: ReadonlySet<string>;
  /** Fields that only make sense together: either all of those changed go back, or none does. */
  readonly together: readonly (readonly string[])[];
  /** Whether an object about to be deleted could be made again from what is held of it; all can where not said. */
  canMakeAgain?(object: GameObject): boolean;
}

/** One field or attribute before and after a step; undefined where it was not there. */
export interface ValueChange {
  readonly before: unknown;
  readonly after: unknown;
}

/** What a step did to one object that was there before it and after it. */
export interface ObjectChange {
  readonly identifier: string;
  readonly aliasName: string;
  readonly fields: ReadonlyMap<string, ValueChange>;
}

/** Everything one recording kept: what it changed, what it made and what it deleted, each parent first. */
export interface ObjectStep {
  readonly changes: readonly ObjectChange[];
  readonly added: readonly ObjectContext[];
  readonly deleted: readonly ObjectContext[];
  /** How many objects it deleted that could not be made again, and so are not kept. */
  readonly lost: number;
  /** Counts the changes heard from elsewhere, as it stood when the step was last made, undone or redone. */
  readonly heard: number;
}

/** How a step taken back or made again ended. */
export interface StepOutcome {
  /** The objects put back, made again or taken away. */
  readonly done: number;
  /** Those left as they are, wholly or in part, for having changed since or not being this seat's to handle. */
  readonly left: number;
  /** The step as it stands now, to go the other way with. */
  readonly step: ObjectStep;
}

export type StepDirection = 'undo' | 'redo';

/** Whether this seat may change or take away an object as it stands now; what is made again is not asked of. */
export type StepGuard = (object: GameObject) => boolean;

/**
 * Two steps made one after the other as one, as letters typed into one field are; null where they
 * cannot be, for something having been made or deleted, or changed elsewhere in between. What the
 * second put back as it was before the first is left out, so the step may come to nothing.
 */
export function joinSteps(first: ObjectStep, second: ObjectStep): ObjectStep | null {
  for (const { added, deleted, lost } of [first, second]) {
    if (added.length + deleted.length + lost > 0) return null;
  }
  const joined = new Map<string, { change: ObjectChange; fields: Map<string, ValueChange> }>();
  for (const change of first.changes) joined.set(change.identifier, { change, fields: new Map(change.fields) });
  for (const change of second.changes) {
    const held = joined.get(change.identifier) ?? { change, fields: new Map<string, ValueChange>() };
    joined.set(change.identifier, held);
    for (const [field, value] of change.fields) {
      const earlier = held.fields.get(field);
      if (earlier && !sameSyncData(earlier.after, value.before)) return null;
      const before = earlier ? earlier.before : value.before;
      if (sameSyncData(before, value.after)) held.fields.delete(field);
      else held.fields.set(field, { before, after: value.after });
    }
  }
  const changes = [...joined.values()]
    .filter(({ fields }) => fields.size > 0)
    .map(({ change, fields }) => ({ ...change, fields }));
  return { ...second, changes };
}

/**
 * A step as it stands once what it left was put in order after it, as {@link ObjectJournal.aside}
 * answers: the values `tidied` found as the step left them count as left the way it left them in turn.
 * `next` says which way the step goes next, and so which of its values are the ones standing now.
 */
export function amendStep(step: ObjectStep, next: StepDirection, tidied: ObjectStep): ObjectStep {
  const standing = next === 'undo' ? 'after' : 'before';
  const moved = new Map(tidied.changes.map((change) => [change.identifier, change.fields]));
  if (!step.changes.some(({ identifier }) => moved.has(identifier))) return step;
  const changes = step.changes.map((change) => {
    const fields = new Map(change.fields);
    for (const [field, value] of fields) {
      const tidy = moved.get(change.identifier)?.get(field);
      if (tidy && sameSyncData(tidy.before, value[standing])) fields.set(field, { ...value, [standing]: tidy.after });
    }
    return { ...change, fields };
  });
  return { ...step, changes };
}

interface DraftValue {
  readonly before: unknown;
  after?: unknown;
  /** The later recording that wrote over the value, whose start is then where this one left it. */
  closedBy?: Recording;
}

interface Draft {
  readonly object: GameObject;
  readonly fields: Map<string, DraftValue>;
}

/** How a recording is kept, where not simply of everything from now on as the innermost. */
export interface RecordingOptions {
  /** Keeps nothing, so that what is done meanwhile is not kept by the recordings around it either. */
  readonly discards?: boolean;
  /**
   * Hears only what becomes of these objects, as of pieces walking by themselves while the hand is free for
   * something else. It hears of them ahead of the recordings begun `beneath`, and of nothing made or deleted.
   */
  readonly only?: readonly GameObject[];
  /** Begins around the recordings already open rather than within them. */
  readonly beneath?: boolean;
}

/** The changes being kept between {@link ObjectJournal.begin} and {@link ObjectJournal.finish}. */
export class Recording {
  readonly drafts = new Map<string, Draft>();
  readonly added = new Set<string>();
  readonly addedGone = new Map<string, ObjectContext>();
  readonly deleted = new Map<string, ObjectContext>();
  lost = 0;

  constructor(
    readonly order: number,
    public held: Map<string, Map<string, unknown>>,
    readonly discards: boolean,
    public only: readonly GameObject[] | null
  ) {}
}

/**
 * Keeps what is done to objects here while a recording is open, so that it can be taken back.
 *
 * Only changes made on this device are kept. A value goes back only while it still is what the step
 * left it as, so nothing anybody has changed since is overwritten. While nothing is being recorded the
 * journal hears of nothing and costs nothing.
 *
 * Recordings may lie within one another. The innermost is the one written to, and what it writes over
 * counts for those around it as where they left it.
 */
export class ObjectJournal implements ObjectWatcher {
  private readonly open: Recording[] = [];
  private readonly heardFrom = new Map<string, number>();
  private heard = 0;
  private began = 0;
  private readonly stopListening: () => void;

  constructor(
    private readonly rules: JournalRules,
    private readonly store: ObjectStore = ObjectStore.instance
  ) {
    this.stopListening = objectChanged$.subscribe((event) => {
      if (!event.isSendFromSelf && !isNetworkIsolated()) this.heardFrom.set(event.identifier, ++this.heard);
    });
  }

  /** Stops listening and forgets any recording still open. */
  destroy(): void {
    this.stopListening();
    this.open.length = 0;
    this.watch();
  }

  /** Whether anything is being recorded now. */
  get isRecording(): boolean {
    return this.open.length > 0;
  }

  /** Starts keeping what is done from now on. */
  begin({ discards = false, only, beneath = false }: RecordingOptions = {}): Recording {
    const held = discards && this.open.length < 1 ? new Map() : this.heldNow();
    const recording = new Recording(++this.began, held, discards, only ?? null);
    if (beneath) this.open.unshift(recording);
    else this.open.push(recording);
    this.watch();
    return recording;
  }

  /**
   * Runs work as part of a recording still open, whatever else is open and whatever the work changes,
   * as the riders brought along once the piece it was kept of has come to rest.
   */
  within<T>(recording: Recording, work: () => T): T {
    const at = this.open.indexOf(recording);
    if (at < 0) return work();
    const { only, held } = recording;
    recording.only = null;
    recording.held = this.heldNow();
    for (const identifier of recording.drafts.keys()) {
      const before = held.get(identifier);
      if (before) recording.held.set(identifier, before);
    }
    this.open.splice(at, 1);
    this.open.push(recording);
    try {
      return work();
    } finally {
      recording.only = only;
      const top = this.open.indexOf(recording);
      if (top >= 0) {
        this.open.splice(top, 1);
        this.open.splice(at, 0, recording);
      }
    }
  }

  /**
   * Runs work that puts in order what was done before it, as a row closing up once one of it has left,
   * and answers what it changed, or null for nothing; see {@link amendStep}. A recording open meanwhile
   * counts what the work did to the values it had changed as its own doing, and keeps nothing else of it.
   */
  aside(work: () => void): ObjectStep | null {
    const recording = this.begin();
    try {
      work();
      return this.finish(recording);
    } finally {
      this.finish(recording);
      for (const outer of this.open) {
        for (const draft of outer.drafts.values()) {
          for (const value of draft.fields.values()) reopen(value, recording);
        }
      }
    }
  }

  /** Whether anything a recording still open has heard of stands otherwise than it found it. */
  hasChanged(recording: Recording): boolean {
    if (recording.added.size + recording.deleted.size + recording.lost > 0) return true;
    return [...recording.drafts.values()].some(({ object, fields }) => {
      const held = object.readSyncData();
      return [...fields].some(
        ([field, { before, after, closedBy }]) => !sameSyncData(before, closedBy ? after : readField(held, field))
      );
    });
  }

  /** Ends a recording and answers what it kept, or null where it kept nothing. */
  finish(recording: Recording): ObjectStep | null {
    const at = this.open.indexOf(recording);
    if (at < 0) return null;
    this.open.splice(at, 1);
    this.watch();

    const changes: ObjectChange[] = [];
    for (const [identifier, draft] of recording.drafts) {
      const stored = this.store.get(identifier) === draft.object;
      const fields = this.settled(recording, identifier, draft, stored);
      if (fields.size < 1) continue;
      changes.push({ identifier, aliasName: draft.object.aliasName, fields });
      for (const outer of this.open.slice(0, at)) this.takeDownAgain(outer, identifier, fields);
    }
    if (recording.discards) return null;

    const added = [...recording.added].flatMap(
      (identifier) => recording.addedGone.get(identifier) ?? this.store.get(identifier)?.toContext() ?? []
    );
    const deleted = [...recording.deleted.values()];
    if (changes.length + added.length + deleted.length + recording.lost < 1) return null;
    return { changes, added, deleted, lost: recording.lost, heard: this.heard };
  }

  /**
   * Takes a step back, or makes it again, without recording that. What has changed since is left, and
   * so is what the guard refuses.
   */
  revert(step: ObjectStep, direction: StepDirection, guard: StepGuard = () => true): StepOutcome {
    return this.unwatched(() =>
      GameObject.batch(() => {
        const undoing = direction === 'undo';
        const back = this.bringBack(undoing ? step.deleted : step.added);
        let done = back.done;
        let left = back.left + (undoing ? step.lost : 0);
        for (const change of step.changes) {
          const result = this.writeBack(change, undoing ? 'after' : 'before', undoing ? 'before' : 'after', guard);
          if (result.written) done += 1;
          if (result.left) left += 1;
        }
        const away = this.takeAway(undoing ? step.added : step.deleted, step.heard, guard);
        done += away.done;
        left += away.left;
        const kept = {
          changes: step.changes,
          added: undoing ? away.contexts : back.contexts,
          deleted: undoing ? back.contexts : away.contexts,
          lost: step.lost,
          heard: this.heard,
        };
        return { done, left, step: kept };
      })
    );
  }

  beforeWrite(object: GameObject, key: string | symbol): void {
    if (typeof key === 'string' && key !== ATTRIBUTES) this.beforeField(object, key);
  }

  beforeAttribute(object: GameObject, name: string): void {
    this.beforeField(object, attributeField(name));
  }

  touched(object: GameObject): void {
    const recording = this.recordingFor(object);
    if (!recording) return;
    const held = this.takenDown(recording, object);
    if (!held) return;
    for (const [field, value] of held) this.note(recording, object, field, value);
  }

  added(object: GameObject): void {
    const recording = this.innermost();
    if (!recording || !this.rules.aliases.has(object.aliasName)) return;
    recording.added.add(object.identifier);
  }

  unwatched<T>(work: () => T): T {
    const quiet = this.begin({ discards: true });
    try {
      return work();
    } finally {
      this.finish(quiet);
    }
  }

  beforeDelete(object: GameObject): void {
    const recording = this.innermost();
    const { identifier } = object;
    if (!recording || this.store.get(identifier) !== object || !this.rules.aliases.has(object.aliasName)) return;
    for (const outer of this.open) {
      if (outer === recording) break;
      if (outer.added.has(identifier)) outer.addedGone.set(identifier, object.toContext());
      const draft = outer.drafts.get(identifier);
      if (draft) this.closeDraft(draft, recording);
    }
    if (recording.added.delete(identifier)) return;
    if (this.rules.canMakeAgain?.(object) ?? true) recording.deleted.set(identifier, this.asBefore(object, recording));
    else recording.lost += 1;
    recording.drafts.delete(identifier);
  }

  private beforeField(object: GameObject, field: string): void {
    if (this.rules.incidental.has(field)) return;
    const recording = this.recordingFor(object);
    if (!recording) return;
    const held = this.takenDown(recording, object);
    this.note(recording, object, field, held?.has(field) ? held.get(field) : readField(object.readSyncData(), field));
  }

  private watch(): void {
    if (this.open.length > 0) GameObject.watcher = this;
    else if (GameObject.watcher === this) GameObject.watcher = null;
  }

  /** The fields changed in place as they stand now, for every object tracked. */
  private heldNow(): Map<string, Map<string, unknown>> {
    const held = new Map<string, Map<string, unknown>>();
    const { aliases, fields } = this.rules.inPlace;
    for (const object of aliases.flatMap((alias) => this.store.getObjects(alias))) {
      const data = object.readSyncData();
      held.set(object.identifier, new Map(fields.map((field) => [field, copySyncData(readField(data, field))])));
    }
    return held;
  }

  private takenDown(recording: Recording, object: GameObject): ReadonlyMap<string, unknown> | null {
    return recording.held.get(object.identifier) ?? null;
  }

  /** Has a recording find what is changed in place as one within it left it, where it has not changed that itself. */
  private takeDownAgain(recording: Recording, identifier: string, fields: ReadonlyMap<string, ValueChange>): void {
    const held = recording.held.get(identifier);
    const own = recording.drafts.get(identifier)?.fields;
    for (const [field, { after }] of fields) {
      if (held?.has(field) && !own?.has(field)) held.set(field, copySyncData(after));
    }
  }

  /** The innermost recording that hears of an object, or, with none given, of what is made and deleted. */
  private innermost(object: GameObject | null = null): Recording | null {
    for (let at = this.open.length - 1; at >= 0; at--) {
      const { only } = this.open[at];
      if (only === null || (object && only.includes(object))) return this.open[at];
    }
    return null;
  }

  /** The recording a change to an object goes into; none for one not in the store, untracked, or made in it. */
  private recordingFor(object: GameObject): Recording | null {
    const recording = this.innermost(object);
    if (!recording || this.store.get(object.identifier) !== object) return null;
    if (recording.added.has(object.identifier) || !this.rules.aliases.has(object.aliasName)) return null;
    return recording;
  }

  private note(recording: Recording, object: GameObject, field: string, before: unknown): void {
    const { identifier } = object;
    let draft = recording.drafts.get(identifier);
    if (draft?.object !== object) {
      draft = { object, fields: new Map() };
      recording.drafts.set(identifier, draft);
    }
    if (draft.fields.has(field)) return;
    const value = copySyncData(before);
    draft.fields.set(field, { before: value });
    for (const outer of this.open) {
      if (outer === recording) break;
      const around = outer.drafts.get(identifier)?.fields.get(field);
      if (!around || around.closedBy) continue;
      around.after = value;
      around.closedBy = recording;
    }
  }

  private closeDraft(draft: Draft, by: Recording): void {
    const held = draft.object.readSyncData();
    for (const [field, value] of draft.fields) {
      if (value.closedBy) continue;
      value.after = copySyncData(readField(held, field));
      value.closedBy = by;
    }
  }

  /**
   * The fields a recording really changed, each with what it left it as. One it left as it found it
   * gives back to the recordings around it what it had closed for them.
   */
  private settled(recording: Recording, identifier: string, draft: Draft, stored: boolean): Map<string, ValueChange> {
    const changed = new Map<string, ValueChange>();
    const held = draft.object.readSyncData();
    for (const [field, value] of draft.fields) {
      if (!value.closedBy && !stored) continue;
      const after = value.closedBy ? value.after : readField(held, field);
      if (!sameSyncData(value.before, after)) {
        changed.set(field, { before: value.before, after: copySyncData(after) });
        continue;
      }
      for (const outer of this.open) {
        const around = outer.drafts.get(identifier)?.fields.get(field);
        if (around) reopen(around, recording);
      }
    }
    return changed;
  }

  /** An object about to be deleted as it stood when the recording began. */
  private asBefore(object: GameObject, recording: Recording): ObjectContext {
    const context = object.toContext();
    const draft = recording.drafts.get(object.identifier);
    for (const [field, value] of this.takenDown(recording, object) ?? []) writeField(context.syncData, field, value);
    for (const [field, value] of draft?.fields ?? []) writeField(context.syncData, field, value.before);
    return context;
  }

  /**
   * Makes objects again under their own identifiers, each parent first. One back already, or whose
   * parent is gone, is left out.
   */
  private bringBack(contexts: readonly ObjectContext[]): { done: number; left: number; contexts: ObjectContext[] } {
    const listed = new Set(contexts.map((context) => context.identifier));
    const coming = new Map<string, ObjectContext>();
    let left = 0;
    for (const context of contexts) {
      const parent = parentOf(context);
      const hasPlace = parent === '' || this.store.get(parent) !== null || coming.has(parent);
      if (hasPlace && !this.store.get(context.identifier)) coming.set(context.identifier, context);
      else if (!listed.has(parent)) left += 1;
    }
    this.store.announceComingBack([...coming.keys()]);
    const back: ObjectContext[] = [];
    for (const context of coming.values()) {
      const object = ObjectFactory.instance.create(context.aliasName, context.identifier);
      if (!object) continue;
      this.store.add(object, true, () => {
        object.apply({ ...context, syncData: copySyncData(context.syncData) });
        object.outrank(context.majorVersion);
      });
      back.push(context);
    }
    return { done: back.filter((context) => !coming.has(parentOf(context))).length, left, contexts: back };
  }

  /** Writes the values of one object back, where they still are what the step left them as. */
  private writeBack(
    change: ObjectChange,
    from: keyof ValueChange,
    to: keyof ValueChange,
    guard: StepGuard
  ): { written: boolean; left: boolean } {
    const object = this.store.get(change.identifier);
    if (!object || object.aliasName !== change.aliasName || !guard(object)) return { written: false, left: true };
    const context = object.toContext();
    let written = false;
    let left = false;
    for (const unit of this.unitsOf(change.fields)) {
      if (unit.every((field) => sameSyncData(readField(context.syncData, field), change.fields.get(field)![from]))) {
        for (const field of unit) writeField(context.syncData, field, change.fields.get(field)![to]);
        written = true;
      } else {
        left = true;
      }
    }
    if (written) {
      object.apply(context);
      object.update();
    }
    return { written, left };
  }

  private unitsOf(fields: ReadonlyMap<string, ValueChange>): string[][] {
    const rest = new Set(fields.keys());
    const units = this.rules.together.map((group) => group.filter((field) => rest.delete(field)));
    return [...units.filter((unit) => unit.length > 0), ...[...rest].map((field) => [field])];
  }

  /**
   * Deletes what a step made, with everything now beneath it, except what somebody elsewhere has
   * changed since. Answers it all as it stood, to be made again.
   */
  private takeAway(
    contexts: readonly ObjectContext[],
    heard: number,
    guard: StepGuard
  ): { done: number; left: number; contexts: ObjectContext[] } {
    const identifiers = new Set(contexts.map((context) => context.identifier));
    const gone: ObjectContext[] = [];
    let done = 0;
    let left = 0;
    for (const { identifier } of contexts) {
      const object = this.store.get(identifier);
      if (!object) continue;
      if (object instanceof ObjectNode && identifiers.has(object.parentId) && this.store.get(object.parentId)) continue;
      const whole = withDescendants(object);
      if (!guard(object) || whole.some((one) => (this.heardFrom.get(one.identifier) ?? 0) > heard)) {
        left += 1;
        continue;
      }
      gone.push(...whole.map((one) => one.toContext()));
      object.destroy();
      done += 1;
    }
    return { done, left, contexts: gone };
  }
}

/** Has a value that a recording wrote over counted on by the one around it, up to where that ends. */
function reopen(value: DraftValue, closedBy: Recording): void {
  if (value.closedBy !== closedBy) return;
  value.closedBy = undefined;
  value.after = undefined;
}

function readField(data: Readonly<ObjectContext['syncData']>, field: string): unknown {
  if (!field.startsWith(ATTRIBUTE_MARK)) return data[field];
  return (data[ATTRIBUTES] as Record<string, unknown> | undefined)?.[field.slice(ATTRIBUTE_MARK.length)];
}

function writeField(data: ObjectContext['syncData'], field: string, value: unknown): void {
  const attribute = field.startsWith(ATTRIBUTE_MARK);
  const held = (attribute ? (data[ATTRIBUTES] ??= {}) : data) as Record<string, unknown>;
  const name = attribute ? field.slice(ATTRIBUTE_MARK.length) : field;
  if (value === undefined) delete held[name];
  else held[name] = copySyncData(value);
}

function parentOf(context: ObjectContext): string {
  const parent = context.syncData[PARENT];
  return typeof parent === 'string' ? parent : '';
}

function withDescendants(object: GameObject): GameObject[] {
  if (!(object instanceof ObjectNode)) return [object];
  return [object, ...object.children.flatMap((child) => withDescendants(child))];
}
