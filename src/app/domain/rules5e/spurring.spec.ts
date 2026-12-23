import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { feetLeft } from '@axe/domain/rules5e/conditions';
import {
  cellsToPutAt,
  doByHand,
  HAND_GET_OFF,
  HAND_REINS,
  handReach,
  type HandUse,
  handUsesOf,
  takenBy,
} from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { spurBehind } from '@axe/domain/rules5e/spurring';
import { summonBlockOf } from '@axe/domain/rules5e/summon-blocks';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const on = (col: number, row = 5): number => row * COLS + col;
const BOTH = ['5.1', '5.2.1'] as const;

/** Somebody beside a horse of its own side in its turn, a foe far off. */
function withHorse(edition: RulesEdition, horse = 'warhorse'): { battle: Battle; me: Fighter; mount: Fighter } {
  const battle = battleOf(
    [
      ['me', dummy(), 5, 5],
      ['horse', rulesShelf(edition).monster(horse), 6, 5],
      ['foe', dummy(), 17, 5],
    ],
    { edition }
  );
  const [me, mount] = [fighterIn(battle, 'me'), fighterIn(battle, 'horse')];
  mount.clad = ['saddle-exotic'];
  beginTurn(battle, me, rolls());
  return { battle, me, mount };
}

const useOf = (battle: Battle, me: Fighter, key: string): HandUse | undefined =>
  handUsesOf(battle, me).find((use) => use.key === key);

/** The same, with that one up on the horse by hand, all its own feet to spend again. */
function mounted(edition: RulesEdition, key = 'lead/horse', horse?: string): ReturnType<typeof withHorse> {
  const at = withHorse(edition, horse);
  expect(doByHand(at.battle, at.me, { key }, rolls())).not.toBeNull();
  at.me.spent = freshTurn();
  return at;
}

const kindsOf = (beats: readonly Beat[] | null): string[] => (beats ?? []).map(({ is }) => is);

