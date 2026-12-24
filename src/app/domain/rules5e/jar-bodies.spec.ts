import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { WITH_BOTH } from '@axe/domain/rules5e/arming';
import { type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { doAside } from '@axe/domain/rules5e/casting-aside';
import { shielded } from '@axe/domain/rules5e/clothing';
import { ROPED } from '@axe/domain/rules5e/gear-kit';
import { HIT_DICE } from '@axe/domain/rules5e/hit-dice';
import {
  DOFF,
  DOFF_SHIELD,
  GO_BACK,
  GO_HOME,
  hamperedBy,
  housedAs,
  POSSESS,
  soulOf,
} from '@axe/domain/rules5e/jar-bodies';
import { curseOf, withGear } from '@axe/domain/rules5e/magic-items';
import { restLong } from '@axe/domain/rules5e/resting';
import {
  type ArmourName,
  type Creature,
  type CreatureTrait,
  modifierOf,
  type MultiAction,
  type RulesEdition,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { HOSTS, slotKeyOf } from '@axe/domain/rules5e/slot-keys';
import { usesOf } from '@axe/domain/rules5e/uses';
import { OFF_HAND } from '@axe/domain/rules5e/weapons';
import { rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { flits, housed, jarCaster } from '@axe/testing/rules5e-jars';
import { armedHero } from '@axe/testing/rules5e-weapons';

const EDITIONS = ['5.1', '5.2.1'] as const;
const PRACTICE = 4;

function calling(role: AdventurerRole, edition: RulesEdition, level = 11): Creature {
  return adventurerOf(role, level, edition, { spells: rulesShelf(edition).spells, seed: 'jar' });
}

function names(ones: readonly { name: string }[] = []): string[] {
  return ones.map(({ name }) => name);
}

function named<T extends { name: string }>(ones: readonly T[] | undefined, name: string): T {
  const found = ones?.find((one) => one.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
}

type Casting = SpellsAction | Extract<CreatureTrait, { kind: 'spells' }>;

function castingOf({ actions = [], traits = [] }: Creature): Casting[] {
  return [...actions, ...traits].filter((one): one is Casting => one.kind === 'spells');
}

describe.each(EDITIONS)('what somebody is in the body of another, by the rules of %s', (edition) => {
  const { monster } = rulesShelf(edition);
  const wizard = calling('wizard', edition);
  const bandit = monster('bandit');

  it('has how strong, quick and hardy that body is, and the mind and the alignment that were its own', () => {
    const one = housedAs(bandit, wizard, { edition });
    expect(one.scores).toEqual([...bandit.scores.slice(0, 3), ...wizard.scores.slice(3)]);
    expect([one.alignment, one.size, one.speed, one.hitDiceMany]).toEqual([
      wizard.alignment,
      bandit.size,
      bandit.speed,
      2,
    ]);
    const [, , , int, wis] = one.saves;
    expect([int, wis]).toEqual([wizard.saves[3], wizard.saves[4]]);
  });

  it('casts the spells of its calling as it did', () => {
    const [own] = castingOf(wizard);
    expect(castingOf(housedAs(bandit, wizard, { edition }))).toContainEqual(own);
    const has = names(housedAs(bandit, wizard, { edition }).traits);
    const ownOf = (people: boolean) => names(wizard.traits?.filter(({ of }) => (of === 'people') === people));
    expect(has).toEqual(expect.arrayContaining(ownOf(false)));
    const kept = edition === '5.1' ? [] : ownOf(true);
    expect(ownOf(true).filter((name) => has.includes(name))).toEqual(kept);
  });

  it('has nothing of what the calling of whose body it is has taught that one', () => {
    const fighter = calling('fighter', edition);
    const one = housedAs(fighter, wizard, { edition });
    const taught = names(fighter.traits?.filter(({ of }) => of !== 'people'));
    expect(taught.length).toBeGreaterThan(0);
    const has = [...names(one.traits), ...names(one.actions), ...names(one.bonus), ...names(one.reactions)];
    const own = [...names(wizard.traits), ...names(wizard.actions), ...names(wizard.bonus), ...names(wizard.reactions)];
    const does = [...taught, ...names(fighter.bonus), ...names(fighter.reactions)].filter(
      (name) => !own.includes(name)
    );
    expect(does.filter((name) => has.includes(name))).toEqual([]);
    expect(one.actions?.some(({ kind }) => kind === 'multi')).toBe(false);
  });

  it('casts nothing in armour it has not been trained in, till that is off', () => {
    const fighter = calling('fighter', edition);
    const clad = housedAs(fighter, wizard, { edition });
    expect(named(clad.traits, 'Untrained Armor').boon).toMatchObject({ noSpells: true, testsBadly: ['str', 'dex'] });
    const seconds = edition === '5.1' && fighter.tags?.includes('shield') ? 306 : 300;
    expect(named(clad.actions, DOFF)).toMatchObject({ kind: 'flits', flits: 'doffs', seconds });
    const bare = housedAs(fighter, wizard, { edition, isDoffed: true });
    expect([names(bare.traits).includes('Untrained Armor'), names(bare.actions).includes(DOFF)]).toEqual([
      false,
      false,
    ]);
    expect(bare.ac).toBe(10 + modifierOf(fighter.scores[1]));
    expect(bare.ac).toBeLessThan(clad.ac);
    const paladin = housedAs(fighter, calling('paladin', edition), { edition });
    expect(names(paladin.traits)).not.toContain('Untrained Armor');
  });

  it('is as well trained in the armour of that body as its own calling has it be', () => {
    const inHide: Creature = { ...calling('ranger', edition), wears: 'hide' };
    const isHampered = (role: AdventurerRole, host = inHide): boolean =>
      names(housedAs(host, calling(role, edition), { edition }).traits).includes('Untrained Armor');
    expect((['cleric', 'druid', 'rogue', 'monk'] as const).map((role) => isHampered(role))).toEqual([
      ...[false, false],
      ...[true, true],
    ]);
    const magician = { ...calling('druid', edition), trainedIn: { armour: 'light', shield: true } } as const;
    const isLost = (wears: ArmourName): boolean =>
      names(housedAs({ ...inHide, wears }, magician, { edition }).traits).includes('Untrained Armor');
    expect([isLost('hide'), isLost('leather')]).toEqual([true, false]);
  });

  it('goes back into the container from there, and does nothing in it but go out', () => {
    expect(names(housedAs(bandit, wizard, { edition }).actions)).toContain(GO_BACK);
    const soul = soulOf(wizard, 17);
    expect(names(soul.actions)).toEqual([POSSESS, GO_HOME]);
    expect(named(soul.actions, POSSESS)).toMatchObject({ save: 'cha', dc: 17, range: 100, only: ['humanoid'] });
    expect([soul.speed, soul.senses, soul.scores]).toEqual([{ walk: 0 }, wizard.senses, wizard.scores]);
  });

  it('leaves whoever’s body it was in with what that one has used of its own, and takes none of that along', () => {
    const at = housed(edition);
    flits(at.battle, at.soul, GO_BACK, []);
    const { battle, soul, friend } = at;
    const used = { 'slot:5': 1, Trick: 1 };
    friend.used = { ...used };
    flits(battle, soul, POSSESS, ['friend'], [1, 20]);
    soul.used['slot:5'] = 3;
    flits(battle, soul, GO_BACK, []);
    expect([friend.used, soul.used['slot:5']]).toEqual([used, 3]);
    expect(Object.keys(soul.used).filter((key) => key === 'Trick' || key.includes(HOSTS))).toEqual([]);
  });

  it('has the hit dice of the body, spent or not, which are those of whose body it is afterwards', () => {
    const { battle, soul, foe, left } = housed(edition, { foe: { hitDice: '4d8' } });
    expect(soul.creature.hitDiceMany).toBe(4);
    soul.used[HIT_DICE] = 3;
    flits(battle, soul, GO_BACK, []);
    expect([foe.used[HIT_DICE], soul.used[HIT_DICE], left.used[HIT_DICE]]).toEqual([3, undefined, undefined]);
  });

  it('leaves the armour it has got out of for that one to put on again, the rest of what that wears on it', () => {
    const { battle, soul, foe } = housed(edition, {
      foe: withGear(calling('fighter', edition, 5), ['armour-1', 'cloak-of-protection', 'weapon-1/Longsword'], edition),
      caster: { ...wizard, actions: [...(wizard.actions ?? []), ...castingJar()] },
    });
    const { ac } = foe.unhoused!;
    expect(doAside(battle, soul, { key: `action/deed/${DOFF}` }, rolls())).toContainEqual({
      ...{
        is: 'soul',
        who: 'soul',
        does: 'doffs',
        body: 'foe',
        off: hamperedBy(foe.unhoused!, soul.unhoused!, edition),
      },
    });
    expect(names(soul.creature.actions)).not.toContain(DOFF);
    expect(soul.creature.gear).toEqual(['weapon-1/Longsword']);
    flits(battle, soul, GO_BACK, []);
    const off = foe.unworn!;
    expect([off.includes('armour'), foe.unclad]).toEqual([true, off.includes('shield') ? 606 : 600]);
    expect([foe.creature.ac < ac, foe.creature.gear]).toEqual([true, ['cloak-of-protection', 'weapon-1/Longsword']]);
    expect(foe.creature.wears).toBeUndefined();
    expect(foe.creature.tags?.includes('shield')).toBe(foe.unhoused === undefined && !off.includes('shield'));
    restLong(foe, edition);
    expect([foe.unclad, foe.unworn]).toEqual([undefined, undefined]);
  });

  it.each(['druid', 'wizard'] as const)('leaves what a body had off already off, for a %s in it as well', (role) => {
    const fighter = calling('fighter', edition, 5);
    const holding = shielded(fighter, edition);
    const caster = { ...calling(role, edition), actions: castingJar() };
    const { battle, soul, foe } = housed(edition, { caster, foe: holding });
    Object.assign(soul, { unclad: 6, unworn: ['shield'] });
    const beats = doAside(battle, soul, { key: `action/deed/${DOFF}` }, rolls());
    expect(beats).toContainEqual({ is: 'soul', who: 'soul', does: 'doffs', body: 'foe', off: ['armour'] });
    expect([soul.creature.tags?.includes('shield') ?? false, soul.creature.wears]).toEqual([false, undefined]);
    flits(battle, soul, GO_BACK, []);
    expect([foe.unworn, foe.unclad]).toEqual([['shield', 'armour'], 606]);
    expect([foe.creature.tags?.includes('shield') ?? false, foe.creature.wears]).toEqual([false, undefined]);
  });

  it('has what magic that body wears work for it, but for what is attuned to whoever’s body it is', () => {
    const fighter = calling('fighter', edition);
    const plain = housedAs(fighter, calling('paladin', edition), { edition });
    const on = ['armour-1', 'cloak-of-protection', 'weapon-1/Longsword'];
    const dressed = withGear(fighter, on, edition);
    const one = housedAs(dressed, calling('paladin', edition), { edition });
    expect([one.gear, one.ac, one.bare?.ac]).toEqual([['armour-1', 'weapon-1/Longsword'], plain.ac + 1, plain.ac]);
    const [was, is] = [named(plain.actions, 'Longsword'), named(one.actions, 'weapon-1 Longsword')];
    if (was.kind !== 'attack' || is.kind !== 'attack') throw new Error('no blows');
    expect([is.bonus - was.bonus, is.magical]).toEqual([1, true]);
    expect(housedAs(dressed, calling('paladin', edition), { edition, gear: on }).ac).toBe(plain.ac + 2);
  });

  it('strikes with a magic weapon that is attuned to whoever’s body it is as with a plain one', () => {
    const plain = armedHero('fighter', edition, [{ of: 'longsword', count: 1 }], { level: 5 });
    const one = housedAs(withGear(plain, ['flame-tongue/Longsword'], edition), wizard, { edition });
    const [is, was] = ['flame-tongue Longsword', 'Longsword'].map((name) => named(one.actions, name));
    expect([one.gear, is]).toEqual([[], { ...was, name: 'flame-tongue Longsword' }]);
  });

  it('is under none of the curses that whoever’s body it is has come under', () => {
    const cursed = withGear(calling('fighter', edition), ['armour-1', curseOf('shield-1')], edition);
    expect(housedAs(cursed, calling('paladin', edition), { edition }).gear).toEqual(['armour-1']);
  });

  it('wears nothing in a body that does not, whatever it wears on its own', () => {
    const clad: Creature = { ...calling('paladin', edition), wears: 'splint' };
    const one = housedAs(wizard, clad, { edition });
    expect([one.wears, one.ac]).toEqual([undefined, 10 + modifierOf(wizard.scores[1])]);
  });

  it('is no better for the magic on the body it left', () => {
    const plain = calling('wizard', edition);
    const dressed = withGear(plain, ['cloak-of-protection'], edition);
    expect(dressed.everySave).toBe(1);
    const one = housedAs(bandit, dressed, { edition });
    expect([one.gear, one.everySave]).toEqual([undefined, plain.everySave]);
    expect(one.ac).toBe(housedAs(bandit, plain, { edition }).ac);
    expect([soulOf(dressed, 17).saves, soulOf(dressed, 17).gear]).toEqual([plain.saves, undefined]);
  });

  it('is in the magic of that body where that is stilled for now, once it is stilled no more', () => {
    const dressed = withGear(calling('fighter', edition), ['armour-1'], edition);
    const stilled = { ...dressed.bare!, enchanted: dressed };
    const paladin = calling('paladin', edition);
    expect(housedAs(stilled, paladin, { edition })).toEqual(housedAs(dressed, paladin, { edition }));
  });

  it('strikes with all the body has in its pack, its other hand too, by its own skill at arms', () => {
    const rogue = calling('rogue', edition);
    const arms = rogue.arms!;
    const twin = armedHero('rogue', edition, [{ of: 'shortsword', count: 2 }], { level: 11 });
    const one = housedAs(twin, wizard, { edition });
    expect(names(one.bonus)).toContain(`${OFF_HAND}Shortsword`);
    expect([one.arms?.pack, one.arms?.trained, one.arms?.str]).toEqual([
      twin.arms!.pack,
      wizard.arms!.trained,
      modifierOf(twin.scores[0]),
    ]);
    expect(arms.pack).not.toEqual(twin.arms!.pack);
    expect(housedAs(bandit, wizard, { edition }).arms).toBeUndefined();
  });

  it('attacks as often as its calling has it do, with what the body strikes with', () => {
    const many: MultiAction = {
      ...{ kind: 'multi', name: 'Extra Attack', text: '', attackAction: true },
      steps: [{ times: 2, of: ['Quarterstaff', 'Unarmed Strike'] }],
    };
    const both: MultiAction = { ...many, name: WITH_BOTH, steps: [{ times: 1, of: ['Quarterstaff'] }] };
    const spells: MultiAction = { ...many, name: 'Bolts', attackAction: undefined };
    const able = { ...wizard, actions: [many, both, spells, ...(wizard.actions ?? [])] };
    const strikes = (host: Creature) =>
      housedAs(host, able, { edition }).actions?.flatMap((one) => (one.kind === 'multi' ? [one] : []));
    expect(strikes(bandit)).toEqual([
      { ...many, steps: [{ times: 2, of: ['Unarmed Strike', 'Scimitar', 'Light Crossbow'] }] },
      spells,
    ]);
    const fists = { ...many, steps: [{ times: 2, of: ['Unarmed Strike'] }] };
    expect(housedAs(bandit, { ...wizard, actions: [fists] }, { edition }).actions).toContainEqual(fists);
    const bitten = { ...many, steps: [{ times: 2, of: ['Quarterstaff'] }] };
    const bare = housedAs({ ...bandit, actions: [] }, { ...wizard, actions: [bitten] }, { edition });
    expect(bare.actions).toContainEqual({ ...many, steps: [{ times: 2, of: [] }] });
  });
});

/** The spell itself among what somebody casts, for one that has not readied it. */
function castingJar(): SpellsAction[] {
  return [
    {
      ...{ kind: 'spells', name: 'Jar', text: '', ability: 'int', dc: 17 },
      slots: { '6': 1 },
      spells: [{ spell: 'magic-jar', slot: 6 }],
    } as SpellsAction,
  ];
}

describe('what somebody is in the body of another, by the older rules alone', () => {
  const edition = '5.1';
  const { monster } = rulesShelf(edition);
  const wizard = calling('wizard', edition);

  it('is what the books have that body be, which strikes and wears what it does as it always did', () => {
    const veteran = monster('veteran');
    const one = housedAs(veteran, wizard, { edition });
    expect([one.ac, one.tags, one.id]).toEqual([17, veteran.tags, 'wizard']);
    expect(one.actions?.slice(0, 4)).toEqual(veteran.actions);
    expect(names(one.traits)).not.toContain('Untrained Armor');
    expect(one.skills).toMatchObject({ athletics: 5 });
    expect(one.passivePerception).toBe(Math.max(12 + modifierOf(wizard.scores[4]), wizard.passivePerception));
  });

  it('has nothing of what the calling of whose body it is does for that one all the time', () => {
    const inBodyOf = (role: AdventurerRole, level = 11): Creature =>
      housedAs(calling(role, edition, level), wizard, { edition });
    const [druid, warlock, cleric] = [inBodyOf('druid'), inBodyOf('warlock'), inBodyOf('cleric')];
    expect(calling('druid', edition).immune).toEqual(['poison']);
    expect([druid.immune, druid.conditionImmune, druid.tools]).toEqual([undefined, undefined, undefined]);
    expect(druid.trainedIn).toEqual({});
    expect([warlock.senses, warlock.withstands]).toEqual([{ darkvision: 60 }, undefined]);
    expect([cleric.speed, cleric.resists]).toEqual([{ walk: 25 }, ['poison']]);
    expect([inBodyOf('monk').speed, inBodyOf('barbarian').speed]).toEqual([{ walk: 30 }, { walk: 30 }]);
  });

  it('speaks what the people and the past of whose body it is had that one speak, and no more', () => {
    const spoken = (role: AdventurerRole, level = 11) =>
      housedAs(calling(role, edition, level), wizard, { edition }).tongues;
    for (const role of ['druid', 'ranger'] as const) {
      const { tongues = [], bornWith } = calling(role, edition);
      expect([spoken(role), tongues.length > spoken(role)!.length], role).toEqual([bornWith?.tongues, true]);
    }
    expect(spoken('druid')).toEqual(expect.arrayContaining(['common', 'gnomish']));
    expect(spoken('druid')).not.toContain('druidic');
    expect(spoken('cleric')).toEqual(calling('cleric', edition).tongues);
    expect(calling('monk', edition, 13).tongues).toEqual(['all']);
    expect(spoken('monk', 13)).toEqual(calling('monk', edition, 13).bornWith?.tongues);
    expect(spoken('wizard')).toEqual(wizard.tongues);
  });

  it('takes along what its own calling does for it all the time', () => {
    const grimlock = monster('grimlock');
    const druid = housedAs(grimlock, calling('druid', edition), { edition });
    expect([druid.immune, druid.conditionImmune]).toEqual([['poison'], ['blinded', 'poisoned']]);
    expect([druid.tools, druid.tongues]).toEqual([calling('druid', edition).tools, ['undercommon', 'druidic']]);
    expect([druid.tags, druid.trainedIn]).toEqual([['grimlock'], { armour: 'medium', shield: true, noMetal: true }]);
    const warlock = housedAs(grimlock, calling('warlock', edition), { edition });
    expect([warlock.senses, warlock.withstands]).toEqual([{ ...grimlock.senses, darkSight: 120 }, ['cold']]);
    const mage: Creature = { ...monster('mage'), immune: ['cold'] };
    const one = housedAs(grimlock, mage, { edition });
    expect([one.tongues, one.immune, one.tags]).toEqual([['undercommon'], undefined, ['grimlock']]);
  });

  it('casts what that body casts too, by its own mind, out of slots counted apart from its own', () => {
    const mage = monster('mage');
    const { battle, soul, foe } = housed(edition, {
      foe: mage,
      caster: jarCaster({ scores: [8, 14, 12, 13, 13, 11] }),
    });
    expect(soul.outside?.host).toBe('foe');
    const casting = castingOf(soul.creature).find(({ apart }) => apart === HOSTS);
    expect(casting).toMatchObject({ dc: 14 + modifierOf(13) - modifierOf(17) });
    const slot = slotKeyOf({ apart: HOSTS }, 3);
    expect(slot).not.toBe('slot:3');
    soul.used[slot] = 2;
    soul.used['slot:3'] = 1;
    flits(battle, soul, GO_BACK, []);
    expect([foe.used['slot:3'], soul.used[slot], soul.used['slot:3']]).toEqual([2, undefined, 1]);
  });

  it('finds the slots and the uses that body had left as it comes into it', () => {
    const at = housed(edition);
    flits(at.battle, at.soul, GO_BACK, []);
    const friend: Fighter = at.friend;
    friend.creature = { ...monster('mage'), type: 'humanoid' };
    friend.used = { 'slot:5': 1, Trick: 1 };
    flits(at.battle, at.soul, POSSESS, ['friend'], [1, 20]);
    expect(at.soul.outside?.host).toBe('friend');
    expect([at.soul.used[slotKeyOf({ apart: HOSTS }, 5)], at.soul.used['Trick']]).toEqual([1, 1]);
    expect(at.soul.used['slot:5']).toBeUndefined();
  });

  it('puts a shield alone down in a fight, and armour with the time for it alone', () => {
    const caster = { ...wizard, actions: [...(wizard.actions ?? []), ...castingJar()] };
    const isOffered = (foe: Creature): boolean => {
      const { battle, soul } = housed(edition, { caster, foe });
      battle.turn = soul.id;
      soul.spent = freshTurn();
      return usesOf(battle, soul, 'action').some(({ action }) => [DOFF, DOFF_SHIELD].includes(action.name));
    };
    const monk = calling('monk', edition);
    const shielded = { ...monk, tags: [...(monk.tags ?? []), 'shield'], ac: monk.ac + 2 };
    expect([isOffered(shielded), isOffered(calling('fighter', edition)), isOffered(monk)]).toEqual([
      true,
      false,
      false,
    ]);
    const { battle, soul, foe } = housed(edition, { caster, foe: shielded });
    const { ac } = soul.creature;
    const off = ['shield'];
    expect(flits(battle, soul, DOFF_SHIELD, [])).toContainEqual({
      is: 'soul',
      who: 'soul',
      does: 'doffs',
      body: foe.id,
      off,
    });
    expect([ac - soul.creature.ac, soul.creature.wears]).toEqual([2, undefined]);
    flits(battle, soul, GO_BACK, []);
    expect([foe.unclad, foe.unworn]).toEqual([6, off]);
  });

  it('is hampered by a shield alone it has not learnt to use, which it puts down with an action', () => {
    const rogue = calling('rogue', edition);
    const holding = { ...rogue, tags: [...(rogue.tags ?? []), 'shield'], ac: rogue.ac + 2 };
    const bard = calling('bard', edition);
    const one = housedAs(holding, bard, { edition });
    expect(named(one.traits, 'Untrained Shield').boon?.noSpells).toBe(true);
    expect(named(one.actions, DOFF_SHIELD).seconds).toBeUndefined();
    const without = housedAs(holding, bard, { edition, isDoffed: true });
    expect([one.ac - without.ac, without.wears, names(without.traits).includes('Untrained Shield')]).toEqual([
      2,
      one.wears,
      false,
    ]);
  });

  it('strikes with the weapons one of a calling holds by its own practice with them', () => {
    const { fighter, one } = { fighter: calling('fighter', edition), one: calling('wizard', edition) };
    const held = housedAs(fighter, one, { edition });
    const blows = held.actions?.filter(({ kind }) => kind === 'attack') ?? [];
    expect(blows.length).toBeGreaterThan(0);
    const trained = housedAs(fighter, calling('paladin', edition), { edition });
    for (const blow of blows) {
      const sure = named(trained.actions, blow.name);
      if (blow.kind !== 'attack' || sure.kind !== 'attack') continue;
      expect([0, PRACTICE]).toContain(sure.bonus - blow.bonus);
    }
  });
});

describe('what somebody is in the body of another, by the newer rules alone', () => {
  const edition = '5.2.1';
  const { monster } = rulesShelf(edition);
  const wizard = calling('wizard', edition);

  it('is what it was but for the hit points, the strength and the like, the speed and the senses of the body', () => {
    const priest = { ...monster('priest'), senses: { darkvision: 90 } };
    const one = housedAs(priest, wizard, { edition });
    expect([one.id, one.cr, one.hitDice, one.senses, one.speed]).toEqual([
      wizard.id,
      wizard.cr,
      priest.hitDice,
      priest.senses,
      priest.speed,
    ]);
    expect(castingOf(one)).toEqual(castingOf(wizard));
    expect(names(one.traits)).toEqual([...names(wizard.traits), 'Untrained Armor']);
    expect(one.passivePerception).toBe(wizard.passivePerception);
    expect(one.initiative).toBe(wizard.initiative + modifierOf(priest.scores[1]) - modifierOf(wizard.scores[1]));
    expect(one.saves[0]).toBe(wizard.saves[0] + modifierOf(priest.scores[0]) - modifierOf(wizard.scores[0]));
  });

  it('strikes with what is in the hands of the body, as well as it is practised with that', () => {
    const one = housedAs(monster('bandit'), wizard, { edition });
    expect(named(one.actions, 'Light Crossbow')).toMatchObject({
      bonus: 1 + PRACTICE,
      hit: { damage: [{ dice: '1d8+1', type: 'piercing' }] },
    });
    expect(named(one.actions, 'Scimitar')).toMatchObject({ bonus: 1 });
    expect(
      named(housedAs(monster('bandit'), calling('fighter', edition), { edition }).actions, 'Scimitar')
    ).toMatchObject({ bonus: 1 + PRACTICE });
  });

  it('strikes with the weapon of that body alone, and with none of what the body does with it besides', () => {
    const [fighter, sage] = [calling('fighter', edition), calling('wizard', edition)];
    const blowsIn = (host: string, own: Creature) =>
      (housedAs(monster(host), own, { edition }).actions ?? []).flatMap((one) =>
        one.kind === 'attack' && !names(own.actions).includes(one.name) ? [[one.name, one.bonus, one.hit?.damage]] : []
      );
    const sickle = [{ dice: '1d4', type: 'slashing' }];
    expect(blowsIn('cultist', fighter)).toEqual([['Ritual Sickle', PRACTICE, sickle]]);
    const staff = [{ dice: '1d8', type: 'bludgeoning' }];
    expect(blowsIn('druid', fighter)).toEqual([['Vine Staff', PRACTICE, staff]]);
    expect(blowsIn('druid', sage)).toEqual([['Vine Staff', 0, staff]]);
    expect(blowsIn('mage', fighter)).toEqual([]);
  });

  it('attacks with a weapon in either hand as its own practice has it do, once and no more', () => {
    const rogue = calling('rogue', edition);
    const both = (one: Creature) => names(one.actions).filter((name) => name === WITH_BOTH);
    expect([both(rogue), both(housedAs(rogue, rogue, { edition }))]).toEqual([[WITH_BOTH], [WITH_BOTH]]);
    expect(both(housedAs(rogue, wizard, { edition }))).toEqual([]);
  });

  it('wears what the body wears, and holds up its shield where it has learnt to', () => {
    const shielded = { ...monster('bandit'), ac: 14, tags: ['shield'] };
    expect(housedAs(shielded, wizard, { edition }).ac).toBe(12);
    const fighter = { ...calling('fighter', edition), traits: [] };
    expect(housedAs(shielded, fighter, { edition }).ac).toBe(14);
    expect(housedAs(monster('knight'), fighter, { edition }).ac).toBe(18);
    expect(housedAs(monster('knight'), calling('fighter', edition), { edition }).ac).toBe(19);
  });

  it('keeps what else it was, and has the rope that body carries in place of its own', () => {
    const [druid, fighter] = [calling('druid', edition), calling('fighter', edition)];
    const isRoped = (host: Creature, own: Creature) => housedAs(host, own, { edition }).tags?.includes(ROPED);
    expect([isRoped(monster('bandit'), druid), isRoped(fighter, wizard)]).toEqual([false, true]);
    const one = housedAs(calling('monk', edition), druid, { edition });
    expect([one.resists, one.tools, one.tongues]).toEqual([druid.resists, druid.tools, druid.tongues]);
    expect(one.speed).toEqual(calling('monk', edition).speed);
  });

  it('is offered none of the blows of its own hands, which are not there', () => {
    const { soul, battle } = housed(edition, {
      caster: { ...wizard, actions: [...(wizard.actions ?? []), ...castingJar()] },
      foe: { ...monster('bandit') },
    });
    battle.turn = soul.id;
    soul.spent = freshTurn();
    const blows = usesOf(battle, soul, 'action').flatMap(({ action }) =>
      action.kind === 'attack' ? [action.name] : []
    );
    expect(new Set(blows)).toEqual(new Set(['Scimitar', 'Light Crossbow', 'Unarmed Strike']));
  });
});
