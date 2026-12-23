import { seededRandom, seedOf } from '@axe/core/util/seeded-random';
import { type AdventurerRole, featuresOf, ROLE_SHEETS } from '@axe/domain/rules5e/adventurer-features';
import { CHA, CON, DEX, INT, type Numbers, plus, type RoleSheet, WIS } from '@axe/domain/rules5e/adventurer-kit';
import { spellsReadyOf } from '@axe/domain/rules5e/adventurer-spells';
import { adventurerTongues } from '@axe/domain/rules5e/adventurer-tongues';
import type { Pack } from '@axe/domain/rules5e/arming';
import { taughtArts } from '@axe/domain/rules5e/arts';
import {
  type ChoiceMade,
  type ChoiceSheet,
  ChoicesMade,
  chooseBySheet,
  type ClassPicks,
  idAtLevel,
  LAST_LEVEL,
  MOST_BEYOND,
} from '@axe/domain/rules5e/class-choices';
import { clothed } from '@axe/domain/rules5e/clothing';
import { BARE_AC, type ClothesOver } from '@axe/domain/rules5e/gear-armour';
import { ROPED } from '@axe/domain/rules5e/gear-kit';
import { halfSkillOf } from '@axe/domain/rules5e/half-skill';
import { cantripOfPeople, type InitiateAsked, initiated } from '@axe/domain/rules5e/initiates';
import { FIRST_ARMS, isOfArms } from '@axe/domain/rules5e/kits';
import { type LearningAsked, learntSpells } from '@axe/domain/rules5e/learning-spells';
import { ritualsFor } from '@axe/domain/rules5e/leisurely';
import { grow, type Grown, HIT_POINTS, hitPointsOf } from '@axe/domain/rules5e/leveling';
import { actionsWith, type Birth, bornOf, traitsOfBirth } from '@axe/domain/rules5e/origins/birth';
import { firstScores } from '@axe/domain/rules5e/origins/first-scores';
import type { People } from '@axe/domain/rules5e/origins/origin-kit';
import { Practice, toolBonuses } from '@axe/domain/rules5e/proficiencies';
import { ALERT, type Feat, FEATS, traitOfFeat } from '@axe/domain/rules5e/roles/feats';
import { suitedTo } from '@axe/domain/rules5e/roles/fighting-styles';
import { castingOf } from '@axe/domain/rules5e/roles/spells-action';
import type {
  Ability,
  Creature,
  CreatureAction,
  CreatureTrait,
  Readying,
  RulesEdition,
  Spell,
  SpellChange,
  SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { ABILITIES, modifierOf, proficiencyOf } from '@axe/domain/rules5e/rules-data';
import { wizardsBook } from '@axe/domain/rules5e/scribing';
import { spellChangesOf } from '@axe/domain/rules5e/spell-changes';
import {
  type CasterRole,
  highestSlotOf,
  rankingOf,
  readyingOf,
  slotsOf,
  type SpellReady,
  spellsById,
} from '@axe/domain/rules5e/spell-learning';
import { FOR_GOLD } from '@axe/domain/rules5e/starting-packs';
import { wishesOf } from '@axe/domain/rules5e/wishing';

export { ADVENTURER_ROLES, type AdventurerRole } from '@axe/domain/rules5e/adventurer-features';

/** The callings whose packs have a rope in them by the newer rules: those of an explorer, a dungeoneer or a burglar. */
const WITH_ROPES: readonly AdventurerRole[] = ['barbarian', 'druid', 'fighter', 'monk', 'ranger', 'rogue', 'sorcerer'];

/** The highest level an adventurer here grows to, the highest the rules have. */
export const MOST_LEVEL = LAST_LEVEL;

/** The experience each level begins at, from the first. */
const LEVEL_XP: readonly number[] = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000,
  265000, 305000, 355000,
];

/** The level so much experience comes to, up to the highest here. */
export function levelOf(xp: number): number {
  let level = 1;
  for (let at = 1; at < LEVEL_XP.length; at++) if (xp >= LEVEL_XP[at]) level = at + 1;
  return level;
}

