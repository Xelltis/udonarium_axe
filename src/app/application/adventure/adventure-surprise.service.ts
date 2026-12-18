import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { makeFoes } from '@axe/application/adventure/adventure-cast';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureSnareService } from '@axe/application/adventure/adventure-snare.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { callPieceWord } from '@axe/core/event/domain-events';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunBands, readRunOptions, type RunBand } from '@axe/domain/adventure/run-records';
import { foesOf } from '@axe/domain/adventure/run-sides';
import { lurkersIn, standsBeside, type SurpriseAsked, surpriseIn } from '@axe/domain/adventure/run-surprise';
import type { OpenedKind, RunThing } from '@axe/domain/adventure/run-things';
import { GameCharacter } from '@axe/domain/character/game-character';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import { markForScenes, piecesByKey } from '@axe/domain/scene/scene-cast';
import type { Terrain } from '@axe/domain/tabletop/terrain';

/** Something about to be opened, and the block it stands as. */
interface Opened {
  readonly thing: RunThing & { readonly kind: OpenedKind };
  readonly block: Terrain;
}

/**
 * What waits for whoever opens a thing besides what it holds: a needle in its lock, or somebody in it who
 * comes out and fights. Only the seat that runs the adventure has any of it happen.
 */
@Injectable({ providedIn: 'root' })
export class AdventureSurpriseService {
  private readonly chat = inject(ChatMessageService);
  private readonly fights = inject(AdventureFightService);
  private readonly images = inject(ImageStorage);
  private readonly snares = inject(AdventureSnareService);
  private readonly store = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);

  /** Sets off the needle in the lock of a thing, where there is one, at the hand of whoever opens it. */
  prick(board: AdventureBoard, one: RunCast, { thing }: Opened): void {
    const asked = askedOf(board, thing);
    if (surpriseIn(asked) === 'needle') this.snares.onALock(board, one, thing.id);
  }

  /**
   * Has whoever waits in a thing that has been opened come out and begin a fight, and answers whether the
   * thing itself was one of them, with nothing in it.
   */
  rouse(board: AdventureBoard, { piece, fighter }: RunCast, { thing, block }: Opened): boolean {
    const asked = askedOf(board, thing);
    if (surpriseIn(asked) !== 'ambush') return false;
    const { run, battle, cast, grid, shelf } = board;
    const lurkers = lurkersIn(asked, { monsters: shelf.monsters, zone: adventureZoneOf(run.zone) });
    const isOneItself = thing.kind === 'treasureChest';
    const taken = new Set(cast.flatMap((other) => footprintOf(grid, other.fighter)));
    const foes = isOneItself
      ? lurkers.map((creature) => ({ creature, at: thing.y * grid.cols + thing.x, span: 1 }))
      : standsBeside(battle.ground, thing, fighter.at, taken, lurkers);
    if (foes.length < 1) return false;

    const bands = readRunBands(run.bands);
    const id = `in-${thing.id}`;
    const made = GameObject.unwatched(() =>
      GameObject.batch(() => {
        if (isOneItself) block.destroy();
        const { foeLook } = readRunOptions(run.options);
        const tools = { shelf, words: board.words, t: this.t, images: this.images, foeLook };
        const [pieces] = makeFoes([{ foes }], grid.cols, grid.sizePx, foesOf(run), tools, this.sortsOf(bands));
        const everybody = this.store.getObjects<GameCharacter>(GameCharacter);
        const marks = markForScenes(pieces, everybody);
        const band: RunBand = { id, room: 0, mood: 'guard', boss: false, pieces: marks, roused: false };
        run.bands = JSON.stringify([...bands, band]);
        return pieces;
      })
    );
    const comma = encodeI18nMessage('feature.dungeonRun.rules.comma');
    const who = encodeI18nList(
      made.map(({ name }) => name),
      comma
    );
    callPieceWord({
      identifier: piece.identifier,
      word: encodeI18nMessage('feature.dungeonRun.over.lurking'),
      tone: 'bad',
    });
    this.chat.sendSystemNotice(
      'adventure',
      encodeI18nMessage(`feature.dungeonRun.said.lurking.${thing.kind}`, { who })
    );
    this.fights.begin(run, [id], { sprung: true });
    return isOneItself;
  }

  /** What sorts of foes a floor was set out with, one for each of them, the fallen among them. */
  private sortsOf(bands: readonly RunBand[]): string[] {
    const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    return bands.flatMap(({ pieces }) =>
      pieces.flatMap((mark) => {
        const key = readRulesKey(named.get(mark)?.rulesKey);
        return key && 'monster' in key ? [key.monster] : [];
      })
    );
  }
}

function askedOf({ run, cast, shelf: { edition } }: AdventureBoard, thing: Opened['thing']): SurpriseAsked {
  const levels = cast.flatMap(({ band, fighter: { creature } }) => (band ? [] : [creature.cr]));
  const { traps } = readRunOptions(run.options);
  return { thing, floor: run.floor, seed: Number(run.seed) || 0, traps, edition, levels };
}
