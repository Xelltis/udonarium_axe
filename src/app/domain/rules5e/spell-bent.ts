import { type AskAbout, type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf } from '@axe/domain/rules5e/battle';
import { chanceToSave } from '@axe/domain/rules5e/battle-rolls';
import { bendIdOf, bendingsOf, bendNow, type Bent, isBent, mayBend } from '@axe/domain/rules5e/bending';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { scoreOf } from '@axe/domain/rules5e/conditions';
import { type DamageThrown, grant, type OnRolls } from '@axe/domain/rules5e/harm';
import type { SaveAsked, SpellBending, SpellMet } from '@axe/domain/rules5e/rules-data';
import { modifierOf, roundsOf } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { usesLeftOf } from '@axe/domain/rules5e/stores';

/** What each way a spell is bent is called in the books. */
export const BEND_NAMES: Readonly<Record<SpellBending['way'], string>> = {
  careful: 'Careful Spell',
  distant: 'Distant Spell',
  empowered: 'Empowered Spell',
  extended: 'Extended Spell',
  heightened: 'Heightened Spell',
  quickened: 'Quickened Spell',
  seeking: 'Seeking Spell',
  subtle: 'Subtle Spell',
  transmuted: 'Transmuted Spell',
  twinned: 'Twinned Spell',
};

/** The hit points rolling dice again has to be worth, on the average and to all they are dealt to, to be done. */
const WORTH_ROLLING = 4;
/** The least level of a spell one left to itself makes harder to resist, and how likely it has to be to be resisted. */
const WORTH_HEIGHTENING = 2;
const LIKELY_TO_RESIST = 0.3;

/** The telling of a way a spell is bent. */
export function bentBeat(caster: Fighter, { spell }: Pick<SpellCast, 'spell'>, way: SpellBending['way']): Beat {
  return { is: 'bends', who: caster.id, name: BEND_NAMES[way], spell: spell.id };
}

/**
 * How many creatures, or dice, a caster bends a spell for at the most: as many as its charisma modifier, one at least.
 */
function mostOf(caster: Fighter): number {
  return Math.max(1, modifierOf(scoreOf(caster, 'cha')));
}

/** Lays on somebody how it meets the saves of a spell cast at it. */
function laysOn(
  battle: Battle,
  caster: Fighter,
  { spell }: SpellCast,
  one: Fighter,
  way: 'careful' | 'heightened',
  draw: Draw
): Beat[] {
  const isNewer = battle.edition === '5.2.1';
  const how: Record<typeof way, SpellMet['how']> = {
    careful: isNewer ? 'unharmed' : 'sure',
    heightened: isNewer ? 'worse' : 'worseOnce',
  };
  const from = { name: BEND_NAMES[way], by: caster.id, turns: Math.max(1, roundsOf(spell) ?? 1) };
  return grant(battle, one, { meets: { spell: spell.id, how: how[way] } }, from, draw);
}

/** Those of whom a spell takes in that its caster, left to itself, has it spare: its own side, the worst off first. */
function sparedByItself(caster: Fighter, ones: readonly Fighter[]): Fighter[] {
  return ones.filter(({ side }) => side === caster.side).sort((a, b) => a.hp - b.hp);
}

/**
 * The one a caster left to itself makes a spell harder to resist for: the mightiest of its foes likely enough to resist
 * one that lays something on whoever does not; none where it deals harm alone, or is a slight one.
 */
function hardenedByItself(
  battle: Battle,
  caster: Fighter,
  { spell, level, dc }: SpellCast,
  asked: SaveAsked,
  ones: readonly Fighter[]
): Fighter | undefined {
  const isGrave = (asked.fail?.conditions?.length ?? 0) > 0 || asked.fail?.gone !== undefined;
  if (level < WORTH_HEIGHTENING || !isGrave) return undefined;
  const against = { name: spell.id, by: caster.id, spell: true, level };
  return ones
    .filter((one) => one.side !== caster.side)
    .filter((one) => chanceToSave(battle, one, asked.save, dc, against) >= LIKELY_TO_RESIST)
    .sort((a, b) => b.creature.cr - a.creature.cr)[0];
}

