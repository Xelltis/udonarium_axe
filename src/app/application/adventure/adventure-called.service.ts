import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { makeCalled, registerPicture } from '@axe/application/adventure/adventure-cast';
import { AdventureObjectsService } from '@axe/application/adventure/adventure-objects.service';
import { AdventureSoulsService } from '@axe/application/adventure/adventure-souls.service';
import { foeLookOf, lookOf } from '@axe/application/adventure/creature-look';
import { wear, wornOf } from '@axe/application/adventure/piece-looks';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { BUNDLED_PIECE_MODELS } from '@axe/core/storage/bundled-models';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { withLoosened } from '@axe/domain/adventure/loose-band';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import {
  readFightersKept,
  readMarks,
  readRunBands,
  readRunFight,
  readRunOptions,
  readShaped,
} from '@axe/domain/adventure/run-records';
import { foesOf, heroesOf } from '@axe/domain/adventure/run-sides';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import type { Beat } from '@axe/domain/rules5e/battle';
import { isTakenForAnother } from '@axe/domain/rules5e/mere-images';
import { shapeNamed, trulyOf } from '@axe/domain/rules5e/own-shapes';
import { CELLS_OF_SIZE, TRUE_SHAPE } from '@axe/domain/rules5e/rules-data';
import { bestiaryOf } from '@axe/domain/rules5e/summon-blocks';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { VisionType } from '@axe/domain/tabletop/vision-types';

type SummonBeat = Extract<Beat, { is: 'summon' }>;

/** Whom one that only looks like somebody else is drawn as, by the id of that creature. */
const FOLK = 'commoner';

/**
 * Has what spells call up and turn somebody into be so on the table: one called up comes to stand as a piece
 * of its caster's side, played as its caster is, and goes with all that was kept of it; one that turns on its
 * caster changes sides; one in another shape is drawn as that, and as itself again afterwards, as is one that only
 * looks like somebody else; and one that grows takes up as many cells as it has grown to. The rules have changed the
 * fighters already, and tell of it in what they answer (see `Beat`).
 *
 * Whoever asks writes to the room, so that it is asked inside one writing with the rest of what is shown.
 */