/** The experience a level begins at, that of the highest here for one past it. */
export function xpAtLevel(level: number): number {
  return LEVEL_XP[Math.min(LEVEL_XP.length, Math.max(1, Math.floor(level))) - 1];
}

/** The experience the next level begins at, or null for one who grows no further. */
export function nextLevelXp(level: number): number | null {
  return LEVEL_XP[level] ?? null;
}

/** The experience the first feat beyond the highest level takes past what that begins at, and each after it. */
const BEYOND_XP = 30000;

/** How many feats somebody of the highest level has earned beyond it, where its room hands any out. */
export function featsBeyondAt(xp: number): number {
  return Math.min(MOST_BEYOND, Math.max(0, Math.floor((xp - xpAtLevel(MOST_LEVEL)) / BEYOND_XP)));
}

/** The experience the next of those feats takes, or null for one who has all there are. */
export function nextFeatXp(xp: number): number | null {
  const next = featsBeyondAt(xp) + 1;
  return next > MOST_BEYOND ? null : xpAtLevel(MOST_LEVEL) + next * BEYOND_XP;
}

/** What the hit die an adventurer rolls for the hit points of a level comes up as, the same whenever it is asked. */
export function hitDieOf(
  { role, edition, seed = '' }: { role: AdventurerRole; edition: RulesEdition; seed?: string },
  level: number
): number {
  const roll = seededRandom(seedOf(`${seed}/${role}/${edition}/${HIT_POINTS}/${level}`))();
  return 1 + Math.floor(roll * ROLE_SHEETS[role].die);
}

/** How many sides the hit die of a calling has. */
export function hitDieSides(role: AdventurerRole): number {
  return ROLE_SHEETS[role].die;
}

/** What an adventurer is made out of beyond its calling and level: the books, and what draws its choices. */
export interface AdventurerBook {
  /** All the spells of the edition, which it chooses its own out of. */
  spells?: readonly Spell[];
  /** What draws whatever the rules leave it to choose: the same seed makes the same adventurer. */
  seed?: string;
  /** What was chosen for it, by the names of the choices; the rest is drawn (see `ChoicesMade`). */
  picks?: ClassPicks;
  /** All it carries to fight with, where that is no longer what it set out with (see `kitOf`). */
  pack?: Pack;
  /** What it has on against blows, where that is not what is in its pack. */
  clothes?: ClothesOver;
}

/** The levels of the books before anybody drew its choices, which an adventurer without a seed keeps. */
const UNDRAWN_LEVELS = 5;
/** The callings there were then. One of any other draws its choices by an empty seed where it has none. */
const UNDRAWN_ROLES: readonly AdventurerRole[] = ['fighter', 'cleric', 'rogue', 'wizard'];

/** What a calling has those of it choose, in the order it is written down in (see `writePicks`). */
export function choicesOf(role: AdventurerRole): readonly ChoiceSheet[] {
  return ROLE_SHEETS[role].choices ?? [];
}

/** Whether nobody chose anything for an adventurer but the weapons it carries and those it masters. */
function hasSaidNothing(role: AdventurerRole, edition: RulesEdition, said: ClassPicks): boolean {
  const own = new Map(choicesOf(role).flatMap((one) => (one.edition === edition ? [[one.id, one]] : [])));
  return Object.entries(said).every(([id, option]) => {
    const one = own.get(id);
    return id === HIT_POINTS || (one !== undefined && (isOfArms(one) || option === one.of[0]));
  });
}

/** An adventurer put together, and what asked on the way of what it chose. */
interface Built {
  readonly creature: Creature;
  readonly made: ChoicesMade;
}

/**
 * An adventurer of a role and a level, made to the same shape as a monster so that it fights the same way:
 * somebody built step by step as an edition of the rules tells it, with the array of scores spread out, a
 * people and a past, and all that its calling brings it up to its level. What the rules leave to its choice, what it
 * is proficient in, the abilities it raises, its feats and its spells, is what was chosen for it, and is drawn by its
 * seed where nobody did. One without a seed, as those made before seeds were, is the same one at the first five levels
 * it always was.
 */
