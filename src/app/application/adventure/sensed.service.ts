import { computed, effect, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { RulesLibraryService, type RulesShelf } from '@axe/application/adventure/rules-library.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { castOf, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunBands } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { type Battle, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { compassOf, type CompassWay, headingTo } from '@axe/domain/rules5e/compelled';
import { canSee, findsOut } from '@axe/domain/rules5e/conditions';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { type Finding, findingsOf, isFinding, isVenomous } from '@axe/domain/rules5e/finding';
import type { Spot } from '@axe/domain/rules5e/floor-facts';
import { isSoulInJar } from '@axe/domain/rules5e/magic-jar';
import { asRulesEdition } from '@axe/domain/rules5e/rules-data';
import { feelsStir, isKnownTo, knowsKindOf, perceivesWithin, sensesUnseen } from '@axe/domain/rules5e/sensing';
import { SICKNESS_NAMES } from '@axe/domain/rules5e/sick-with';
import { cellCenterOf, type CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';

/** One this seat is not shown, that somebody it plays knows to be there. */
export interface SensedPiece {
  readonly piece: GameCharacter;
  /** What sort of creature it is, where that is told; never which one. */
  readonly type?: CreatureType;
}

/**
 * Something a spell on one of the characters this seat plays finds, and where on the table that is, where it is told.
 */
export interface FoundHere {
  readonly key: string;
  readonly finding: Finding;
  /** What it is called, where that is told: the kind of a poison, or what the way to is known. */
  readonly what?: string;
  /** Which way whoever is looked for was seen to move last, while it is in reach. */
  readonly moving?: CompassWay;
  /** The middle of what was found, in pixels of the table. */
  readonly x?: number;
  readonly y?: number;
}

/** Whether one feels another about it without seeing it, or knows where it is by a sense for its kind. */
function makesOut(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  if (isKnownTo(battle, fighter, other)) return true;
  if (feelsStir(battle, fighter, other) && findsOut(battle, fighter, other)) return true;
  const isNear = feetBetween(battle.ground.grid, fighter, other) <= perceivesWithin(fighter);
  return isNear && canSee(battle, fighter, other) && findsOut(battle, fighter, other);
}

/** What a thing found goes by, the same for whoever of the party finds it. */
function keyOf(finding: Finding): string {
  if ('of' in finding) return `way/${typeof finding.of === 'string' ? finding.of : Object.values(finding.of).join()}`;
  return [finding.sort, ...(finding.cells ?? ['about'])].join('/');
}

/** What something found is called: what the way to is known, or the kind of creature, trap or lock a poison is of. */
function calledIn({ words, cast }: AdventureBoard, finding: Finding): Pick<FoundHere, 'what'> {
  if ('of' in finding) {
    const { of } = finding;
    const id = typeof of !== 'object' ? undefined : 'one' in of ? of.one : 'arm' in of ? of.of : undefined;
    const one = id === undefined ? undefined : cast.find(({ mark }) => mark === id);
    if (typeof of === 'object' && 'one' in of && one) return { what: saidNameOf(one.piece) };
    return { what: words.sought(of, one && saidNameOf(one.piece)) };
  }
  if (finding.sort !== 'poison' || !finding.cells) return {};
  return { what: poisonIn(words, finding.spot) };
}

/**
 * What kind of poison, of venomous creature or of disease something found is: each sickness somebody has or carries by
 * name, with the kind of creature it is where that is venomous itself.
 */
function poisonIn(words: AdventureBoard['words'], { fighter, snare, thing }: Spot): string {
  if (thing?.foul) return words.doing(SICKNESS_NAMES['sight-rot']);
  if (snare?.kind === 'filth') return words.doing(SICKNESS_NAMES['sewer-plague']);
  if (!fighter) return words.snare(snare?.kind ?? 'needle');
  const ills = [
    ...fighter.effects.flatMap(({ ails, name }) => (ails === 'disease' ? [words.doing(name)] : [])),
    ...(fighter.carries ? [words.doing(SICKNESS_NAMES[fighter.carries])] : []),
  ];
  const kinds = isVenomous(fighter.creature) ? [words.creature(fighter.creature)] : [];
  return words.listed([...new Set([...kinds, ...ills])]);
}

/**
 * Something found with which way it moved, from where it was found before to where it is now, as one who finds a
 * creature knows its movement; the way it moved last while it stays where it is.
 */
function movedSince({ battle }: AdventureBoard, now: FoundHere, before: FoundHere | undefined): FoundHere {
  const [to, from] = [now, before].map((one) => (one && 'of' in one.finding ? one.finding.spot?.fighter : undefined));
  if (!to || !from) return now;
  const heading = to.at === from.at ? undefined : headingTo(battle, from, to.at);
  const moving = heading === undefined ? before?.moving : compassOf(heading);
  return moving ? { ...now, moving } : now;
}

/** The middle of the cells of something found, in pixels of the table. */
function middleOf(grid: CellGrid, finding: Finding): { x: number; y: number } | undefined {
  if ('of' in finding || !finding.cells?.length) return undefined;
  const spots = finding.cells.map((cell) => cellCenterOf(grid, cell));
  const mid = (values: readonly number[]): number => (Math.min(...values) + Math.max(...values)) / 2;
  return { x: mid(spots.map(({ x }) => x)), y: mid(spots.map(({ y }) => y)) };
}

/**
 * What the characters this seat plays sense past what it is shown: a paladin the undead behind a wall, one with its
 * hands to the stone whoever walks on it, and what a spell to detect something finds. The board is read for it only
 * where one of them has such a sense and somebody on the floor is out of this seat's sight.
 */
@Injectable({ providedIn: 'root' })
export class SensedService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly library = inject(RulesLibraryService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly store = inject(ObjectStore);
  private readonly vision = inject(VisionService);

  /** The rules the adventure goes by, once they are read. */
  private readonly shelf = signal<RulesShelf | null>(null);

  readonly sensed = computed<readonly SensedPiece[]>(() => {
    const pieces = this.pieces();
    const unseen = pieces?.foes.filter((one) => !this.isShown(one)) ?? [];
    const read = unseen.length > 0 ? this.readFor(sensesUnseen) : null;
    if (!read) return [];
    const { board, own } = read;
    return board.cast.flatMap(({ piece, fighter: other }) => {
      const by = unseen.includes(piece) ? own.filter(({ fighter }) => makesOut(board.battle, fighter, other)) : [];
      if (by.length < 1) return [];
      const isTold = by.some(({ fighter }) => knowsKindOf(board.battle, fighter, other));
      return [isTold ? { piece, type: other.creature.type } : { piece }];
    });
  });

  /** What the spells on the characters this seat plays find about them (see `findingsOf`), each thing once. */
  private readonly findings = computed<{ readonly board: AdventureBoard; readonly found: readonly FoundHere[] } | null>(
    () => {
      const read = this.readFor(isFinding);
      if (!read) return null;
      const { board, own } = read;
      const found = new Map<string, FoundHere>();
      for (const { fighter } of own) {
        for (const finding of findingsOf(board.battle, fighter)) {
          const one = { key: keyOf(finding), finding, ...calledIn(board, finding), ...middleOf(board.grid, finding) };
          if (!found.has(one.key)) found.set(one.key, one);
        }
      }
      return { board, found: [...found.values()] };
    }
  );

  /** All that is found about them now, a creature looked for with which way it moves. */
  readonly found = linkedSignal<ReturnType<typeof this.findings>, readonly FoundHere[]>({
    source: this.findings,
    computation: (read, before) =>
      read?.found.map((one) =>
        movedSince(
          read.board,
          one,
          before?.value.find(({ key }) => key === one.key)
        )
      ) ?? [],
  });

  /** The pieces with a mark on the table of the adventure, the foes and those of the party this seat plays apart. */
  private readonly pieces = computed(() => {
    const run = this.adventure.run();
    if (!run) return null;
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const pieces = this.store.getObjects<GameCharacter>(GameCharacter).filter(({ sceneKey }) => sceneKey);
    const marks = new Set(readRunBands(run.bands).flatMap((band) => band.pieces));
    return {
      foes: pieces.filter((one) => marks.has(one.sceneKey)),
      played: pieces.filter((one) => !marks.has(one.sceneKey) && this.adventure.mayPlay(one)),
    };
  });

  constructor() {
    effect(() => {
      const run = this.adventure.run();
      if (!run || this.shelf()?.edition === asRulesEdition(run.edition)) return;
      void this.readShelf(run);
    });
  }

  /**
   * The board, with those on it this seat plays who are up, where one of those has what is asked for; nothing else
   * reads the board, which takes its time.
   */
  private readFor(
    has: (fighter: Fighter) => boolean
  ): { readonly board: AdventureBoard; readonly own: readonly RunCast[] } | null {
    const run = this.adventure.run();
    const [table, shelf, pieces] = [run?.table, this.shelf(), this.pieces()];
    if (!run || !table || !pieces || shelf?.edition !== asRulesEdition(run.edition)) return null;
    const { played } = pieces;
    for (const { identifier } of played) this.objectChange.versionOf(identifier)();
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    if (!castOf(run, played, grid, shelf).some(({ fighter }) => has(fighter))) return null;
    const board = this.boards.read(run);
    if (!board) return null;
    const perceives = (one: Fighter): boolean => isUp(one) || isSoulInJar(one);
    return { board, own: board.cast.filter(({ piece, fighter }) => played.includes(piece) && perceives(fighter)) };
  }

  private async readShelf(run: DungeonRun): Promise<void> {
    if (await this.boards.ready(run)) this.shelf.set(await this.library.shelf(asRulesEdition(run.edition)));
  }

  private isShown(piece: GameCharacter): boolean {
    this.objectChange.versionOf(piece.identifier)();
    return piece.location.name !== 'table' || this.vision.isTokenVisible(piece);
  }
}
