import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureDreadService } from '@axe/application/adventure/adventure-dread.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { callPieceWord } from '@axe/core/event/domain-events';
import { seededRandom, seedOf } from '@axe/core/util/seeded-random';
import { adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { isHauntedZone } from '@axe/domain/adventure/run-ailments';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { isBy, type RunThing, type WonderKind } from '@axe/domain/adventure/run-things';
import type { Beat } from '@axe/domain/rules5e/battle';
import { drinkOfSpring, isInNeedOfWater, prayAtShrine, touchShrine } from '@axe/domain/rules5e/wonders';

/** How near a spring, in cells, the rest of a party have to be to drink of it too. */
const ABOUT_A_SPRING = 3;

/**
 * The springs and the shrines of a floor, each of which does something once for those who come to it. Only the
 * seat that runs the adventure has any of it happen.
 */
@Injectable({ providedIn: 'root' })
export class AdventureWonderService {
  private readonly dreads = inject(AdventureDreadService);
  private readonly fights = inject(AdventureFightService);
  private readonly stage = inject(AdventureStageService);

  /**
   * Has one of the party drink of a spring, with all of them about it who are in need of it, or pray at a shrine,
   * and answers whether that has used it up: a spring nobody is in need of is left as it is. What terrifies them or
   * frays their minds there comes with it (see `AdventureDreadService`), and in place of what a shrine answers.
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
    const isSpring = thing.kind === 'holyFountain';
    const touched = isSpring ? cast.filter(({ fighter }) => drinkers.includes(fighter)) : [one];
    const isDread = this.dreads.waitingIn(board, thing) !== null;
    const beats: Beat[] = isSpring
      ? drinkOfSpring(battle, one.fighter, drinkers, run.floor, draw, { foul: thing.foul })
      : isDread
        ? touchShrine(one.fighter)
        : prayAtShrine(battle, one.fighter, pick, draw, { haunted: this.isHaunted(run) });
    this.stage.showAtOnce(board, beats);
    this.dreads.comeOut(board, thing, touched);
    return true;
  }

  /** Whether demons without a body wait where the party is, in an adventure that has those. */
  private isHaunted({ zone, options }: DungeonRun): boolean {
    return readRunOptions(options).ailments && isHauntedZone(adventureZoneOf(zone).id);
  }
}

function say(key: string): string {
  return encodeI18nMessage(`feature.dungeonRun.over.${key}`);
}
