import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { strollInto } from '@axe/domain/rules5e/lasting-areas';
import type { SpellsAction } from '@axe/domain/rules5e/rules-data';
import { facing, handDoes, heroOf, warlockWith } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

/** Has somebody do something of its own with no fight on, by its name, and tells what came of it. */
function aside(battle: Battle, who: Fighter, name: string, draw = rolls()) {
  const use = asideUsesOf(battle, who).find((one) => one.name === name && one.isReady);
  return use ? doAside(battle, who, { key: use.key }, draw) : null;
}

describe('Magical Cunning and Eldritch Master', () => {
  it('gives back half of the slots of a warlock, rounded up, once between two long rests, for a minute', () => {
    const { battle, me } = facing(heroOf('warlock', 11));
    expect(aside(battle, me, 'Magical Cunning')).toBeNull();
    me.used['slot:5'] = 3;
    const use = asideUsesOf(battle, me).find(({ name }) => name === 'Magical Cunning')!;
    expect(secondsAside(battle, me, use.key)).toBe(60);
    expect(aside(battle, me, 'Magical Cunning')).toMatchObject([{ is: 'use' }, { is: 'regains', slot: 5, count: 2 }]);
    expect(me.used['slot:5']).toBe(1);
    expect(aside(battle, me, 'Magical Cunning')).toBeNull();
  });

  it('gives all of them back at the twentieth level, which by the older rules is all there is to it', () => {
    for (const [edition, name] of [
      ['5.2.1', 'Magical Cunning'],
      ['5.1', 'Eldritch Master'],
    ] as const) {
      const { battle, me } = facing(heroOf('warlock', 20, edition), edition);
      me.used['slot:5'] = 4;
      expect(aside(battle, me, name)).toMatchObject([{ is: 'use' }, { count: 4 }]);
    }
    const { battle, me } = facing(heroOf('warlock', 19, '5.1'), '5.1');
    me.used['slot:5'] = 4;
    expect(asideUsesOf(battle, me).some(({ name }) => /Cunning|Master/.test(name))).toBe(false);
  });

  it('is not done in a fight, taking a minute', () => {
    const { battle, me } = facing(heroOf('warlock', 11));
    me.used['slot:5'] = 3;
    expect(handUsesOf(battle, me).some(({ name }) => name === 'Magical Cunning')).toBe(false);
  });
});

describe('Primeval Awareness', () => {
  it('tells for a slot of what kinds there is anybody about, those of its own side left out', () => {
    const { battle, me, foe, friend } = facing(heroOf('ranger', 5, '5.1'), '5.1', { type: 'undead' }, { type: 'fey' });
    const beats = handDoes(battle, me, 'Primeval Awareness', {});
    expect(beats.find(({ is }) => is === 'feels')).toMatchObject({ found: ['undead'] });
    expect([me.used['slot:1'], me.spent.action]).toEqual([1, true]);
    foe.hp = 0;
    friend.side = 'party';
    expect(aside(battle, me, 'Primeval Awareness')).toMatchObject([{ is: 'use' }, { is: 'feels', found: [] }]);
  });

  it('may be paid for with a slot of any level that is left', () => {
    const { battle, me } = facing(heroOf('ranger', 5, '5.1'), '5.1');
    const slots = () =>
      asideUsesOf(battle, me).flatMap(({ name, slot, isReady }) =>
        name === 'Primeval Awareness' && isReady ? [slot] : []
      );
    expect(slots()).toEqual([1, 2]);
    me.used['slot:1'] = 4;
    expect(slots()).toEqual([2]);
  });
});

describe('Hide in Plain Sight', () => {
  /** A ranger beside a wall or out in the open, with a foe looking on. */
  function lurking(isWalled = true): { battle: Battle; me: Fighter } {
    const ground = openGround(6, 6);
    if (isWalled) ground.cells[6] = GROUND.solid | GROUND.opaque;
    const battle = battleOf(
      [
        ['me', heroOf('ranger', 10, '5.1'), 1, 1],
        ['foe', dummy(), 5, 1],
      ],
      { ground, edition: '5.1' }
    );
    return { battle, me: fighterIn(battle, 'me') };
  }

  it('hides beside a wall though somebody looks on, 10 better till it moves', () => {
    const { battle, me } = lurking();
    const beats = aside(battle, me, 'Hide in Plain Sight', rolls([10, 20]));
    const stealth = me.creature.skills!['stealth'];
    expect(beats?.at(-1)).toMatchObject({ is: 'hide', total: 20 + stealth });
    expect(me.hidden).toBe(20 + stealth);
    const from = me.at;
    me.at = from + 1;
    strollInto(battle, [{ fighter: me, from }], rolls());
    expect([me.hidden, me.effects.length]).toEqual([10 + stealth, 0]);
  });

  it('takes a wall right beside it, and a minute no fight leaves', () => {
    const { battle, me } = lurking(false);
    expect(aside(battle, me, 'Hide in Plain Sight')).toBeNull();
    const beside = lurking();
    expect(handUsesOf(beside.battle, beside.me).some(({ name }) => name === 'Hide in Plain Sight')).toBe(false);
  });
});

describe('Contact Patron', () => {
  const patron = (level = 9) => facing(heroOf('warlock', level));
  const contact = ({ battle, me }: ReturnType<typeof patron>, slot: number | undefined, draw = rolls([1, 20])) => {
    const use = asideUsesOf(battle, me).find(
      (one) => one.name === 'contact-other-plane' && one.slot === slot && !one.ritual
    );
    return use ? doAside(battle, me, { key: use.key }, draw) : null;
  };

  it('casts Contact Other Plane once without a slot, its save made without a roll', () => {
    const one = patron();
    expect(contact(one, undefined)?.slice(0, 2)).toMatchObject([{ is: 'use' }, { is: 'saveSure', ability: 'int' }]);
    expect(one.me.hp).toBe(one.me.maxHp);
    expect(contact(one, undefined)).toBeNull();
    expect(contact(patron(8), undefined)).toBeNull();
  });

  it('asks the save of its caster with a slot, and harms and stops one who fails it till a long rest', () => {
    const one = patron();
    const beats = contact(one, 5);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'me', dc: 15, made: false }));
    expect(one.me.hp).toBeLessThan(one.me.maxHp);
    expect(one.me.effects).toMatchObject([{ until: 'longRest', boon: { conditions: ['incapacitated'] } }]);
  });
});

describe('Book of Ancient Secrets', () => {
  it('holds two rituals of the first level that are cast as rituals alone, and lets those it knows be so', () => {
    const { battle, me } = facing(warlockWith('Book of Ancient Secrets', 9, '5.1'), '5.1');
    const { rituals } = me.creature.actions!.find((one): one is SpellsAction => one.kind === 'spells')!;
    expect(rituals).toMatchObject({ own: true, book: [expect.any(String), expect.any(String)] });
    for (const id of rituals!.book!) {
      expect(battle.spellOf(id)).toMatchObject({ level: 1, ritual: true });
      expect(asideUsesOf(battle, me).filter(({ name }) => name === id)).toMatchObject([{ ritual: true }]);
    }
  });
});
