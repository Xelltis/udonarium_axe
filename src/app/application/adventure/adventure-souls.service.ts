import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { registerPicture } from '@axe/application/adventure/adventure-cast';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { wear, wornOf } from '@axe/application/adventure/piece-looks';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import {
  readFightersKept,
  readMarks,
  readRunBands,
  readRunFight,
  readShaped,
  type RunBand,
  type ShapedFrom,
} from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { Beat } from '@axe/domain/rules5e/battle';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { VisionType } from '@axe/domain/tabletop/vision-types';

/** What the container a soul is in is drawn as. */
export const JAR_PICTURE = 'assets/images/model-pictures/prop_storageJars.icon.webp';

type SoulBeat = Extract<Beat, { is: 'soul' }>;

/**
 * Has the souls that leave their bodies do so on the table (see `goIntoJar`). A piece goes along with the soul, whose
 * turns it has: the one of a caster stands as the container where its soul is in that, drawn as whoever’s body it is in
 * where it is in one, whose own piece stands as the container then. The body a caster leaves is a piece of its own, a
 * copy of the caster’s that goes with the party till the soul is back, and whose turns, in which it does nothing, go by
 * without a hand.
 *
 * Whoever asks writes to the room, so that it is asked inside one writing with the rest of what is shown.
 */
