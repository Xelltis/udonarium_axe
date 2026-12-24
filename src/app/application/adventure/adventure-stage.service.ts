import { DestroyRef, inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureCalledService } from '@axe/application/adventure/adventure-called.service';
import { AdventureRollsService } from '@axe/application/adventure/adventure-rolls.service';
import { dressFighter, iceOver, layDown } from '@axe/application/adventure/battle-dress';
import { taleOf } from '@axe/application/adventure/battle-tale';
import { wordOver } from '@axe/application/adventure/battle-words';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { encodeI18nList } from '@axe/application/i18n/i18n-message';
import { DoorService } from '@axe/application/tabletop/door.service';
import { callAimTaken, callPieceWord } from '@axe/core/event/domain-events';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import {
  type BattleScene,
  DREAD_LOOK,
  lookOfAttack,
  lookOfCondition,
  lookOfDeath,
  lookOfSnare,
  lookOfUse,
  scenesOf,
} from '@axe/domain/adventure/beat-look';
import { feetAloft, floatAt } from '@axe/domain/adventure/piece-floats';
import { type RolledPart, rolledPartsOf } from '@axe/domain/adventure/rolls-seen';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunOptions, type RunPace } from '@axe/domain/adventure/run-records';
import { mountPieceOf, putOnMount, settleSeats, standOnMount, takeOffMount } from '@axe/domain/adventure/run-riding';
import { GRAVEYARD_LOCATION } from '@axe/domain/character/character-control';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { effectBlowsOf } from '@axe/domain/effect/effect-blows';
import type { EffectPreset } from '@axe/domain/effect/effect-preset';
import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { homeOf } from '@axe/domain/rules5e/battle';
import { doubledOf, doubleOf } from '@axe/domain/rules5e/doubles';
import { thingIn, thingOfId } from '@axe/domain/rules5e/struck-things';
import { sectionNamed } from '@axe/domain/rules5e/wall-sections';
import { cellCenterOf } from '@axe/domain/tabletop/fog/cell-grid';

/** How long each part of what is shown takes, in ms. */
interface Tempo {
  /** A cell walked. */
  readonly step: number;
  /** Between somebody taking aim and the blow. */
  readonly aim: number;
  /** The longest a blow is waited for before what came of it is written. */
  readonly lands: number;
  /** A breath between one thing and the next. */
  readonly rest: number;
}

/** The tempo of each pace; none for the one that shows nothing but how it came out. */
export const TEMPOS: Readonly<Record<RunPace, Tempo | null>> = {
  plain: { step: 110, aim: 480, lands: 1200, rest: 560 },
  quick: { step: 45, aim: 170, lands: 320, rest: 170 },
  instant: null,
};

/** How long dice rolled with no fight on are left to be read before the next of them fall, in ms. */
const AT_ONCE_READ_MS = 500;
/** How much before its end the effect of a fall is taken for over, so that the piece is not seen standing again. */
const FALL_ENDS_MS = 120;
/** What has somebody lie down on the table, or stand up, as it is shown. */
const LAYS_DOWN: ReadonlySet<Beat['is']> = new Set(['down', 'knockedOut', 'up', 'stand']);

/** What a blow or a spell looks like, at whom. */
interface Strike {
  readonly targets: readonly RunCast[];
  readonly preset: EffectPreset;
  /** Sets its effect off, and answers which it was, or none where there is nobody in sight to show it at. */
  readonly goOff: () => EffectPreset | null;
}

/** What is done to show one thing that came of another, once it lands. */
type Showing = (beat: Beat) => void;

/**
 * Shows on the table what the rules say has happened in a fight, one thing after another: pieces walking,
 * doors opening, dice falling, effects going off, hit points going down as they land, and the fallen going to
 * the graveyard, with a line of it all in the chat.
 *
 * Only the seat that runs the adventure shows anything, by writing it to the room, so that every seat sees
 * the same. How long it takes is the pace chosen for the adventure; a page nobody is looking at, whose
 * clock hardly moves, takes no time at all.
 */
