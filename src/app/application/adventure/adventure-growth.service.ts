import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { growSheet } from '@axe/application/adventure/adventure-sheet';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { callPieceWord } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import { creatureOfPiece, keepPouch } from '@axe/domain/adventure/run-board';
import { readRunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { readMarks, readRunBands } from '@axe/domain/adventure/run-records';
import { type Kit, kitGained, kitInto } from '@axe/domain/adventure/starting-kit';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { levelOf, nextLevelXp } from '@axe/domain/rules5e/adventurers';
import { xpEach } from '@axe/domain/rules5e/encounter';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { piecesByKey } from '@axe/domain/scene/scene-cast';

/** The effect one of the party grows in. */
const GROWN_IN = 'EffectPreset_aura_2';

/** One of the party who has come to a new level, and what their hit points were before it and are with it. */
interface Grown {
  readonly piece: GameCharacter;
  readonly before: number;
  readonly after: number;
  /** What they gained that is magic with it, by what it goes by. */
  readonly gained: readonly string[];
}

const NO_KIT: Kit = { worn: [], bag: [], gold: 0 };

/**
 * Hands the party what their fights are worth, shared out alike, and has them grow as they come to a new
 * level. Only the seat that runs the adventure asks anything of it, as it writes down a fight that was won.
 */
@Injectable({ providedIn: 'root' })
export class AdventureGrowthService {
  private readonly presets = inject(EffectLibraryService);
  private readonly casts = inject(EffectCastService);
  private readonly store = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Gives the party what beating some bands is worth, shows it over each of them, and answers the lines it
   * is to be told in. The fallen have their share as well. One whose own level is past what the party has
   * come to grows again once the party has caught up with them.
   */
  reward(board: AdventureBoard, bands: readonly string[]): string[] {
    const { run, shelf } = board;
    const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    const piecesOf = (marks: readonly string[]): GameCharacter[] => marks.flatMap((mark) => named.get(mark) ?? []);
    const party = piecesOf(readMarks(run.heroes));
    const beaten = readRunBands(run.bands).filter(({ id }) => bands.includes(id));
    const creatures = piecesOf(beaten.flatMap(({ pieces }) => pieces)).flatMap(
      (piece) => creatureOfPiece(piece, shelf) ?? []
    );
    const each = xpEach(creatures, party.length);
    if (each < 1) return [];
    const total = run.experience + each;
    run.xp = total;
    const level = levelOf(total);
    const grown = this.grow(board, party, level);
    this.show(party, grown, each, level);

    const next = nextLevelXp(level);
    const lines = [say('said.xp', { each, total })];
    if (grown.length > 0) {
      lines.push(say('said.grown', { level }));
      for (const { piece, before, after, gained } of grown) {
        lines.push(say('said.grownOne', { name: saidNameOf(piece), before, after }));
        for (const id of gained) {
          lines.push(say('said.kit', { name: saidNameOf(piece), what: board.words.said().item(id) }));
        }
      }
    }
    if (next !== null && party.some(growsWithThem))
      lines.push(say('said.toNext', { level: level + 1, left: next - total }));
    return lines;
  }

  /**
   * Writes the sheets of those of the party below a level for that level, with what they wear, each given
   * what the level brings them that is magic, and answers who they were.
   */
  private grow({ run, shelf, words }: AdventureBoard, party: readonly GameCharacter[], level: number): Grown[] {
    let pouch = readRunPouch(run.pouch);
    const grown = party.flatMap((piece) => {
      const key = readRulesKey(piece.rulesKey);
      if (!key || !('role' in key) || key.level >= level) return [];
      const reached = { ...key, level };
      const from = shelf.creatureOf(key);
      const to = shelf.creatureOf(reached);
      if (!from || !to) return [];
      const worn = wornBy(pouch, piece.sceneKey);
      const kit =
        key.seed === undefined
          ? NO_KIT
          : kitGained({ creature: to, seed: key.seed, worn }, [key.level, level], shelf.edition, shelf.spells);
      pouch = kitInto(pouch, piece.sceneKey, kit);
      const told = { key: reached, t: this.t, words };
      const now = wornBy(pouch, piece.sceneKey);
      const { before, after } = growSheet(
        piece,
        withGear(from, worn, shelf.edition),
        withGear(to, now, shelf.edition),
        told
      );
      return [{ piece, before, after, gained: [...kit.worn, ...kit.bag] }];
    });
    keepPouch(run, pouch);
    return grown;
  }

  private show(party: readonly GameCharacter[], grown: readonly Grown[], each: number, level: number): void {
    const higher = new Set(grown.map(({ piece }) => piece));
    for (const piece of party) {
      if (higher.has(piece)) {
        callPieceWord({ identifier: piece.identifier, word: say('over.level', { level }), tone: 'strong' });
      } else {
        callPieceWord({ identifier: piece.identifier, word: say('over.xp', { each }), tone: 'good' });
      }
    }
    const preset = this.presets.get(GROWN_IN);
    if (preset && higher.size > 0) this.casts.fire(preset, [...higher], null);
  }
}

/** Whether one of the party grows as the party comes to a new level, which one of somebody's own does not. */
function growsWithThem(piece: GameCharacter): boolean {
  const key = readRulesKey(piece.rulesKey);
  return key !== null && 'role' in key;
}

function say(key: string, params: Record<string, unknown>): string {
  return encodeI18nMessage(`feature.dungeonRun.${key}`, params);
}
