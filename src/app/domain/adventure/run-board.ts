import { adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { goodsOfOldSeat } from '@axe/domain/adventure/goods-at-first';
import { ownCreatureOf } from '@axe/domain/adventure/own-hero';
import { feetAloft } from '@axe/domain/adventure/piece-floats';
import { type RulesField, rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { type BookKey, readRulesKey } from '@axe/domain/adventure/rules-key';
import type { Ailing } from '@axe/domain/adventure/run-ailments';
import { readRunCamp, type RunCamp, writeRunCamp } from '@axe/domain/adventure/run-camp';
import { climeOf } from '@axe/domain/adventure/run-clime';
import { gearAtWork, gearIdle, wear } from '@axe/domain/adventure/run-gear';
import {
  cladBy,
  coinsIn,
  COPPER_A_GOLD,
  readRunPouch,
  type RunPouch,
  withCoins,
  writeRunPouch,
} from '@axe/domain/adventure/run-pouch';
import {
  type FighterKept,
  readFightersKept,
  readMarks,
  readRunBands,
  readRunFight,
  readRunOptions,
  readRunStanding,
  readRunWorn,
  type RunBand,
  type RunFight,
} from '@axe/domain/adventure/run-records';
import { seatRiders } from '@axe/domain/adventure/run-riding';
import { readRunSnares } from '@axe/domain/adventure/run-snares';
import { beOutside, housingOf, pouchAsWorn } from '@axe/domain/adventure/run-souls';
import { DAY_S, readRunTime, ROUND_S } from '@axe/domain/adventure/run-time';
import { isSpared } from '@axe/domain/adventure/spared-foes';
import type { Kit } from '@axe/domain/adventure/starting-kit';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { barded } from '@axe/domain/rules5e/barding';
import {
  type Battle,
  type BattleSide,
  type Bestiary,
  type EffectOn,
  type Fighter,
  fighterFrom,
  flies,
  freshTurn,
  groundFilledBy,
  type StandingSpell,
} from '@axe/domain/rules5e/battle';
import { type BattleGround, FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { beInShape } from '@axe/domain/rules5e/changing';
import { asChosen } from '@axe/domain/rules5e/choosing-afresh';
import { underSkyHeld } from '@axe/domain/rules5e/controlled-sky';
import { oweNothing } from '@axe/domain/rules5e/fare';
import type { ClothesOver } from '@axe/domain/rules5e/gear-armour';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import { growInto } from '@axe/domain/rules5e/growing';
import { FALLEN } from '@axe/domain/rules5e/harm';
import { isHooved } from '@axe/domain/rules5e/hooves';
import { stateGiven } from '@axe/domain/rules5e/item-charges';
import { lairOf } from '@axe/domain/rules5e/lairs';
import { NO_LIGHTS } from '@axe/domain/rules5e/lamps';
import { clothesAmong, withGear } from '@axe/domain/rules5e/magic-items';
import { hasRestingPlace, recoverFromEscape } from '@axe/domain/rules5e/misty-escape';
import { trulyOf } from '@axe/domain/rules5e/own-shapes';
import { openingOf } from '@axe/domain/rules5e/passages';
import { beRidden } from '@axe/domain/rules5e/possessing';
import { LAY_ON_HANDS_POOL } from '@axe/domain/rules5e/roles/paladin';
import {
  asRulesEdition,
  CELLS_OF_SIZE,
  type Creature,
  type RulesEdition,
  type Spell,
  TRUE_SHAPE,
} from '@axe/domain/rules5e/rules-data';
import { shapedOf } from '@axe/domain/rules5e/shapes';
import { feverOn } from '@axe/domain/rules5e/sicknesses';
import { groundAfter, type Snare } from '@axe/domain/rules5e/snares';
import { wearsPlainly } from '@axe/domain/rules5e/stilled-magic';
import { bestiaryOf } from '@axe/domain/rules5e/summon-blocks';
import { tidedBy } from '@axe/domain/rules5e/tides';
import { paceKept } from '@axe/domain/rules5e/travel-pace';
import { walkOf } from '@axe/domain/rules5e/wearing';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** What the rules know that a piece does not say itself. */
export interface BoardRules {
  /**
   * The monsters of the books, for what spells call up or turn somebody into; none where there are no books at hand.
   */
  readonly monsters?: readonly Creature[];
  /** What somebody is by the books, in the clothes that are told where any are, and not in those of its pack. */
  creatureOf(key: BookKey, clothes?: ClothesOver): Creature | undefined;
  spellOf(id: string): Spell | undefined;
  /** Every spell of the books; none where there are no books at hand. */
  readonly spells?: readonly Spell[];
}

/** One of those an adventure is about: its piece, and what the rules make of it as it stands. */
export interface RunCast {
  /** The mark its piece goes by, which is also its name in a fight. */
  readonly mark: string;
  readonly piece: GameCharacter;
  /** The band it belongs to, or null for one of the party and for whatever goes with it. */
  readonly band: RunBand | null;
  /** Whether it goes with the party but is no hero of it, as one a spell called up is and an animal it bought. */
  readonly ally: boolean;
  readonly fighter: Fighter;
}

/**
 * Everybody of an adventure who stands on its floor, the party first. One whose piece is gone, stands
 * elsewhere, or is nothing the rules know of, is left out.
 *
 * Where it stands and its hit points are read off the piece and its sheet, where anybody may have
 * changed them by hand, and how high up it is off the piece of one that flies; the rest is what was kept of it.
 */
export function castOf(
  run: DungeonRun,
  pieces: readonly GameCharacter[],
  grid: CellGrid,
  rules: BoardRules
): RunCast[] {
  const named = piecesByKey(pieces);
  const kept = readFightersKept(run.fighters);
  const pouch = readRunPouch(run.pouch);
  const edition = asRulesEdition(run.edition);
  const bestiary = bestiaryOf(rules.monsters ?? [], edition);
  const cast: RunCast[] = [];
  const ownOf = (mark: string): Creature | undefined => {
    const piece = named.get(mark);
    const was = kept[mark];
    const called = piece && was?.called ? bestiary.of(was.called) : undefined;
    const gear = gearAtWork(pouch, was?.leftBy ?? mark, edition);
    return called
      ? asTheSheetHasIt(piece!, withGear(called, gear, edition))
      : piece && creatureOfPiece(piece, rules, gear, cladBy(pouch, mark));
  };
  const housing = housingOf({ kept, ownOf, edition, standing: standingOf(run), spellOf: rules.spellOf, pouch });
  const take = (mark: string, side: BattleSide, band: RunBand | null, ally = false): void => {
    const piece = named.get(mark);
    const was = kept[mark];
    const own = ownOf(mark);
    const creature = own && housing(mark, own);
    if (!piece || !creature || piece.location.name !== 'table') return;
    const at = cellOf(piece, grid);
    if (at < 0) return;
    const asKept = fighterOfPiece(piece, mark, side, creature, at, rules.spellOf, was);
    if (flies(asKept) && (asKept.up ?? 0) >= 0) asKept.up = feetAloft(piece, grid.sizePx) || undefined;
    const clad = cladBy(pouch, mark);
    if (clad.length > 0) asKept.clad = clad;
    const fighter = asItsWillIs(inItsShape(asKept, bestiary, edition));
    growInto(fighter, edition);
    wearsPlainly(fighter);
    if (fighter.stilled) beInShape(fighter, fighter.shift, edition);
    beOutside(fighter, own, rules.spellOf);
    cast.push({ mark, piece, band, ally, fighter });
  };
  for (const mark of readMarks(run.heroes)) take(mark, 'party', null);
  for (const mark of readMarks(run.allies)) take(mark, 'party', null, true);
  for (const band of readRunBands(run.bands)) for (const mark of band.pieces) take(mark, 'foes', band);
  for (const { fighter } of cast) {
    const on = fighter.effects.find(({ rides }) => rides);
    const rider = on && cast.find(({ mark }) => mark === on.from);
    if (rider) beRidden(fighter, rider.fighter, edition);
    const told = fighter.effects.find(({ commanded }) => commanded);
    fighter.master = cast.find(({ mark }) => mark === told?.from)?.fighter;
  }
  seatRiders(cast);
  return cast;
}

/**
 * A fighter on the side it fights for: the other than its own while another's will has taken its own, unless that is
 * only where the other is near, which its first turn tells (see `takeSide`); and neither, gone berserk.
 */
function asItsWillIs(fighter: Fighter): Fighter {
  const isWild = fighter.effects.some(({ wild }) => wild);
  if (!isWild && !fighter.effects.some((one) => one.sways && one.swaysWithin === undefined)) return fighter;
  fighter.home = fighter.side;
  fighter.side = isWild ? 'wild' : fighter.side === 'party' ? 'foes' : 'party';
  return fighter;
}

/** A fighter in the shape it was kept in, where it was in another than its own and the books still have that. */
function inItsShape(fighter: Fighter, bestiary: Bestiary, edition: RulesEdition): Fighter {
  const form = fighter.form && bestiary.of({ id: fighter.form.id });
  if (!fighter.form || !form) {
    delete fighter.form;
    fighter.effects = fighter.effects.filter((one) => !one.shapes);
    return fighter;
  }
  const { shift } = fighter;
  fighter.unshaped = trulyOf(fighter);
  fighter.creature = shapedOf(fighter.unshaped, form, fighter.form, edition);
  fighter.span = CELLS_OF_SIZE[form.size];
  fighter.unshifted = undefined;
  beInShape(fighter, shift, edition);
  return fighter;
}

/**
 * What a piece is by the rules as its sheet stands now and with what it wears, the tack an animal of the party's is
 * `clad` in among that, or undefined for one they say nothing of: one of the books' with the numbers changed by hand, or
 * a character of somebody's own.
 *
 * The sheet of one of the books' is written with what it wears on it, so the numbers read off it count that
 * already. Nobody writes over the sheet of somebody's own, so what they wear is added to what that says.
 */
export function creatureOfPiece(
  piece: GameCharacter,
  rules: Pick<BoardRules, 'creatureOf'>,
  worn: readonly string[] = [],
  clad: readonly string[] = []
): Creature | undefined {
  const key = readRulesKey(piece.rulesKey);
  if (!key) return undefined;
  if ('own' in key) return withGear(ownCreatureOf(piece), worn, key.edition);
  const creature = creatureClad(rules, key, { gear: worn, clad });
  return creature && asTheSheetHasIt(piece, creature);
}

/** What one of the books' has on it: magic things, tack, and clothes besides in place of what its pack has it wear. */
export interface HasOn {
  readonly gear?: readonly string[];
  readonly clad?: readonly string[];
  readonly clothes?: ClothesOver;
}

/**
 * What the books make of one of theirs with some things on: in its clothes first, those that are magic among them, and
 * then with the magic of all of it.
 */
export function creatureClad(
  rules: Pick<BoardRules, 'creatureOf'>,
  key: BookKey,
  { gear = [], clad = [], clothes = {} }: HasOn
): Creature | undefined {
  const creature = rules.creatureOf(key, { ...clothesAmong(gear), ...clothes });
  return creature && withGear(barded(creature, clad, key.edition), gear, key.edition);
}

/** Those of a party something magic may be for: its adventurers, and what goes with it on hooves (see `isHooved`). */
export function equippedOf(cast: readonly Pick<RunCast, 'band' | 'ally' | 'fighter'>[]): Creature[] {
  return cast.flatMap(({ band, ally, fighter: { creature } }) =>
    band || (ally && !isHooved(creature)) ? [] : [creature]
  );
}

/** The cell of a grid a piece stands on by its top left corner, or -1 for one off the board. */
export function cellOf(piece: Pick<GameCharacter, 'location'>, grid: CellGrid): number {
  const { x, y } = piece.location;
  return cellIndexOf(grid, Math.round(x / grid.sizePx), Math.round(y / grid.sizePx));
}

/** What spells have left standing on the floor of an adventure, in a fight or with none on. */
export function standingOf(run: DungeonRun): readonly StandingSpell[] {
  return readRunFight(run.fight)?.standing ?? readRunStanding(run.standing);
}

/** The fight of an adventure as it stands, those in it in the order they act in; everybody where none is going on. */
export function battleOf(
  run: DungeonRun,
  cast: readonly RunCast[],
  ground: BattleGround,
  rules: BoardRules,
  round: number
): Battle {
  const fight = readRunFight(run.fight);
  const fighters = cast.map(({ fighter }) => fighter);
  const byMark = new Map(fighters.map((fighter) => [fighter.id, fighter]));
  const pouch = readRunPouch(run.pouch);
  const standing = standingOf(run).map((one) => ({ ...one }));
  const snares = [...readRunSnares(run.snares), ...standing.flatMap((one) => openingOf(one) ?? [])];
  const worn = readRunWorn(run.worn);
  const options = readRunOptions(run.options);
  const { ailments, madness, beastsMet, supplies } = options;
  const { larder, lights, ice, pace = 'plain' } = readRunCamp(run.camp);
  const { now } = readRunTime(run.storyTime);
  const clime = climeOf(options, adventureZoneOf(run.zone), now);
  if (!supplies) fighters.forEach(oweNothing);
  const sky = underSkyHeld(standing, ground, clime);
  const battle: Battle = {
    edition: asRulesEdition(run.edition),
    ground: tidedBy(groundFilledBy(groundAfter(sky.ground, snares), standing, rules.spellOf), standing, rules.spellOf),
    fighters: fight ? fight.order.flatMap((mark) => byMark.get(mark) ?? []) : fighters,
    about: fight ? fighters.filter(({ id }) => !fight.order.includes(id)) : [],
    standing,
    snares,
    worn,
    pouch: { ...pouch.items },
    ...(pouch.kept ? { pouchKept: pouch.kept } : {}),
    idleGear: gearIdle(pouchAsWorn(pouch, readFightersKept(run.fighters)), asRulesEdition(run.edition)),
    purse: coinsIn(pouch) / COPPER_A_GOLD,
    goods: pouch.goods ?? goodsOfCast(cast, asRulesEdition(run.edition), rules),
    ...(supplies && larder ? { larder } : {}),
    ...(lights ? { lights: { ...lights, ...(supplies ? {} : { endless: true as const }) } } : {}),
    ...(sky.clime ? { clime: sky.clime } : {}),
    ...(ice?.floor === run.floor ? { iceBears: { ...ice.bears } } : {}),
    toMidnight: Math.ceil((DAY_S - (now % DAY_S)) / ROUND_S),
    dropped: fight?.dropped ? [...fight.dropped] : [],
    round,
    turn: fight?.who ?? '',
    ...(fight ? { order: fight.order } : {}),
    ...(madness ? { maddens: true as const } : {}),
    ...(ailments ? { taints: true as const } : {}),
    ...(beastsMet ? { meets: true as const } : {}),
    spellOf: rules.spellOf,
    ...(rules.spells ? { book: rules.spells } : {}),
    bestiary: bestiaryOf(rules.monsters ?? [], asRulesEdition(run.edition)),
    redress: (fighter, clothes, taken) => redressed(cast, pouch, rules, fighter, { clothes, taken }),
  };
  return fight ? battle : { ...battle, pace: paceKept(battle, pace) };
}

/**
 * What somebody of a cast is with some clothes on in place of what its pack has it wear, and with something magic it takes
 * up: with a plain shield told of or none, whatever magic one it had is off it (see `Battle.redress`).
 */
function redressed(
  cast: readonly RunCast[],
  pouch: RunPouch,
  rules: BoardRules,
  fighter: Fighter,
  { clothes, taken }: { readonly clothes: ClothesOver; readonly taken?: string }
): Creature | undefined {
  const piece = cast.find(({ mark }) => mark === fighter.id)?.piece;
  const key = readRulesKey(piece?.rulesKey);
  if (!piece || !key || !('role' in key)) return undefined;
  const { edition } = key;
  const gearIn = (one: RunPouch): string[] => gearAtWork(one, fighter.id, edition);
  const held = taken === undefined ? pouch : (wear(pouch, fighter.id, taken, edition)?.pouch ?? pouch);
  const isPlainly = clothes.shield !== undefined && taken === undefined;
  const now = gearIn(held).filter((id) => !(isPlainly && clothesAmong([id]).shield));
  const [was, is] = [
    creatureClad(rules, key, { gear: gearIn(pouch) }),
    creatureClad(rules, key, { gear: now, clothes }),
  ];
  return was && is && asChosen(asTheSheetHasIt(piece, is, was), fighter, rules.spellOf);
}

/** What the party of an adventure nobody wrote that down for is taken to have (see `goodsOfOldSeat`). */
function goodsOfCast(cast: readonly RunCast[], edition: RulesEdition, rules: BoardRules): Goods {
  const party = cast.flatMap(({ piece, band, ally }) => {
    const key = band || ally ? null : readRulesKey(piece.rulesKey);
    return key ? [{ key, creature: 'own' in key ? undefined : rules.creatureOf(key) }] : [];
  });
  return goodsOfOldSeat(party, edition, rules.spellOf);
}

/**
 * Writes down what is to be kept of everybody in a fight, of what they share, and of the fight itself. Whoever
 * came into it since it was read, as one a spell called up does, is written among those in it.
 */
export function keepBattle(run: DungeonRun, battle: Battle, fight: RunFight): void {
  const came = battle.fighters.flatMap(({ id }) => (fight.order.includes(id) ? [] : [id]));
  const order = came.length > 0 ? [...fight.order, ...came] : fight.order;
  const dropped = battle.dropped?.length ? battle.dropped : undefined;
  const text = JSON.stringify({ ...fight, order, standing: battle.standing, dropped } satisfies RunFight);
  keepFighters(run, battle.fighters);
  keepCarried(run, battle);
  if (battle.snares) keepSnares(run, battle.snares);
  keepWorn(run, battle.worn);
  if (run.fight !== text) run.fight = text;
  keepStanding(run, []);
}

/** Writes down what spells have left on the floor with no fight going on, nothing while one is. */
export function keepStanding(run: DungeonRun, standing: readonly StandingSpell[]): void {
  const text = standing.length > 0 && !run.fight ? JSON.stringify(standing) : '';
  if (run.standing !== text) run.standing = text;
}

/** Writes down what spells have left standing on the floor, in the fight going on or with none on. */
export function changeStanding(run: DungeonRun, standing: readonly StandingSpell[]): void {
  const fight = readRunFight(run.fight);
  if (fight) run.fight = JSON.stringify({ ...fight, standing } satisfies RunFight);
  else keepStanding(run, standing);
}

/**
 * Writes down how the traps of a floor stand, but for the ways spells opened down through it, which stand with those.
 */
export function keepSnares(run: DungeonRun, snares: readonly Snare[]): void {
  const set = snares.filter(({ kind }) => kind !== 'opening');
  const text = set.length > 0 ? JSON.stringify(set) : '';
  if (run.snares !== text) run.snares = text;
}

/** Writes down how much what stands about the floor was worn by blows (see `Battle.worn`). */
export function keepWorn(run: DungeonRun, worn: Battle['worn'] = {}): void {
  const text = Object.keys(worn).length > 0 ? JSON.stringify(worn) : '';
  if (run.worn !== text) run.worn = text;
}

/** Writes down what is left of what the party carries after a fight, or anything done with no fight on, used it. */
export function keepCarried(
  run: DungeonRun,
  {
    pouch,
    purse,
    goods,
    larder,
    lights,
    iceBears,
  }: Pick<Battle, 'pouch' | 'purse' | 'goods' | 'larder' | 'lights' | 'iceBears'>
): void {
  if (larder ?? lights ?? iceBears) {
    const { endless: _, ...left } = lights ?? NO_LIGHTS;
    keepCamp(run, {
      ...readRunCamp(run.camp),
      ...(larder ? { larder } : {}),
      ...(lights ? { lights: left } : {}),
      ...(iceBears ? { ice: { floor: run.floor, bears: iceBears } } : {}),
    });
  }
  if (!pouch && !goods && purse === undefined) return;
  const was = readRunPouch(run.pouch);
  const paid = purse === undefined ? was : withCoins(was, Math.round(purse * COPPER_A_GOLD));
  keepPouch(run, { ...paid, items: pouch ?? was.items, ...(goods ? { goods } : {}) });
}

/** What the country about the place of an adventure is like, for a party that is abroad in it. */
export function climeAbroad({ options, storyTime }: DungeonRun): Battle['clime'] {
  return climeOf(readRunOptions(options), {}, readRunTime(storyTime).now);
}

/** Writes down how the party goes about an adventure with no fight on. */
export function keepCamp(run: DungeonRun, camp: RunCamp): void {
  const text = writeRunCamp(camp);
  if (run.camp !== text) run.camp = text;
}

/** Writes down what the party carries. */
export function keepPouch(run: DungeonRun, pouch: RunPouch): void {
  const text = writeRunPouch(pouch);
  if (run.pouch !== text) run.pouch = text;
}

/**
 * Writes down where those of some foes just set out have their resting places, to whom it matters: where they stand.
 */
export function keepResting(
  run: DungeonRun,
  foes: readonly { readonly mark: string; readonly creature: Creature; readonly at: number }[]
): void {
  const resting = foes.filter(({ creature }) => hasRestingPlace(creature));
  if (resting.length < 1) return;
  const kept = readFightersKept(run.fighters);
  for (const { mark, at } of resting) kept[mark] = { ...kept[mark], rests: at };
  run.fighters = JSON.stringify(kept);
}

/**
 * Writes down where those of some foes just set out have their lair, to whom it matters: in some cells of the floor, or
 * nowhere on it where none are named.
 */
export function keepLairs(
  run: DungeonRun,
  foes: readonly { readonly mark: string; readonly creature: Creature; readonly cells: readonly number[] }[]
): void {
  const homed = foes.filter(({ creature }) => creature.lair);
  if (homed.length < 1) return;
  const kept = readFightersKept(run.fighters);
  for (const { mark, cells } of homed) kept[mark] = { ...kept[mark], lair: lairOf(cells) };
  run.fighters = JSON.stringify(kept);
}

/** Writes down which of some foes just set out carry the plague of the sewers, and which has the fever already. */
export function keepAiling(run: DungeonRun, { carriers, feverish }: Pick<Ailing, 'carriers' | 'feverish'>): void {
  if (carriers.length < 1 && feverish === undefined) return;
  const kept = readFightersKept(run.fighters);
  for (const mark of carriers) kept[mark] = { ...kept[mark], carries: 'sewer-plague' };
  if (feverish !== undefined) {
    const effects = [...(kept[feverish]?.effects ?? []), ...feverOn(feverish, asRulesEdition(run.edition))];
    kept[feverish] = { ...kept[feverish], effects };
  }
  run.fighters = JSON.stringify(kept);
}

/** The marks of those of some foes who got away as they were brought down, and are not beaten yet. */
export function escapedOf(run: DungeonRun): Set<string> {
  const kept = readFightersKept(run.fighters);
  return new Set(Object.keys(kept).filter((mark) => kept[mark].escaped !== undefined && !kept[mark].dead));
}

/** The marks of those of an adventure knocked out, or talked out of a fight, for as long as that lasts. */
export function sparedOf(run: DungeonRun): Set<string> {
  const kept = readFightersKept(run.fighters);
  return new Set(Object.keys(kept).filter((mark) => isSpared(kept[mark])));
}

/** Writes down what is to be kept of some of those an adventure is about. */
export function keepFighters(run: DungeonRun, fighters: readonly Fighter[]): void {
  const kept = readFightersKept(run.fighters);
  for (const fighter of fighters) kept[fighter.id] = keptOf(fighter);
  const text = JSON.stringify(kept);
  if (run.fighters !== text) run.fighters = text;
}

/** Writes down of those an adventure begins with that a night of rest lies behind them, and nothing else. */
export function keepRested(run: DungeonRun, marks: readonly string[]): void {
  const rested: FighterKept = { afresh: { after: 'longRest' } };
  run.fighters = JSON.stringify(Object.fromEntries(marks.map((mark) => [mark, rested])));
}

/**
 * Writes down how what somebody comes by and puts on right away stands, where that is not as good as new (see
 * `Kit.stands`).
 */
export function keepStands(run: DungeonRun, mark: string, { stands = {} }: Kit, edition: RulesEdition): void {
  if (Object.keys(stands).length < 1) return;
  const kept = readFightersKept(run.fighters);
  const { used = {}, stores, ...others } = kept[mark] ?? {};
  const holding = { used: { ...used }, stores };
  for (const [id, state] of Object.entries(stands)) stateGiven(holding, id, edition, state);
  kept[mark] = { ...others, used: holding.used, ...(holding.stores ? { stores: holding.stores } : {}) };
  run.fighters = JSON.stringify(kept);
}

/** What is kept of a fighter: what its piece and its sheet do not say, and nothing that is as it began. */
export function keptOf(fighter: Fighter): FighterKept {
  const { tempHp, effects, spent, used } = fighter;
  const isFresh = Object.keys(spent).length === 3 && !spent.feet && !spent.dashed && !spent.walks;
  return {
    ...(tempHp > 0 ? { tempHp } : {}),
    ...(effects.length > 0 ? { effects } : {}),
    ...(isFresh ? {} : { spent }),
    ...(Object.keys(used).length > 0 ? { used } : {}),
    ...Object.fromEntries(
      KEPT_AS_IS.flatMap((key) => {
        const value = fighter[key];
        return value === undefined || value === false ? [] : [[key, value]];
      })
    ),
  };
}

const KEPT_AS_IS = [
  'awaits',
  'stores',
  'sapped',
  'corroded',
  'things',
  'inured',
  'carries',
  'readied',
  'learnt',
  'scribed',
  'named',
  'afresh',
  'grownFrom',
  'beastsMet',
  'fare',
  'bears',
  'lamp',
  'suspended',
  'stilled',
  'within',
  'crossed',
  'fought',
  'up',
  'overhead',
  'climbing',
  'unclad',
  'unworn',
  'stowed',
  'pact',
  'conjured',
  'grip',
  'ready',
  'quiver',
  'strewn',
  'reacted',
  'assailed',
  'stopsTime',
  'frozen',
  'snapped',
  'begun',
  'poised',
  'dodging',
  'yields',
  'unsparing',
  'words',
  'hidden',
  'stirred',
  'noticedBy',
  'crept',
  'holding',
  'holdsWell',
  'harder',
  'legendaryUsed',
  'saved',
  'failed',
  'steady',
  'dead',
  'hurtBy',
  'harmed',
  'churned',
  'heads',
  'gone',
  'idle',
  'called',
  'calledBy',
  'familiar',
  'tame',
  'follows',
  'pocketed',
  'repairs',
  'coming',
  'diedOn',
  'risen',
  'madeOf',
  'drawn',
  'venomDrawn',
  'waking',
  'soulKept',
  'lived',
  'deadFor',
  'met',
  'dust',
  'statue',
  'headless',
  'form',
  'shift',
  'lessened',
  'rests',
  'lair',
  'dry',
  'escaped',
  'stored',
  'outside',
  'leftBy',
  'riding',
  'ledIn',
] as const satisfies readonly (keyof FighterKept)[];

/**
 * A creature with the armour class, the initiative and the speed of its sheet, where somebody has changed them by hand:
 * as it is without what it wears too, each less what it has of being `dressed`, which is what the sheet tells of.
 */
function asTheSheetHasIt(piece: GameCharacter, creature: Creature, dressed = creature): Creature {
  const read = (field: RulesField, otherwise: number): number => numberOf(rulesFieldOf(piece, field)?.value, otherwise);
  const goes = walkOf(dressed);
  const told = Math.floor(goes / FEET_A_CELL);
  const cells = Math.max(0, read('speed', told));
  const walk = Math.max(0, cells * FEET_A_CELL + creature.speed.walk - goes);
  const bare = creature.bare && asTheSheetHasIt(piece, creature.bare, dressed);
  return {
    ...creature,
    ...(bare ? { bare } : {}),
    ac: read('ac', dressed.ac) + creature.ac - dressed.ac,
    initiative: read('initiative', dressed.initiative) + creature.initiative - dressed.initiative,
    speed: cells === told ? creature.speed : { ...creature.speed, walk },
  };
}

/** The name the uses of Lay on Hands were counted under, before its store was counted in points. */
const LAY_ON_HANDS_USES = 'Lay on Hands';

/**
 * What a fighter kept has used, the uses of Lay on Hands counted before its store was in points as five points each.
 */
function usedOf(kept: FighterKept['used']): Record<string, number> {
  const { [LAY_ON_HANDS_USES]: uses, ...rest } = kept ?? {};
  if (uses === undefined) return rest;
  return { ...rest, [LAY_ON_HANDS_POOL]: (rest[LAY_ON_HANDS_POOL] ?? 0) + uses * 5 };
}

function fighterOfPiece(
  piece: GameCharacter,
  mark: string,
  side: BattleSide,
  creature: Creature,
  at: number,
  spellOf: Battle['spellOf'],
  was?: FighterKept
): Fighter {
  const kept = was ?? {};
  const hp = rulesFieldOf(piece, 'hp');
  const whole = numberOf(hp?.value, creature.hp);
  const shift = was ? (was.shift ?? TRUE_SHAPE) : undefined;
  const now = asChosen(kept.lessened ? { ...creature, size: kept.lessened } : creature, kept, spellOf);
  const fresh = fighterFrom(mark, side, now, at, CELLS_OF_SIZE[now.size], undefined, shift);
  return asTheHandHasIt(piece, {
    ...fresh,
    ...kept,
    effects: Array.isArray(kept.effects) ? structuredClone(kept.effects) : [],
    used: usedOf(kept.used),
    spent: { ...freshTurn(), ...structuredClone(kept.spent ?? {}) },
    hp: Math.max(0, numberOf(hp?.currentValue, whole)),
    maxHp: whole,
    initiative: numberOf(rulesFieldOf(piece, 'order')?.value, fresh.initiative),
  });
}

/**
 * A fighter with what was kept of it brought in line with its piece, where somebody has changed that by
 * hand since: one given hit points is up and no longer dying, one without any has fallen, or is dead, being a
 * foe that neither lies there to rise again (see `isUndying`) nor has got away (see `escapeAsMist`), and one laid down
 * or stood up on the table is as it stands there.
 */
function asTheHandHasIt(piece: GameCharacter, fighter: Fighter): Fighter {
  const own = (name: string, condition: EffectOn['condition']): EffectOn => ({ name, from: fighter.id, condition });
  const isProne = piece.prone === '1';
  if (fighter.hp > 0) {
    fighter.effects = fighter.effects.filter(({ name }) => name !== FALLEN);
    for (const key of ['saved', 'failed', 'steady', 'dead'] as const) delete fighter[key];
    recoverFromEscape(fighter);
  } else if (!fighter.escaped && !fighter.effects.some(({ name }) => name === FALLEN)) {
    if (fighter.side === 'foes') fighter.dead = true;
    else if (!fighter.dead) fighter.effects.push(own(FALLEN, 'unconscious'));
  }
  if (!isProne) fighter.effects = fighter.effects.filter(({ condition }) => condition !== 'prone');
  else if (!fighter.effects.some(({ condition }) => condition === 'prone')) fighter.effects.push(own('prone', 'prone'));
  return fighter;
}

/**
 * A number off a sheet, or what it stands in for where the sheet says none, an empty item being none and not nought.
 */
function numberOf(raw: unknown, otherwise: number): number {
  const text = `${raw ?? ''}`.trim();
  if (text === '') return otherwise;
  const value = Number(text);
  return Number.isFinite(value) ? value : otherwise;
}
