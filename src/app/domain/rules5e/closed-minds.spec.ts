import { checkOddsOf } from '@axe/domain/rules5e/ability-checks';
import { readsThoughts } from '@axe/domain/rules5e/bared-thoughts';
import type { Beat } from '@axe/domain/rules5e/battle';
import { isUnwatched, isVeiled } from '@axe/domain/rules5e/closed-minds';
import { findingsOf } from '@axe/domain/rules5e/finding';
import { spotsOf } from '@axe/domain/rules5e/floor-facts';
import { grant, inflict } from '@axe/domain/rules5e/harm';
import { workOnMinds } from '@axe/domain/rules5e/reading-minds';
import type { RulesEdition, Veiled } from '@axe/domain/rules5e/rules-data';
import { isKnownTo } from '@axe/domain/rules5e/sensing';
import { isWatched } from '@axe/domain/rules5e/spell-eyes';
import { isUnmoved } from '@axe/domain/rules5e/spell-proof';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

type Kept = readonly [RulesEdition, string];
const ANDROSPHINX: Kept = ['5.1', 'androsphinx'];
const COUATL: Kept = ['5.1', 'couatl'];
const NEW_COUATL: Kept = ['5.2.1', 'couatl'];
const RAKSHASA: Kept = ['5.2.1', 'rakshasa'];
const LORE: Kept = ['5.2.1', 'sphinx-of-lore'];

/** One that keeps something of itself, with one of the party beside it and a friend of its own. */
function met([edition, id]: Kept) {
  const battle = battleOf(
    [
      ['me', dummy(), 5, 5],
      ['foeKept', rulesShelf(edition).monster(id), 8, 5],
      ['foePal', dummy(), 5, 8],
    ],
    { edition }
  );
  return {
    battle,
    me: fighterIn(battle, 'me'),
    kept: fighterIn(battle, 'foeKept'),
    pal: fighterIn(battle, 'foePal'),
  };
}

const ALL: readonly Veiled[] = ['thoughts', 'feelings', 'place', 'sight', 'kind', 'alignment'];

/** What of it is kept from somebody who would find it out by a spell, by a feature, or by a spell of divination. */
function keptOf(which: Kept, by: 'me' | 'foePal', name?: string): readonly Veiled[] {
  const { battle, kept } = met(which);
  return ALL.filter((one) => isVeiled(battle, kept, [one], { by, name }));
}

describe('what a creature keeps to itself', () => {
  const SPELL = 'fire-bolt';

  it.each([
    [ANDROSPHINX, ['thoughts', 'feelings'], ['thoughts', 'feelings'], ['thoughts', 'feelings']],
    [COUATL, ALL.slice(0, 4), ALL.slice(0, 4), ALL.slice(0, 4)],
    [NEW_COUATL, ['thoughts'], ['thoughts'], ['thoughts']],
    [RAKSHASA, ['thoughts', 'sight', 'kind', 'alignment'], [], []],
    [LORE, ['thoughts', 'sight'], ['thoughts', 'sight'], []],
  ] as const)('of %j is kept from spells, from the rest, and from its own', (which, bySpell, byElse, fromPals) => {
    expect(keptOf(which, 'me', SPELL)).toEqual(bySpell);
    expect(keptOf(which, 'me', 'Probe')).toEqual(byElse);
    expect(keptOf(which, 'foePal', SPELL)).toEqual(fromPals);
  });

  it('is everything a divination would find out, of one that refuses those, but not of what it lets', () => {
    expect(keptOf(ANDROSPHINX, 'me', 'detect-thoughts')).toEqual(ALL);
    expect(keptOf(ANDROSPHINX, 'foePal', 'detect-thoughts')).toEqual(['thoughts', 'feelings']);
  });

  it('has a divination another casts on it do nothing, but not one of its own, nor any other spell', () => {
    const { battle, me, kept, pal } = met(ANDROSPHINX);
    const spells = ['detect-thoughts', 'fire-bolt'].map((id) => rulesShelf('5.1').spellOf(id)!);
    const shut = [me, pal, kept].map(({ id }) =>
      spells.map((spell) => isUnmoved(battle, kept, id, { name: spell.id }))
    );
    expect(shut).toEqual([
      [true, false],
      [false, false],
      [false, false],
    ]);
  });
});

describe('thoughts kept to itself', () => {
  it.each([[ANDROSPHINX], [COUATL], [NEW_COUATL], [LORE], [RAKSHASA]])('are not laid bare, of %j', (which) => {
    const { battle, kept, pal } = met(which);
    for (const one of [kept, pal]) {
      grant(battle, one, { bared: 60 }, { name: 'detect-thoughts', by: 'me' }, rolls());
    }
    expect([kept, pal].map(({ effects }) => effects.length)).toEqual([0, 1]);
  });

  it('help nobody that had them bare before', () => {
    const { battle, me, kept, pal } = met(LORE);
    for (const one of [kept, pal]) one.effects.push({ name: 'x', from: 'me', boon: { bared: 60 } });
    expect([kept, pal].map(({ id }) => readsThoughts(battle, me, 'deception', id))).toEqual([false, true]);
  });

  it.each([
    [COUATL, 'feelings', true],
    [ANDROSPHINX, 'alignment', true],
    [NEW_COUATL, 'feelings', false],
    [RAKSHASA, 'alignment', false],
  ] as const)('go with what %j feels where that is told as %s by a touch: %s', (which, reads, isKept) => {
    const { battle, me, kept } = met(which);
    const beats = inflict(battle, me, kept, { reads }, { name: 'Heart Sight', by: 'me' }, {}, rolls());
    expect(beats.map(({ is }) => is)).toEqual([isKept ? 'unmoved' : 'reads']);
  });
});

