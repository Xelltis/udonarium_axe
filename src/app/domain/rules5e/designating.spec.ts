import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { designableBy, designatedBy, turnedByCaster } from '@axe/domain/rules5e/designating';
import { doByHand, takenBy } from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { slowingFor } from '@axe/domain/rules5e/standing-spells';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const HARDY = { hp: 200 };
const KEY = 'action/spell/spirit-guardians/3';
const at = (col: number, row: number): number => row * 20 + col;

/** One that is to call up spirits about it, with a friend and a foe near, a friend behind a wall, and a foe far off. */
function haunt(edition: RulesEdition, alignment = 'neutral good') {
  const battle = battleOf(
    [
      ['me', casterOf({ 'spirit-guardians': 3 }, { ...HARDY, alignment }), 5, 5],
      ['friend', dummy(HARDY), 6, 5],
      ['foe', dummy(HARDY), 5, 6],
      ['hid', dummy(HARDY), 5, 12],
      ['foe2', dummy(HARDY), 15, 5],
    ],
    { edition }
  );
  for (let col = 0; col < 20; col++) battle.ground.cells[at(col, 10)] = GROUND.solid | GROUND.opaque;
  const [me, friend, foe, hid, foe2] = ['me', 'friend', 'foe', 'hid', 'foe2'].map((id) => fighterIn(battle, id));
  return { battle, me, friend, foe, hid, foe2 };
}

function calls(battle: Battle, me: Fighter, spared?: readonly string[]) {
  me.spent = freshTurn();
  return doByHand(battle, me, { key: KEY, at: me.at, ...(spared ? { spared } : {}) }, rolls());
}

/** Those the spirits have make their save as a turn of each of them starts and ends. */
function haunted(battle: Battle): string[] {
  return battle.fighters
    .filter((one) => {
      one.hp = one.maxHp;
      const beats = [...beginTurn(battle, one, rolls()), ...endTurn(battle, one, rolls())];
      return beats.some((beat) => beat.is === 'save' && beat.name === 'spirit-guardians' && beat.who === one.id);
    })
    .map(({ id }) => id);
}

describe.each(EDITIONS)('those spirits about a caster leave alone by %s', (edition) => {
  it('are its own side where it tells nobody, as far as it may tell them', () => {
    const { battle, me } = haunt(edition);
    calls(battle, me);
    expect(battle.standing[0].spares).toEqual(edition === '5.1' ? ['friend'] : ['friend', 'hid']);
    expect(haunted(battle)).toEqual(['foe']);
  });

  it('are the ones it tells, friend or foe, and nobody else', () => {
    const { battle, me, friend, foe } = haunt(edition);
    calls(battle, me, ['foe', 'foe2']);
    expect(battle.standing[0].spares).toEqual(['foe', 'foe2']);
    expect(haunted(battle)).toEqual(['friend']);
    const slowed = [friend, foe, me].map((one) => slowingFor(battle, one)(one.at, one.at + 1).times);
    expect(slowed).toEqual([2, 1, 1]);
  });

  it('may be nobody at all, but for the caster', () => {
    const { battle, me } = haunt(edition);
    calls(battle, me, []);
    expect(haunted(battle)).toEqual(['friend', 'foe']);
  });

  it('are told wherever they are as they come in later', () => {
    const { battle, me, foe2 } = haunt(edition);
    calls(battle, me, ['foe2']);
    foe2.at = at(7, 7);
    expect(haunted(battle)).toEqual(['friend', 'foe']);
  });

  it('are offered to a hand out of the area as well, but for a foe it does not see', () => {
    const { battle, me, foe2 } = haunt(edition);
    const beyond = () =>
      takenBy(battle, me, KEY, me.at)!.caught.flatMap(({ who, isBeyond, isPicked }) =>
        isBeyond ? [[who, isPicked]] : []
      );
    expect(beyond()).toEqual([...(edition === '5.1' ? [] : [['hid', false]]), ['foe2', true]]);
    foe2.at = at(15, 15);
    expect(beyond()).toEqual(edition === '5.1' ? [] : [['hid', false]]);
  });
});

describe('those a spell may be told to leave alone', () => {
  it('are nobody of a spell that takes in all alike', () => {
    const { battle, me } = haunt('5.1');
    const fireball = rulesShelf('5.1').spellOf('fireball')!;
    expect([designableBy(battle, me, fireball), designatedBy(battle, me, fireball)]).toEqual([[], undefined]);
  });

  it('are none of the dead nor of those gone, nor the caster', () => {
    const { battle, me, friend, foe } = haunt('5.2.1');
    friend.dead = true;
    foe.gone = true;
    expect(designableBy(battle, me, { designates: 'anybody' }).map(({ id }) => id)).toEqual(['hid', 'foe2']);
  });
});

describe.each(EDITIONS)('the spirits of %s', (edition) => {
  it.each([
    ['neutral good', 'radiant'],
    ['neutral', 'radiant'],
    ['chaotic evil', 'necrotic'],
  ])('of one %s deal %s damage, and none as they come', (alignment, kind) => {
    const { battle, me, foe } = haunt(edition, alignment);
    expect(dealtTo(calls(battle, me) ?? [], 'foe')).toEqual({});
    const later = [...beginTurn(battle, foe, rolls()), ...endTurn(battle, foe, rolls())];
    expect(Object.keys(dealtTo(later, 'foe'))).toEqual([kind]);
  });

  it('are turned by nothing where the spell is no matter of good and evil', () => {
    const { me } = haunt(edition, 'neutral evil');
    expect(turnedByCaster(me, {})).toBeUndefined();
    expect(turnedByCaster(me, { ofEvil: { from: 'radiant', to: 'necrotic' } })).toEqual({
      from: 'radiant',
      to: 'necrotic',
    });
  });
});