@Injectable({ providedIn: 'root' })
export class AdventureCalledService {
  private readonly images = inject(ImageStorage);
  private readonly objects = inject(AdventureObjectsService);
  private readonly souls = inject(AdventureSoulsService);
  private readonly store = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);

  /** What those who have gone were called, by their marks, for what is told of their going afterwards. */
  private readonly gone = new Map<string, string>();

  /** Does what one thing that happened asks for on the table, which is nothing for most. */
  come(board: AdventureBoard, beat: Beat): void {
    if (beat.is === 'summon') this.call(board, beat);
    else if (beat.is === 'splits') this.split(beat);
    else if (beat.is === 'vanish') this.go(board.run, beat.who, beat.leaves);
    else if (beat.is === 'turnOn') this.turn(board.run, beat.who);
    else if (beat.is === 'gated') this.settle(board.run, beat);
    else if (beat.is === 'shape') this.reshape(board, beat);
    else if (beat.is === 'changes') this.change(board, beat);
    else if (beat.is === 'grow') this.resize(beat.who, beat.span);
    else if (beat.is === 'soul') this.souls.come(board, beat);
    else if (beat.is === 'laidToRest') this.layToRest(board.run, beat.who);
    else if (beat.is === 'boon') this.mask(board, beat.who);
    else if (beat.is === 'seenThrough') this.mask(board, beat.whom);
  }

  /** The name one who is not of the board as it was read goes by: one that has just come, or just gone. */
  saidName(mark: string): string {
    const piece = this.named().get(mark);
    return piece ? saidNameOf(piece) : (this.gone.get(mark) ?? '');
  }

  /**
   * Gives everybody of an adventure in another shape, or out of their body, the looks of their own back, as it ends, and
   * has the things that life was put into stand again.
   */
  unshapeAll(run: DungeonRun): void {
    const named = this.named();
    this.objects.layAllDown(run, named);
    this.souls.bringHome(run);
    for (const [mark, from] of Object.entries(readShaped(run.shaped))) {
      const piece = named.get(mark);
      if (piece) wear(piece, from);
      if (piece && from.masked) piece.hideName = from.masked.hidden;
    }
    run.shaped = '';
  }

  /** Those a spell called up to go with the party who stand on the table. */
  alliesOf(run: DungeonRun): GameCharacter[] {
    const named = this.named();
    return readMarks(run.allies).flatMap((mark) => {
      const piece = named.get(mark);
      return piece?.location.name === 'table' ? [piece] : [];
    });
  }

  private call(board: AdventureBoard, beat: SummonBeat): void {
    const { run, cast, grid, shelf, words } = board;
    const caster = cast.find(({ mark }) => mark === beat.who);
    const creature = bestiaryOf(shelf.monsters, shelf.edition).of(beat.called);
    const everybody = this.store.getObjects<GameCharacter>(GameCharacter);
    if ((!caster && !beat.wild) || !creature || everybody.some(({ sceneKey }) => sceneKey === beat.as)) return;

    const sides = [heroesOf(run), foesOf(run)];
    const alike = everybody.filter((one) => {
      const key = sides.includes(one.partyIdentifier) ? readRulesKey(one.rulesKey) : null;
      return key !== null && 'monster' in key && key.monster === creature.id;
    }).length;
    const original = beat.called.copy && cast.find(({ mark }) => mark === beat.called.of)?.piece;
    const called = original ? this.t('feature.dungeonRun.copyName', { name: original.name }) : words.creature(creature);
    const isFoe = beat.wild === true || caster?.band !== null;
    const piece = makeCalled(
      { ...creature, ...beat.less },
      {
        name: alike > 0 ? `${called} ${alike + 1}` : called,
        at: beat.at,
        columns: grid.cols,
        cellPx: grid.sizePx,
        party: isFoe ? foesOf(run) : heroesOf(run),
        isFoe,
      },
      { shelf, words, t: this.t, images: this.images, foeLook: readRunOptions(run.options).foeLook }
    );
    const looks = original && wornOf(original);
    if (looks) wear(piece, looks);
    piece.sceneKey = beat.as;
    const was = beat.thing === undefined ? undefined : this.objects.rouse(board, beat.as, beat.thing);
    if (was) piece.modelIdentifier = was.modelIdentifier;
    if (beat.drawn) piece.autoPlay = isFoe ? this.foesPlay(run) : '1';
    else if (caster && !beat.wild) piece.autoPlay = caster.piece.autoPlay;
    if (caster && !isFoe && !beat.drawn) piece.owner = caster.piece.owner;
    const order = rulesFieldOf(piece, 'order');
    if (order && readRunFight(run.fight)) order.value = beat.initiative;
    const hp = beat.left === undefined ? null : rulesFieldOf(piece, 'hp');
    if (hp) hp.currentValue = beat.left!;

    if (beat.wild) this.loosen(run, beat.as);
    else if (caster?.band) this.writeBands(run, caster.band.id, (pieces) => [...pieces, beat.as], beat.less && beat.as);
    else run.allies = JSON.stringify([...readMarks(run.allies), beat.as]);
    if (beat.rises) this.unearth(board, beat.rises);
  }

  /**
   * Has something have risen out of what lay on the floor: a heap of bones is there no more, and of somebody dead it is
   * kept that the body or the spirit has.
   */
  private unearth({ run, table }: AdventureBoard, { from, as }: NonNullable<SummonBeat['rises']>): void {
    const heap = table.terrains.find(({ identifier }) => identifier === from);
    if (heap) return heap.destroy();
    const kept = readFightersKept(run.fighters);
    if (!kept[from]) return;
    kept[from] = { ...kept[from], risen: as };
    run.fighters = JSON.stringify(kept);
  }

  /** Keeps that one who lies dead comes back to life by itself no more. */
  private layToRest(run: DungeonRun, mark: string): void {
    const kept = readFightersKept(run.fighters);
    if (!kept[mark]?.waking) return;
    const { waking: _, ...left } = kept[mark];
    kept[mark] = left;
    run.fighters = JSON.stringify(kept);
  }

  /** Has the piece of one that has split in two be the one of them that stands where it did (see `splitApart`). */
  private split({ who, hp, size }: Extract<Beat, { is: 'splits' }>): void {
    const piece = this.named().get(who);
    const field = piece && rulesFieldOf(piece, 'hp');
    if (!piece || !field) return;
    [field.value, field.currentValue] = [hp, hp];
    piece.size = CELLS_OF_SIZE[size];
  }

  /**
   * Takes one that was called up off the table, with all that was kept of it; what it was before that, where life had been
   * put into a thing, stands there again (see `AdventureObjectsService`).
   */
  private go(run: DungeonRun, mark: string, left?: Extract<Beat, { is: 'vanish' }>['leaves']): void {
    const piece = this.named().get(mark);
    this.objects.layDown(run, mark, piece, left);
    if (piece) this.gone.set(mark, saidNameOf(piece));
    piece?.destroy();
    this.leaveSides(run, mark);
    const fight = readRunFight(run.fight);
    if (fight?.order.includes(mark)) {
      run.fight = JSON.stringify({ ...fight, order: fight.order.filter((one) => one !== mark) });
    }
    const kept = readFightersKept(run.fighters);
    if (mark in kept) {
      delete kept[mark];
      run.fighters = JSON.stringify(kept);
    }
    const shaped = readShaped(run.shaped);
    if (mark in shaped) {
      delete shaped[mark];
      run.shaped = JSON.stringify(shaped);
    }
  }

  /**
   * Has one that was called up change sides: one of the party's joins the foes of the fight going on, and one
   * of the foes' goes with the party. With no fight to join, one that leaves the party is one of a band of its own, for
   * the party to be noticed by (see `withLoosened`).
   */
  private turn(run: DungeonRun, mark: string): void {
    const piece = this.named().get(mark);
    const wasAlly = readMarks(run.allies).includes(mark);
    if (!piece) return this.go(run, mark);
    this.leaveSides(run, mark);
    if (wasAlly) {
      this.loosen(run, mark);
      piece.partyIdentifier = foesOf(run);
      piece.isNpc = true;
      piece.owner = '';
      piece.autoPlay = '';
      piece.visionType = VisionType.BLIND;
    } else {
      run.allies = JSON.stringify([...readMarks(run.allies), mark]);
      piece.partyIdentifier = heroesOf(run);
      piece.autoPlay = '1';
    }
  }

  /**
   * Has one drawn through a gate do what it settled on: it goes off the table, or changes sides, as a foe played as the
   * rest of them are.
   */
  private settle(run: DungeonRun, { who, does, turns }: Extract<Beat, { is: 'gated' }>): void {
    if (does === 'leaves') return this.go(run, who);
    if (!turns) return;
    this.turn(run, who);
    const piece = this.named().get(who);
    if (piece && piece.partyIdentifier === foesOf(run)) piece.autoPlay = this.foesPlay(run);
  }

  /** How the turns of one more foe go: by a hand, where any of the foes there are is played by one. */
  private foesPlay(run: DungeonRun): string {
    const named = this.named();
    const marks = readRunBands(run.bands).flatMap(({ pieces }) => pieces);
    return marks.some((mark) => named.get(mark)?.autoPlay === '0') ? '0' : '';
  }

  /** Has one that is under nobody be of the foes: of a band there is a fight with, or of one of its own (see `withLoosened`). */
  private loosen(run: DungeonRun, mark: string): void {
    const band = readRunFight(run.fight)?.bands[0];
    if (band === undefined) run.bands = JSON.stringify(withLoosened(readRunBands(run.bands), mark));
    else this.writeBands(run, band, (pieces) => [...pieces, mark]);
  }

  private reshape({ run, cast, shelf }: AdventureBoard, { who, into }: Extract<Beat, { is: 'shape' }>): void {
    const piece = this.named().get(who);
    if (!piece) return;
    const shaped = readShaped(run.shaped);
    if (into === null) {
      const housed = this.souls.looksOf(run, who);
      if (!housed && !(who in shaped)) return;
      wear(piece, housed ?? shaped[who]);
      if (!housed) delete shaped[who];
    } else {
      const creature = bestiaryOf(shelf.monsters, shelf.edition).of({ id: into });
      const worn = wornOf(piece);
      if (!creature || !worn) return;
      const isFoe = cast.some(({ mark, band }) => mark === who && band !== null);
      const look = isFoe ? foeLookOf(creature, readRunOptions(run.options).foeLook) : lookOf(creature);
      shaped[who] ??= worn;
      wear(piece, {
        picture: registerPicture(look.url, this.images),
        model: look.model ? BUNDLED_PIECE_MODELS[look.model] : '',
        size: CELLS_OF_SIZE[creature.size],
      });
    }
    run.shaped = Object.keys(shaped).length > 0 ? JSON.stringify(shaped) : '';
  }

  /**
   * Has one in another shape of its own drawn as that, as many cells across as it is there: as itself in one that is
   * drawn as nothing else, and for one turned into what has that shape, as that.
   */
  private change({ run, cast, battle }: AdventureBoard, { who, into, span }: Extract<Beat, { is: 'changes' }>): void {
    const piece = this.named().get(who);
    const fighter = battle.fighters.find(({ id }) => id === who);
    const worn = piece && wornOf(piece);
    if (!worn || !fighter) return;
    const own = trulyOf(fighter);
    const looks = into === TRUE_SHAPE ? own.shifts?.looks : shapeNamed(own, into)?.looks;
    const id = looks ?? (fighter.form ? own.id : undefined);
    const shaped = readShaped(run.shaped);
    if (id === undefined) {
      const housed = this.souls.looksOf(run, who);
      wear(piece, { ...(housed ?? shaped[who] ?? worn), size: span });
      if (!housed) delete shaped[who];
    } else {
      const isFoe = cast.some(({ mark, band }) => mark === who && band !== null);
      const drawn = { id, type: own.type };
      const look = isFoe ? foeLookOf(drawn, readRunOptions(run.options).foeLook) : lookOf(drawn);
      shaped[who] ??= worn;
      wear(piece, {
        picture: registerPicture(look.url, this.images),
        model: look.model ? BUNDLED_PIECE_MODELS[look.model] : '',
        size: span,
      });
    }
    run.shaped = Object.keys(shaped).length > 0 ? JSON.stringify(shaped) : '';
  }

  /**
   * Has a foe that is taken for another drawn as one of the folk who might be met anywhere, and as itself again once
   * that is over or anybody of the party has seen through it. Its name is hidden for as long, where the party had not
   * set eyes on it before.
   */
  private mask(board: AdventureBoard, who: string): void {
    const { run, battle, cast } = board;
    const one = cast.find(({ mark, band }) => mark === who && band !== null);
    const worn = one && wornOf(one.piece);
    if (!one || !worn) return;
    const shaped = readShaped(run.shaped);
    const isMasked = isTakenForAnother(battle, one.fighter);
    if (isMasked === who in shaped) return;
    if (isMasked) {
      const { url } = foeLookOf({ id: FOLK, type: 'humanoid' }, readRunOptions(run.options).foeLook);
      shaped[who] = { ...worn, masked: { hidden: one.piece.hideName } };
      wear(one.piece, { picture: registerPicture(url, this.images), model: '', size: worn.size });
      if (!board.seen.has(who)) one.piece.hideName = true;
    } else if (shaped[who].masked) {
      wear(one.piece, { ...shaped[who], size: worn.size });
      one.piece.hideName = shaped[who].masked.hidden;
      delete shaped[who];
    }
    run.shaped = Object.keys(shaped).length > 0 ? JSON.stringify(shaped) : '';
  }

  /** Has the piece of one grown larger, or as large as it was again, take up as many cells as that. */
  private resize(mark: string, span: number): void {
    const piece = this.named().get(mark);
    if (piece) piece.size = span;
  }

  private leaveSides(run: DungeonRun, mark: string): void {
    const allies = readMarks(run.allies);
    if (allies.includes(mark)) run.allies = JSON.stringify(allies.filter((one) => one !== mark));
    for (const { id, pieces } of readRunBands(run.bands)) {
      if (pieces.includes(mark)) this.writeBands(run, id, (those) => those.filter((one) => one !== mark));
    }
  }

  /** Changes who is of a band, where one that has split off another of it may be come with that (see `RunBand.halves`). */
  private writeBands(
    run: DungeonRun,
    id: string,
    change: (pieces: readonly string[]) => string[],
    half?: string
  ): void {
    const bands = readRunBands(run.bands).map((band) => {
      if (band.id !== id) return band;
      const halves = half === undefined ? band.halves : [...(band.halves ?? []), half];
      return { ...band, pieces: change(band.pieces), ...(halves && { halves }) };
    });
    run.bands = JSON.stringify(bands);
  }

  private named(): Map<string, GameCharacter> {
    return piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
  }
}
