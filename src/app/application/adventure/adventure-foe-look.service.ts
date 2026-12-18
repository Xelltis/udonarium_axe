import { computed, effect, inject, Injectable, untracked } from '@angular/core';
import { registerPicture } from '@axe/application/adventure/adventure-cast';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { rewornOf, type Worn } from '@axe/application/adventure/creature-look';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import { type FoeLook, readRunOptions } from '@axe/domain/adventure/run-records';
import { foesOf } from '@axe/domain/adventure/run-sides';
import { GameCharacter } from '@axe/domain/character/game-character';
import { asRulesEdition } from '@axe/domain/rules5e/rules-data';

/** The adventure the room is on, and what it draws its foes as. */
interface Wanted {
  readonly run: DungeonRun;
  readonly look: FoeLook;
}

/**
 * Draws the foes of the adventure the room is on as it is now chosen to draw them, as soon as that is
 * changed: each as the creature it is, or as the coin of its kind (see `rewornOf`). Those on the floors
 * gone through and those not yet met are drawn so with the rest, and those made later are made so (see
 * `makeFoes`). Only the seat that runs the adventure does it, so that it is done once.
 */
@Injectable({ providedIn: 'root' })
export class AdventureFoeLookService {
  private readonly store = inject(ObjectStore);
  private readonly rules = inject(RulesLibraryService);
  private readonly images = inject(ImageStorage);
  private readonly seat = inject(AdventureSeatService);
  private readonly run = inject(AdventureRunService).run;

  private readonly wanted = computed<Wanted | null>(
    () => {
      const run = this.run();
      return run && { run, look: readRunOptions(run.options).foeLook };
    },
    { equal: (a, b) => a?.run === b?.run && a?.look === b?.look }
  );

  constructor() {
    effect(() => {
      const wanted = this.wanted();
      if (wanted && this.seat.runs()) untracked(() => void this.dress(wanted));
    });
  }

  private async dress({ run, look }: Wanted): Promise<void> {
    const shelf = await this.rules.shelf(asRulesEdition(run.edition)).catch(() => null);
    if (!shelf || DungeonRun.current() !== run || readRunOptions(run.options).foeLook !== look) return;
    const party = foesOf(run);
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const piece of this.store.getObjects<GameCharacter>(GameCharacter)) {
          if (piece.partyIdentifier !== party) continue;
          const key = readRulesKey(piece.rulesKey);
          const creature = key && 'monster' in key ? shelf.creatureOf(key) : undefined;
          const worn = wornBy(piece);
          const next = creature && worn && rewornOf(worn, creature, look);
          if (next) this.wear(piece, next);
        }
      })
    );
  }

  private wear(piece: GameCharacter, { picture, model }: Worn): void {
    const element = piece.imageDataElement?.getFirstElementByName('imageIdentifier');
    if (!element) return;
    element.value = registerPicture(picture, this.images);
    piece.modelIdentifier = model;
  }
}

/** What a piece is drawn as, or null for one with no place for a picture. */
function wornBy(piece: GameCharacter): Worn | null {
  const element = piece.imageDataElement?.getFirstElementByName('imageIdentifier');
  return element ? { picture: `${element.value}`, model: piece.modelIdentifier } : null;
}
