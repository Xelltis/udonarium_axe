import { AskedNow, askingWith } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { heedWhen, stockGuardians, STORING, storingFor } from '@axe/domain/rules5e/guardian-bond';
import { bendsOf, doByHand, HAND_ORDER, handUsesOf, keepOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import type { AttackAction, DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { shieldedBy } from '@axe/domain/rules5e/stood-by';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { ONE } from '@axe/testing/rules5e-met';

const EDITIONS = ['5.1', '5.2.1'] as const;

interface Guarded {
  readonly battle: Battle;
  readonly mage: Fighter;
  readonly guardian: Fighter;
  readonly hero: Fighter;
}

/** A mage at column 2 whose guardian is some columns off, and a hero twenty feet from the mage on the other side. */
function guarded(edition: RulesEdition, away = 1, creature = rulesShelf(edition).monster('mage')): Guarded {
  const battle = battleOf(
    [
      ['foe', creature, 2, 5],
      ['foe-guardian', rulesShelf(edition).monster('shield-guardian'), 2 + away, 5],
      ['hero', dummy({ hp: 200 }), 2, 9],
    ],
    { edition, ground: openGround(30, 20) }
  );
  battle.turn = 'foe';
  const [mage, guardian, hero] = ['foe', 'foe-guardian', 'hero'].map((id) => fighterIn(battle, id));
  return { battle, mage, guardian, hero };
}

function dealt(battle: Battle, target: Fighter, parts: [DamageKind, number][], from: object = {}): Beat[] {
  const all = parts.map(([type, amount]) => ({ type, amount, thrown: { dice: '', faces: [], total: amount } }));
  return hurt(battle, target, all as never, { by: 'hero', name: 'x', magical: true, ...from }, rolls());
}

const lost = ({ hp, maxHp }: Fighter): number => maxHp - hp;
/** The key of the fireball of a mage: out of a slot by the older rules, and so many times a day by the newer. */
const FIREBALL = { '5.1': 'action/spell/fireball/3', '5.2.1': 'action/spell/fireball/0' } as const;

/** The level a mage casts that at. */
const LEVEL = { '5.1': 3, '5.2.1': 4 } as const;

/** A guardian that has a fireball of its mage in it, cast by hand. */
function stored(edition: RulesEdition, away = 1): Guarded {
  const found = guarded(edition, away);
  doByHand(found.battle, found.mage, { key: `${FIREBALL[edition]}~kept` }, rolls());
  return found;
}

const spellsOf = (battle: Battle, guardian: Fighter) => {
  guardian.spent = freshTurn();
  return usesOf(battle, guardian, 'action').filter(({ action }) => action.name === STORING);
};

describe.each(EDITIONS)('a guardian bound to an amulet, by the rules of %s', (edition) => {
  it('is dealt half of what whoever wears that is dealt, the odd one with it', () => {
    const { battle, mage, guardian } = guarded(edition, 12);
    const beats = dealt(battle, mage, [
      ['force', 3],
      ['cold', 4],
    ]);
    expect([lost(mage), lost(guardian)]).toEqual([3, 4]);
    expect(beats).toContainEqual(
      expect.objectContaining({ is: 'hurt', who: 'foe-guardian', name: 'Bound', amount: 4 })
    );
    dealt(battle, mage, [['force', 1]]);
    expect([lost(mage), lost(guardian)]).toEqual([3, 5]);
  });

  it('bears none of it from over 60 feet off, once it is destroyed, of what is no damage, or for anybody else', () => {
    const far = guarded(edition, 14);
    dealt(far.battle, far.mage, [['force', 8]]);
    const felled = guarded(edition);
    felled.guardian.dead = true;
    dealt(felled.battle, felled.mage, [['force', 8]]);
    const drained = guarded(edition);
    dealt(drained.battle, drained.mage, [['force', 8]], { loss: true });
    const other = guarded(edition);
    dealt(other.battle, other.hero, [['force', 8]]);
    expect([far, felled, drained].map(({ mage, guardian }) => [lost(mage), lost(guardian)])).toEqual([
      [8, 0],
      [8, 0],
      [8, 0],
    ]);
    expect([lost(other.hero), lost(other.guardian)]).toEqual([8, 0]);
  });

  it('takes no harm by its half of what it is immune to', () => {
    const { battle, mage, guardian } = guarded(edition);
    dealt(battle, mage, [['poison', 9]]);
    expect([lost(mage), lost(guardian)]).toEqual([4, 0]);
  });
});

describe('what is dealt a creature somebody it is on bears half of', () => {
  it('is the odd one of it less by the older rules, that one being dealt the rest, and as much by the newer', () => {
    const halves = EDITIONS.map((edition) => {
      const battle = battleOf(
        [
          ['foe', dummy({ hp: 100 }), 2, 5],
          ['hero', dummy({ hp: 100 }), 2, 5],
        ],
        { edition }
      );
      const [foe, hero] = ['foe', 'hero'].map((id) => fighterIn(battle, id));
      hero.effects.push({ name: 'Smother', from: 'foe', shares: true });
      dealt(battle, foe, [['force', 7]]);
      return [lost(foe), lost(hero)];
    });
    expect(halves).toEqual([
      [3, 4],
      [3, 3],
    ]);
  });
});

describe.each(EDITIONS)('a spell cast into a guardian, by the rules of %s', (edition) => {
  it('is held there and does nothing else, for what it takes to cast it, any held before being lost', () => {
    const { battle, mage, guardian, hero } = guarded(edition);
    const [bolt] = usesOf(battle, mage, 'action').filter(({ cast }) => cast?.spell.id === 'fireball');
    const beats = doByHand(battle, mage, { key: `${FIREBALL[edition]}~kept` }, rolls())!;
    expect(beats).toEqual([
      { is: 'stores', who: 'foe', at: 'foe-guardian', spell: 'fireball', level: LEVEL[edition], as: 'kept' },
    ]);
    expect(guardian.stored).toMatchObject({
      known: { spell: 'fireball', level: LEVEL[edition] },
      by: 'foe',
      dc: bolt.cast!.dc,
    });
    expect([mage.used['slot:3'] ?? mage.used['spell:fireball'], mage.spent.action]).toEqual([1, true]);
    expect([lost(guardian), lost(hero)]).toEqual([0, 0]);

    mage.spent = freshTurn();
    const cantrip = handUsesOf(battle, mage).find(({ name, isReady }) => name === 'light' && isReady)!;
    doByHand(battle, mage, { key: keepOf(battle, mage, cantrip.key)!.key }, rolls());
    expect(guardian.stored?.known.spell).toBe('light');
  });

  it('is offered with the spell taken up, on and off, and never bent as well', () => {
    const { battle, mage } = guarded(edition);
    const plain = FIREBALL[edition];
    expect(keepOf(battle, mage, plain)).toEqual({ guardian: 'foe-guardian', isOn: false, key: `${plain}~kept` });
    expect(keepOf(battle, mage, `${plain}~kept`)).toEqual({ guardian: 'foe-guardian', isOn: true, key: plain });
    expect(bendsOf(battle, mage, `${plain}~kept`)).toEqual([]);
  });

  it('is of the fourth level at most, no reaction, and cast by whoever wears the amulet alone', () => {
    const { battle, mage, hero } = guarded(edition);
    const cone = handUsesOf(battle, mage).find(({ name, isReady }) => name === 'cone-of-cold' && isReady)!;
    expect(keepOf(battle, mage, cone.key)).toBeNull();
    const light = usesOf(battle, mage, 'action').find(({ cast }) => cast?.spell.id === 'light')!;
    const { cast } = light;
    expect(storingFor(battle, mage, light)?.stores).toBe('foe-guardian');
    for (const spell of ['shield', 'divine-smite'].flatMap((id) => battle.spellOf(id) ?? [])) {
      expect(storingFor(battle, mage, { ...light, cast: { ...cast!, spell } }), spell.id).toBeUndefined();
    }
    hero.creature = rulesShelf(edition).monster('mage');
    battle.turn = 'hero';
    expect(keepOf(battle, hero, FIREBALL[edition])).toBeNull();
  });

  it('is cast by the guardian as whoever cast it in would, of no components, and is gone then', () => {
    const { battle, mage, guardian, hero } = stored(edition);
    guardian.stored = { ...guardian.stored!, due: true };
    battle.turn = 'foe-guardian';
    guardian.effects.push({ name: 'silence', from: 'hero', until: 'leaves', boon: { noSpells: 'verbal' } });
    const [use, ...others] = spellsOf(battle, guardian);
    expect(others).toEqual([]);
    expect(use.cast).toMatchObject({
      level: LEVEL[edition],
      dc: guardian.stored!.dc,
      bonus: guardian.stored!.bonus,
      plus: 3,
    });
    perform(
      battle,
      guardian,
      use,
      { at: hero.at },
      rolls(ONE, ...Array.from({ length: 9 }, (): [number, number] => [6, 6]))
    );
    expect(lost(hero)).toBeGreaterThan(20);
    expect([guardian.stored, spellsOf(battle, guardian)]).toEqual([undefined, []]);
    expect(mage.holding).toBeUndefined();
  });

  it('is thrown by a guardian left to itself once it has been told to', () => {
    const { battle, guardian, hero } = stored(edition);
    hero.at = 12 * 30 + 12;
    guardian.stored = { ...guardian.stored!, due: true };
    battle.turn = 'foe-guardian';
    const beats = [...beginTurn(battle, guardian, rolls())];
    for (let step = 0; step < 4; step++) beats.push(...(takeStep(battle, guardian, rolls()) ?? []));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'use', who: 'foe-guardian', spell: 'fireball' }));
  });
});

