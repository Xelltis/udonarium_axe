import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { grant, inflict } from '@axe/domain/rules5e/harm';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { settleWellCast } from '@axe/domain/rules5e/well-cast';
import { facing, handDoes, heroOf, knowing } from '@axe/testing/rules5e-adventurers';
import { rolls } from '@axe/testing/rules5e-fights';

const INNATE = 'Innate Sorcery';
const LOW: [number, number] = [1, 20];

/** A sorcerer that knows how to hold a foe fast and to web a place, and that foe. */
function casting(): { battle: Battle; me: Fighter; foe: Fighter; dc: number } {
  const spells = ['hold-person', 'web'].map((spell) => ({ spell, slot: 2, of: 'sorcerer' }));
  const { battle, me, foe } = facing(knowing(heroOf('sorcerer', 5), spells, { '2': 3 }), '5.2.1', { type: 'humanoid' });
  const list = me.creature.actions!.find((one) => one.name === 'Spellcasting');
  return { battle, me, foe, dc: list?.kind === 'spells' ? list.dc! : 0 };
}

const held = ({ effects }: Fighter): EffectOn => effects.find(({ name }) => name === 'hold-person')!;

describe('how hard to resist what somebody cast before is', () => {
  it('rises as its innate sorcery is let loose, and falls back once that is over', () => {
    const { battle, me, foe, dc } = casting();
    handDoes(battle, me, 'hold-person', { targets: ['foe'] }, rolls(LOW));
    expect(held(foe).save!.dc).toBe(dc);
    handDoes(battle, me, INNATE);
    expect(held(foe).save!.dc).toBe(dc + 1);
    const saves = endTurn(battle, foe, rolls(LOW)).filter((beat) => beat.is === 'save');
    expect(saves).toMatchObject([{ who: 'foe', dc: dc + 1, made: false }]);
    me.effects.find(({ name }) => name === INNATE)!.turns = 1;
    endTurn(battle, me, rolls());
    endTurn(battle, me, rolls());
    expect(me.effects.some(({ name }) => name === INNATE)).toBe(false);
    expect(held(foe).save!.dc).toBe(dc);
  });

  it('is no higher after it than it was, where it was cast while it lasted', () => {
    const { battle, me, foe, dc } = casting();
    handDoes(battle, me, INNATE);
    handDoes(battle, me, 'hold-person', { targets: ['foe'] }, rolls(LOW));
    expect(held(foe).save!.dc).toBe(dc + 1);
    me.effects = [];
    settleWellCast(battle);
    expect(held(foe).save!.dc).toBe(dc);
  });

  it('rises for what is left lying as well', () => {
    const { battle, me, dc } = casting();
    handDoes(battle, me, 'web', { at: 12 * 20 + 12 }, rolls());
    const [web] = battle.standing;
    expect(web.dc).toBe(dc);
    handDoes(battle, me, INNATE);
    expect(web.dc).toBe(dc + 1);
  });

  it('is left as it is for what is no spell of its calling, or is another’s', () => {
    const { battle, me, foe } = casting();
    const asleep = { conditions: [{ is: 'poisoned' as const, until: 'minute' as const, saveEnds: true as const }] };
    const lay = (by: string, name: string): void => {
      inflict(battle, me, foe, asleep, { name, by, save: { ability: 'con', dc: 12 } }, {}, rolls());
    };
    lay('me', 'Venom');
    lay('friend', 'hold-person');
    grant(battle, me, { spellsWell: { of: 'sorcerer', harder: 1 } }, { name: INNATE, by: 'me' }, rolls());
    settleWellCast(battle);
    expect(foe.effects.map(({ save }) => save!.dc)).toEqual([12, 12]);
  });
});