@Injectable({ providedIn: 'root' })
export class AdventureSoulsService {
  private readonly images = inject(ImageStorage);
  private readonly store = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);

  /** Has the pieces stand and look as a soul going somewhere has them do. */
  come(board: AdventureBoard, { who, does, body }: SoulBeat): void {
    const named = this.named();
    const soul = named.get(who);
    if (!soul) return;
    const other = body === undefined ? undefined : named.get(body);
    if (does === 'leaves' && body !== undefined) this.leave(board, soul, body);
    else if (does === 'takes' && other) this.trade(board.run, soul, other, true);
    else if (does === 'back' && other) this.trade(board.run, other, soul, false);
    else if (does === 'home') this.goHome(board.run, soul, other);
  }

  /** What somebody whose soul is in the body of another is drawn as of itself, which is what that one is drawn as. */
  looksOf(run: DungeonRun, mark: string): ShapedFrom | undefined {
    const host = readFightersKept(run.fighters)[mark]?.outside?.host;
    return host === undefined ? undefined : readShaped(run.shaped)[host];
  }

  /**
   * Has everybody whose soul is out of their body be as they are in that again, as an adventure ends: with the hit
   * points that has, and the light it holds.
   */
  bringHome(run: DungeonRun): void {
    const named = this.named();
    for (const [mark, { outside }] of Object.entries(readFightersKept(run.fighters))) {
      const [piece, left] = [named.get(mark), outside && named.get(outside.left)];
      const [hp, was] = [piece && rulesFieldOf(piece, 'hp'), left && rulesFieldOf(left, 'hp')];
      if (!piece || !left || !hp || !was) continue;
      [hp.value, hp.currentValue] = [was.value, was.currentValue];
      piece.lightEnabled = left.lightEnabled;
    }
  }

  /**
   * Has one of the party grow by whatever writes that on a sheet, and answers what that does: one whose soul is out of
   * its body on both of its pieces, the hit points it comes to have being those of the body it left.
   */
  growing<T>(run: DungeonRun, piece: GameCharacter, grow: (piece: GameCharacter) => T): T {
    const { outside } = readFightersKept(run.fighters)[piece.sceneKey] ?? {};
    const left = outside && this.named().get(outside.left);
    if (!left) return grow(piece);
    const hp = rulesFieldOf(piece, 'hp');
    const [value, currentValue] = [hp?.value, hp?.currentValue];
    grow(piece);
    if (hp) [hp.value, hp.currentValue] = [value!, currentValue!];
    return grow(left);
  }

  /**
   * The foes whose souls are in a container somebody of the party went into, each in a band of its own, for them to go
   * along with it to another floor: the rest of a floor’s foes stay there.
   */
  takenAlong(run: DungeonRun): RunBand[] {
    const hosts = new Set(Object.values(readFightersKept(run.fighters)).map(({ outside }) => outside?.host));
    return readRunBands(run.bands).flatMap(({ halves: _, ...band }) =>
      band.pieces
        .filter((mark) => hosts.has(mark))
        .map((mark): RunBand => ({ ...band, id: `jar/${mark}`, pieces: [mark], roused: false, fled: true }))
    );
  }

  /** Has some foes in a container stand where whoever is in their bodies does, who brought it to another floor. */
  settle(run: DungeonRun, bands: readonly RunBand[]): void {
    if (bands.length < 1) return;
    const named = this.named();
    const kept = readFightersKept(run.fighters);
    for (const mark of bands.flatMap(({ pieces }) => pieces)) {
      const by = Object.keys(kept).find((one) => kept[one].outside?.host === mark);
      const [piece, carrier] = [named.get(mark), by === undefined ? undefined : named.get(by)];
      if (piece && carrier) this.stand(piece, carrier);
    }
    run.bands = JSON.stringify([...readRunBands(run.bands), ...bands]);
  }

  private leave({ run, battle, words }: AdventureBoard, soul: GameCharacter, body: string): void {
    const worn = wornOf(soul);
    const left = soul.clone();
    left.name = this.t('feature.dungeonRun.leftBody', { name: soul.name });
    left.sceneKey = body;
    left.autoPlay = '1';
    left.visionType = VisionType.BLIND;
    this.stand(left, soul);
    const fighter = battle.fighters.find(({ id }) => id === body);
    const order = rulesFieldOf(left, 'order');
    if (order) order.value = readRunFight(run.fight) && fighter ? fighter.initiative : '';
    if (fighter) dressFighter(left, fighter, () => true, words);
    run.allies = JSON.stringify([...readMarks(run.allies), body]);
    soul.lightEnabled = false;
    this.look(run, (shaped) => {
      if (soul.sceneKey in shaped) shaped[body] = shaped[soul.sceneKey];
      else if (worn) shaped[soul.sceneKey] = worn;
    });
    wear(soul, { picture: registerPicture(JAR_PICTURE, this.images), model: '', size: 1 });
  }

  /**
   * Has the piece of a soul and that of whoever’s body it comes to be in, or leaves, change places and looks: one of
   * the two is in the container and is drawn as that. What the body looks like of itself is kept for as long as its
   * own soul is out of it.
   */
  private trade(run: DungeonRun, soul: GameCharacter, host: GameCharacter, isIn: boolean): void {
    const [one, other] = [wornOf(soul), wornOf(host)];
    if (!one || !other) return;
    const at = { ...soul.location, z: soul.posZ };
    this.stand(soul, host);
    [host.location, host.posZ] = [{ name: at.name, x: at.x, y: at.y }, at.z];
    const { form, shift } = readFightersKept(run.fighters)[host.sceneKey] ?? {};
    this.look(run, (shaped) => {
      const own = shaped[host.sceneKey];
      wear(soul, other);
      wear(host, isIn || form || shift || !own ? one : { ...own, size: one.size });
      if (isIn) shaped[host.sceneKey] = own ?? other;
      else if (!form && !shift) delete shaped[host.sceneKey];
    });
  }

  private goHome(run: DungeonRun, soul: GameCharacter, left: GameCharacter | undefined): void {
    const worn = left && wornOf(left);
    this.look(run, (shaped) => {
      const own = left && shaped[left.sceneKey];
      const looks = worn ?? shaped[soul.sceneKey];
      if (looks) wear(soul, looks);
      if (own) shaped[soul.sceneKey] = own;
      else delete shaped[soul.sceneKey];
    });
    if (!left) return;
    this.stand(soul, left);
    soul.lightEnabled = left.lightEnabled;
  }

  /** Has a piece stand where another does. */
  private stand(piece: GameCharacter, { location, posZ }: GameCharacter): void {
    piece.location = { name: location.name, x: location.x, y: location.y };
    piece.posZ = posZ;
  }

  private look(run: DungeonRun, change: (shaped: Record<string, ShapedFrom>) => void): void {
    const shaped = readShaped(run.shaped);
    change(shaped);
    run.shaped = Object.keys(shaped).length > 0 ? JSON.stringify(shaped) : '';
  }

  private named(): Map<string, GameCharacter> {
    return piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
  }
}