export function adventurerOf(
  role: AdventurerRole,
  level: number,
  edition: RulesEdition,
  book: AdventurerBook = {}
): Creature {
  return built(role, level, edition, book).creature;
}

/** All an adventurer of a role and a level has to choose, level by level, with what it comes to for this one. */
export function choicesMadeBy(
  role: AdventurerRole,
  level: number,
  edition: RulesEdition,
  book: AdventurerBook = {}
): readonly ChoiceMade[] {
  return built(role, level, edition, book).made.all;
}

function built(
  role: AdventurerRole,
  level: number,
  edition: RulesEdition,
  { spells = [], seed, picks: said = {}, pack, clothes }: AdventurerBook
): Built {
  const lv = Math.min(MOST_LEVEL, Math.max(1, Math.floor(level)));
  const made = new ChoicesMade(said);
  const drawn = seed ?? '';
  const birth = bornOf(made, ROLE_SHEETS[role].born[edition], edition);
  const { people, past } = birth;
  chooseBySheet(made, choicesOf(role), lv, edition);
  const sheet = suitedTo(ROLE_SHEETS[role], made.picks);
  const isUndrawn =
    seed === undefined && hasSaidNothing(role, edition, said) && lv <= UNDRAWN_LEVELS && UNDRAWN_ROLES.includes(role);
  const byChance = (of: string): (() => number) => seededRandom(seedOf(`${drawn}/${role}/${edition}/${of}`));
  const first = firstScores(made, { people, past, born: sheet.born[edition], draw: byChance('scores') });
  const practice = new Practice(made, role, edition);
  practice.begin(birth.practice);
  const inTongues = rankingOf(`${drawn}/${role}/${edition}/tongues`);
  const { known: tongues, born: tonguesBorn } = adventurerTongues(made, {
    role,
    level: lv,
    edition,
    birth,
    practice,
    rank: inTongues,
  });
  const grown = grow(
    {
      role,
      sheet,
      edition,
      level: lv,
      scores: first,
      feats: birth.feats,
      draw: byChance('growth'),
      faceOf: (at) => hitDieOf({ role, edition, seed: drawn }, at),
      isUndrawn,
    },
    made,
    practice
  );
  const { raised } = grown;
  const scores = [...grown.scoresAt[lv - 1]];
  const mod = scores.map(modifierOf);
  const skill = proficiencyOf(lv);
  const hand: ReadyAtHand = isUndrawn
    ? undrawnReady(role, lv, edition, spells)
    : readyOf({ sheet, birth, level: lv, edition, spells, grown, seed: drawn, made });
  const { readies, changes, spellBook } = hand;
  const rituals = ritualsFor(role, edition, spells, spellBook);
  const inscribes = spellBook && wizardsBook(lv, edition, highestSlotOf('wizard', lv, edition), spellBook);
  const { since = new Map<string, number>() } = hand;
  const rank = rankingOf(`${drawn}/${sheet.name}/${edition}/options`);
  const { arts: taught } = sheet;
  const known = { level: lv, edition, feats: grown.feats, since, spells, rank };
  const arts = isUndrawn || !taught ? [] : taughtArts(taught, known, made);
  const lessons = arts.flatMap((art) => {
    const feat = featOf(taught?.featOf?.(art), edition);
    return feat ? [{ feat, at: art.at }] : [];
  });
  const feats = [...grown.feats, ...lessons.map(({ feat }) => feat.id)];
  for (const { feat, at } of lessons)
    if (feat.learns) practice.learn({ ...feat.learns, id: idAtLevel(feat.id, at) + BY_LESSON, from: at });
  const initiations = lessons.filter(({ feat }) => feat.initiates).map(({ at }) => ({ from: at, tag: BY_LESSON }));
  const ready = initiations.length > 0 ? mergedReady([...hand.ready, ...hand.initiate(initiations)]) : hand.ready;
  const numbers: Numbers = {
    level: lv,
    edition,
    scores,
    mod,
    skill,
    walk: birth.walk,
    trained: people.trained ?? [],
    ready,
    readies,
    changes,
    slots: sheet.casting ? slotsOf(sheet.casting.role, lv, edition) : {},
    practised: practice.all,
    feats,
    arts,
    picks: made.picks,
    made,
    ...(pack ? { pack } : {}),
    ...(clothes ? { clothes } : {}),
    book: spells,
    rank: rankingOf(`${drawn}/${role}/${edition}/make`),
  };
  const { traits: ownTraits = [], ...shaped } = sheet.make(numbers);
  const { armour, shield } = shaped.arms?.pack ?? NOTHING;
  const isClad = armour !== undefined || shield === true;
  const deeds = people.deeds?.(numbers) ?? {};
  const { toughFrom } = sheet;
  const tough = (people.tough ?? 0) + (toughFrom && lv >= toughFrom[edition] ? 1 : 0);
  const toughness = lv * tough;
  const proficient = sheet.savesAt?.(lv, edition) ?? sheet.saves;
  const taken = feats.flatMap((id) => featOf(id, edition) ?? []).filter(({ kind }) => kind !== 'style');
  const byCalling = featuresOf(role, lv, edition, mod, made.picks, isClad);
  const isOfCalling = ({ name }: CreatureTrait): boolean => byCalling.some((one) => one.name === name);
  const traits: CreatureTrait[] = [
    ...traitsOfBirth(birth, numbers).filter((one) => !isOfCalling(one)),
    ...byCalling,
    ...taken.map((feat) => traitOfFeat(feat, scores[raised.get(feat.id) ?? -1])),
    ...ownTraits,
  ];
  const isInGold = edition === '5.2.1' && made.picks[FIRST_ARMS] === FOR_GOLD;
  const senses = farthest([people.senses, shaped.senses, ...taken.map((feat) => feat.senses)]);
  const bonus = [...(shaped.bonus ?? []), ...(deeds.bonus ?? []), ...taken.flatMap((feat) => feat.bonus ?? [])];
  const reactions = [...(shaped.reactions ?? []), ...(deeds.reactions ?? [])];
  const resists = [...new Set([...(people.resists?.(made.picks) ?? []), ...(shaped.resists ?? [])])];
  const tags = [
    ...(shaped.tags ?? []),
    ...(people.tags ?? []),
    ...(edition === '5.2.1' && WITH_ROPES.includes(role) && !isInGold ? [ROPED] : []),
  ];
  const tools = toolBonuses(practice.all, skill);
  const learnt = sheet.casting || ready.length < 1 ? [] : [castingOf(numbers, ABILITIES.indexOf(ready[0].by ?? 'wis'))];
  const actions = actionsWith([...(shaped.actions ?? []), ...learnt], deeds);
  const bare: Creature = {
    id: role,
    ac: BARE_AC,
    name: sheet.name,
    origin: birth.origin,
    size: birth.size,
    type: 'humanoid',
    alignment: 'neutral good',
    initiative: mod[DEX] + (feats.includes(ALERT) ? skill : halfSkillOf({ traits, cr: lv }, 'dex')),
    hp: hitPointsOf(sheet.die, lv, mod[CON], grown.rolled) + toughness,
    hitDice: `${lv}d${sheet.die}${plus(lv * mod[CON] + toughness)}`,
    speed: { walk: birth.walk },
    scores,
    saves: mod.map((one, at) => one + (proficient.includes(at) ? skill : 0)),
    ...(proficient.length === mod.length ? { everySave: skill } : {}),
    passivePerception: 10 + (shaped.skills?.['perception'] ?? mod[WIS]),
    tongues,
    bornWith: { walk: birth.walk, tongues: tonguesBorn },
    cr: lv,
    xp: 0,
    traits,
    ...shaped,
    ...(actions.length > 0
      ? { actions: [...actions.map((one) => withBook(one, { rituals, inscribes })), ...wishesOf(actions, spells)] }
      : {}),
    ...(Object.keys(tools).length > 0 ? { tools } : {}),
    tags,
    ...(resists.length > 0 ? { resists } : {}),
    ...(Object.keys(senses).length > 0 ? { senses } : {}),
    ...(bonus.length > 0 ? { bonus } : {}),
    ...(reactions.length > 0 ? { reactions } : {}),
  };
  return { creature: clothed(bare, { ...(armour ? { armour } : {}), ...(shield ? { shield } : {}) }, edition), made };
}

