import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { callPieceWord } from '@axe/core/event/domain-events';
import { GameObject } from '@axe/core/sync/game-object';
import { seededRandom, seedOf } from '@axe/core/util/seeded-random';
import { keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { isBy, type RunThing, type WonderKind } from '@axe/domain/adventure/run-things';
import type { Beat } from '@axe/domain/rules5e/battle';
import { drinkOfSpring, isInNeedOfWater, prayAtShrine } from '@axe/domain/rules5e/wonders';

/** How near a spring, in cells, the rest of a party have to be to drink of it too. */
const ABOUT_A_SPRING = 3;

/**
 * The springs and the shrines of a floor, each of which does something once for those who come to it. Only the
 * seat that runs the adventure has any of it happen.
 */
@Injectable({ providedIn: 'root' })
export class AdventureWonderService {
  private readonly fights = inject(AdventureFightService);
  private readonly stage = inject(AdventureStageService);

  /**
   * Has one of the party drink of a spring, with all of them about it who are in need of it, or pray at a shrine,
   * and answers whether that has used it up: a spring nobody is in need of is left as it is.
   */
  touch(board: AdventureBoard, one: RunCast, thing: RunThing & { readonly kind: WonderKind }): boolean {
    const { run, battle, cast } = board;
    const party = cast.filter(({ band }) => !band).map(({ fighter }) => fighter);
    const drinkers = party.filter((who) => isInNeedOfWater(who) && isBy(battle.ground, thing, who, ABOUT_A_SPRING));
    if (thing.kind === 'holyFountain' && drinkers.length < 1) {
      callPieceWord({ identifier: one.piece.identifier, word: say('unneeded'), tone: 'plain' });
      return false;
    }
    const { draw } = this.fights;
    const pick = seededRandom(seedOf(`${Number(run.seed) || 0}/${run.floor}/${thing.id}/omen`));
    const beats: Beat[] =
      thing.kind === 'holyFountain'
        ? drinkOfSpring(battle, one.fighter, drinkers, run.floor, draw)
        : prayAtShrine(battle, one.fighter, pick, draw);
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        keepFighters(run, party);
        this.stage.showAtOnce(board, beats);
      })
    );
    return true;
  }
}

function say(key: string): string {
  return encodeI18nMessage(`feature.dungeonRun.over.${key}`);
}
