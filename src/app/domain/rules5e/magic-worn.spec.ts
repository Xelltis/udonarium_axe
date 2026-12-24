import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { rollDeathSave, rollSave, type SaveAgainst, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { armourOf, checkBonusOf, saveBonusOf, speedOf, strikeShiftOf } from '@axe/domain/rules5e/conditions';
import { coverAgainst } from '@axe/domain/rules5e/cover';
import { settleUnworn } from '@axe/domain/rules5e/donning';
import { bearPlace } from '@axe/domain/rules5e/exposure';
import type { ClothesOver } from '@axe/domain/rules5e/gear-armour';
import { blowNamed, castsOfOwn } from '@axe/domain/rules5e/gear-kit';
import { isAtHand } from '@axe/domain/rules5e/grips';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { worthOfOwnGift } from '@axe/domain/rules5e/own-gifts';
import { ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import type {
  ArmourName,
  AttackAction,
  Creature,
  DamageKind,
  RulesEdition,
  SmallAction,
} from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { blowOfItem } from '@axe/domain/rules5e/weapons';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const LOW = [2, 20] as const;

const made = (role: AdventurerRole, level: number, edition: RulesEdition, clothes?: ClothesOver): Creature =>
  adventurerOf(role, level, edition, { spells: rulesShelf(edition).spells, seed: 'worn', clothes });

/** Somebody of a calling in a suit of armour, with some magic things on. */
const clad = (armour: ArmourName, worn: string[], edition: RulesEdition): Creature =>
  withGear(made('fighter', 5, edition, { armour, shield: false }), worn, edition);

/** A fight of one by itself, or with whoever else is told. */
function alone(mine: Creature, edition: RulesEdition, ...others: [string, Creature, number, number][]) {
  const battle = battleOf([['me', mine, 5, 5], ...others], { edition });
  return { battle, me: fighterIn(battle, 'me') };
}

/** What somebody is dealt of so much damage of a kind that magic deals, or that none does. */
function taken(mine: Creature, edition: RulesEdition, type: DamageKind, draw: Draw, magical = true, amount = 20) {
  const { battle, me } = alone({ ...mine, hp: 500 }, edition);
  const beats = hurt(battle, me, [{ type, amount }], { name: 'Trap', by: undefined, magical }, draw);
  return { lost: me.maxHp - me.hp, beats };
}

describe.each(EDITIONS)('what magic things that are worn do, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';

  it('has goggles of night see sixty feet farther in the dark than their wearer does by whatever else', () => {
    const plain = { ...made('fighter', 5, edition), senses: { darkvision: 60 } };
    const seen = (worn: string[], of: Creature = plain): number => withGear(of, worn, edition).senses?.darkvision ?? 0;
    expect([seen(['goggles-of-night']), seen(['goggles-of-night'], { ...plain, senses: {} })]).toEqual([120, 60]);
    expect(
      [
        ['goggles-of-night', 'robe-of-eyes'],
        ['robe-of-eyes', 'goggles-of-night'],
      ].map((one) => seen(one))
    ).toEqual([180, 180]);
  });

  it('has a ring of warmth keep off the cold as its book has it: half of it, or two dice each time', () => {
    const ringed = withGear(made('fighter', 5, edition), ['ring-of-warmth'], edition);
    const { lost, beats } = taken(ringed, edition, 'cold', rolls([5, 8], [4, 8]));
    expect(lost).toBe(isOlder ? 10 : 11);
    expect(beats.some(({ is }) => is === 'dulled')).toBe(!isOlder);
    expect(taken(ringed, edition, 'fire', rolls()).lost).toBe(20);
  });

  it('has dragon scale mail ward from the breath of dragons, and from their presence by the older rules', () => {
    const suit = 'dragon-scale-mail/red/scale-mail';
    const { battle, me } = alone(clad('scale-mail', [suit], edition), edition, [
      'foe',
      dummy({ type: 'dragon' }),
      6,
      5,
    ]);
    const modeOf = (name: string): string => saveOddsOf(battle, me, 'wis', { name, by: 'foe' }).mode;
    expect(['Fire Breath', 'Frightful Presence', 'Tail'].map(modeOf)).toEqual([
      'advantage',
      isOlder ? 'advantage' : 'plain',
      'plain',
    ]);
    expect(taken(me.creature, edition, 'fire', rolls()).lost).toBe(10);
    expect(armourOf(me) - clad('scale-mail', [], edition).ac).toBe(1);
  });

  it('tells the wearer of dragon scale mail where the nearest dragon of that kind is, once till dawn', () => {
    const suit = 'dragon-scale-mail/red/scale-mail';
    const at = (id: string, col: number): [string, Creature, number, number] => [
      `foe-${id}`,
      dummy({ id, type: 'dragon' }),
      col,
      5,
    ];
    const { battle, me } = alone(
      clad('scale-mail', [suit], edition),
      edition,
      at('young-blue-dragon', 7),
      at('red-dragon-wyrmling', 15)
    );
    const [use] = handUsesOf(battle, me).filter(({ key }) => key.includes('dragon-scale-mail'));
    const beats = doByHand(battle, me, { key: use.key }, rolls()) ?? [];
    expect(JSON.stringify(beats)).toContain('"feet":50');
    expect(me.used).toEqual({ [suit]: 1 });
    expect(handUsesOf(battle, me).some(({ key, isReady }) => key === use.key && isReady)).toBe(false);
  });

  it('goes over ice and snow in boots of the winterlands as over any ground, and takes half of the cold', () => {
    const { battle, me } = alone(withGear(made('fighter', 5, edition), ['boots-of-the-winterlands'], edition), edition);
    expect(me.creature.traits?.some(({ boon }) => boon?.overIce)).toBe(true);
    expect(taken(me.creature, edition, 'cold', rolls()).lost).toBe(10);
    expect(battle.fighters).toHaveLength(1);
  });

  it('has a stone of good luck add one to every check and every save, whatever skill that is of', () => {
    const plain = alone(made('fighter', 5, edition), edition).me;
    const lucky = alone(withGear(made('fighter', 5, edition), ['stone-of-good-luck'], edition), edition).me;
    const all = (who: Fighter): number[] => [
      checkBonusOf(who, 'int'),
      checkBonusOf(who, 'cha', 'deception'),
      checkBonusOf(who, 'str', 'athletics'),
      saveBonusOf(who, 'wis'),
    ];
    expect(all(lucky)).toEqual(all(plain).map((one) => one + 1));
  });

  it('gives a dwarf no more of a belt of dwarvenkind than its constitution', () => {
    const belted = (tags: string[]): Creature =>
      withGear({ ...dummy({ tags }), senses: {} }, ['belt-of-dwarvenkind'], edition);
    const [dwarf, other] = [belted(['dwarf']), belted([])];
    expect([dwarf.scores[2], other.scores[2]]).toEqual([12, 12]);
    expect([dwarf.resists, dwarf.senses?.darkvision]).toEqual([undefined, undefined]);
    expect([other.resists, other.senses?.darkvision]).toEqual([['poison'], 60]);
  });

  it('puts on what adds to a score after what sets one, and what betters a practised roll before all else', () => {
    const plain = made('fighter', 3, edition);
    const both = ['belt-of-dwarvenkind', 'amulet-of-health'];
    const con = (worn: string[]): number => withGear(plain, worn, edition).scores[2];
    expect([con(both), con([...both].reverse())]).toEqual([20, 20]);
    const saves = (worn: string[]): number[] => withGear(plain, worn, edition).saves;
    const others = ['ring-of-protection', 'ioun-stone-of-mastery'];
    expect(saves(others)).toEqual(saves([...others].reverse()));
    expect(saves(others)).toEqual(saves(['ioun-stone-of-mastery']).map((save) => save + 1));
  });

  it('has one who is not trained with a bow shoot as one who is in bracers of archery', () => {
    const wizard = made('wizard', 5, edition);
    const kept = { ...wizard, arms: wizard.arms && { ...wizard.arms, trained: ['dagger' as const] } };
    const bow = 'weapon-1/Shortbow';
    const shot = (worn: string[], of: Creature = kept): AttackAction =>
      blowNamed(withGear(of, worn, edition), blowOfItem(bow))!;
    const [plain, braced] = [shot([bow]), shot([bow, 'bracers-of-archery'])];
    expect(braced.bonus - plain.bonus).toBe(3);
    const archer = made('fighter', 5, edition);
    expect(shot([bow, 'bracers-of-archery'], archer).bonus).toBe(shot([bow], archer).bonus);
    expect(shot([bow, 'bracers-of-archery'], archer).hit?.damage?.[0].dice).not.toBe(
      shot([bow], archer).hit?.damage?.[0].dice
    );
  });

  it('has a wand of the war mage help the spells of its wearer strike for as long as it is held', () => {
    const wand = 'wand-of-the-war-mage-2';
    const { me } = alone(withGear(made('wizard', 5, edition), [wand], edition), edition);
    const ray: AttackAction = { kind: 'attack', name: 'fire-bolt', text: '', to: 'ranged', bonus: 5, spell: true };
    const staff: AttackAction = { ...ray, name: 'Quarterstaff', spell: undefined };
    me.grip = [wand];
    expect([strikeShiftOf(me, ray, edition).hit, strikeShiftOf(me, staff, edition).hit]).toEqual([2, 0]);
    expect([coverAgainst(me, ray, 2), coverAgainst(me, ray, 5), coverAgainst(me, staff, 2)]).toEqual([0, 5, 2]);
    me.grip = [];
    expect([strikeShiftOf(me, ray, edition).hit, coverAgainst(me, ray, 2)]).toEqual([0, 2]);
  });

  it('has a staff of power guard whoever holds it, against death as well, and leave the numbers of wands as they are', () => {
    const plain = made('wizard', 11, edition);
    const { battle, me } = alone(withGear(plain, ['wand-of-fireballs', 'staff-of-power'], edition), edition);
    const wand = castsOfOwn(me.creature).find(({ name }) => name === 'wand-of-fireballs');
    expect(wand).toMatchObject({ dc: 15, bonus: 7 });
    const numbers = (): number[] => [armourOf(me), saveBonusOf(me, 'str')];
    me.grip = [];
    const bare = numbers();
    const dying = (): number => rollDeathSave(battle, me, rolls([10, 20])).roll.total;
    const alike = dying();
    me.grip = ['staff-of-power'];
    expect(isAtHand(me, { holding: 'staff-of-power' })).toBe(true);
    expect(numbers()).toEqual(bare.map((one) => one + 2));
    expect(dying()).toBe(alike + 2);
  });

  it('has a robe of the archmagi better the spells of its wearer alone', () => {
    const plain = made('wizard', 11, edition);
    const own = (of: Creature) => castsOfOwn(of).find(({ ability }) => ability !== undefined)!;
    const robed = withGear(plain, ['wand-of-fireballs', 'robe-of-the-archmagi'], edition);
    expect([own(robed).dc! - own(plain).dc!, own(robed).bonus! - own(plain).bonus!]).toEqual([2, 2]);
    expect(castsOfOwn(robed).find(({ name }) => name === 'wand-of-fireballs')).toMatchObject({ dc: 15, bonus: 7 });
  });

  it('has boots of speed double how fast one walks, and by the newer rules how fast one flies as well', () => {
    const quick = (speed: Creature['speed']): number => {
      const creature = withGear({ ...made('fighter', 5, edition), speed }, ['boots-of-speed'], edition);
      const { battle, me } = alone(creature, edition);
      const before = speedOf(battle, me);
      doByHand(battle, me, { key: 'bonus/deed/boots-of-speed' }, rolls());
      return speedOf(battle, me) - before;
    };
    expect(quick({ walk: 30 })).toBe(30);
    expect(quick({ walk: 30, fly: 50 })).toBe(isOlder ? 10 : 50);
  });

  it('has armour of invulnerability take nothing of what no magic deals for ten minutes, once a day', () => {
    const suit = 'armour-of-invulnerability/plate';
    const { battle, me } = alone({ ...clad('plate', [suit], edition), hp: 500 }, edition);
    const loses = (magical: boolean): number => {
      const before = me.hp;
      hurt(battle, me, [{ type: 'slashing', amount: 20 }], { name: 'Trap', by: undefined, magical }, rolls());
      return before - me.hp;
    };
    expect([loses(false), loses(true)]).toEqual([10, isOlder ? 20 : 10]);
    doByHand(battle, me, { key: `action/deed/${suit}` }, rolls());
    expect([loses(false), loses(true)]).toEqual([0, isOlder ? 20 : 0]);
    expect(me.used).toEqual({ [suit]: 1 });
  });

  it('has a scarab of protection turn a failed save against the dead or their magic into one that is made', () => {
    const scarab = 'scarab-of-protection';
    const worn = withGear(dummy({ hp: 90 }), [scarab], edition);
    const { battle, me } = alone(worn, edition, ['foe', casterOf({ harm: 6, fireball: 3 }, { type: 'undead' }), 6, 5]);
    const failing = (name: string, by: string | undefined, how: Partial<SaveAgainst> = {}): boolean => {
      me.reacted = false;
      return rollSave(battle, me, 'con', 15, { name, by, grave: true, ...how }, rolls([2, 20], [2, 20])).made;
    };
    expect(armourOf(me) - 12).toBe(isOlder ? 0 : 1);
    expect([failing('harm', undefined, { spell: true }), failing('Trap', undefined)]).toEqual([true, false]);
    expect([failing('Wail', 'foe'), failing('bless', 'foe', { holds: true })]).toEqual([true, false]);
    fighterIn(battle, 'foe').creature = { ...fighterIn(battle, 'foe').creature, type: 'beast' };
    expect(failing('fireball', 'foe', { spell: true })).toBe(false);
    expect(me.used).toEqual({ [scarab]: 2 });
    me.used = { [scarab]: 11 };
    const last = rollSave(
      battle,
      me,
      'con',
      15,
      { name: 'harm', by: undefined, spell: true, grave: true },
      rolls(LOW, LOW)
    );
    expect(last.beat).toMatchObject({ roll: { aids: [{ by: scarab, comes: true, breaks: true }] } });
    expect([battle.gearCame, me.creature.gear]).toEqual([[{ who: 'me', id: scarab, as: 'gone' }], []]);
  });

  it('is worth calling on to one left to itself as those about it strike hard with what no magic is in', () => {
    const suit = 'armour-of-invulnerability/plate';
    const maul: AttackAction = {
      ...(dummy().actions![0] as AttackAction),
      hit: { damage: [{ dice: '2d8+4', type: 'bludgeoning' }] },
    };
    const worth = (actions: AttackAction[], foes: number): number => {
      const others = Array.from({ length: foes }, (_, nth): [string, Creature, number, number] => [
        `foe${nth}`,
        dummy({ actions }),
        6,
        5 + nth,
      ]);
      const { battle, me } = alone(clad('plate', [suit], edition), edition, ...others);
      const deed = me.creature.actions!.find(({ name }) => name === suit) as SmallAction;
      return worthOfOwnGift(battle, me, deed) ?? NaN;
    };
    expect(worth([maul], 2)).toBeCloseTo(23.4);
    expect([worth([maul], 0), worth([{ ...maul, magical: true }], 2)]).toEqual([0, isOlder ? 0 : worth([maul], 2)]);
  });

  it('ends what something gave whoever wore it as that is off them, and leaves what it did to others', () => {
    const suit = 'plate-armour-of-etherealness/plate';
    const { battle, me } = alone(clad('plate', [suit], edition), edition, ['foe', dummy(), 6, 5]);
    const foe = fighterIn(battle, 'foe');
    doByHand(battle, me, { key: `action/deed/${suit}` }, rolls());
    foe.effects.push({ name: suit, from: 'me', boon: { ac: 1 } });
    const isAway = (): boolean => me.effects.some(({ boon }) => boon?.ethereal !== undefined);
    expect(settleUnworn(battle)).toEqual([]);
    expect(isAway()).toBe(true);
    me.creature = clad('plate', [], edition);
    const ends: Beat[] = settleUnworn(battle);
    expect([isAway(), ends.length > 0, foe.effects.length]).toEqual([false, true, 1]);
  });
});

describe('the cold of the weather, by the 5.2.1 rules', () => {
  it('does nothing to one with a ring of warmth on', () => {
    const chilled = (worn: string[]): Beat[] => {
      const battle: Battle = battleOf([['me', withGear(made('fighter', 5, '5.2.1'), worn), 5, 5]]);
      Object.assign(battle, { clime: { cold: true } });
      return bearPlace(battle, fighterIn(battle, 'me'), ROUNDS_AN_HOUR, rolls([2, 20]), { isFighting: false });
    };
    expect(chilled([])).not.toEqual([]);
    expect(chilled(['ring-of-warmth'])).toEqual([]);
  });
});