/** What one carries that carries nothing. */
const NOTHING: Pack = { weapons: [] };

/** The senses somebody has by one thing or another, each as far as the farthest of them. */
function farthest(all: readonly Creature['senses'][]): NonNullable<Creature['senses']> {
  const senses: Record<string, number | true> = {};
  for (const [sense, reach] of all.flatMap((one) => Object.entries(one ?? {}))) {
    const had = senses[sense];
    senses[sense] = typeof reach === 'number' && typeof had === 'number' ? Math.max(had, reach) : reach;
  }
  return senses;
}

/** What tells what a feat its calling taught it has it choose from what the same feat did that it took by itself. */
const BY_LESSON = '~lesson';

function featOf(id: string | undefined, edition: RulesEdition): Feat | undefined {
  return id === undefined ? undefined : FEATS[edition].find((one) => one.id === id);
}

/** What an adventurer does, casting rituals and writing into its spell book where it is the casting of its spells. */
function withBook(action: CreatureAction, more: Pick<SpellsAction, 'rituals' | 'inscribes'>): CreatureAction {
  if (action.kind !== 'spells' || !action.slots) return action;
  const { rituals, inscribes } = more;
  return { ...action, ...(rituals ? { rituals } : {}), ...(inscribes ? { inscribes } : {}) };
}

