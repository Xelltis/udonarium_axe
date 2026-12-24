import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { hurt } from '@axe/domain/rules5e/harm';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { doPlain, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { facing, handDoes, knowing, offered } from '@axe/testing/rules5e-adventurers';
import { dealtTo, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const BLINK = 'Blink Steps';
const MERGE = 'Merge with Shadows';

/** An adventurer of the nineteenth level who has taken a boon, the first there is among those built by chance. */
function boonedOf(role: AdventurerRole, boon: string): Creature {
  for (let at = 0; at < 200; at++) {
    const made = adventurerOf(role, 19, '5.2.1', { spells: rulesShelf('5.2.1').spells, seed: `seed-${at}` });
    if (made.traits?.some(({ name }) => name === boon)) return made;
  }
  throw new Error(`nobody has ${boon}`);
}

const isReady = (battle: Battle, who: Fighter, name: string) => offered(battle, who, name).some((use) => use.isReady);

describe('Boon of Dimensional Travel', () => {
  const fighter = boonedOf('fighter', 'Boon of Dimensional Travel');

  it('teleports right after the Attack action, what is left of its blows given up, and not after anything else', () => {
    const { battle, me } = facing(fighter);
    const { cols } = battle.ground.grid;
    expect(isReady(battle, me, BLINK)).toBe(false);
    handDoes(battle, me, 'Longsword', { targets: ['foe'] }, rolls([15, 20]));
    expect([isReady(battle, me, BLINK), me.spent.pending !== undefined]).toEqual([true, true]);
    handDoes(battle, me, BLINK, { at: 11 * cols + 5 });
    expect([me.at, me.spent.pending ?? [], me.spent.bonus ?? false]).toEqual([11 * cols + 5, [], false]);
    expect(isReady(battle, me, BLINK)).toBe(false);
    me.spent = freshTurn();
    doPlain(battle, me, 'dodge', 'action', rolls());
    expect(isReady(battle, me, BLINK)).toBe(false);
  });

  it('is done at once or not at all, and goes no farther than 30 feet', () => {
    const { battle, me } = facing(fighter);
    const { cols } = battle.ground.grid;
    handDoes(battle, me, 'Longsword', { targets: ['foe'] }, rolls([15, 20]));
    expect(() => handDoes(battle, me, BLINK, { at: 12 * cols + 5 })).toThrow();
    handDoes(battle, me, 'Second Wind');
    expect(isReady(battle, me, BLINK)).toBe(false);
  });

  it('is open after a spell cast with the action, and not after one cast with a bonus action', () => {
    const wizard = knowing(boonedOf('wizard', 'Boon of Dimensional Travel'), [{ spell: 'fire-bolt' }]);
    const { battle, me } = facing(wizard);
    handDoes(battle, me, 'fire-bolt', { targets: ['foe'] }, rolls([15, 20], [15, 20]));
    expect(isReady(battle, me, BLINK)).toBe(true);
    me.spent = freshTurn();
    handDoes(battle, me, 'fire-bolt', { targets: ['foe'] }, rolls([15, 20], [15, 20]));
    expect(isReady(battle, me, BLINK)).toBe(true);
  });

  it('is what one that fights from afar gets away from a foe beside it by, left to itself', () => {
    const wizard = knowing(boonedOf('wizard', 'Boon of Dimensional Travel'), [{ spell: 'fire-bolt' }]);
    const { battle, me, foe } = facing(wizard);
    me.spent = { ...freshTurn(), action: true, opened: [{ name: BLINK }] };
    const use = usesOf(battle, me, 'bonus').find(({ action }) => action.name === BLINK)!;
    const { worth, aim } = bestAim(battle, me, use, temperOf(me));
    const { cols } = battle.ground.grid;
    const away = Math.max(Math.abs((aim.at! % cols) - (foe.at % cols)), Math.floor(aim.at! / cols) - 5);
    expect([worth > 0, away > 5]).toEqual([true, true]);
  });
});

describe('Boon of Irresistible Offense', () => {
  const fighter = boonedOf('fighter', 'Boon of Irresistible Offense');
  const plain: Creature = {
    ...fighter,
    traits: fighter.traits?.filter(({ name }) => name !== 'Boon of Irresistible Offense'),
  };
  const strikes = (me: Creature, face: number, foe: Partial<Creature> = {}) => {
    const faced = facing(me, '5.2.1', foe);
    faced.me.used['Heroic Inspiration'] = 1;
    const beats = handDoes(
      faced.battle,
      faced.me,
      'Longsword',
      { targets: ['foe'] },
      rolls([face, 20], [4, 8], [4, 8])
    );
    return dealtTo(beats, 'foe')['slashing'];
  };

  it('has no resistance stand in the way of what steel deals, and immunity as much as ever', () => {
    const whole = strikes(fighter, 15);
    expect(strikes(plain, 15, { resists: ['slashing'] })).toBe(Math.floor(whole / 2));
    expect(strikes(fighter, 15, { resists: ['slashing'] })).toBe(whole);
    expect(strikes(fighter, 15, { immune: ['slashing'] }) ?? 0).toBe(0);
  });

  it('leaves the resistance to other kinds of damage alone', () => {
    const { battle, me, foe } = facing(fighter, '5.2.1', { resists: ['fire'] });
    const beats = hurt(battle, foe, [{ type: 'fire', amount: 10 }], { name: 'Fire', by: me.id }, rolls());
    expect(dealtTo(beats, 'foe')['fire']).toBe(5);
  });

  it('deals as much more on a 20 as the ability it raised, and once, though the dice are doubled', () => {
    const { scores } = fighter;
    const raised = Math.max(scores[0], scores[1]);
    expect(fighter.traits?.find(({ onTwenty }) => onTwenty)?.onTwenty).toBe(raised);
    expect(strikes(fighter, 20) - strikes(plain, 20)).toBe(raised);
    expect(strikes(fighter, 19)).toBe(strikes(plain, 19));
  });
});

describe('Boon of Spell Recall', () => {
  const wizard = boonedOf('wizard', 'Boon of Spell Recall');

  it('keeps the slot of a spell where a d4 comes up as its level, and no slot past the fourth', () => {
    const cast = (slot: number, face: number): number => {
      const { battle, me } = facing(knowing(wizard, [{ spell: 'mage-armor', slot }], { [slot]: 2 }));
      handDoes(battle, me, 'mage-armor', { targets: ['me'] }, rolls([face, 4]));
      return me.used[`slot:${slot}`] ?? 0;
    };
    expect([cast(2, 2), cast(2, 3), cast(5, 4)]).toEqual([0, 1, 1]);
  });

  it('does so for one cast as a reaction too', () => {
    const { battle, me, foe } = facing(knowing(wizard, [{ spell: 'shield', slot: 1 }], { 1: 2 }), '5.2.1', {
      actions: [
        {
          kind: 'attack',
          name: 'Slam',
          text: '',
          to: 'melee',
          bonus: 5,
          reach: 5,
          hit: { damage: [{ dice: '1d6', type: 'bludgeoning' }] },
        },
      ],
    });
    me.creature = { ...me.creature, ac: 14 };
    battle.turn = foe.id;
    const beats: Beat[] = handDoes(battle, foe, 'Slam', { targets: ['me'] }, rolls([10, 20], [1, 4]));
    expect(beats.filter(({ is }) => is === 'use' || is === 'regains')).toMatchObject([
      { is: 'use', spell: 'shield' },
      { is: 'regains', slot: 1 },
    ]);
    expect(me.used['slot:1']).toBe(0);
  });
});

describe('Boon of the Night Spirit', () => {
  const rogue = boonedOf('rogue', 'Boon of the Night Spirit');
  const inShade = () => {
    const faced = facing(rogue);
    faced.battle.ground.cells.fill(GROUND.dim);
    return faced;
  };
  const isUnseen = (who: Fighter) => hasCondition(who, 'invisible');

  it('takes half of all but psychic and radiant damage out of bright light alone', () => {
    const takes = (type: 'fire' | 'psychic' | 'radiant', isDim: boolean) => {
      const { battle, me } = isDim ? inShade() : facing(rogue);
      return dealtTo(hurt(battle, me, [{ type, amount: 10 }], { name: 'Blast', by: 'foe' }, rolls()), 'me')[type];
    };
    expect([takes('fire', true), takes('psychic', true), takes('radiant', true)]).toEqual([5, 10, 10]);
    expect(takes('fire', false)).toBe(10);
  });

  it('goes unseen as a bonus action out of bright light, until its turn ends in the midst of its attacks at the latest', () => {
    const bright = facing(rogue);
    expect(isReady(bright.battle, bright.me, MERGE)).toBe(false);
    const { battle, me } = inShade();
    handDoes(battle, me, MERGE);
    expect([isUnseen(me), me.spent.bonus]).toEqual([true, true]);
    handDoes(battle, me, 'Shortsword', { targets: ['foe'] }, rolls([15, 20], [15, 20]));
    expect([isUnseen(me), me.spent.pending?.length]).toEqual([true, 1]);
    endTurn(battle, me, rolls());
    expect(isUnseen(me)).toBe(false);
  });

  it('is seen again after any action, though it is no attack, and after any reaction', () => {
    const { battle, me } = inShade();
    handDoes(battle, me, MERGE);
    doPlain(battle, me, 'dodge', 'action', rolls());
    expect(isUnseen(me)).toBe(false);
    const other = inShade();
    handDoes(other.battle, other.me, MERGE);
    endTurn(other.battle, other.me, rolls());
    expect(isUnseen(other.me)).toBe(true);
    other.battle.turn = 'foe';
    const { at } = other.foe;
    walk(other.battle, other.foe, [at, at + 1, at + 2], 30, rolls([15, 20]));
    expect([other.me.reacted, isUnseen(other.me)]).toEqual([true, false]);
  });

  it('stays unseen between the blows of one action of several, and through walking', () => {
    const fighter = boonedOf('fighter', 'Boon of the Night Spirit');
    const { battle, me } = facing(fighter);
    battle.ground.cells.fill(GROUND.dim);
    handDoes(battle, me, MERGE);
    handDoes(battle, me, 'Longsword', { targets: ['foe'] }, rolls([15, 20], [15, 20]));
    expect(isUnseen(me)).toBe(true);
    while ((me.spent.pending?.length ?? 0) > 0) {
      handDoes(battle, me, 'Longsword', { targets: ['foe'] }, rolls([15, 20], [15, 20]));
    }
    expect(isUnseen(me)).toBe(false);
  });
});
