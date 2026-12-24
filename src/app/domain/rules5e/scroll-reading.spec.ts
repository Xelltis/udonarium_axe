import { type Answer, AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { asideUsesOf, doAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { hurt } from '@axe/domain/rules5e/harm';
import { mayRead } from '@axe/domain/rules5e/magic-items';
import {
  type Creature,
  RULES_EDITIONS,
  type RulesEdition,
  type Spell,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { scrollsFor } from '@axe/domain/rules5e/scroll-reading';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, casterOf, dummy, rolls, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

const HARDY = { hp: 200 };

const scroll = (spell: string): string => `spell-scroll/${spell}`;

/** A reader of a scroll or two with a friend beside them and a foe well off, who sees to itself. */
function reading(
  me: Creature,
  spells: readonly string[],
  { edition = '5.2.1', foe = dummy(HARDY), friend = dummy(HARDY) as Creature } = {} as {
    edition?: RulesEdition;
    foe?: Creature;
    friend?: Creature;
  }
): { battle: Battle; me: Fighter; foe: Fighter; friend: Fighter } {
  const battle = battleOf(
    [
      ['me', me, 5, 5],
      ['friend', friend, 5, 6],
      ['foe', foe, 11, 5],
    ],
    { edition, pouch: Object.fromEntries(spells.map((id) => [scroll(id), 1])) }
  );
  const [one, friendly, enemy] = battle.fighters;
  return { battle, me: one, foe: enemy, friend: friendly };
}

/** Runs something on a battle made anew each time till nobody of the party is asked any more, each picking as told. */
function answering<T extends { battle: Battle }>(
  make: () => T,
  run: (made: T) => Beat[],
  picks: (options: readonly string[]) => string
): T & { beats: Beat[] } {
  const answers: Answer[] = [];
  for (;;) {
    const made = make();
    made.battle.asking = askingWith(({ side }) => side !== 'party', answers);
    try {
      return { ...made, beats: run(made) };
    } catch (thrown) {
      if (!(thrown instanceof AskedNow)) throw thrown;
      answers.splice(0, Infinity, ...thrown.answers, {
        key: thrown.asked.key,
        pick: picks(thrown.asked.options.map(({ id }) => id)),
      });
    }
  }
}

const byScroll = (options: readonly string[]): string => options.find((id) => id.includes('spell-scroll')) ?? PASS;
const doneIn = (beats: readonly Beat[], is: Beat['is']): Beat[] => beats.filter((beat) => beat.is === is);

describe('whether somebody can make a scroll out', () => {
  it.each(RULES_EDITIONS)('goes by the list of their calling alone, whatever the spell is, by %s', (edition) => {
    const { spells } = rulesShelf(edition);
    const wizard = heroOf('wizard', 1, edition);
    const read = spells.filter((spell) => mayRead(wizard, spell)).map(({ id }) => id);
    expect(read).toEqual(spells.filter(({ classes }) => classes?.includes('wizard')).map(({ id }) => id));
    expect(read).toEqual(expect.arrayContaining(['counterspell', 'dispel-magic', 'identify', 'light', 'wish']));
    expect(read).not.toContain('cure-wounds');
  });

  it('takes in what counts as a spell of their calling for them, and none of what they have by anything else', () => {
    const knows = (of?: string): Creature => ({
      ...dummy(),
      id: 'cleric',
      actions: [{ kind: 'spells', name: 'Spellcasting', text: '', spells: [{ spell: 'fireball', slot: 3, of }] }],
    });
    const fireball = rulesShelf('5.1').spellOf('fireball')!;
    expect([knows('cleric'), knows('wizard'), knows()].map((one) => mayRead(one, fireball))).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe('a scroll of a cantrip', () => {
  it.each(RULES_EDITIONS)('is read as the cantrip of its reader’s level, against 13, by %s', (edition) => {
    const { battle, me, foe } = reading(heroOf('cleric', 5, edition), ['sacred-flame'], { edition });
    const beats = handDoes(battle, me, scroll('sacred-flame'), { targets: ['foe'] }, rolls([8, 8], [8, 8], [1, 20]));
    expect(doneIn(beats, 'save')).toEqual([expect.objectContaining({ who: 'foe', dc: 13, made: false })]);
    expect([200 - foe.hp, battle.pouch]).toEqual([16, {}]);
  });
});

describe('a scroll of a spell cast as a reaction', () => {
  const shielded = (role: 'wizard' | 'sorcerer', level: number, face: number) =>
    answering(
      () => reading(heroOf(role, level, '5.1', { spells: 'none' }), ['shield'], { edition: '5.1' }),
      ({ battle, me, foe }) => {
        battle.turn = 'foe';
        me.creature = { ...me.creature, reactions: [], actions: [] };
        foe.at = me.at + 1;
        return handDoes(battle, foe, 'Club', { targets: ['me'] }, rolls([face, 20]));
      },
      byScroll
    );

  it('is thrown up against the blow that would hit, and gone out of the pouch', () => {
    const { beats, battle, me } = shielded('wizard', 3, 12);
    expect(doneIn(beats, 'use')).toContainEqual(expect.objectContaining({ who: 'me', spell: 'shield' }));
    expect([me.hp, me.reacted, battle.pouch]).toEqual([me.maxHp, true, {}]);
  });

  it('breaks off what a foe casts, past a check for one it is too high for', () => {
    const met = (level: number, face: number) =>
      answering(
        () =>
          reading(heroOf('wizard', level, '5.1'), ['counterspell'], {
            edition: '5.1',
            foe: casterOf({ fireball: 3 }, HARDY),
          }),
        ({ battle, me, foe }) => {
          me.used = Object.fromEntries([1, 2, 3, 4].map((slot) => [`slot:${slot}`, 9]));
          battle.turn = 'foe';
          return handDoes(battle, foe, 'fireball', { at: me.at }, rolls([face, 20]), ({ slot }) => slot === 3);
        },
        byScroll
      );
    const read = met(5, 1);
    expect([doneIn(read.beats, 'hurt'), read.battle.pouch]).toEqual([[], {}]);
    const lost = met(3, 1);
    expect(doneIn(lost.beats, 'save')[0]).toMatchObject({
      who: 'me',
      name: scroll('counterspell'),
      dc: 13,
      made: false,
    });
    expect([doneIn(lost.beats, 'hurt').length > 0, lost.battle.pouch, lost.me.reacted]).toEqual([true, {}, true]);
  });

  it('is left where it is by one who sees to themselves', () => {
    const { battle, me, foe } = reading(heroOf('wizard', 5, '5.1'), ['counterspell', 'shield'], {
      edition: '5.1',
      foe: casterOf({ 'magic-missile': 1 }, HARDY),
    });
    me.used = Object.fromEntries([1, 2, 3].map((slot) => [`slot:${slot}`, 9]));
    battle.turn = 'foe';
    const beats = handDoes(
      battle,
      foe,
      'magic-missile',
      { targets: ['me', 'me', 'me'] },
      rolls(),
      ({ slot }) => slot === 1
    );
    expect(doneIn(beats, 'hurt').length).toBeGreaterThan(0);
    expect(battle.pouch).toEqual({ [scroll('counterspell')]: 1, [scroll('shield')]: 1 });
  });
});

describe('a scroll whose casting is broken off', () => {
  it.each(RULES_EDITIONS)('is not lost where a counterspell does it, by %s', (edition) => {
    const { battle, me } = reading(heroOf('wizard', 5, edition), ['fireball'], {
      edition,
      foe: casterOf({ counterspell: 3 }, HARDY),
    });
    me.reacted = true;
    const stopped = handDoes(battle, me, scroll('fireball'), { at: 5 * 20 + 11 }, rolls([1, 20]));
    expect(doneIn(stopped, 'hurt')).toEqual([]);
    expect([battle.pouch, me.spent.action]).toEqual([{ [scroll('fireball')]: 1 }, true]);
  });

  it.each(RULES_EDITIONS)(
    'is there till a casting of many turns is done, and goes with that alone, by %s',
    (edition) => {
      const { battle, me, friend } = reading(heroOf('wizard', 17, edition), ['foresight'], {
        edition,
        friend: heroOf('wizard', 17, edition),
      });
      const name = scroll('foresight');
      const goOn = (): void => {
        handDoes(battle, me, name, { targets: ['friend'] });
        endTurn(battle, me, rolls());
        beginTurn(battle, me, rolls());
      };
      goOn();
      expect([offered(battle, me, name)[0].chants, battle.pouch, me.holding]).toEqual([9, { [name]: 1 }, 'foresight']);
      expect(offered(battle, friend, name)).toEqual([]);
      hurt(battle, me, [{ type: 'fire', amount: 5 }], { name: 'x', by: 'foe' }, rolls([1, 20]));
      expect([offered(battle, me, name)[0].chants, battle.pouch]).toEqual([10, { [name]: 1 }]);
      for (let turn = 0; turn < 10; turn++) goOn();
      expect([battle.pouch, friend.effects.map((one) => one.name)]).toEqual([{}, ['foresight']]);
    }
  );

  it('is told from the same spell cast out of a slot in the midst of it', () => {
    const { battle, me } = reading(heroOf('wizard', 17, '5.1', {}, 'x'), ['foresight'], { edition: '5.1' });
    const casting: SpellsAction = {
      kind: 'spells',
      name: 'Spellcasting',
      text: '',
      spells: [{ spell: 'foresight', slot: 9 }],
      slots: { 9: 1 },
    };
    me.creature = { ...me.creature, actions: [casting] };
    handDoes(battle, me, scroll('foresight'));
    endTurn(battle, me, rolls());
    beginTurn(battle, me, rolls());
    expect([scroll('foresight'), 'foresight'].map((name) => offered(battle, me, name)[0].chants)).toEqual([9, 10]);
  });
});

describe('how strong the spell of a scroll is', () => {
  it.each(RULES_EDITIONS)('goes by its level alone, as the table of the books has it, by %s', (edition) => {
    const { spells } = rulesShelf(edition);
    const ids = Array.from({ length: 10 }, (_, level) => {
      const isIts = (spell: Spell): boolean => spell.level === level && spell.classes?.includes('wizard') === true;
      return spells.find((spell) => isIts(spell) && spell.cast === 'action')!.id;
    });
    const { battle, me } = reading(heroOf('wizard', 1, edition), ids, { edition });
    const dcs = [13, 13, 13, 15, 15, 17, 17, 18, 18, 19];
    const read = scrollsFor(battle, me, 'action').map(({ dc, bonus }) => [dc, bonus]);
    expect(read).toEqual(dcs.map((dc) => [dc, dc - 8]));
  });
});

describe('a scroll read with fast hands', () => {
  it('takes a bonus action in a fight by the newer rules, and an action by the older', () => {
    for (const [edition, ways] of [
      ['5.2.1', ['action', 'bonus']],
      ['5.1', ['action']],
    ] as const) {
      const { battle, me } = reading(heroOf('rogue', 13, edition), ['fireball'], { edition });
      expect(offered(battle, me, scroll('fireball')).map(({ as }) => as)).toEqual(ways);
    }
    const slow = reading(heroOf('wizard', 5), ['fireball']);
    expect(offered(slow.battle, slow.me, scroll('fireball')).map(({ as }) => as)).toEqual(['action']);
  });

  it('has nothing of the kind for what takes a reaction or minutes', () => {
    const { battle, me } = reading(heroOf('rogue', 13), ['counterspell', 'foresight']);
    expect(offered(battle, me, scroll('counterspell'))).toEqual([]);
    expect(offered(battle, me, scroll('foresight')).map(({ as, chants }) => [as, chants])).toEqual([['action', 10]]);
  });
});

describe('a scroll read with no fight on', () => {
  it.each(RULES_EDITIONS)(
    'takes as long as its spell does, whatever that is, and none of its materials, by %s',
    (edition) => {
      const { battle, me } = reading(heroOf('cleric', 17, edition), ['raise-dead', 'commune'], { edition });
      battle.purse = 0;
      const uses = asideUsesOf(battle, me).filter(({ sort }) => sort === 'item');
      expect(uses.map(({ name }) => name)).toEqual([scroll('raise-dead'), scroll('commune')]);
      expect(uses.map(({ key }) => secondsAside(battle, me, key))).toEqual([3600, 60]);
      const draw: Draw = seededDraw(1);
      expect(doAside(battle, me, { key: uses[1].key }, draw)).not.toBeNull();
      expect(battle.pouch).toEqual({ [scroll('raise-dead')]: 1 });
    }
  );
});