/** The choice of what somebody casts the spells of its people by, and the abilities it may be. */
const PEOPLE_BY = 'people-by';
const MINDS: readonly Ability[] = ['int', 'wis', 'cha'];

/** The spells an adventurer has at hand, and how it may change them as it finishes a long rest, where it may. */
interface ReadyAtHand {
  ready: readonly SpellReady[];
  readies?: Readying;
  /** How else it may change them, at its own choosing. */
  changes?: readonly SpellChange[];
  /** What is in its spell book, by id, for one who has one. */
  spellBook?: readonly string[];
  /** The level it first came to each of those at that it learnt by its calling, by the ids of them. */
  since?: ReadonlyMap<string, number>;
  /** Has it choose out of the lists of some callings, once for each time a feat lets it, by the levels it did at. */
  initiate: (by: readonly Pick<InitiateAsked, 'from' | 'list' | 'tag'>[]) => SpellReady[];
}

/**
 * The spells at hand of one who chooses nothing by chance, as the books had them; what a wizard has in its book is not
 * told.
 */
function undrawnReady(
  role: AdventurerRole,
  level: number,
  edition: RulesEdition,
  spells: readonly Spell[]
): ReadyAtHand {
  const initiate = (): SpellReady[] => [];
  if (role !== 'cleric' && role !== 'wizard') return { ready: [], initiate };
  const ready = spellsReadyOf(role, level, edition).map((one) => ({ ...one, of: role }));
  if (role === 'wizard') return { ready, initiate };
  const asked = { role, level, edition, spells };
  return { ready, readies: readyingOf(asked, ready), changes: spellChangesOf(asked, ready), initiate };
}

/** What the spells at hand of an adventurer go by. */
interface ReadyAsked {
  readonly sheet: RoleSheet;
  readonly birth: Birth;
  readonly level: number;
  readonly edition: RulesEdition;
  readonly spells: readonly Spell[];
  readonly grown: Grown;
  readonly seed: string;
  readonly made: ChoicesMade;
}

/**
 * The spells an adventurer has at hand: those its calling, its people and its past give it, those its past or a feat
 * lets it choose out of a list, the cantrip its people do, and those it chooses by its calling, as many as its level
 * and its ability let it. Its calling may make some of them more after.
 */