@Injectable({ providedIn: 'root' })
export class AdventureStageService {
  private readonly boards = inject(AdventureBoardService);
  private readonly called = inject(AdventureCalledService);
  private readonly rolls = inject(AdventureRollsService);
  private readonly doors = inject(DoorService);
  private readonly presets = inject(EffectLibraryService);
  private readonly casts = inject(EffectCastService);
  private readonly chat = inject(ChatMessageService);
  private readonly store = inject(ObjectStore);

  /** The pieces whose fall is still being shown, by their identifiers, and what ends it. */
  private readonly falling = new Map<string, ReturnType<typeof setTimeout>>();

  /** What shows the next of the dice rolled with no fight on, while there are any to come. */
  private nextDice: ReturnType<typeof setTimeout> | null = null;

  /** What is still to be said over those whose dice are falling. */
  private readonly unsaid = new Set<ReturnType<typeof setTimeout>>();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.nextDice !== null) clearTimeout(this.nextDice);
      for (const timer of [...this.unsaid, ...this.falling.values()]) clearTimeout(timer);
    });
  }

  /** Shows what has happened to those of a board, whose fighters the rules have already changed. */
  async show(board: AdventureBoard, beats: readonly Beat[]): Promise<void> {
    const tempo = this.tempoOf(board);
    const scenes = scenesOf(beats);
    const open = scenes.filter((scene) => this.isOpen(board, scene));
    for (const scene of scenes) {
      const isOpen = open.includes(scene);
      await this.play(board, scene, isOpen ? tempo : null);
      if (tempo && isOpen && scene.then.length > 0 && scene !== open.at(-1)) await wait(tempo.rest);
    }
    this.dress(board);
    this.tell(board, open);
    if (tempo && open.length > 0) await wait(tempo.rest);
  }

  /**
   * Writes down how what somebody did with no fight on left those there, whom the rules have already changed, and
   * shows it: what it looks like and all that came of it at once, as nobody waits for their turn, and whoever it moved
   * where they come to stand. Only the dice of it fall one lot after another, with what is said over those who rolled
   * them waiting till they have. The chat is told of it unless it is asked not to be, as of what it is told of in other
   * words.
   */
  showAtOnce(board: AdventureBoard, beats: readonly Beat[], { isTold = true } = {}): void {
    this.write(() => keepFighters(board.run, board.battle.fighters));
    const scenes = scenesOf(beats);
    const falls = this.rolls.tempoOf(board)?.test ?? 0;
    this.rollAtOnce(board, scenes);
    for (const { head, then } of scenes) {
      const walker = head.is === 'walk' && walkerOf(board, head)?.piece;
      if (walker) this.write(() => this.standAlong(board, walker, head, head.way.length - 1));
      const look = head.is === 'use' && lookOfUse(head, then, true);
      const preset = look && this.presets.get(look.preset);
      const pieces = head.is === 'use' ? head.targets.flatMap((id) => castNamed(board, id)?.piece ?? []) : [];
      if (preset && pieces.length > 0) this.casts.fire(preset, pieces, null);
      if (head.is === 'sprung') this.goOff(board, head);
      const dread = head.is === 'beholds' && this.presets.get(DREAD_LOOK);
      if (dread) this.casts.fireAt(dread, { ...cellCenterOf(board.grid, head.at), z: 0 }, null);
      const show = this.showing(board, true, false, falls);
      this.write(() => [head, ...then].forEach(show));
    }
    this.dress(board);
    if (isTold) this.tell(board, scenes);
  }

  /** Shows the dice of things done with no fight on, one lot after another until others are rolled. */
  private rollAtOnce(board: AdventureBoard, scenes: readonly BattleScene[]): void {
    const lots = scenes
      .flatMap(rolledPartsOf)
      .flatMap(({ tests, sums }) => [
        () => this.rolls.test(board, tests),
        () => this.rolls.sum(board, sums, tests.length > 0),
      ]);
    const showFrom = (at: number): void => {
      this.nextDice = null;
      const watched = lots[at]?.() ?? 0;
      if (watched > 0) this.nextDice = setTimeout(() => showFrom(at + 1), watched + AT_ONCE_READ_MS);
      else if (at < lots.length) showFrom(at + 1);
    };
    if (this.nextDice !== null) clearTimeout(this.nextDice);
    showFrom(0);
  }

  /** Has somebody who is dead go down and off the table, unless that is being shown or it is a statue of ice yet. */
  fall(board: AdventureBoard, { piece, mark, fighter }: RunCast, cutDown = false): void {
    if (this.isFalling(piece) || fighter.statue) return;
    const isShown = this.tempoOf(board) !== null && this.boards.isKnown(board, mark);
    const preset = isShown && this.presets.get(lookOfDeath(cutDown));
    if (!preset) {
      this.bury(piece);
      return;
    }
    this.casts.fire(preset, [piece], null);
    const timer = setTimeout(() => {
      this.falling.delete(piece.identifier);
      this.bury(piece);
    }, preset.duration - FALL_ENDS_MS);
    this.falling.set(piece.identifier, timer);
  }

  private isFalling(piece: GameCharacter): boolean {
    return this.falling.has(piece.identifier);
  }

  private bury(piece: GameCharacter): void {
    if (this.store.get(piece.identifier) !== piece) return;
    this.write(() => piece.setLocation(GRAVEYARD_LOCATION));
  }

  private tempoOf({ run }: AdventureBoard): Tempo | null {
    return document.hidden ? null : TEMPOS[readRunOptions(run.options).pace];
  }

  private async play(board: AdventureBoard, scene: BattleScene, tempo: Tempo | null): Promise<void> {
    const { head } = scene;
    const who = castNamed(board, head.who);
    if (!who) return;
    if (head.is === 'walk' && walkerOf(board, head)) await this.walk(board, who, head, tempo);
    if (head.is === 'open') {
      const door = this.boards.doorAt(board, head.cell);
      if (door) this.write(() => this.doors.setOpenByMechanism(door, true));
    }
    const cutDown = head.is === 'attack' && head.crit && head.types[0] === 'slashing';
    const show = this.showing(board, tempo !== null, cutDown);
    if (head.is === 'sprung') show(head);
    for (const [nth, part] of rolledPartsOf(scene).entries()) {
      const isFirst = nth < 1;
      if (tempo && !isFirst) await wait(tempo.rest);
      if (tempo) await this.comesOff(board, isFirst ? scene : null, part, who, tempo);
      const beats = isFirst && head.is !== 'sprung' ? [head, ...part.beats] : part.beats;
      this.write(() => beats.forEach(show));
    }
  }

  /**
   * Shows part of a thing done up to where what came of it is known: whoever does it taking aim as the dice
   * are rolled for whether it comes off, and then its effect, with the dice of how much it does. A part that is
   * only what came of the thing done has no effect of its own.
   */
  private async comesOff(
    board: AdventureBoard,
    scene: BattleScene | null,
    part: RolledPart,
    who: RunCast,
    tempo: Tempo
  ): Promise<void> {
    const watched = this.rolls.test(board, part.tests);
    const head = scene?.head;
    const strike = scene && this.strikeOf(board, scene, who);
    if (strike) {
      const aimed = Math.max(tempo.aim, watched);
      this.aim(board, who, strike.targets, aimed + landsIn(strike.preset, tempo));
      await wait(aimed);
    } else if (watched > 0) await wait(watched);
    const preset = strike ? strike.goOff() : head?.is === 'sprung' ? this.goOff(board, head) : null;
    const lands = Math.max(
      preset ? landsIn(preset, tempo) : 0,
      this.rolls.sum(board, part.sums, part.tests.length > 0)
    );
    if (lands > 0) await wait(lands);
  }

  /** Walks a piece along a way, or flies it up and down along that, only as long as any of it is in sight of the party. */
  private async walk(
    board: AdventureBoard,
    { piece, fighter }: RunCast,
    beat: WalkBeat,
    tempo: Tempo | null
  ): Promise<void> {
    const { way } = beat;
    const last = way.length - 1;
    for (let at = 1; at <= last; at++) {
      const isShown = tempo !== null && this.boards.isSeen(board, { ...fighter, at: way[at] });
      if (!isShown && at < last) continue;
      this.write(() => this.standAlong(board, piece, beat, at));
      if (isShown) await wait(tempo.step);
    }
  }

  /**
   * Puts a piece where a way has it be after so many steps, as high up as it is told to be there, or as it floated
   * before where the way says nothing of that.
   */
  private standAlong(board: AdventureBoard, piece: GameCharacter, { way, ups }: WalkBeat, step: number): void {
    const { sizePx } = board.grid;
    const feet = ups?.[step] ?? feetAloft(piece, sizePx);
    this.boards.stand(board, piece, way[step]);
    floatAt(piece, feet, sizePx);
  }

  /** Sets off the effect of a trap over the ground it strikes, where it stands or at whoever set it off, and answers which. */
  private goOff(board: AdventureBoard, { who, name, at, cells }: Extract<Beat, { is: 'sprung' }>): EffectPreset | null {
    const look = lookOfSnare(name);
    const preset = look && this.presets.get(look.preset);
    const piece = castNamed(board, who)?.piece;
    if (!look || !preset || !piece) return null;
    if (look.on === 'there') {
      this.casts.fireAt(preset, { ...cellCenterOf(board.grid, at), z: 0 }, null);
      return preset;
    }
    if (look.on === 'who' || cells.length < 1) {
      this.casts.fire(preset, [piece], null);
      return preset;
    }
    const middles = cells.map((cell) => cellCenterOf(board.grid, cell));
    const middle = (of: (at: { x: number; y: number }) => number): number =>
      middles.reduce((sum, at) => sum + of(at), 0) / middles.length;
    this.casts.fireAt(preset, { x: middle(({ x }) => x), y: middle(({ y }) => y), z: 0 }, null);
    return preset;
  }

  /**
   * The effect a blow or a spell goes off with, at whom, and what sets it off, being the one it is cast from the space of
   * where that is another; none for one that has none.
   */
  private strikeOf(board: AdventureBoard, { head, then }: BattleScene, striker: RunCast): Strike | null {
    if (head.is !== 'attack' && head.is !== 'use') return null;
    const who = (head.is === 'use' && head.through && seenOn(board, head.through)) || striker;
    const aimed = head.is === 'attack' ? [head.target] : head.targets;
    const targets = aimed.flatMap((id) => seenOn(board, id) ?? []);
    const isFriend = friendsOf(board, striker.fighter);
    const helps = aimed.length > 0 && aimed.every(isFriend);
    const look =
      head.is === 'attack' ? { preset: lookOfAttack(head), on: 'targets' as const } : lookOfUse(head, then, helps);
    const preset = look && this.presets.get(look.preset);
    if (!look || !preset) return null;
    const wall = targets.length < 1 ? aimed.flatMap((id) => cellOfThing(board, id) ?? [])[0] : undefined;
    const cell = look.on === 'aim' && head.is === 'use' ? head.aim : look.on === 'self' ? undefined : wall;
    const cells = (head.is === 'use' && look.on === 'aim' && head.points) || [cell];
    const goOff = (): EffectPreset | null => {
      if (cell !== undefined) {
        for (const at of cells) {
          const { x, y } = cellCenterOf(board.grid, at ?? cell);
          this.casts.fireAt(preset, { x, y, z: 0 }, who.piece);
        }
        return preset;
      }
      const all = look.on === 'self' || targets.length < 1 ? [who] : targets;
      const struck = all.filter(({ mark }) => this.boards.isKnown(board, mark));
      if (struck.length < 1) return null;
      this.casts.fire(
        preset,
        struck.map(({ piece }) => piece),
        struck.includes(who) ? null : who.piece
      );
      return preset;
    };
    return { targets, preset, goOff };
  }

  /** Shows who somebody in sight takes aim at, of those in sight; one who strikes out of the dark gives nothing away. */
  private aim(board: AdventureBoard, who: RunCast, targets: readonly RunCast[], ms: number): void {
    const at = targets.filter((one) => one !== who && this.boards.isKnown(board, one.mark));
    if (at.length < 1 || !this.boards.isKnown(board, who.mark)) return;
    callAimTaken({ by: who.piece.identifier, at: at.map(({ piece }) => piece.identifier), ms });
  }

  /**
   * What is written of each thing that came of another, with effects of its own where they are to be seen. What
   * is said over one who rolled for it waits for as long as the dice fall.
   */
  private showing(board: AdventureBoard, isShown: boolean, cutDown: boolean, falls = 0): Showing {
    const words = board.words.said();
    return (beat) => {
      const over = isShown ? wordOver(beat, words) : null;
      const under = over && castNamed(board, over.who);
      if (under && this.boards.isKnown(board, under.mark)) {
        const call = (): void =>
          callPieceWord({ identifier: under.piece.identifier, word: over.word, tone: over.tone });
        if (falls > 0 && 'roll' in beat && beat.roll) this.sayIn(falls, call);
        else call();
      }
      this.called.come(board, beat);
      const cast = castNamed(board, beat.who);
      if (!cast || beat.is === 'vanish') return;
      const { piece, fighter } = cast;
      if (beat.is === 'hurt' || beat.is === 'heal' || beat.is === 'knockedOut') {
        const hp = rulesFieldOf(piece, 'hp');
        if (hp && Number(hp.currentValue) !== beat.hp) hp.currentValue = beat.hp;
      }
      if (LAYS_DOWN.has(beat.is)) layDown(piece, fighter);
      if (beat.is === 'rise') floatAt(piece, beat.up, board.grid.sizePx);
      if (beat.is === 'mounts') this.mount(board, cast, beat);
      if (beat.is === 'dismounts') this.dismount(board, cast, beat);
      if (beat.is === 'freezes' || beat.is === 'thaws') iceOver(piece, beat.is === 'freezes');
      const isOver = beat.is === 'dead' || (beat.is === 'thaws' && fighter.dead);
      if (isOver && (cast.band || cast.ally)) this.fall(board, cast, cutDown);
      if (beat.is === 'condition' && beat.on && isShown && this.boards.isKnown(board, beat.who)) {
        const look = lookOfCondition(beat.condition);
        const preset = look && this.presets.get(look);
        if (preset) this.casts.fire(preset, [piece], null);
      }
    };
  }

  /** Puts the piece of one on the back of whom it has got on. */
  private mount(board: AdventureBoard, rider: RunCast, { on, leads }: Extract<Beat, { is: 'mounts' }>): void {
    const mount = castNamed(board, on)?.piece;
    if (!mount) return;
    putOnMount(rider.piece, mount, leads === true);
    standOnMount(rider, mount, board.grid.sizePx);
  }

  /** Stands the piece of one who has come off its mount where it has come down. */
  private dismount(board: AdventureBoard, rider: RunCast, { way }: Extract<Beat, { is: 'dismounts' }>): void {
    takeOffMount(board.cast, rider);
    this.boards.stand(board, rider.piece, way[way.length - 1]);
  }

  private sayIn(ms: number, call: () => void): void {
    const timer = setTimeout(() => {
      this.unsaid.delete(timer);
      call();
    }, ms);
    this.unsaid.add(timer);
  }

  /**
   * Whether a thing done is to be shown and told of: the party see somebody it is done by or comes to,
   * or see them somewhere on their way. What foes do among themselves out of sight is written and no
   * more, or the room would learn who is where, and wait for nothing. A stone that rolls is heard by everybody.
   */
  private isOpen(board: AdventureBoard, { head, then }: BattleScene): boolean {
    if (head.is === 'rolls') return true;
    if (head.is === 'walk') {
      const walker = castNamed(board, head.who)?.fighter;
      if (walker && homeOf(walker) === 'foes') this.boards.shade(board, head.way);
      return walker !== undefined && head.way.some((at) => this.boards.isSeen(board, { ...walker, at }));
    }
    const targets = head.is === 'attack' ? [head.target] : head.is === 'use' ? head.targets : [];
    return [head.who, ...targets, ...then.map(({ who }) => who)].some((id) => this.boards.isKnown(board, id));
  }

  /** Writes how everybody of a board stands now on their sheets, and has them float as high as they are up in the air. */
  dress(board: AdventureBoard): void {
    this.write(() => {
      for (const { piece, fighter } of board.cast) {
        if (!this.store.get(piece.identifier)) continue;
        dressFighter(piece, fighter, friendsOf(board, fighter), board.words);
        floatAt(piece, fighter.riding ? 0 : (fighter.up ?? 0), board.grid.sizePx);
      }
      settleSeats(board.cast, board.battle);
    });
  }

  private tell(board: AdventureBoard, scenes: readonly BattleScene[]): void {
    const names = {
      nameOf: (id: string) => this.boards.saidName(board, id) || this.called.saidName(id),
      isHero: (id: string) => castNamed(board, id)?.band === null,
      words: board.words.said(),
    };
    const lines = scenes.map((scene) => taleOf(scene, names)).filter((line) => line !== '');
    if (lines.length > 0) this.chat.sendSystemNotice('adventure', encodeI18nList(lines, '\n'));
  }

  private write(work: () => void): void {
    GameObject.unwatched(() => GameObject.batch(work));
  }
}