describe('how near one has to be to a guardian to cast a spell into it', () => {
  it('is as near as the spell reaches by the older rules, and beside it by the newer', () => {
    const reach = (edition: RulesEdition, away: number, key: string): boolean => {
      const { battle, mage } = guarded(edition, away);
      return keepOf(battle, mage, key) !== null;
    };
    expect([1, 2, 12].map((away) => reach('5.2.1', away, FIREBALL['5.2.1']))).toEqual([true, false, false]);
    expect([1, 2, 12].map((away) => reach('5.1', away, FIREBALL['5.1']))).toEqual([true, true, true]);
    expect([1, 2].map((away) => reach('5.1', away, 'action/spell/mage-armor/1'))).toEqual([true, false]);
    expect([1, 2].map((away) => reach('5.1', away, 'bonus/spell/misty-step/2'))).toEqual([true, false]);
  });
});

describe('when a guardian casts what it holds', () => {
  /** A guardian of the older rules whose mage is played by hand, and settled on when it is to cast a fireball. */
  function told(pick: string): Guarded {
    const found = guarded('5.1');
    const key = ['0', 'stores', 'foe', 'foe', 'foe-guardian', 'fireball'].join('/');
    found.battle.asking = askingWith(({ id }) => id !== 'foe', [{ key, pick }]);
    doByHand(found.battle, found.mage, { key: `${FIREBALL['5.1']}~kept` }, rolls());
    found.battle.turn = 'hero';
    return found;
  }

  it('is asked of whoever casts the spell in by the older rules, and not by the newer', () => {
    const older = guarded('5.1');
    older.battle.asking = askingWith(() => false, []);
    const store = () => doByHand(older.battle, older.mage, { key: `${FIREBALL['5.1']}~kept` }, rolls());
    expect(store).toThrow(AskedNow);
    const newer = guarded('5.2.1');
    newer.battle.asking = askingWith(() => false, []);
    doByHand(newer.battle, newer.mage, { key: `${FIREBALL['5.2.1']}~kept` }, rolls());
    expect(newer.guardian.stored?.when).toBeUndefined();
    expect(spellsOf(newer.battle, newer.guardian)).toHaveLength(1);
  });

  it('is at the word of whoever wears its amulet by the older rules, who tells it on their turn', () => {
    const { battle, mage, guardian } = told('-');
    battle.turn = 'foe';
    mage.spent = freshTurn();
    expect(spellsOf(battle, guardian)).toEqual([]);
    expect(handUsesOf(battle, mage).some(({ key, isFree }) => key === HAND_ORDER && isFree)).toBe(true);
    expect(doByHand(battle, mage, { key: HAND_ORDER }, rolls())).toEqual([
      { is: 'stores', who: 'foe', at: 'foe-guardian', spell: 'fireball', level: 3, as: 'ordered' },
    ]);
    expect(handUsesOf(battle, mage).some(({ key }) => key === HAND_ORDER)).toBe(false);
    expect(spellsOf(battle, guardian)).toHaveLength(1);
  });

  it('is not while whoever wears it can say nothing, or is not heard', () => {
    const found = guarded('5.1');
    doByHand(found.battle, found.mage, { key: `${FIREBALL['5.1']}~kept` }, rolls());
    expect(spellsOf(found.battle, found.guardian)).toHaveLength(1);
    found.mage.effects.push({ name: 'x', from: 'hero', condition: 'stunned' });
    expect(spellsOf(found.battle, found.guardian)).toEqual([]);
  });

  /** What the guardian does with its reaction as its mage is dealt so much. */
  const after = (pick: string, ...amounts: number[]): (string | undefined)[] => {
    const { battle, mage, guardian, hero } = told(pick);
    battle.asking = undefined;
    return amounts.map((amount) => {
      hero.spent = freshTurn();
      const strike: AttackAction = {
        kind: 'attack',
        name: 'x',
        text: '',
        to: 'melee',
        bonus: 50,
        reach: 100,
        hit: { damage: [{ dice: String(amount), type: 'force' }] },
      };
      const beats = perform(battle, hero, { as: 'action', action: strike }, { targets: [mage.id] }, rolls([20, 10]));
      const cast = beats.find((beat) => beat.is === 'use' && beat.who === guardian.id && beat.spell === 'fireball');
      return cast?.is === 'use' && cast.as === 'reaction' ? `${mage.hp}` : undefined;
    });
  };

  it('is with its reaction at once as what it was told to wait for comes to pass', () => {
    const hp = rulesShelf('5.1').monster('mage').hp;
    expect(after('-', 4, 20)).toEqual([undefined, undefined]);
    expect(after('hurt', 4)).toEqual([`${hp - 2}`]);
    expect(after('bloodied', 4, hp)).toEqual([undefined, `${hp - 2 - hp / 2}`]);
    expect(after('down', 4, hp * 2)).toEqual([undefined, '0']);
  });

  it('is what it keeps its reaction for, and not to shield whoever wears its amulet with it', () => {
    const shielded = (pick: string): boolean => {
      const { battle, mage, hero } = told(pick);
      battle.asking = undefined;
      return shieldedBy(battle, hero, mage, 'Longsword') !== null;
    };
    expect(['-', 'hurt', 'down'].map(shielded)).toEqual([true, false, false]);
  });

  it('is not while it would do no good, and it goes on holding the spell then', () => {
    const { battle, mage, guardian, hero } = told('hurt');
    battle.asking = undefined;
    const beats = dealt(battle, mage, [['force', 4]]);
    hero.dead = true;
    expect(heedWhen(battle, beats, rolls())).toEqual([]);
    expect([guardian.stored?.known.spell, guardian.stored?.due, guardian.reacted]).toEqual([
      'fireball',
      undefined,
      undefined,
    ]);
    hero.dead = undefined;
    expect(heedWhen(battle, beats, rolls()).length).toBeGreaterThan(0);
    expect([guardian.stored, guardian.reacted]).toEqual([undefined, true]);
  });
});

describe('a guardian that comes into a fight', () => {
  it('holds a spell of whoever wears its amulet already among the foes, out of what they have left', () => {
    for (const edition of EDITIONS) {
      const { battle, mage, guardian } = guarded(edition);
      stockGuardians(battle, battle.fighters);
      const { known, when } = guardian.stored!;
      expect(known.level, edition).toBeLessThanOrEqual(4);
      expect(when, edition).toBe(edition === '5.1' ? 'hurt' : undefined);
      expect(Object.values(mage.used), edition).toEqual([1]);
      const { used } = mage;
      stockGuardians(battle, battle.fighters);
      expect(mage.used).toEqual(used);
    }
  });

  it('holds none of the party’s, nor where nobody wears its amulet', () => {
    const { battle, guardian, mage } = guarded('5.1');
    for (const one of [guardian, mage]) one.side = 'party';
    fighterIn(battle, 'hero').side = 'foes';
    stockGuardians(battle, battle.fighters);
    expect(guardian.stored).toBeUndefined();
    const alone = guarded('5.1');
    alone.mage.dead = true;
    stockGuardians(alone.battle, alone.battle.fighters);
    expect(alone.guardian.stored).toBeUndefined();
  });
});
