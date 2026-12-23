import { type Battle, type Beat, freshTurn } from '@axe/domain/rules5e/battle';
import { EATING } from '@axe/domain/rules5e/berries';
import { gentleOf } from '@axe/domain/rules5e/gentle-healing';
import type { RulesEdition, SpellKnown } from '@axe/domain/rules5e/rules-data';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { type Faced, facing, handDoes, heroOf, knowing } from '@axe/testing/rules5e-adventurers';
import { rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const NEWER: RulesEdition = '5.2.1';
const OLDER: RulesEdition = '5.1';

/** A cleric of life of level 13 with one spell and one slot for it, the friend beside it badly hurt. */
function cleric(edition: RulesEdition, spell: string, slot: number, known: Partial<SpellKnown> = {}): Faced {
  const me = knowing(heroOf('cleric', 13, edition), [{ spell, slot, ...known }], { [slot]: 1 });
  const at = facing(me, edition, {}, { hp: 200 });
  at.me.maxHp = 200;
  at.me.hp = 50;
  at.friend.hp = 50;
  beginTurn(at.battle, at.me, rolls());
  return at;
}

const healed = (beats: readonly Beat[], who: string): number =>
  beats.reduce((sum, one) => (one.is === 'heal' && one.who === who ? sum + one.amount : sum), 0);

const wisdom = ({ me }: Faced): number => Math.floor((me.creature.scores[4] - 10) / 2);

/** Ends the turn of the cleric and has it come round again. */
function comeRound({ battle, me }: { battle: Battle; me: Faced['me'] }): void {
  endTurn(battle, me, rolls());
  battle.round++;
  me.spent = freshTurn();
  beginTurn(battle, me, rolls());
}

describe('what a cleric of life heals the more', () => {
  it('is 2 and the level of the slot of a spell cast with one', () => {
    for (const edition of RULES_EDITIONS) {
      const at = cleric(edition, 'cure-wounds', 3);
      const dice = edition === NEWER ? 6 : 3;
      const beats = handDoes(
        at.battle,
        at.me,
        'cure-wounds',
        { targets: ['friend'] },
        rolls(...Array(dice).fill([4, 8]))
      );
      expect(healed(beats, 'friend')).toBe(4 * dice + wisdom(at) + 2 + 3);
    }
  });

  it('is there without a slot by the older rules alone, and never for a cantrip or for what is no spell', () => {
    const more = (edition: RulesEdition, level: number, slot?: number, notSpell = false) => {
      const { battle, me } = cleric(edition, 'cure-wounds', 1);
      const spell = { ...rulesShelf(edition).spellOf('cure-wounds')!, ...(notSpell ? { notSpell } : {}) };
      return gentleOf(battle, me, { spell, level, slot });
    };
    expect([more(OLDER, 2), more(NEWER, 2)]).toEqual([4, 0]);
    expect([more(OLDER, 3, 3), more(NEWER, 3, 3)]).toEqual([5, 5]);
    expect([more(OLDER, 0), more(NEWER, 0)]).toEqual([0, 0]);
    expect([more(OLDER, 2, 2, true), more(NEWER, 2, 2, true)]).toEqual([0, 0]);
    const plain = facing(heroOf('druid', 13, OLDER), OLDER);
    const spell = rulesShelf(OLDER).spellOf('cure-wounds')!;
    expect(gentleOf(plain.battle, plain.me, { spell, level: 3, slot: 3 })).toBe(0);
  });

  it('goes with each berry by the older rules, and by the newer with those eaten on the turn they were made', () => {
    const eats = (edition: RulesEdition, later: boolean): number => {
      const at = cleric(edition, 'goodberry', 1);
      handDoes(at.battle, at.me, 'goodberry');
      if (later) comeRound(at);
      else at.me.spent = freshTurn();
      return healed(handDoes(at.battle, at.me, EATING, { targets: ['me'] }), 'me');
    };
    expect([eats(OLDER, false), eats(OLDER, true)]).toEqual([4, 4]);
    expect([eats(NEWER, false), eats(NEWER, true)]).toEqual([4, 1]);
  });

  it('goes with what a touch draws out of somebody, and not with one that draws nothing', () => {
    for (const edition of RULES_EDITIONS) {
      const draws = (immune: boolean): number => {
        const at = cleric(edition, 'vampiric-touch', 3);
        if (immune) at.foe.creature = { ...at.foe.creature, immune: ['necrotic'] };
        const dice = rolls([15, 20], [4, 6], [4, 6], [4, 6]);
        return healed(handDoes(at.battle, at.me, 'vampiric-touch', { targets: ['foe'] }, dice), 'me');
      };
      expect([draws(false), draws(true)], edition).toEqual([6 + 5, 0]);
    }
  });

  it('goes with a light that heals on the turn it was cast alone', () => {
    const at = cleric(NEWER, 'conjure-celestial', 7);
    handDoes(at.battle, at.me, 'conjure-celestial', { at: at.friend.at });
    expect(at.battle.standing.map(({ gentle }) => gentle)).toEqual([2 + 7]);
    comeRound(at);
    expect(at.battle.standing.map(({ gentle }) => gentle)).toEqual([undefined]);
  });
});
