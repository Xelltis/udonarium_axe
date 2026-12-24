import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { growSheet } from '@axe/application/adventure/adventure-sheet';
import { AdventureSoulsService } from '@axe/application/adventure/adventure-souls.service';
import type { RulesShelf } from '@axe/application/adventure/rules-library.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { callPieceWord } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { type HeroKey, readRulesKey } from '@axe/domain/adventure/rules-key';
import { packUnder } from '@axe/domain/adventure/run-armour';
import { cellOf, creatureClad, creatureOfPiece, keepFighters, keepPouch } from '@axe/domain/adventure/run-board';
import { attunedTo, gearAtWork } from '@axe/domain/adventure/run-gear';
import { readRunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { readFightersKept, readMarks, readRunBands, readRunOptions } from '@axe/domain/adventure/run-records';
import { type Kit, kitGained, kitInto } from '@axe/domain/adventure/starting-kit';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { featsBeyondAt, levelOf, MOST_LEVEL, nextFeatXp, nextLevelXp } from '@axe/domain/rules5e/adventurers';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { asChosen } from '@axe/domain/rules5e/choosing-afresh';
import { xpEach } from '@axe/domain/rules5e/encounter';
import { allOf } from '@axe/domain/rules5e/gear-goods';
import { stateGiven } from '@axe/domain/rules5e/item-charges';
import { isInLair, worthOf } from '@axe/domain/rules5e/lairs';
import { FEATS_BEYOND } from '@axe/domain/rules5e/leveling';
import { CELLS_OF_SIZE, type Creature } from '@axe/domain/rules5e/rules-data';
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
  /** Whether it is a level they came to, and not only a feat beyond the highest. */
  readonly levels: boolean;
  /** Whether there is something to choose with it. */
  readonly chooses: boolean;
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
  private readonly souls = inject(AdventureSoulsService);
  private readonly store = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Gives the party what beating some bands is worth, shows it over each of them, and answers the lines it
   * is to be told in. The fallen have their share as well. Those who came round after they were beaten once are
   * worth nothing more. One whose own level is past what the party has
   * come to grows again once the party has caught up with them. One brought down in its lair is worth what it is there.
   */
  reward(board: AdventureBoard, bands: readonly string[]): string[] {
    const { run, shelf, grid } = board;
    const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    const piecesOf = (marks: readonly string[]): GameCharacter[] => marks.flatMap((mark) => named.get(mark) ?? []);
    const party = piecesOf(readMarks(run.heroes));
    const beaten = readRunBands(run.bands).filter(({ id, woken }) => !woken && bands.includes(id));
    const whole = beaten.flatMap(({ pieces, halves = [] }) => pieces.filter((mark) => !halves.includes(mark)));
    const kept = readFightersKept(run.fighters);
    const creatures = piecesOf(whole).flatMap((piece) => {
      const creature = creatureOfPiece(piece, shelf);
      if (!creature) return [];
      const fell = { at: cellOf(piece, grid), span: CELLS_OF_SIZE[creature.size], lair: kept[piece.sceneKey]?.lair };
      return [{ xp: worthOf(creature, isInLair(grid, fell)) }];
    });
    const each = xpEach(creatures, party.length);
    if (each < 1) return [];
    const total = run.experience + each;
    run.xp = total;
    const level = levelOf(total);
    const beyond = shelf.edition !== '5.1' && readRunOptions(run.options).featsBeyond;
    const feats = beyond ? featsBeyondAt(total) : 0;
    const grown = this.grow(board, party, { level, feats });
    this.show(party, grown, each, level);

    const next = nextLevelXp(level);
    const lines = [say('said.xp', { each, total })];
    if (grown.length > 0) {
      lines.push(grown.some(({ levels }) => levels) ? say('said.grown', { level }) : say('said.grownBeyond', {}));
      for (const { piece, before, after, gained, levels } of grown) {
        if (levels) lines.push(say('said.grownOne', { name: saidNameOf(piece), before, after }));
        for (const id of gained) {
          lines.push(say('said.kit', { name: saidNameOf(piece), what: board.words.said().item(id) }));
        }
      }
      if (grown.some(({ chooses }) => chooses)) lines.push(say('said.mayChoose', {}));
    }
    const feat = next === null && beyond ? nextFeatXp(total) : null;
    if (next !== null && party.some(growsWithThem))
      lines.push(say('said.toNext', { level: level + 1, left: next - total }));
    if (feat !== null && party.some(growsWithThem)) lines.push(say('said.toNextFeat', { left: feat - total }));
    return lines;
  }

  /**
   * Writes the sheets of those of the party below a level for that level, or with fewer feats beyond the highest than
   * they have earned, with what they wear, each given what the level brings them that is magic, and answers who they
   * were. What there is to choose with it is open to them from there on (see `picksOpen`).
   */
  private grow(
    { run, shelf, words, cast, battle }: AdventureBoard,
    party: readonly GameCharacter[],
    { level, feats }: { level: number; feats: number }
  ): Grown[] {
    let pouch = readRunPouch(run.pouch);
    const choosing: Fighter[] = [];
    const grown = party.flatMap((piece) => {
      const key = readRulesKey(piece.rulesKey);
      if (!key || !('role' in key)) return [];
      const had = Number(key.picks?.[FEATS_BEYOND] ?? 0);
      const earns = key.seed !== undefined && feats > had;
      if (key.level >= level && !earns) return [];
      const picks = earns ? { ...key.picks, [FEATS_BEYOND]: String(feats) } : key.picks;
      let reached = suitedToItsLevel(shelf, key, {
        ...key,
        level: Math.max(key.level, level),
        ...(picks ? { picks } : {}),
      });
      const from = shelf.creatureOf(key);
      const to = shelf.creatureOf(reached);
      if (!from || !to) return [];
      const worn = wornBy(pouch, piece.sceneKey);
      const attuned = attunedTo(pouch, piece.sceneKey, shelf.edition);
      const kit =
        key.seed === undefined
          ? NO_KIT
          : kitGained(
              { creature: to, seed: key.seed, worn, attuned },
              [key.level, reached.level],
              shelf.edition,
              shelf.spells
            );
      const wore = gearAtWork(pouch, piece.sceneKey, shelf.edition);
      pouch = kitInto(pouch, piece.sceneKey, kit, shelf.edition);
      const now = gearAtWork(pouch, piece.sceneKey, shelf.edition);
      const { pack, off } = packUnder(to.arms?.pack ?? { weapons: [] }, now);
      if (off.length > 0) {
        const plain = Object.fromEntries(off.map((id) => [id, 1]));
        pouch = { ...pouch, goods: allOf(pouch.goods ?? battle.goods, plain) };
        reached = { ...reached, pack };
      }
      const told = { key: reached, t: this.t, words };
      const fighter = cast.find((one) => one.piece === piece)?.fighter;
      if (fighter && key.seed !== undefined) {
        fighter.grownFrom ??= key.level < level ? key.level : MOST_LEVEL + had;
        for (const [id, state] of Object.entries(kit.stands ?? {})) stateGiven(fighter, id, shelf.edition, state);
        choosing.push(fighter);
      }
      const clad = (one: HeroKey, gear: readonly string[]): Creature =>
        asChosen(creatureClad(shelf, one, { gear })!, fighter ?? {}, shelf.spellOf);
      const [was, is] = [clad(key, wore), clad(reached, now)];
      const { before, after } = this.souls.growing(run, piece, (one) => growSheet(one, was, is, told));
      const levels = key.level < level;
      const chooses = key.seed !== undefined;
      return [{ piece, before, after, gained: [...kit.worn, ...kit.bag], levels, chooses }];
    });
    keepPouch(run, pouch);
    if (choosing.length > 0) keepFighters(run, choosing);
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

/**
 * One who gained a level, in the armour of somebody of that level where it went in what those of the level before do and
 * all it carries is written down: other armour that was put on is kept.
 */
function suitedToItsLevel({ creatureOf }: RulesShelf, was: HeroKey, is: HeroKey): HeroKey {
  const { pack } = is;
  if (!pack?.armour) return is;
  const [before, after] = [was, is].map(({ pack: _, ...plain }) => creatureOf(plain)?.wears);
  return after && pack.armour === before ? { ...is, pack: { ...pack, armour: after } } : is;
}