/** The ways a spell is bent for some of those it asks for a save, or against one of them. */
const FOR_SOME = ['careful', 'heightened'] as const;

/** A way a caster may bend a spell, as it is asked about it. */
function optionOf(caster: Fighter, bent: Bent): AskOption {
  return { id: bendIdOf(bent), name: BEND_NAMES[bent.way], left: usesLeftOf(caster, bent.pool) };
}

/** For whom of some a caster bends a spell a way, one after another as long as there may be more: those `liked` first. */
function whomFor(
  battle: Battle,
  caster: Fighter,
  way: (typeof FOR_SOME)[number],
  others: readonly Fighter[],
  liked: readonly Fighter[]
): Fighter[] {
  const picked: Fighter[] = [];
  while (picked.length < (way === 'careful' ? mostOf(caster) : 1)) {
    const left = others.filter((one) => !picked.includes(one));
    const about = { is: 'gives', who: caster.id, name: BEND_NAMES[way] } as const;
    const each = left.map(({ id, creature }): AskOption => ({ id, name: creature.name, who: id }));
    if (each.length < 1) break;
    const whom = decide(battle, caster, about, each, () => liked.find((one) => left.includes(one))?.id ?? PASS);
    const one = left.find(({ id }) => id === whom);
    if (!one) break;
    picked.push(one);
  }
  return picked;
}

/**
 * Has a caster bend a spell that goes off later, as it casts it, for some of those it is to ask for a save then: for
 * whom is settled as it goes off (see {@link bendAgainst}). One left to itself lets that be, not knowing whom it takes.
 */
export function bendAhead(battle: Battle, caster: Fighter, cast: SpellCast): Beat[] {
  const beats: Beat[] = [];
  for (;;) {
    const bents = FOR_SOME.flatMap((way) => mayBend(battle, caster, cast, way) ?? []);
    if (bents.length < 1) return beats;
    const options = bents.map((bent) => optionOf(caster, bent));
    const pick = decide(battle, caster, aboutCast(caster, cast), options, () => PASS);
    const bent = bents.find((one) => bendIdOf(one) === pick);
    if (!bent) return beats;
    bendNow(caster, cast, bent);
    beats.push(bentBeat(caster, cast, bent.way));
  }
}

/**
 * Has a caster bend a spell, as it asks others for a save, to have some of them make it for sure or one of them roll it
 * at a disadvantage, for as many of the ways of it as it has learnt and may bend a spell at once: which way first, and
 * then for whom. One that goes off a while after it was cast is bent no way it was not then (see {@link bendAhead}).
 */
export function bendAgainst(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  asked: SaveAsked,
  taken: readonly Fighter[],
  draw: Draw
): Beat[] {
  const beats: Beat[] = [];
  if (bendingsOf(caster).length < 1 || cast.spell.notSpell) return beats;
  const others = taken.filter((one) => one !== caster && !one.dead && !one.gone);
  const spares = sparedByItself(caster, others);
  const hardens = hardenedByItself(battle, caster, cast, asked, others);
  const layOn = (way: (typeof FOR_SOME)[number], ones: readonly Fighter[]): Beat[] =>
    ones.flatMap((one) => laysOn(battle, caster, cast, one, way, draw));
  const likedFor = (way: (typeof FOR_SOME)[number]): Fighter[] =>
    way === 'careful' ? spares : hardens ? [hardens] : [];
  if (cast.isLate) {
    return FOR_SOME.filter((way) => isBent(cast, way)).flatMap((way) =>
      layOn(way, whomFor(battle, caster, way, others, likedFor(way)))
    );
  }
  for (;;) {
    const bents = FOR_SOME.flatMap((way) => (others.length > 0 ? (mayBend(battle, caster, cast, way) ?? []) : []));
    if (bents.length < 1) return beats;
    const options = bents.map((bent) => optionOf(caster, bent));
    const itself = (): string =>
      bents.find(({ way }) => (way === 'careful' ? spares.length > 0 : hardens !== undefined))?.way ?? PASS;
    const pick = decide(battle, caster, aboutCast(caster, cast), options, itself);
    const bent = bents.find((one) => bendIdOf(one) === pick);
    if (!bent || (bent.way !== 'careful' && bent.way !== 'heightened')) return beats;
    const { way } = bent;
    const picked = whomFor(battle, caster, way, others, likedFor(way));
    if (picked.length < 1) return beats;
    bendNow(caster, cast, bent);
    beats.push(bentBeat(caster, cast, way), ...layOn(way, picked));
  }
}

