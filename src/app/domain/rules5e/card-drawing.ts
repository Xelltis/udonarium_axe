import { decide, decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { Aim, SpellCast, Use } from '@axe/domain/rules5e/blows';
import { DECK_OF, facesOf, type FateCard, goneFrom, kindOf, LEAVING } from '@axe/domain/rules5e/fateful-cards';
import { bring, grant, inflict } from '@axe/domain/rules5e/harm';
import { breakItem, gearOn } from '@axe/domain/rules5e/item-charges';
import { trueName } from '@axe/domain/rules5e/item-names';
import { ABILITIES, type Ability, type BoonGiven } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice, rollDie } from '@axe/domain/rules5e/rules-dice';
import { usesLeftOf } from '@axe/domain/rules5e/stores';

/** Up to which face of the d100 thrown as a deck is found it has thirteen cards alone. */
const FEWER_UP_TO = 75;
/** The rounds of three days, which is how long a fool and a jester of the newer deck go on. */
const THREE_DAYS = 72 * 600;
const ALL_ABILITIES: readonly Ability[] = ABILITIES;

const ILL: BoonGiven = { attacksBadly: true, checksBadly: true, savesBadly: [...ALL_ABILITIES] };
const WELL: BoonGiven = { attacksWell: true, checksWell: [...ALL_ABILITIES], savesWell: true };

/** A card drawn out of a deck, by the die for that: another in place of one that is no more in it. */
function drawn(
  battle: Battle,
  who: Fighter,
  deck: string,
  draw: Draw
): { card: FateCard; face: number; sides: number } {
  const isWhole = usesLeftOf(who, kindOf(deck)) > FEWER_UP_TO;
  const { sides, faces } = facesOf(battle.edition, isWhole);
  for (;;) {
    const face = rollDie(sides, draw);
    const card = faces.find(([upTo]) => face <= upTo)?.[1] ?? faces[0][1];
    const isGone = LEAVING.some((one) => one === card) && usesLeftOf(who, goneFrom(deck, card)) < 1;
    if (!isGone) return { card, face, sides };
  }
}

/** Which of some abilities a card bears on, as whoever drew it has it; the best it has for what adds, by itself. */
function abilityFor(battle: Battle, who: Fighter, deck: string, among: readonly Ability[]): Ability {
  const byScore = [...among].sort(
    (a, b) => who.creature.scores[ABILITIES.indexOf(b)] - who.creature.scores[ABILITIES.indexOf(a)]
  );
  const options = among.map((ability) => ({ id: ability, name: ability }));
  const pick = decide(battle, who, { is: 'fates', who: who.id, name: deck }, options, () => byScore[0]);
  return among.find((one) => one === pick) ?? byScore[0];
}

/**
 * Has somebody draw a card out of a deck that has something befall them, and has that befall them: what a rule tells of,
 * and what whoever runs the adventure is to say of the rest (see `Beat` `wonder`). A fool, a jester and what takes of
 * their wits have them draw again, or let them.
 */
export function drawFate(
  battle: Battle,
  who: Fighter,
  use: Use & { readonly cast: SpellCast },
  draw: Draw,
  castIt: (use: Use, aim: Aim) => Beat[]
): Beat[] {
  const deck = DECK_OF[battle.edition];
  const { card, face, sides } = drawn(battle, who, deck, draw);
  if (LEAVING.some((one) => one === card)) who.used[goneFrom(deck, card)] = 1;
  const told: Beat = { is: 'wonder', who: who.id, name: deck, sides, face, came: card };
  const again = (): Beat[] => drawFate(battle, who, use, draw, castIt);
  const mayAgain = (): boolean =>
    decides(battle, who, { is: 'fates', who: who.id, name: deck }, { id: 'draws', name: deck }, () => false);
  const from = { name: deck, by: who.id };
  const lasting = (boon: BoonGiven, turns?: number): Beat[] =>
    grant(battle, who, { ...boon, until: turns ? 'spell' : 'cured' }, { ...from, ...(turns ? { turns } : {}) }, draw);
  const isOlder = battle.edition === '5.1';
  switch (card) {
    case 'euryale':
      return [told, ...lasting({ everySave: -2 })];
    case 'fool':
      return [told, ...(isOlder ? [] : lasting(ILL, THREE_DAYS)), ...again()];
    case 'jester':
      if (mayAgain()) return [told, ...again(), ...again()];
      return [told, ...(isOlder ? [] : lasting(WELL, THREE_DAYS))];
    case 'puzzle': {
      const among: readonly Ability[] = isOlder ? ['int'] : ['int', 'wis'];
      const ability = among.length < 2 ? among[0] : abilityFor(battle, who, deck, among);
      const less = inflict(battle, who, who, { lowers: { ability, dice: '1d4+1', until: 'cured' } }, from, {}, draw);
      return [told, ...less, ...(mayAgain() ? again() : [])];
    }
    case 'moon': {
      const wishes = rollDice('1d3', draw).total;
      who.effects.push({
        name: 'wish',
        from: who.id,
        until: 'cured',
        boon: { casts: { dc: 17, spells: [{ spell: 'wish' }], wishes } },
      });
      return [told, { is: 'boon', who: who.id, name: 'wish', on: true }];
    }
    case 'star': {
      const ability = abilityFor(battle, who, deck, ALL_ABILITIES);
      battle.gearCame = [...(battle.gearCame ?? []), { who: who.id, id: `gift-of-the-star/${ability}`, as: 'learnt' }];
      return [told];
    }
    case 'talons': {
      const gone = gearOn(who).flatMap((id) => breakItem(battle, who, trueName(id), 'gone'));
      return [told, ...gone];
    }
    case 'donjon':
      return [told, ...inflict(battle, who, who, { away: true }, from, {}, draw)];
    case 'void':
      return [told, ...bring(battle, who, { is: 'incapacitated', until: 'cured', despite: true }, from)];
    case 'knight':
    case 'skull': {
      const spell = battle.spellOf(`${deck}:${card}`);
      if (!spell?.summon) return [told];
      const hp = Math.max(1, Math.floor(who.maxHp / 2));
      const summon = card === 'skull' ? { ...spell.summon, made: { hp } } : spell.summon;
      return [
        told,
        ...castIt({ ...use, cast: { ...use.cast, spell: { ...spell, summon } } }, { at: who.at, targets: [] }),
      ];
    }
    default:
      return [told];
  }
}