describe.each(BOTH)('riding by hand, by the rules of %s', (edition) => {
  it('offers to lead a trained mount or to have it go as it likes, and only the latter with any other', () => {
    const { battle, me } = withHorse(edition);
    expect(useOf(battle, me, 'lead/horse')).toMatchObject({ sort: 'mount', name: 'horse', leads: true, isReady: true });
    expect(useOf(battle, me, 'ride/horse')).toMatchObject({ sort: 'mount', name: 'horse', isReady: true });
    const wild = withHorse(edition, 'griffon');
    expect(useOf(wild.battle, wild.me, 'lead/horse')).toBeUndefined();
    expect(useOf(wild.battle, wild.me, 'ride/horse')?.isReady).toBe(true);
    expect(doByHand(wild.battle, wild.me, { key: 'lead/horse' }, rolls())).toBeNull();
  });

  it('shows a mount beside one that has walked too far to get on it, but does not let it', () => {
    const { battle, me } = withHorse(edition);
    me.spent.feet = 20;
    expect(useOf(battle, me, 'lead/horse')?.isReady).toBe(false);
    expect(doByHand(battle, me, { key: 'lead/horse' }, rolls())).toBeNull();
  });

  it('has one walk as far as its mount goes, and leaves one that lets it go as it likes where it is', () => {
    const { battle, me, mount } = mounted(edition);
    expect(feetLeft(battle, me)).toBe(60);
    expect(handReach(battle, me).feetTo(on(14))).toBe(40);
    expect(kindsOf(doByHand(battle, me, { key: 'walk', to: on(10) }, rolls()))).toContain('walk');
    expect([me.at, mount.at]).toEqual([on(10), on(10)]);
    const free = mounted(edition, 'ride/horse');
    expect(handReach(free.battle, free.me).cells).toEqual([]);
  });

  it('has the mount one leads dash, disengage or dodge once a turn, for nothing of one’s own', () => {
    const { battle, me, mount } = mounted(edition);
    const spurs = handUsesOf(battle, me).filter(({ by }) => by === 'horse');
    expect(spurs.map(({ key }) => key).sort()).toEqual([
      'spur/horse/action/plain/dash',
      'spur/horse/action/plain/dodge',
      'spur/horse/action/plain/slip',
    ]);
    expect(spurs.every(({ isFree, isReady }) => isFree && isReady)).toBe(true);
    expect(kindsOf(doByHand(battle, me, { key: 'spur/horse/action/plain/dash' }, rolls()))).toContain('use');
    expect(feetLeft(battle, me)).toBe(120);
    expect(me.spent.action).toBeFalsy();
    expect(mount.spent.action).toBe(true);
    expect(useOf(battle, me, 'spur/horse/action/plain/slip')?.isReady).toBe(false);
    expect(doByHand(battle, me, { key: 'spur/horse/action/plain/slip' }, rolls())).toBeNull();
    expect(battle.turn).toBe('me');
  });

  it('has the mount do nothing else at one’s word, nor anything where it goes as it likes', () => {
    const { battle, me } = mounted(edition);
    expect(doByHand(battle, me, { key: 'spur/horse/action/blow/Hooves', targets: ['foe'] }, rolls())).toBeNull();
    const free = mounted(edition, 'ride/horse');
    expect(handUsesOf(free.battle, free.me).some(({ by }) => by === 'horse')).toBe(false);
    expect(doByHand(free.battle, free.me, { key: 'spur/horse/action/plain/dash' }, rolls())).toBeNull();
  });

  it('takes a key for the mount one leads alone, and for what a mount is had to do alone', () => {
    const { battle, me, mount } = mounted(edition);
    expect(spurBehind(battle, me, 'spur/horse/action/plain/dash')).toEqual({ mount, key: 'action/plain/dash' });
    expect(spurBehind(battle, me, 'spur/mount/action/plain/dash')).toBeUndefined();
    expect(spurBehind(battle, me, 'spur/horse/action/blow/Hooves')).toBeUndefined();
  });

  it('gets down to a cell beside the mount that is picked', () => {
    const { battle, me } = mounted(edition);
    expect(useOf(battle, me, HAND_GET_OFF)).toMatchObject({ asks: 'place', isReady: true, name: 'Dismount' });
    const cells = cellsToPutAt(battle, me, HAND_GET_OFF);
    expect(takenBy(battle, me, HAND_GET_OFF, cells[0])).toEqual({ cells: [cells[0]], caught: [] });
    expect(takenBy(battle, me, HAND_GET_OFF, on(12))).toBeNull();
    expect(cells).toContain(on(5));
    expect(cells).not.toContain(on(4));
    expect(doByHand(battle, me, { key: HAND_GET_OFF, at: on(4) }, rolls())).toBeNull();
    expect(doByHand(battle, me, { key: HAND_GET_OFF }, rolls())).toBeNull();
    expect(kindsOf(doByHand(battle, me, { key: HAND_GET_OFF, at: on(5) }, rolls()))).toEqual(['dismounts']);
    expect(me).toMatchObject({ at: on(5), span: 1, riding: undefined });
  });

  it('gives the lead of the mount up and takes it again', () => {
    const { battle, me, mount } = mounted(edition);
    expect(useOf(battle, me, HAND_REINS)?.name).toBe('Give Free Rein');
    expect(doByHand(battle, me, { key: HAND_REINS }, rolls())).toEqual([
      { is: 'reins', who: 'me', on: 'horse', leads: false },
    ]);
    expect(me.riding).toMatchObject({ on: 'horse' });
    expect(me.riding?.leads).toBeUndefined();
    expect(useOf(battle, me, HAND_REINS)?.name).toBe('Take the Reins');
    mount.ledIn = undefined;
    expect(kindsOf(doByHand(battle, me, { key: HAND_REINS }, rolls()))).toContain('reins');
    expect(me.riding?.leads).toBe(true);
    expect(mount.ledIn).toMatchObject({ by: 'me', round: 1 });
  });

  it('takes the lead of none that was never trained to be led', () => {
    const { battle, me } = mounted(edition, 'ride/horse', 'griffon');
    expect(useOf(battle, me, HAND_REINS)).toBeUndefined();
    expect(doByHand(battle, me, { key: HAND_REINS }, rolls())).toBeNull();
  });
});

describe('a steed called up by the rules of 5.2.1', () => {
  it('teleports along with whoever leads it, as its bonus action', () => {
    const steed = summonBlockOf(
      'otherworldly-steed',
      { level: 2, bonus: 5, dc: 13, plus: 3, prof: 2, form: 'fey' },
      '5.2.1'
    )!;
    const battle = battleOf([
      ['me', dummy(), 5, 5],
      ['steed', steed, 6, 5],
      ['foe', dummy(), 17, 5],
    ]);
    const [me, mount] = [fighterIn(battle, 'me'), fighterIn(battle, 'steed')];
    mount.calledBy = 'me';
    mount.effects.push({ name: 'find-steed', from: 'me', binds: true });
    beginTurn(battle, me, rolls());
    doByHand(battle, me, { key: 'lead/steed' }, rolls());
    const step = handUsesOf(battle, me).find(({ name }) => name === 'Fey Step');
    expect(step).toMatchObject({ by: 'steed', asks: 'place', isFree: true, isReady: true });
    expect(cellsToPutAt(battle, me, step!.key)).toContain(on(14, 8));
    expect(takenBy(battle, me, step!.key, on(14, 8))).toMatchObject({ cells: expect.arrayContaining([on(14, 8)]) });
    expect(kindsOf(doByHand(battle, me, { key: step!.key, at: on(14, 8) }, rolls()))).toEqual(['use', 'walk', 'walk']);
    expect([me.at, mount.at]).toEqual([on(14, 8), on(14, 8)]);
    expect(me.riding).toMatchObject({ on: 'steed', leads: true });
  });
});