/** What is told of somebody going along a way. */
type WalkBeat = Extract<Beat, { is: 'walk' }>;

function castNamed({ cast }: AdventureBoard, id: string): RunCast | undefined {
  return cast.find(({ mark }) => mark === id);
}

/** Whoever a walk is to be shown of: nobody where the piece of one borne along goes with that of its mount by itself. */
function walkerOf(board: AdventureBoard, { who, how }: WalkBeat): RunCast | undefined {
  const walker = castNamed(board, who);
  return walker && how === 'along' && mountPieceOf(board.cast, walker) ? undefined : walker;
}

/**
 * Whom something done to one or to a thing is seen to land on: that one, whom the thing holds, or whose it is; nobody
 * for a section of a wall or something of the place, which stands on its own, nor for the prison of one shut away, nor
 * for the double of one who is somewhere else.
 */
function seenOn(board: AdventureBoard, id: string): RunCast | undefined {
  const thing = thingOfId(id);
  if (!thing) return castNamed(board, id);
  if (thing.is === 'prison' || thing.is === 'double' || thing.is === 'fixture' || thing.is === 'toy') return undefined;
  return castNamed(board, thing.is === 'tie' ? thing.who : thing.of);
}

/**
 * The cell a blow at what is on nobody is seen to land on: that in the middle of a section of a wall, broken by it or
 * not, where the double of somebody stands, and where something of the place does or, for a door, did.
 */
function cellOfThing({ battle }: AdventureBoard, id: string): number | undefined {
  const doubled = doubledOf(id);
  if (doubled !== undefined) return doubleOf(battle, doubled)?.centre;
  const thing = thingOfId(id);
  if (thing?.is === 'toy') return thing.at;
  if (thing?.is === 'fixture') {
    const isByCell = thing.sort === 'door' || thing.sort === 'lock';
    return thingIn(battle, id)?.spots[0]?.at ?? (isByCell ? Number(thing.key) : undefined);
  }
  const cells = sectionNamed(battle, id)?.section.cells ?? [];
  return cells[Math.floor(cells.length / 2)];
}

function friendsOf({ cast }: AdventureBoard, { side }: Fighter): (id: string) => boolean {
  return (id) => cast.some(({ mark, fighter }) => mark === id && fighter.side === side);
}

/** How long it takes an effect to land, as far as that is waited for, in ms. */
function landsIn(preset: EffectPreset, tempo: Tempo): number {
  return Math.min(tempo.lands, effectBlowsOf(preset)[0]?.atMs ?? preset.duration / 3);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