/** What a caster is asked about as it settles on how a spell is cast. */
export function aboutCast(caster: Fighter, { spell, level }: Pick<SpellCast, 'spell' | 'level'>): AskAbout {
  return { is: 'casts', who: caster.id, name: spell.name, ...(level > 0 ? { level } : {}) };
}

/**
 * Has a caster bend a spell, as it has rolled what that deals, to roll the worst of the dice again, as many of them as
 * it may, whatever they come up now. One left to itself does so where that is worth enough to all it is dealt to.
 */
export function empowering(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  draw: Draw,
  tell: (beat: Beat) => void
): OnRolls | undefined {
  if (!bendingsOf(caster).some(({ way }) => way === 'empowered')) return undefined;
  return (throws, at = 1) => {
    const bent = mayBend(battle, caster, cast, 'empowered');
    const dice = throws.flatMap(({ faces, sides }, roll) => faces.map((face, nth) => ({ roll, nth, face, sides })));
    const short = ({ face, sides }: (typeof dice)[number]): number => (sides + 1) / 2 - face;
    const worst = dice
      .filter((one) => short(one) > 0)
      .sort((a, b) => short(b) - short(a))
      .slice(0, mostOf(caster));
    if (!bent || worst.length < 1) return throws;
    const name = BEND_NAMES.empowered;
    const about: AskAbout = {
      is: 'damage',
      who: caster.id,
      name: cast.spell.name,
      faces: dice.map(({ face }) => face),
      total: throws.reduce((sum, { total }) => sum + total, 0),
    };
    const option = { id: name, name, dice: diceAgain(worst), left: usesLeftOf(caster, bent.pool) };
    const gain = worst.reduce((sum, one) => sum + short(one), 0) * at;
    const pick = decide(battle, caster, about, [option], () => (gain >= WORTH_ROLLING ? name : PASS));
    if (pick !== name) return throws;
    bendNow(caster, cast, bent);
    tell(bentBeat(caster, cast, 'empowered'));
    return throws.map((thrown, roll): DamageThrown => {
      const again = new Set(worst.filter((one) => one.roll === roll).map(({ nth }) => nth));
      const faces = thrown.faces.map((face, nth) => (again.has(nth) ? rollDie(thrown.sides, draw) : face));
      return { ...thrown, faces, total: thrown.total + sumOf(faces) - sumOf(thrown.faces) };
    });
  };
}

function sumOf(faces: readonly number[]): number {
  return faces.reduce((sum, face) => sum + face, 0);
}

/** Some dice put as the books write them, those of one kind of die together. */
function diceAgain(dice: readonly { readonly sides: number }[]): string {
  const kinds = [...new Set(dice.map(({ sides }) => sides))];
  return kinds.map((sides) => `${dice.filter((one) => one.sides === sides).length}d${sides}`).join('+');
}

/** Takes off everybody how they were to meet the saves of a spell, once none of it is left on them or about. */
export function letMarksGo(battle: Battle, caster: Fighter, spell: string): void {
  const isAbout = battle.standing.some((one) => one.spell === spell && one.from === caster.id);
  if (isAbout) return;
  for (const one of battle.fighters) {
    if (one.effects.some(({ name, from }) => name === spell && from === caster.id)) continue;
    one.effects = one.effects.filter(({ from, boon }) => !(from === caster.id && boon?.meets?.spell === spell));
  }
}

/** How many of its foes a spell is dealt to, for what rolling its dice again is worth. */
export function foesAmong(battle: Battle, caster: Fighter, ones: readonly Fighter[]): number {
  const foes = foesOf(battle, caster);
  return ones.filter((one) => foes.includes(one)).length;
}
