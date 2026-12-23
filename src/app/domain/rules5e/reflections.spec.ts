import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring } from '@axe/domain/rules5e/harm';
import { seesItself } from '@axe/domain/rules5e/reflections';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const GAZING = ['medusa', 'basilisk'] as const;
const KEY = 'action/deed/Hold Up a Mirror';
const GAZE = 'Petrifying Gaze';
const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const rogue = (over: Partial<Creature> = {}): Creature =>
  dummy({ hp: 200, traits: [{ name: 'Thieves’ Tools', text: '', does: 'thievesTools' }], ...over });

interface Met {
  edition?: RulesEdition;
  me?: Creature;
  col?: number;
  ground?: BattleGround;
}

/** Somebody with thieves’ tools, five feet or more off one whose look is a danger. */
function met(id: string, { edition = '5.1', me = rogue(), col = 6, ground = openGround(COLS, 20) }: Met = {}) {
  const battle = battleOf(
    [
      ['me', me, 5, 5],
      ['foe', { ...rulesShelf(edition).monster(id), hp: 200 }, col, 5],
    ],
    { edition, ground }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

function holdsUp(battle: Battle, me: Fighter): void {
  battle.turn = me.id;
  expect(doByHand(battle, me, { key: KEY }, rolls())).not.toBeNull();
}
const asked = (beats: readonly Beat[]): string[] =>
  beats.flatMap((beat) => (beat.is === 'save' && beat.name === GAZE ? [beat.who] : []));

describe('one whose look is a danger, by the older rules', () => {
  it.each(GAZING)('meets its own in a mirror as its turn starts, and turns to stone of it like anybody (%s)', (id) => {
    const { battle, me, foe } = met(id);
    expect(asked(beginTurn(battle, foe, rolls()))).toEqual([]);
    holdsUp(battle, me);
    expect(asked(beginTurn(battle, foe, rolls([9, 20])))).toEqual(['foe']);
    expect(hasCondition(foe, 'restrained')).toBe(true);
    me.effects = [];
    endTurn(battle, foe, rolls());
    beginTurn(battle, foe, rolls());
    endTurn(battle, foe, rolls([1, 20]));
    expect(hasCondition(foe, 'petrified')).toBe(true);
  });

  it('is not asked that where the mirror is far off, in no bright light, or not seen, or it can do nothing', () => {
    const isMet = (over: Met, change: (at: ReturnType<typeof met>) => void = () => undefined): boolean => {
      const at = met('medusa', over);
      at.me.effects.push({ name: 'x', from: 'me', boon: { mirrors: true } });
      change(at);
      return asked(beginTurn(at.battle, at.foe, rolls([20, 20]))).length > 0;
    };
    const dim = openGround(COLS, 20);
    dim.cells.fill(GROUND.dim);
    expect([isMet({ col: 11 }), isMet({ col: 12 }), isMet({ ground: dim })]).toEqual([true, false, false]);
    expect(isMet({}, ({ battle, me }) => void bring(battle, me, { is: 'invisible' }, { name: 'x', by: 'me' }))).toBe(
      false
    );
    expect(isMet({}, ({ battle, foe }) => void bring(battle, foe, { is: 'blinded' }, { name: 'x', by: 'me' }))).toBe(
      false
    );
    expect(isMet({}, ({ battle, foe }) => void bring(battle, foe, { is: 'stunned' }, { name: 'x', by: 'me' }))).toBe(
      false
    );
  });
});

describe('one whose look is a danger, by the newer rules', () => {
  const gazes = (id: string, isHeld: boolean, over: Met = {}): string[] => {
    const { battle, me, foe } = met(id, { edition: '5.2.1', ...over });
    if (isHeld) me.effects.push({ name: 'x', from: 'me', boon: { mirrors: true } });
    battle.turn = 'foe';
    const use = handUsesOf(battle, foe).find(({ name }) => name === GAZE)!;
    return asked(doByHand(battle, foe, { key: use.key, at: cell(1, 5) }, rolls([20, 20], [20, 20])) ?? []);
  };

  it.each(GAZING)(
    'makes the save itself where the mirror is in the cone of its look, whatever the light (%s)',
    (id) => {
      const dim = openGround(COLS, 20);
      dim.cells.fill(GROUND.dim);
      expect(gazes(id, false)).toEqual(['me']);
      expect(gazes(id, true)).toEqual(['me', 'foe']);
      expect(gazes(id, true, { ground: dim })).toEqual(['me', 'foe']);
    }
  );

  it('does not where the mirror is out of that', () => {
    const { battle, me, foe } = met('medusa', { edition: '5.2.1' });
    me.effects.push({ name: 'x', from: 'me', boon: { mirrors: true } });
    expect([seesItself(battle, foe, new Set([me.at])), seesItself(battle, foe, new Set([cell(9, 5)]))]).toEqual([
      true,
      false,
    ]);
  });
});

describe('holding up a mirror', () => {
  const isOffered = (id: string, over: Met = {}): boolean => {
    const { battle, me } = met(id, over);
    return handUsesOf(battle, me).some(({ key, isReady }) => key === KEY && isReady);
  };

  it('is for one with thieves’ tools by the older rules, before one whose look does harm', () => {
    expect([isOffered('medusa'), isOffered('ogre'), isOffered('medusa', { me: dummy() })]).toEqual([
      true,
      false,
      false,
    ]);
    expect(isOffered('medusa', { edition: '5.2.1' })).toBe(false);
  });

  it('takes an action and lasts till the next turn of whoever does', () => {
    const { battle, me } = met('medusa');
    holdsUp(battle, me);
    expect([me.spent.action, me.effects.some(({ boon }) => boon?.mirrors)]).toEqual([true, true]);
    beginTurn(battle, me, rolls([20, 20]));
    expect(me.effects.some(({ boon }) => boon?.mirrors)).toBe(false);
  });

  it('is what one left to itself does that can do little else, where the look would be met', () => {
    const steps = (col: number): string[] => {
      const { battle, me } = met('basilisk', { col, me: rogue({ actions: [], speed: { walk: 0 } }) });
      return (takeStep(battle, me, rolls()) ?? []).flatMap((beat) => (beat.is === 'use' ? [beat.name] : []));
    };
    expect(steps(9)).toEqual(['Hold Up a Mirror']);
    expect(steps(15)).not.toContain('Hold Up a Mirror');
  });
});
