import type { Attributes } from '@axe/core/sync/attributes';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject } from '@axe/core/sync/game-object';
import type { SavedAttributes } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { parseAttributesKeepingIdentifier, toAttributesKeepingIdentifier } from '@axe/core/sync/persisted-identifier';
import { readRunEnd, type RunEnd } from '@axe/domain/adventure/run-records';
import { GameTable } from '@axe/domain/tabletop/game-table';

/**
 * An adventure the room is on: the floor it stands on, who goes down it, the bands that wait there, and
 * the fight going on. There is one at a time, and a room on none has no such thing.
 *
 * Whichever seat runs it writes it, one at a time, as {@link claim} says. Everything another seat needs
 * to carry on from where that one left off is here, on the pieces and on their sheets, so the seat that
 * runs it may leave at any moment.
 *
 * The lists are kept as text, read through `run-records`, which takes text that is missing or cannot be
 * read for nothing at all. Neither a piece nor a table keeps its identifier through a save: the pieces
 * are named by the marks scenes name them by, and a saved run finds its tables again by their names.
 */
@SyncObject('dungeon-run')
export class DungeonRun extends GameObject {
  /** The table the floor is laid out on. */
  @SyncVar() tableIdentifier = '';
  @SyncVar() tableName = '';
  /** The table the room was at before, which it goes back to. */
  @SyncVar() homeIdentifier = '';
  @SyncVar() homeName = '';

  /** Which of the places it goes through the floor lies in, and how deep, the first floor being 1. */
  @SyncVar() zone = '';
  @SyncVar() floor = 1;
  @SyncVar() seed = 0;
  /** The edition of the rules it is played by, as `asRulesEdition` reads it. */
  @SyncVar() edition = '';
  /** How hard its fights are meant to be. */
  @SyncVar() grade = '';
  /** What else was chosen for it, as `readRunOptions` reads it. */
  @SyncVar() options = '';

  /** The user who began it, whose seat runs it where no game master is there to. */
  @SyncVar() startedBy = '';
  /** When it began, in ms since the epoch. */
  @SyncVar() startedAt = 0;
  /** The seat running it and which of its claims this is, as `writeRunClaim` writes it. */
  @SyncVar() claim = '';
  /** `1` while everything that moves by itself is stopped. */
  @SyncVar() paused = '';

  /** The marks of the pieces that go down it, as `readMarks` reads them. */
  @SyncVar() heroes = '';
  /** The marks of the pieces spells have called up to go with them, as `readMarks` reads them. */
  @SyncVar() allies = '';
  /** What those in another shape were drawn as in their own, as `readShaped` reads it. */
  @SyncVar() shaped = '';
  /** The pieces of them somebody brought of their own, and how they stood before it, as `readBrought` reads them. */
  @SyncVar() brought = '';
  /** The experience each of the party has come to, that of the level they began at counted in. */
  @SyncVar() xp = 0;
  /** The bands of the floor, as `readRunBands` reads them. */
  @SyncVar() bands = '';
  /** What is kept of everybody who has fought in it, as `readFightersKept` reads it. */
  @SyncVar() fighters = '';
  /** The fight going on, as `readRunFight` reads it; empty while there is none. */
  @SyncVar() fight = '';
  /** What spells have left on the floor with no fight going on, as `readRunStanding` reads it; a fight has its own. */
  @SyncVar() standing = '';
  /** What somebody is being asked in the middle of something, as `readRunAsk` reads it; empty while nobody is. */
  @SyncVar() asks = '';
  /** What of the floor there is to do something with, as `readRunThings` reads it. */
  @SyncVar() things = '';
  /** The traps of the floor, those nobody has found yet with them, as `readRunSnares` reads them. */
  @SyncVar() snares = '';
  /** How much what stands about the floor was worn by blows, as a door is, as `readRunWorn` reads it. */
  @SyncVar() worn = '';
  /** The things of its floors that magic has put life into, as `readRoused` reads them. */
  @SyncVar() roused = '';
  /** What the party carries between them, and what each of them wears, as `readRunPouch` reads it. */
  @SyncVar() pouch = '';
  /** What the party has done on the floors it has left behind, and how long it has played, as `readRunTally` reads it. */
  @SyncVar() tally = '';
  /** When the time played was written down last, in ms since the epoch. */
  @SyncVar() clock = 0;
  /** The time in its story, as `readRunTime` reads it. */
  @SyncVar() storyTime = '';
  /** How the party goes about it with no fight on, as `readRunCamp` reads it. */
  @SyncVar() camp = '';
  /** How it ended, as `readRunEnd` reads it; empty while it goes on. */
  @SyncVar() over = '';
  /** Where it was begun and with whom, as `readRunBegan` reads it. */
  @SyncVar() began = '';
  /** What it changed of the room's settings, as `readRoomBefore` reads it, for the room to be given them back. */
  @SyncVar() before = '';

  /** The adventure the room is on, the first begun of them should there be more than one, or null. */
  static current(): DungeonRun | null {
    const runs = ObjectStore.instance.getObjects(DungeonRun);
    if (runs.length < 2) return runs[0] ?? null;
    return [...runs].sort(
      (a, b) => (Number(a.startedAt) || 0) - (Number(b.startedAt) || 0) || (a.identifier < b.identifier ? -1 : 1)
    )[0];
  }

  /** The table the floor is laid out on, or null where the room has it no longer. */
  get table(): GameTable | null {
    return tableOf(this.tableIdentifier, this.tableName);
  }

  /** The table the room goes back to, or null where the room has it no longer. */
  get home(): GameTable | null {
    return tableOf(this.homeIdentifier, this.homeName);
  }

  /** What each of the party has come to, nothing where a save or an older seat says nothing a number in it. */
  get experience(): number {
    return Math.max(0, Math.floor(Number(this.xp) || 0));
  }

  /** Whether everything that moves by itself is stopped. */
  get isPaused(): boolean {
    return this.paused === '1';
  }

  /** How it ended, or null while it goes on. */
  get end(): RunEnd | null {
    return readRunEnd(this.over);
  }

  /** Whether the whole party fell, after which nothing more happens on it. One that was won may be gone about still. */
  get isLost(): boolean {
    return this.end === 'lost';
  }

  /** What a save writes of it, with its identifier, and its tables by the names they go by now. */
  toAttributes(): Attributes {
    const attributes = toAttributesKeepingIdentifier(this);
    if (this.table) attributes['tableName'] = this.table.name;
    if (this.home) attributes['homeName'] = this.home.name;
    delete attributes['claim'];
    return attributes;
  }

  /** Reads it back from a save under the identifier written with it. */
  parseAttributes(attributes: SavedAttributes): void {
    parseAttributesKeepingIdentifier(this, attributes);
  }
}

function tableOf(identifier: string, name: string): GameTable | null {
  const known = ObjectStore.instance.get(`${identifier ?? ''}`);
  if (known instanceof GameTable) return known;
  if (!name) return null;
  const named = ObjectStore.instance.getObjects(GameTable).filter((table) => table.name === name);
  return named.length === 1 ? named[0] : null;
}
