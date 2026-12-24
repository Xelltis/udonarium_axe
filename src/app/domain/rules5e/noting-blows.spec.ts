import type { Pack } from '@axe/domain/rules5e/arming';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { UNARMED } from '@axe/domain/rules5e/grappling';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { isStillLoading, mayUseOther, timesLoaded } from '@axe/domain/rules5e/noting-blows';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { handDoes } from '@axe/testing/rules5e-adventurers';
import { armedHero, type ArmedHow, blowOf, dueling } from '@axe/testing/rules5e-weapons';

const TWO: Pack['weapons'] = [
  { of: 'shortsword', count: 1 },
  { of: 'scimitar', count: 1 },
];
const CROSSBOW: Pack['weapons'] = [{ of: 'light-crossbow', count: 1 }];

const fighting = (edition: RulesEdition, weapons: Pack['weapons'], cells = 1, how: ArmedHow = {}) =>
  dueling(armedHero('fighter', edition, weapons, how), edition, cells);

/** What somebody may strike now, by the names of the blows and whether for its bonus action. */
function ready({ battle, me }: ReturnType<typeof fighting>): string[] {
  return handUsesOf(battle, me).flatMap(({ sort, name, as, isReady }) =>
    sort === 'blow' && isReady && !/Unarmed|Improvised/.test(name) ? [`${as === 'bonus' ? 'bonus ' : ''}${name}`] : []
  );
}

describe('the blow of the other hand', () => {
  it('comes after one with a light weapon alone, and once', () => {
    const at = fighting('5.1', [...TWO, { of: 'longsword', count: 1 }]);
    expect(ready(at)).toEqual(['Shortsword', 'Scimitar', 'Longsword']);
    handDoes(at.battle, at.me, 'Shortsword', { targets: ['foe'] });
    expect(ready(at)).toEqual(['bonus Off-Hand Scimitar']);
    handDoes(at.battle, at.me, 'Off-Hand Scimitar', { targets: ['foe'] });
    expect(ready(at)).toEqual([]);
    at.me.spent = freshTurn();
    handDoes(at.battle, at.me, 'Longsword', { targets: ['foe'] });
    expect(ready(at)).toEqual([]);
  });

  it('is part of the action with a weapon mastered that nicks, and leaves the bonus action free', () => {
    const at = fighting('5.2.1', TWO);
    handDoes(at.battle, at.me, 'Shortsword', { targets: ['foe'] });
    expect(at.me.spent.pending).toEqual([{ times: 1, of: ['Off-Hand Scimitar'] }]);
    expect(mayUseOther(at.me, { name: 'Off-Hand Scimitar' })).toBe(false);
    expect(ready(at)).toEqual(['Off-Hand Scimitar']);
    handDoes(at.battle, at.me, 'Off-Hand Scimitar', { targets: ['foe'] });
    expect([at.me.spent.twinned, at.me.spent.pending, at.me.spent.bonus ?? false]).toEqual([true, undefined, false]);
    expect(ready(at)).toEqual([]);
  });

  it('is for the bonus action with a weapon that has not been mastered', () => {
    const hero = armedHero('wizard', '5.2.1', [{ of: 'dagger', count: 2 }]);
    const at = dueling(hero, '5.2.1');
    handDoes(at.battle, at.me, 'Dagger', { targets: ['foe'] });
    expect(ready(at)).toEqual(['bonus Off-Hand Dagger']);
  });
});

describe('a weapon that takes a while to load', () => {
  it('shoots once with an action, however many blows that comes to', () => {
    const at = fighting('5.1', CROSSBOW, 4, { level: 5 });
    const { battle, me } = at;
    handDoes(battle, me, 'Light Crossbow', { targets: ['foe'] });
    expect(isStillLoading(me, blowOf(me.creature, 'Light Crossbow'))).toBe(true);
    expect(ready(at)).toEqual([]);
  });

  it('is loaded again for another action', () => {
    const at = fighting('5.1', CROSSBOW, 4, { level: 5 });
    const { battle, me } = at;
    me.effects.push({ name: 'haste', from: 'me', turns: 10, boon: { extraAttack: true } });
    handDoes(battle, me, 'Light Crossbow', { targets: ['foe'] });
    expect(ready(at)).toEqual(['Light Crossbow']);
  });

  it('is loaded again in the midst of another action, whatever that began with', () => {
    const at = fighting('5.1', [{ of: 'hand-crossbow', count: 1 }], 1, { level: 5 });
    const { battle, me } = at;
    handDoes(battle, me, 'Hand Crossbow', { targets: ['foe'] });
    me.spent.action = undefined;
    me.spent.pending = undefined;
    handDoes(battle, me, UNARMED, { targets: ['foe'] });
    expect(ready(at)).toEqual(['Hand Crossbow']);
  });

  it('is counted on for one of the blows of an action at most', () => {
    const count = (of: 'light-crossbow' | 'longbow', name: string) => {
      const { battle, me } = fighting('5.1', [{ of, count: 1 }], 4, { level: 5 });
      return [0, 1, 3].map((times) => timesLoaded(battle, blowOf(me.creature, name), times));
    };
    expect(count('light-crossbow', 'Light Crossbow')).toEqual([0, 1, 1]);
    expect(count('longbow', 'Longbow')).toEqual([0, 1, 3]);
  });

  it('shoots as often as a bow does for one who knows how to load quicker, a bow at any rate', () => {
    const at = fighting('5.1', [{ of: 'longbow', count: 1 }], 4, { level: 5 });
    handDoes(at.battle, at.me, 'Longbow', { targets: ['foe'] });
    expect(ready(at)).toEqual(['Longbow']);
  });
});