function readyOf({ sheet, birth, level, edition, spells, grown, seed, made }: ReadyAsked): ReadyAtHand {
  const casting = sheet.casting;
  const byId = spellsById(spells);
  const atLevel = (one: Omit<SpellReady, 'level'>): SpellReady[] => {
    const spell = byId.get(one.spell);
    return spell ? [{ ...one, level: spell.level }] : [];
  };
  const rank = rankingOf(`${seed}/${sheet.name}/${edition}/given`);
  const picks = made.picks;
  const asked = { spells, rank, ...(casting ? { role: casting.role } : {}) };
  const by = initiateAbility(casting?.ability, grown.scoresAt[level - 1]);
  const { people } = birth;
  const ofPeople = abilityOfPeople(made, people, by);
  const chosen: SpellReady[] = people.cantripOf
    ? cantripOfPeople(made, { ...asked, list: people.cantripOf, by: ofPeople ?? by })
    : [];
  const lists: CasterRole[] = [];
  const initiate: ReadyAtHand['initiate'] = (all) =>
    all.flatMap((one) => {
      const more = initiated(made, { ...asked, ...one, level, by, before: [...lists] });
      if (!more) return [];
      lists.push(more.list);
      return more.ready;
    });
  chosen.push(...initiate(grown.initiated));
  const ownOf = (one: SpellReady): SpellReady => (casting ? { ...one, of: casting.role } : one);
  const given = mergedReady([
    ...(casting?.given?.(level, edition, picks) ?? []).flatMap(atLevel).map(ownOf),
    ...(people.spells?.(level) ?? []).flatMap((one) =>
      atLevel({ isExtra: true, ...one, ...(ofPeople ? { by: ofPeople } : {}) })
    ),
    ...chosen,
  ]);
  if (!casting) return { ready: given, initiate };
  const learning: LearningAsked = {
    role: casting.role,
    level,
    edition,
    mods: grown.scoresAt.map((scores) => modifierOf(scores[casting.ability])),
    spells,
    seed,
    given,
    listsAt: casting.listsAt ? (lv) => casting.listsAt?.(lv, edition) ?? [] : undefined,
    wider: casting.wider?.(edition),
    secretsAt: casting.secretsAt?.(edition),
    extraAt: casting.extraAt?.(edition, picks),
  };
  const { ready: learnt, book: spellBook, since } = learntSpells(learning, made);
  const all = [...given, ...learnt.map(ownOf)];
  const ready = casting.after ? casting.after(all, { level, spells, picks }) : all;
  const { traded } = people;
  return {
    ready,
    readies: readyingOf(learning, ready, spellBook),
    changes: spellChangesOf({ role: casting.role, level, edition, spells, book: spellBook, traded }, ready),
    spellBook,
    since,
    initiate,
  };
}

/** The ability somebody casts the spells of its people by, which those of some choose, or nothing where it has none. */
function abilityOfPeople(made: ChoicesMade, { castsBy }: People, drawn: Ability): Ability | undefined {
  if (castsBy !== 'chosen') return castsBy;
  return made.make({ id: PEOPLE_BY, from: 1, of: MINDS, are: 'abilities', drawn }) as Ability;
}

/** The ability an initiate casts by where nobody chose: that of its calling where it may be, or the best of them. */
function initiateAbility(own: number | undefined, scores: readonly number[]): Ability {
  if (own !== undefined && own >= INT) return ABILITIES[own];
  return ABILITIES[[INT, WIS, CHA].reduce((best, at) => (scores[at] > scores[best] ? at : best))];
}

/** The spells somebody has for more than one reason, each once, with all that any of the reasons lets it do. */
function mergedReady(ready: readonly SpellReady[]): SpellReady[] {
  const by = new Map<string, SpellReady>();
  for (const one of ready) {
    const known = by.get(one.spell);
    by.set(one.spell, known ? { ...known, ...one, ...pickedOf(known, one) } : one);
  }
  return [...by.values()];
}

function pickedOf(one: SpellReady, other: SpellReady): Partial<SpellReady> {
  const either = (key: 'isExtra' | 'isFree' | 'isAtWill'): Partial<SpellReady> =>
    one[key] || other[key] ? { [key]: true } : {};
  const only = one.isOnlyFree && other.isOnlyFree ? { isOnlyFree: true } : {};
  const by = { by: one.by && other.by ? other.by : undefined };
  return { ...by, ...either('isExtra'), ...either('isFree'), ...either('isAtWill'), ...only };
}