describe('a creature that is not found', () => {
  /** What somebody finds of one by the magic on it. */
  function found(which: Kept): number {
    const { battle, me, kept } = met(which);
    battle.fighters = [me, kept];
    kept.effects.push({ name: 'bless', from: 'foeKept', boon: { ac: 1 } });
    me.effects.push({ name: 'detect-magic', from: 'me', boon: { finds: [{ sort: 'magic', feet: 60 }] } });
    return findingsOf(battle, me).length;
  }

  /** What somebody reads on the mind of one it sees. */
  function read(which: Kept): Beat[] {
    const { battle, me, kept } = met(which);
    const spell = battle.spellOf('detect-thoughts')!;
    const on = { spell: spell.id, from: 'me', dc: 13, bonus: 5, plus: 3, turns: 10, level: 2 };
    const from = { name: spell.id, by: 'me' };
    return workOnMinds(battle, me, spell, 'readsMind', { on, target: kept, from }, rolls());
  }

  it('is so by the magic on it as it keeps where it is', () => {
    expect([ANDROSPHINX, COUATL, NEW_COUATL, RAKSHASA, LORE].map(found)).toEqual([0, 0, 1, 1, 1]);
  });

  it('has nothing on its mind for whoever reads it, as it keeps its thoughts', () => {
    for (const which of [ANDROSPHINX, COUATL, NEW_COUATL, RAKSHASA, LORE]) {
      expect(read(which)).toMatchObject([{ is: 'learns', learnt: { is: 'mindless', of: 'foeKept' } }]);
    }
  });

  it('is asked after in vain, by its kind or as whoever is about', () => {
    const asked = [ANDROSPHINX, COUATL, NEW_COUATL, RAKSHASA, LORE].map((which) => {
      const { battle, me, kept } = met(which);
      battle.fighters = [me, kept];
      return [spotsOf(battle, me, 'foes').length, spotsOf(battle, me, kept.creature.type).length];
    });
    expect(asked).toEqual([
      [0, 0],
      [0, 0],
      [1, 1],
      [1, 0],
      [1, 1],
    ]);
  });

  it('is not felt for by its kind through a spell, but may be by what is none', () => {
    const { battle, me, kept } = met(RAKSHASA);
    const by = (name: string): boolean => {
      me.effects = [{ name, from: 'me', boon: { knows: { kinds: ['fiend'], feet: 60, through: true } } }];
      return isKnownTo(battle, me, kept);
    };
    expect([by('detect-evil-and-good'), by('Divine Sense')]).toEqual([false, true]);
  });

  it('loses whoever kept track of it by a spell', () => {
    const { battle, kept, pal } = met(COUATL);
    for (const one of [kept, pal]) grant(battle, one, { tracked: true }, { name: 'mind-spike', by: 'me' }, rolls());
    expect([kept, pal].map(({ effects }) => effects.length)).toEqual([0, 1]);
  });
});

describe('a creature that is not watched from afar', () => {
  it('is in sight of no eye a spell has put somewhere, unless it is not looked at by a spell it refuses', () => {
    const watched = [ANDROSPHINX, COUATL, NEW_COUATL, RAKSHASA, LORE].map((which) => {
      const { battle, kept } = met(which);
      battle.standing.push({ spell: 'arcane-eye', from: 'me', centre: 10, eye: { dark: 200 } } as never);
      return isWatched(battle, kept);
    });
    expect(watched).toEqual([false, false, true, false, false]);
  });

  it('is not seen through the senses a spell lends of another, by the newer rules', () => {
    const shut = [ANDROSPHINX, COUATL, NEW_COUATL, RAKSHASA, LORE].map((which) => {
      const { battle, me, kept } = met(which);
      me.effects.push({ name: 'find-familiar', from: 'me', boon: { through: { who: 'foePal' } } });
      return isUnwatched(battle, kept, me);
    });
    expect(shut).toEqual([false, false, false, true, true]);
  });
});

describe('a creature hard to read', () => {
  it.each([[ANDROSPHINX], [LORE]])('has what %j means told by insight badly, and by nothing else', (which) => {
    const { battle, me, kept, pal } = met(which);
    const mode = (skill: string, at: string) => checkOddsOf(battle, me, { ability: 'wis', skill, at }).mode;
    expect([mode('insight', kept.id), mode('perception', kept.id), mode('insight', pal.id)]).toEqual([
      'disadvantage',
      'plain',
      'plain',
    ]);
  });
});
