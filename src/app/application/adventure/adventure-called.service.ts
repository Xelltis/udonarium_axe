import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { makeCalled, registerPicture } from '@axe/application/adventure/adventure-cast';
import { foeLookOf, lookOf } from '@axe/application/adventure/creature-look';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { BUNDLED_PIECE_MODELS } from '@axe/core/storage/bundled-models';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import {
  readFightersKept,
  readMarks,
  readRunBands,
  readRunFight,
  readRunOptions,
  readShaped,
  type ShapedFrom,
} from '@axe/domain/adventure/run-records';
import { foesOf, heroesOf } from '@axe/domain/adventure/run-sides';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import type { Beat } from '@axe/domain/rules5e/battle';
import { CELLS_OF_SIZE } from '@axe/domain/rules5e/rules-data';
import { bestiaryOf } from '@axe/domain/rules5e/summon-blocks';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { VisionType } from '@axe/domain/tabletop/vision-types';

/**
 * Has what spells call up and turn somebody into be so on the table: one called up comes to stand as a piece
 * of its caster's side, played as its caster is, and goes with all that was kept of it; one that turns on its
 * caster changes sides; and one in another shape is drawn as that, and as itself again afterwards. The rules
 * have changed the fighters already, and tell of it in what they answer (see `Beat`).
 *
 * Whoever asks writes to the room, so that it is asked inside one writing with the rest of what is shown.
 */
@Injectable({ providedIn: 'root' })
export class AdventureCalledService {
  private readonly images = inject(ImageStorage);
  private readonly store = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);

  /** What those who have gone were called, by their marks, for what is told of their going afterwards. */
  private readonly gone = new Map<string, string>();

  /** Does what one thing that happened asks for on the table, which is nothing for most. */
  come(board: AdventureBoard, beat: Beat): void {
    if (beat.is === 'summon') this.call(board, beat);
    else if (beat.is === 'vanish') this.go(board.run, beat.who);
    else if (beat.is === 'turnOn') this.turn(board.run, beat.who);
    else if (beat.is === 'shape') this.reshape(board, beat);
  }

  /** The name one who is not of the board as it was read goes by: one that has just come, or just gone. */
  saidName(mark: string): string {
    const piece = this.named().get(mark);
    return piece ? saidNameOf(piece) : (this.gone.get(mark) ?? '');
  }

  /** Gives everybody of an adventure in another shape the looks of their own back, as it ends. */
  unshapeAll(run: DungeonRun): void {
    const named = this.named();
    for (const [mark, from] of Object.entries(readShaped(run.shaped))) {
      const piece = named.get(mark);
      if (piece) this.wear(piece, from);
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

  private call(board: AdventureBoard, beat: Extract<Beat, { is: 'summon' }>): void {
    const { run, cast, grid, shelf, words } = board;
    const caster = cast.find(({ mark }) => mark === beat.who);
    const creature = bestiaryOf(shelf.monsters, shelf.edition).of(beat.called);
    const everybody = this.store.getObjects<GameCharacter>(GameCharacter);
    if (!caster || !creature || everybody.some(({ sceneKey }) => sceneKey === beat.as)) return;

    const sides = [heroesOf(run), foesOf(run)];
    const alike = everybody.filter((one) => {
      const key = sides.includes(one.partyIdentifier) ? readRulesKey(one.rulesKey) : null;
      return key !== null && 'monster' in key && key.monster === creature.id;
    }).length;
    const called = words.creature(creature);
    const isFoe = caster.band !== null;
    const piece = makeCalled(
      creature,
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
    piece.sceneKey = beat.as;
    piece.autoPlay = caster.piece.autoPlay;
    if (!isFoe) piece.owner = caster.piece.owner;
    const order = rulesFieldOf(piece, 'order');
    if (order && readRunFight(run.fight)) order.value = beat.initiative;

    if (caster.band) this.writeBands(run, caster.band.id, (pieces) => [...pieces, beat.as]);
    else run.allies = JSON.stringify([...readMarks(run.allies), beat.as]);
  }

  /** Takes one that was called up off the table, with all that was kept of it. */
  private go(run: DungeonRun, mark: string): void {
    const piece = this.named().get(mark);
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
   * of the foes' goes with the party. With no fight to join, one that leaves the party goes altogether.
   */
  private turn(run: DungeonRun, mark: string): void {
    const piece = this.named().get(mark);
    const wasAlly = readMarks(run.allies).includes(mark);
    const band = readRunFight(run.fight)?.bands[0];
    if (!piece || (wasAlly && band === undefined)) return this.go(run, mark);
    this.leaveSides(run, mark);
    if (wasAlly) {
      this.writeBands(run, band!, (pieces) => [...pieces, mark]);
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

  private reshape({ run, cast, shelf }: AdventureBoard, { who, into }: Extract<Beat, { is: 'shape' }>): void {
    const piece = this.named().get(who);
    if (!piece) return;
    const shaped = readShaped(run.shaped);
    if (into === null) {
      if (!(who in shaped)) return;
      this.wear(piece, shaped[who]);
      delete shaped[who];
    } else {
      const creature = bestiaryOf(shelf.monsters, shelf.edition).of({ id: into });
      const worn = wornOf(piece);
      if (!creature || !worn) return;
      const isFoe = cast.some(({ mark, band }) => mark === who && band !== null);
      const look = isFoe ? foeLookOf(creature, readRunOptions(run.options).foeLook) : lookOf(creature);
      shaped[who] ??= worn;
      this.wear(piece, {
        picture: registerPicture(look.url, this.images),
        model: look.model ? BUNDLED_PIECE_MODELS[look.model] : '',
        size: CELLS_OF_SIZE[creature.size],
      });
    }
    run.shaped = Object.keys(shaped).length > 0 ? JSON.stringify(shaped) : '';
  }

  private wear(piece: GameCharacter, { picture, model, size }: ShapedFrom): void {
    const element = piece.imageDataElement?.getFirstElementByName('imageIdentifier');
    if (element) element.value = picture;
    piece.modelIdentifier = model;
    piece.size = size;
  }

  private leaveSides(run: DungeonRun, mark: string): void {
    const allies = readMarks(run.allies);
    if (allies.includes(mark)) run.allies = JSON.stringify(allies.filter((one) => one !== mark));
    for (const { id, pieces } of readRunBands(run.bands)) {
      if (pieces.includes(mark)) this.writeBands(run, id, (those) => those.filter((one) => one !== mark));
    }
  }

  private writeBands(run: DungeonRun, id: string, change: (pieces: readonly string[]) => string[]): void {
    const bands = readRunBands(run.bands);
    run.bands = JSON.stringify(bands.map((band) => (band.id === id ? { ...band, pieces: change(band.pieces) } : band)));
  }

  private named(): Map<string, GameCharacter> {
    return piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
  }
}

/** What a piece is drawn as and how many cells it takes, or null for one with no place for a picture. */
function wornOf(piece: GameCharacter): ShapedFrom | null {
  const element = piece.imageDataElement?.getFirstElementByName('imageIdentifier');
  return element ? { picture: `${element.value}`, model: piece.modelIdentifier, size: piece.size } : null;
}
