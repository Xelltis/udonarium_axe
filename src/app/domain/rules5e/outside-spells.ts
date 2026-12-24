import { controlSphere, maySendSphere } from '@axe/domain/rules5e/annihilation';
import type { Battle, Beat, Fighter, KeptWhen, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { isOnStone } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { changeSky, type SkySide } from '@axe/domain/rules5e/controlled-sky';
import { mayRaiseDome } from '@axe/domain/rules5e/domes';
import { DOOR_WORKS, type DoorWork, type DoorWrought, mayWorkAt, workAt } from '@axe/domain/rules5e/door-spells';
import { FARE_WORKS, type FareWork, workOnFare } from '@axe/domain/rules5e/fare-spells';
import { mayForbid } from '@axe/domain/rules5e/forbidden-ground';
import { giveGoods, goodsLeft } from '@axe/domain/rules5e/gear-held';
import { inscribe, mayInscribeAt } from '@axe/domain/rules5e/glyphs';
import { type EffectFrom, inflict } from '@axe/domain/rules5e/harm';
import { corpseToAsk, needsCorpse, noteAsked } from '@axe/domain/rules5e/informants';
import { leaveForJar } from '@axe/domain/rules5e/jar-settling';
import { lessonOf } from '@axe/domain/rules5e/lesson-books';
import { isStumpNear } from '@axe/domain/rules5e/lopping';
import { conjureGoods, fabricate, markable, markThing, mendOne } from '@axe/domain/rules5e/made-by-magic';
import { peerInto } from '@axe/domain/rules5e/orb-peering';
import { MIND_WORKS, type MindWork, workOnMinds } from '@axe/domain/rules5e/reading-minds';
import { ROUNDS_A_DAY } from '@axe/domain/rules5e/rounds';
import type { EffectArea, Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { keepOnItself } from '@axe/domain/rules5e/spells-kept';
import { stopTime } from '@axe/domain/rules5e/stopped-time';
import { type Asked, type Telling, tellOf } from '@axe/domain/rules5e/telling';
import { type Landing, mayTravel, mayTravelTo, type Travel, travel, TRAVELS } from '@axe/domain/rules5e/travelling';
import { uncurseThing } from '@axe/domain/rules5e/uncursing';
import { wardHouse } from '@axe/domain/rules5e/warded-house';
import { mayWater, mayWaterAt, WATER_WORKS, waterAt, type WaterWork } from '@axe/domain/rules5e/water-made';
import { mayWither, plantToWither, witherAt } from '@axe/domain/rules5e/withering';
import type { WonderSort } from '@axe/domain/rules5e/wonder-tables';

/**
 * What a spell does that is no matter of harm, healing or boons, but of the place its caster is in (see `castOutside`).
 */
export type Working =
  | { readonly does: 'tells'; readonly telling: Telling }
  | { readonly does: DoorWork | WaterWork }
  /** Has to do with what the party eats and drinks (see `workOnFare`). */
  | { readonly does: FareWork; readonly made?: { readonly food: number; readonly gallons: number } }
  /** What a die settles by a table of the thing that does it (see `castWonder`). */
  | { readonly does: 'wonders'; readonly by: WonderSort }
  /** So many of some goods, that whoever does it has from then on. */
  | { readonly does: 'yields'; readonly goods: string; readonly count?: number; readonly pouch?: true }
  /** What nothing here does, but whoever runs the adventure says what comes of. */
  | { readonly does: 'judged' }
  /** Carries what its caster says in words to somebody, or keeps it to be said later (see `Spell.says`). */
  | { readonly does: 'says' }
  /** Lets out whoever is in a bottle (see `uncork`), and draws a card that has something befall one (see `drawFate`). */
  | { readonly does: 'uncorks' | 'draws' }
  /** Has the sphere of annihilation go where it is pointed (see `controlSphere`). */
  | { readonly does: 'sends' }
  /** Looks into an orb for power over it (see `peerInto`), and has whoever read a book be the better for it. */
  | { readonly does: 'peers' | 'teaches' }
  /** Has to do with the minds about its caster, as long as it lasts (see `workOnMinds`). */
  | { readonly does: MindWork }
  | { readonly does: 'jars' | 'stops' }
  /** Opens a dwelling out of the world, for so many days shared out among those who stay there where that is told. */
  | { readonly does: 'dwells'; readonly days?: number; readonly rope?: true }
  /** Conjures up goods for so many rounds, makes some out of raw stuff, or mends one (see `made-by-magic`). */
  | { readonly does: 'conjures'; readonly goods: string; readonly rounds: number }
  | { readonly does: 'fabricates' | 'mends' | 'marks' | 'wards' }
  /** Changes one thing of the weather by a stage (see `changeSky`). */
  | { readonly does: 'weathers'; readonly side: SkySide; readonly by: 1 | -1 }
  /** Ends the hold something cursed has on whoever is attuned to it (see `uncurseThing`). */
  | { readonly does: 'looses'; readonly item: string }
  /** Kills a plant that is no creature (see `witherAt`). */
  | { readonly does: 'withers' }
  /**
   * A glyph put on the ground, which `glows` on for so many rounds once it has gone off, or is over with that; or one
   * that `keeps` another spell, of no higher a level than its own slot, to let loose as it goes off.
   */
  | { readonly does: 'inscribes'; readonly glows?: number; readonly keeps?: true }
  /** Another spell, of so high a level at the `most`, kept to take effect on its caster (see `keepOnItself`). */
  | { readonly does: 'keeps'; readonly most: number }
  /** Hallowing a place to come back to may be done only at a temple by one of the books (`temple`). */
  | { readonly does: Travel; readonly temple?: true };

/** What came of such a spell: to the door or the wall at a cell, or of where it took its caster and those with it. */
export type Wrought =
  | { readonly is: DoorWrought; readonly at: number }
  /** A door or bars somebody eats a way through, and those gone by it. */
  | { readonly is: 'eats' | 'eaten'; readonly at: number }
  /** Rain that fell, or fog that is gone, about a cell. */
  | { readonly is: 'rained' | 'dried'; readonly at: number }
  /** So much food and water made, water alone, or whatever was bad in either gone about a cell. */
  | { readonly is: 'fed'; readonly food: number; readonly gallons: number }
  | { readonly is: 'poured'; readonly gallons: number }
  | { readonly is: 'purified'; readonly at: number }
  /** So many of some goods come to hand, and what whoever runs the adventure is to say what comes of. */
  | { readonly is: 'yielded'; readonly goods: string; readonly count: number }
  | { readonly is: 'judged' | 'taught' }
  /** Goods conjured up being gone again, and somebody worn out by a wish for so many days, or for good. */
  | { readonly is: 'faded'; readonly goods: string }
  | { readonly is: 'wornOut'; readonly days: number; readonly face: number; readonly lost?: true }
  /** Those asked for help being gone at once, not having been paid so many pieces of gold. */
  | { readonly is: 'unpaid'; readonly gold: number }
  /** A house warded: how many doors were locked by it. */
  | { readonly is: 'warded'; readonly doors: number }
  /** The weather changing by a stage in so many minutes. */
  | { readonly is: 'weather'; readonly side: SkySide; readonly stage: number; readonly minutes: number }
  /** Something said in words by a spell, for whoever runs the adventure to have answered. */
  | { readonly is: 'says'; readonly words: string }
  /** A plant that has withered and died where it stands. */
  | { readonly is: 'withered'; readonly at: number }
  /** A spell kept in another till something comes to pass, and one that takes effect now that it has. */
  | { readonly is: 'keeps'; readonly spell: string; readonly when: KeptWhen }
  | { readonly is: 'comesOff'; readonly spell: string }
  /** A glyph put at a cell, and one somebody has set off, who is told of as doing it. */
  | { readonly is: 'inscribed' | 'wentOff'; readonly at: number }
  | { readonly is: 'recalled' | 'hallowed' | 'rooted' | 'returned' | 'dwelling' }
  | { readonly is: 'left' | 'holy'; readonly many: number }
  /** So many of the dead somebody made rise that are under it for as long again as they were at first. */
  | { readonly is: 'reasserted'; readonly many: number }
  /** Time stopped for all others for so many turns in a row, still so with so many to come, or going on again. */
  | { readonly is: 'stopped' | 'stillStopped'; readonly turns: number }
  | { readonly is: 'resumed' }
  /** Somebody who turned into a wisp of cloud, or out of one (see `BoonGiven.cloud`). */
  | { readonly is: 'clouded' | 'unclouded' }
  /** Somebody raised from the dead in the body of a people, by what a die showed. */
  | { readonly is: 'reborn'; readonly face: number; readonly as: string }
  | { readonly is: 'teleported'; readonly how: Landing; readonly face: number; readonly miles?: number };

/** The ways of going that are pointed at where to go. */
const GOES_TO: readonly Travel[] = ['teleports', 'roots'];

/** What such a spell is pointed at: a place, anybody at all, or nothing. */
export type WorkingAsks = 'nothing' | 'place' | 'anyone';

/** What such a spell is pointed at, by what it does. */
export function asksOutside({ works }: Spell): WorkingAsks {
  if (works?.does === 'tells') {
    const { what } = works.telling;
    return what === 'omen' ? 'place' : what === 'spells' ? 'anyone' : 'nothing';
  }
  if (!works) return 'nothing';
  if (works.does === 'inscribes' || works.does === 'withers' || works.does === 'purifies') return 'place';
  if (works.does === 'readsMind') return 'anyone';
  if (works.does === 'wonders') return ['beans', 'patches'].includes(works.by) ? 'nothing' : 'place';
  if (works.does === 'sends') return 'place';
  return isDoorWork(works.does) || isWaterWork(works.does) || (isTravel(works.does) && GOES_TO.includes(works.does))
    ? 'place'
    : 'nothing';
}

/**
 * Whether such a spell would do anything where its caster is now; any other always is worth the casting. A hand of
 * magic opens doors and chests with no fight on alone, and time is stopped in one alone; and a part cut off is held to
 * where it was for one who has lost any alone; a cloud that needs a sky comes up under one alone; and ground is
 * forbidden where none of it is so already, and a plant withered where there is one; and food and drink are seen to with
 * no fight on.
 */
export function mayWork(battle: Battle, caster: Fighter, spell: Spell): boolean {
  if (spell.sky?.needed) return battle.ground.outdoors === true;
  if (spell.dome) return mayRaiseDome(battle, caster, spell);
  if (spell.forbids) return mayForbid(battle, caster, spell);
  if (spell.gives?.regrows === 0) return isStumpNear(battle, caster);
  if (spell.gives?.melded) return isOnStone(battle.ground) && caster.within === undefined;
  if (spell.needsLand && !isOnLand(battle, spell.needsLand)) return false;
  const does = spell.works?.does;
  if (does === 'handles' || (does && isFareWork(does))) return battle.leisure === true;
  if (does === 'stops') return !battle.leisure && caster.stopsTime === undefined;
  if (does === 'jars') return caster.outside === undefined;
  if (does === 'marks') return markable(battle, caster).length > 0;
  if (spell.works?.does === 'dwells' && spell.works.rope) return ROPES.some((id) => goodsLeft(battle, id) > 0);
  if (does === 'tells' && needsCorpse(spell)) return corpseToAsk(battle, caster) !== undefined;
  if (does === 'withers') return mayWither(battle, caster, spell);
  if (does && isWaterWork(does)) return mayWater(battle, does);
  return does === undefined || !isTravel(does) || mayTravel(battle, caster, spell, does);
}

/** The ropes a party may have that one end of is had to rise into the air. */
const ROPES: readonly string[] = ['rope', 'silk-rope'];

/** Whether there is about what a spell needs there to be: plants, ground nature made, or the open sky. */
function isOnLand({ ground, floor }: Battle, needs: NonNullable<Spell['needsLand']>): boolean {
  if (needs === 'outdoors') return ground.outdoors === true;
  const isNatural = floor?.natural === true || ground.outdoors === true;
  return isNatural || (needs === 'plants' && (ground.trees?.length ?? 0) > 0);
}

/** The cells such a spell may be pointed at from where its caster stands, or null for one pointed at none. */
export function placesOutside(battle: Battle, caster: Fighter, spell: Spell): ((cell: number) => boolean) | null {
  if (asksOutside(spell) !== 'place') return null;
  const { cells } = battle.ground;
  const does = spell.works?.does;
  if (does && isDoorWork(does)) return (cell) => mayWorkAt(battle, caster, spell, does, cell);
  if (does && (isWaterWork(does) || does === 'purifies')) return (cell) => mayWaterAt(battle, caster, spell, cell);
  if (does === 'inscribes') return (cell) => mayInscribeAt(battle, caster, spell, cell);
  if (does === 'withers') return (cell) => plantToWither(battle, caster, spell, cell) !== undefined;
  if (does && isTravel(does)) return (cell) => mayTravelTo(battle, caster, does, cell);
  if (does === 'wonders') return (cell) => mayWaterAt(battle, caster, spell, cell);
  if (does === 'sends') return (cell) => maySendSphere(battle, caster, spell, cell);
  return (cell) => cell >= 0 && cell < cells.length;
}

function isDoorWork(does: Working['does']): does is DoorWork {
  return (DOOR_WORKS as readonly string[]).includes(does);
}

function isWaterWork(does: Working['does']): does is WaterWork {
  return (WATER_WORKS as readonly string[]).includes(does);
}

function isFareWork(does: Working['does']): does is FareWork {
  return (FARE_WORKS as readonly string[]).includes(does);
}

function isMindWork(does: Working['does']): does is MindWork {
  return (MIND_WORKS as readonly string[]).includes(does);
}

function isTravel(does: Working['does']): does is Travel {
  return (TRAVELS as readonly string[]).includes(does);
}

/** What a spell that is of use outside of a fight is pointed at as it is cast. */
export interface OutsideAim {
  readonly at?: number;
  readonly target?: string;
  /** What its caster asks it, where it answers questions (see `askingOf`). */
  readonly asked?: Asked;
}

/** What comes of a spell that is of use outside of a fight, on the whole, as it is cast. */
export function castOutside(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  {
    from,
    left,
    area,
    standing,
  }: {
    readonly from: EffectFrom;
    readonly left: StandingSpell;
    readonly area?: EffectArea;
    /** The spell as it goes on, where its caster does something by it again. */
    readonly standing?: StandingSpell;
  },
  { at, target, asked }: OutsideAim,
  draw: Draw
): Beat[] {
  const { beats, stands } = strain(battle, caster, cast, from, draw);
  if (!stands) return beats;
  const { works } = cast.spell;
  const does = works?.does;
  if (works?.does === 'conjures') return [...beats, ...conjureGoods(battle, caster, works.goods, works.rounds)];
  if (works?.does === 'fabricates') return [...beats, ...fabricate(battle, caster, cast.spell.id)];
  if (works?.does === 'mends') return [...beats, ...mendOne(battle, caster, cast.spell.id)];
  if (works?.does === 'marks') return [...beats, ...markThing(battle, caster, cast.spell.id)];
  if (works?.does === 'wards') return [...beats, ...wardHouse(battle, caster, cast.spell, left)];
  if (works?.does === 'weathers') return [...beats, ...changeSky(battle, caster, cast.spell.id, left, works, draw)];
  if (works?.does === 'dwells') {
    battle.standing = battle.standing.filter(({ spell, from: by }) => by !== caster.id || spell !== cast.spell.id);
    const guests = battle.fighters.filter(({ side, dead, gone }) => side === caster.side && !dead && !gone);
    const turns = works.days ? Math.floor(works.days / Math.max(1, guests.length)) * ROUNDS_A_DAY : left.turns;
    battle.standing.push({ ...left, turns, centre: caster.at, dwelling: true });
    return [...beats, { is: 'works', who: caster.id, name: cast.spell.id, wrought: { is: 'dwelling' } }];
  }
  if (does === 'inscribes') {
    return at === undefined ? beats : [...beats, ...inscribe(battle, caster, left, at, { asked, keeps: cast.keeps })];
  }
  if (does === 'keeps') return [...beats, ...keepOnItself(battle, caster, cast, left.turns, asked)];
  if (does === 'jars') return [...beats, ...leaveForJar(battle, caster, left, draw)];
  if (does === 'stops') return [...beats, ...stopTime(battle, caster, cast.spell.id, draw)];
  if (works?.does === 'yields') {
    const { goods, count = 1, pouch } = works;
    if (pouch) battle.pouch = { ...battle.pouch, [goods]: (battle.pouch?.[goods] ?? 0) + count };
    else giveGoods(battle, goods, count);
    return [...beats, { is: 'works', who: caster.id, name: cast.spell.id, wrought: { is: 'yielded', goods, count } }];
  }
  if (works?.does === 'sends') return [...beats, ...controlSphere(battle, caster, at, draw)];
  if (works?.does === 'peers') return [...beats, ...peerInto(battle, caster, cast.spell.id, draw)];
  if (works?.does === 'teaches') {
    const ability = lessonOf(cast.spell.id);
    const learnt = ability ? [{ who: caster.id, id: `gift-of-a-book/${ability}`, as: 'learnt' }] : [];
    battle.gearCame = [...(battle.gearCame ?? []), ...learnt];
    return [...beats, { is: 'works', who: caster.id, name: cast.spell.id, wrought: { is: 'taught' } }];
  }
  if (works?.does === 'says') {
    const words = asked?.words[0]?.trim();
    const wrought: Wrought = words ? { is: 'says', words } : { is: 'judged' };
    return [...beats, { is: 'works', who: caster.id, name: cast.spell.id, wrought }];
  }
  if (works?.does === 'judged') {
    return [...beats, { is: 'works', who: caster.id, name: cast.spell.id, wrought: { is: 'judged' } }];
  }
  if (does === 'withers') return at === undefined ? beats : [...beats, ...witherAt(battle, caster, cast.spell, at)];
  if (cast.spell.works?.does === 'looses') return [...beats, ...uncurseThing(battle, caster, cast.spell.works.item)];
  if (does && isDoorWork(does)) {
    return at === undefined ? beats : [...beats, ...workAt(battle, caster, cast.spell, does, at, left)];
  }
  if (does && isWaterWork(does)) {
    const isPut = area !== undefined && at !== undefined && mayWaterAt(battle, caster, cast.spell, at);
    return isPut ? [...beats, ...waterAt(battle, caster, cast.spell, does, area, at, draw)] : beats;
  }
  if (does && isFareWork(does)) return [...beats, ...workOnFare(battle, caster, cast, does, at)];
  if (does && isTravel(does)) return [...beats, ...travel(battle, caster, cast.spell, does, at, { from, left }, draw)];
  const on = { at, target: target === undefined ? undefined : fighterOf(battle, target), asked };
  if (does && isMindWork(does)) {
    const minds = { on: standing ?? left, target: on.target, from };
    return [...beats, ...workOnMinds(battle, caster, cast.spell, does, minds, draw)];
  }
  if (needsCorpse(cast.spell)) noteAsked(battle, caster, cast.spell.id);
  if (standing && cast.spell.works?.does === 'tells' && cast.spell.works.telling.what === 'auras')
    standing.looked = true;
  return [...beats, ...tellOf(battle, caster, cast.spell, on, draw)];
}

/**
 * The save a spell asks of its own caster as it is cast, and what failing it does (see `Spell.strains`): nothing else
 * comes of the spell then.
 */
function strain(
  battle: Battle,
  caster: Fighter,
  { spell, known }: SpellCast,
  from: EffectFrom,
  draw: Draw
): { readonly beats: Beat[]; readonly stands: boolean } {
  if (!spell.strains) return { beats: [], stands: true };
  const { save, dc, fail } = spell.strains;
  if (known.sure) return { beats: [{ is: 'saveSure', who: caster.id, name: spell.id, ability: save }], stands: true };
  const { made, beat } = rollSave(battle, caster, save, dc, { name: spell.id, by: caster.id, spell: true }, draw);
  if (made) return { beats: [beat], stands: true };
  return {
    beats: [beat, ...inflict(battle, caster, caster, fail, from, { magical: true }, draw)],
    stands: false,
  };
}
