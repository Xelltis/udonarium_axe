import { checkOddsOf } from '@axe/domain/rules5e/ability-checks';
import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { swimsHard } from '@axe/domain/rules5e/immersion';
import { refill } from '@axe/domain/rules5e/item-charges';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { thingsAbout } from '@axe/domain/rules5e/struck-things';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { holdToBreak } from '@axe/domain/rules5e/uses';
import { wideSpheres } from '@axe/domain/rules5e/wide-spheres';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const HIGH = [20, 20] as const;
const LOW = [1, 20] as const;
const at = (col: number, row: number): number => row * 20 + col;

type Placed = readonly [string, Creature, number, number];

const stout = (over: Partial<Creature> = {}): Creature => dummy({ hp: 900, ac: 5, ...over });

/** One of the ninth level with some magic things on, and others about. */
function wearing(
  worn: readonly string[],
  edition: RulesEdition,
  others: readonly Placed[] = [['foe', stout(), 8, 5]],
  { role = 'wizard', pouch }: { role?: AdventurerRole; pouch?: Record<string, number> } = {}
) {
  const { spells } = rulesShelf(edition);
  const own = adventurerOf(role, 9, edition, { spells, seed: 'things' });
  const battle: Battle = battleOf([['me', { ...withGear(own, worn, edition), hp: 900 }, 5, 5], ...others], {
    edition,
    ...(pouch ? { pouch } : {}),
  });
  const me = fighterIn(battle, 'me');
  me.grip = [];
  return { battle, me, one: (id: string) => fighterIn(battle, id) };
}

const keysOf = (battle: Battle, who: Fighter, part: RegExp): string[] =>
  handUsesOf(battle, who)
    .filter(({ key, isReady }) => isReady && part.test(key))
    .map(({ key }) => key);
const has = (one: Fighter, condition: string): boolean => one.effects.some((each) => each.condition === condition);
const lostBy = ({ maxHp, hp }: Fighter): number => maxHp - hp;
const savesIn = (beats: readonly Beat[] | null): string[] =>
  (beats ?? []).flatMap((beat) => (beat.is === 'save' && !beat.check ? [beat.who] : []));

describe.each(EDITIONS)('a robe of scintillating colours, by the %s rules', (edition) => {
  const ROBE = 'robe-of-scintillating-colors';

  it('stuns those who see it in its light, friends as well, and is hard to strike at till its wearer’s next turn ends', () => {
    const blinded = stout();
    const at_ = wearing([ROBE], edition, [
      ['foe', stout(), 8, 5],
      ['foe-blind', blinded, 5, 8],
      ['foe-far', stout(), 14, 5],
      ['friend', stout(), 5, 7],
    ]);
    const { battle, me, one } = at_;
    one('foe-blind').effects.push({ name: 'x', from: 'x', condition: 'blinded' });
    const [key] = keysOf(battle, me, /robe-of-scintillating/);
    const beats = doByHand(battle, me, { key }, rolls(LOW, LOW));
    expect(savesIn(beats).sort()).toEqual(['foe', 'friend']);
    expect(['foe', 'foe-blind', 'foe-far', 'friend'].map((id) => has(one(id), 'stunned'))).toEqual([
      true,
      false,
      false,
      true,
    ]);
    const boon = () => me.effects.find((each) => each.name === ROBE)?.boon;
    expect(boon()).toMatchObject({ hardToHit: true, sheds: { bright: 30, dim: 30 } });
    endTurn(battle, me, rolls());
    expect([boon() !== undefined, has(one('foe'), 'stunned')]).toEqual([true, true]);
    beginTurn(battle, me, rolls());
    endTurn(battle, me, rolls());
    expect([boon(), has(one('foe'), 'stunned')]).toEqual([undefined, false]);
  });
});

describe.each(EDITIONS)('a cloak of arachnida, by the %s rules', (edition) => {
  it('spins webs over twice the area of the spell, in two squares side by side', () => {
    const { battle, me } = wearing(['cloak-of-arachnida'], edition, [['foe', stout(), 16, 16]]);
    const [key] = keysOf(battle, me, /web.*arachnida/);
    doByHand(battle, me, { key, points: [at(9, 9), at(13, 9)] }, rolls());
    const [left] = battle.standing;
    expect([left.spell, left.dc, left.cells?.length]).toEqual(['web', 13, 32]);
  });
});

describe.each(EDITIONS)('a bead of force, by the %s rules', (edition) => {
  function thrown(...faces: Parameters<typeof rolls>) {
    const all = wearing(
      [],
      edition,
      [
        ['foe', stout(), 12, 5],
        ['foe-spry', stout(), 13, 6],
        ['foe-large', stout({ size: 'large' }), 10, 5],
        ['friend', stout(), 5, 6],
      ],
      { pouch: { 'bead-of-force': 2 } }
    );
    all.one('foe-large').at = at(10, 5);
    const beats = doByHand(all.battle, all.me, { key: 'action/pouch/bead-of-force', at: at(12, 5) }, rolls(...faces));
    return { ...all, beats: beats ?? [] };
  }
  const FIVE = Array.from({ length: 5 }, () => [2, 4] as const);

  it('harms and shuts in those who fail their save, and pushes out those who make it or are in it but in part', () => {
    const { battle, one, beats } = thrown(...FIVE, LOW, HIGH, HIGH);
    expect(battle.pouch).toEqual({ 'bead-of-force': 1 });
    expect(['foe', 'foe-spry', 'foe-large'].map((id) => lostBy(one(id)))).toEqual([10, 0, 0]);
    const [sphere] = wideSpheres(battle);
    const { at: corner, span } = sphere.shell;
    const isIn = ({ at: cell }: Fighter): boolean =>
      (cell % 20) - (corner % 20) >= 0 &&
      (cell % 20) - (corner % 20) < span &&
      Math.floor(cell / 20) - Math.floor(corner / 20) >= 0 &&
      Math.floor(cell / 20) - Math.floor(corner / 20) < span;
    expect([span, isIn(one('foe')), isIn(one('foe-spry')), isIn(one('foe-large'))]).toEqual([4, true, false, false]);
    expect(beats.flatMap((beat) => (beat.is === 'shuts' ? [beat.whom] : []))).toEqual([['foe']]);
  });

  it('is rolled half as far as one inside of it goes, and goes with whoever picks it up', () => {
    const { battle, me, one } = thrown(...FIVE, LOW, HIGH, HIGH);
    const foe = one('foe');
    battle.fighters = battle.fighters.filter(({ id }) => id === 'me' || id === 'foe');
    const [sphere] = wideSpheres(battle);
    const corner = sphere.shell.at;
    battle.turn = 'foe';
    const roll = { key: 'action/deed/roll-sphere', at: at(15, 5) };
    expect(doByHand(battle, foe, roll, rolls())).not.toBeNull();
    expect([foe.at, sphere.shell.at]).toEqual([at(15, 5), corner + 3]);
    foe.spent.action = false;
    expect(doByHand(battle, foe, { key: 'action/deed/roll-sphere', at: at(5, 5) }, rolls()) ?? []).toEqual([]);
    battle.turn = 'me';
    me.at = (Math.floor(sphere.shell.at / 20) + 1) * 20 + (sphere.shell.at % 20) - 1;
    const [lift] = keysOf(battle, me, /lift-sphere/);
    doByHand(battle, me, { key: lift, targets: ['foe'] }, rolls());
    expect(sphere.shell.by).toBe('me');
    const apart = foe.at - sphere.shell.at;
    doByHand(battle, me, { key: 'walk', to: me.at - 4 }, rolls());
    expect([foe.at - sphere.shell.at, foe.at]).toEqual([apart, at(11, 5)]);
  });
});

describe.each(EDITIONS)('a necklace of fireballs, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';

  it('has as many beads hurled at once as whoever wears it likes, the fireball the hotter for each', () => {
    const { battle, me, one } = wearing([], edition, [['foe', stout(), 12, 5]], {
      pouch: { 'necklace-of-fireballs': 6 },
    });
    const all = keysOf(battle, me, /necklace/);
    expect(all.map((key) => key.split('necklace-of-fireballs')[1])).toEqual(['', '*2', '*3', '*4', '*5', '*6']);
    const beats = doByHand(battle, me, { key: all[5], at: at(12, 5) }, () => 0.01) ?? [];
    expect(lostBy(one('foe'))).toBe(isOlder ? 13 : 12);
    const [cast] = beats.filter((beat): beat is Extract<Beat, { is: 'use' }> => beat.is === 'use');
    expect([cast.spell, battle.pouch]).toEqual(['fireball', {}]);
    me.spent.action = false;
    expect(keysOf(battle, me, /necklace/)).toEqual([]);
  });

  it('takes one bead off for one, and deals what the spell does', () => {
    const { battle, me, one } = wearing([], edition, [['foe', stout(), 12, 5]], {
      pouch: { 'necklace-of-fireballs': 3 },
    });
    doByHand(battle, me, { key: 'action/pouch/necklace-of-fireballs', at: at(12, 5) }, () => 0.01);
    expect([lostBy(one('foe')), battle.pouch]).toEqual([8, { 'necklace-of-fireballs': 2 }]);
  });
});

describe('what heals and eases', () => {
  it('has a restorative ointment cure poison and disease as well', () => {
    const { battle, me } = wearing([], '5.1', [['foe', stout(), 12, 5]], { pouch: { 'restorative-ointment': 1 } });
    me.hp = 800;
    me.effects.push({ name: 'x', from: 'foe', condition: 'poisoned' });
    me.effects.push({ name: 'y', from: 'foe', ails: 'disease' });
    doByHand(battle, me, { key: 'action/pouch/restorative-ointment', targets: ['me'] }, rolls([4, 8], [5, 8]));
    expect([me.hp, me.effects]).toEqual([811, []]);
  });

  it('has the gloves of swimming ease that, and the checks to climb and to swim', () => {
    const { battle, me } = wearing(['gloves-of-swimming-and-climbing'], '5.2.1');
    const bonusTo = (to?: 'climb' | 'swim') =>
      checkOddsOf(battle, me, { ability: 'str', skill: 'athletics', ...(to ? { to } : {}) }).bonus;
    expect([bonusTo('climb') - bonusTo(), bonusTo('swim') - bonusTo()]).toEqual([5, 5]);
    battle.ground = { ...battle.ground, waters: new Map([[at(6, 5), 20]]) };
    expect(swimsHard(battle, me, at(6, 5), -5)).toBe(false);
  });

  it('has a potion of climbing roll the better for that alone', () => {
    const { battle, me } = wearing([], '5.2.1', undefined, { pouch: { 'potion-of-climbing': 1 } });
    const [key] = keysOf(battle, me, /potion-of-climbing/);
    doByHand(battle, me, { key, targets: ['me'] }, rolls());
    const modeTo = (to: 'climb' | 'swim') => checkOddsOf(battle, me, { ability: 'str', skill: 'athletics', to }).mode;
    expect([modeTo('climb'), modeTo('swim')]).toEqual(['advantage', 'plain']);
  });
});

describe.each(EDITIONS)('a wand of fear, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';
  const crowd: readonly Placed[] = [
    ['foe', stout(), 8, 5],
    ['foe-far', stout(), 16, 5],
  ];

  it('commands but two things, and frightens all in a cone twice as long as the spell', () => {
    const { battle, me, one } = wearing(['wand-of-fear'], edition, crowd);
    expect(keysOf(battle, me, /command/).map((key) => key.split('/').at(-1))).toEqual(['flee', 'grovel']);
    const [key] = keysOf(battle, me, isOlder ? /:cone/ : /spell\/fear/);
    doByHand(battle, me, { key, at: at(8, 5) }, rolls(LOW, LOW));
    expect([has(one('foe'), 'frightened'), has(one('foe-far'), 'frightened')]).toEqual([true, true]);
    expect(me.used['wand-of-fear']).toBe(isOlder ? 2 : 3);
    expect(me.holding).toBe(isOlder ? undefined : 'fear');
    const [on] = one('foe').effects;
    expect(on.flees).toBe(isOlder ? 'turned' : true);
  });
});

describe('a wand of binding', () => {
  const caster = () => casterOf({ 'hold-person': 2 }, { hp: 200, tags: ['human'] });
  const order = { key: 'action/spell/hold-person/2', targets: ['me'] };

  function held(edition: RulesEdition, answers: readonly string[], used = 0) {
    const make = (): Battle => {
      const all = wearing(['wand-of-binding'], edition, [['foe', caster(), 8, 5]]);
      all.me.grip = ['wand-of-binding'];
      all.me.used['wand-of-binding'] = used;
      all.battle.turn = 'foe';
      return all.battle;
    };
    const run = (battle: Battle, draw: Parameters<typeof doByHand>[3]) =>
      doByHand(battle, fighterIn(battle, 'foe'), order, draw) ?? [];
    return askedThrough(make, run, rolls(LOW, HIGH), answers);
  }

  it('eases a save against being paralyzed for a charge and a reaction, by the older book alone', () => {
    const eased = held('5.1', ['wand-of-binding:escape']);
    const me = fighterIn(eased.battle, 'me');
    expect([has(me, 'paralyzed'), me.used['wand-of-binding'], me.reacted]).toEqual([false, 1, true]);
    expect(eased.asked[0].options.map(({ id, reaction, left }) => [id, reaction, left])).toContainEqual([
      'wand-of-binding:escape',
      true,
      7,
    ]);
    const let_ = held('5.1', []);
    expect(has(fighterIn(let_.battle, 'me'), 'paralyzed')).toBe(true);
    expect(held('5.1', [], 7).asked).toEqual([]);
    expect(held('5.2.1', []).asked.some(({ options }) => options.some(({ id }) => id.includes('escape')))).toBe(false);
  });

  it('eases a check to escape a grapple with no reaction', () => {
    const { battle, me } = wearing(['wand-of-binding'], '5.1', [['foe', stout(), 6, 5]]);
    me.grip = ['wand-of-binding'];
    me.reacted = true;
    me.effects.push({ name: 'Grapple', from: 'foe', condition: 'grappled', escape: 12 });
    const beats = doByHand(battle, me, { key: 'action/plain/escape' }, rolls(LOW, HIGH)) ?? [];
    expect([has(me, 'grappled'), me.used['wand-of-binding']]).toEqual([false, 1]);
    const [save] = beats.filter((beat): beat is Extract<Beat, { is: 'save' }> => beat.is === 'save');
    expect(save.roll.mode).toBe('advantage');
  });
});

describe.each(EDITIONS)('iron bands, by the %s rules', (edition) => {
  function bound() {
    const all = wearing(['iron-bands'], edition, [
      ['foe', stout(), 8, 5],
      ['foe-near', stout(), 9, 5],
    ]);
    const [key] = keysOf(all.battle, all.me, /iron-bands/);
    doByHand(all.battle, all.me, { key, targets: ['foe'] }, rolls([15, 20]));
    return all;
  }

  it('hold whom they hit till that is broken, which nobody tries twice within the day', () => {
    const { battle, me, one } = bound();
    const [foe, near] = [one('foe'), one('foe-near')];
    expect(has(foe, 'restrained')).toBe(true);
    battle.turn = 'foe';
    expect(doByHand(battle, foe, { key: 'action/plain/escape' }, rolls([10, 20]))).not.toBeNull();
    expect([has(foe, 'restrained'), holdToBreak(foe), holdToBreak(foe, near)?.name]).toEqual([
      true,
      undefined,
      'iron-bands',
    ]);
    battle.turn = 'foe-near';
    doByHand(battle, near, { key: 'action/plain/free', targets: ['foe'] }, rolls(HIGH));
    expect([has(foe, 'restrained'), battle.gearCame]).toEqual([false, [{ who: 'me', id: 'iron-bands', as: 'gone' }]]);
    expect(keysOf(battle, me, /iron-bands/)).toEqual([]);
  });

  it('are let go with a bonus action', () => {
    const { battle, me, one } = bound();
    const [key] = keysOf(battle, me, /release/);
    expect(key).toBe('bonus/deed/iron-bands:release');
    doByHand(battle, me, { key }, rolls());
    expect([has(one('foe'), 'restrained'), me.spent.bonus, battle.gearCame]).toEqual([false, true, undefined]);
  });
});

describe.each(EDITIONS)('a rope of entanglement, by the %s rules', (edition) => {
  const ROPE = 'rope-of-entanglement';

  function tied() {
    const all = wearing([ROPE], edition, [
      ['foe', stout(), 8, 5],
      ['foe-near', stout(), 8, 6],
    ]);
    const [key] = keysOf(all.battle, all.me, /action.*rope-of-entanglement$/);
    doByHand(all.battle, all.me, { key, targets: ['foe'] }, rolls(LOW));
    return { ...all, key };
  }

  it('holds one at a time, and is let go with a bonus action', () => {
    const { battle, me, one, key } = tied();
    expect(has(one('foe'), 'restrained')).toBe(true);
    me.spent.action = false;
    doByHand(battle, me, { key, targets: ['foe-near'] }, rolls(LOW));
    expect(has(one('foe-near'), 'restrained')).toBe(false);
    const [release] = keysOf(battle, me, /release/);
    doByHand(battle, me, { key: release }, rolls());
    expect(has(one('foe'), 'restrained')).toBe(false);
  });

  it('is struck as a thing is, comes back a little at a time, and is gone once broken', () => {
    const { battle, me, one } = tied();
    const near = one('foe-near');
    battle.turn = 'foe-near';
    const [rope] = thingsAbout(battle).filter(({ id }) => id.includes(ROPE));
    expect([rope.ac, rope.hp]).toEqual([20, 20]);
    doByHand(battle, near, { key: 'action/blow/Club', targets: [rope.id] }, rolls([19, 20], [6, 6]));
    expect(me.used[`${ROPE}:hp`]).toBe(8);
    refill(battle, { from: 0, to: 700 }, rolls());
    expect(me.used[`${ROPE}:hp`]).toBe(6);
    me.used[`${ROPE}:hp`] = 19;
    near.spent.action = false;
    doByHand(battle, near, { key: 'action/blow/Club', targets: [rope.id] }, rolls([19, 20], [6, 6]));
    expect([has(one('foe'), 'restrained'), battle.gearCame]).toEqual([false, [{ who: 'me', id: ROPE, as: 'gone' }]]);
  });
});

describe.each(EDITIONS)('pipes of haunting, by the %s rules', (edition) => {
  it('do nothing for a day to one who has saved against them, whoever plays them', () => {
    const { battle, me, one } = wearing(['pipes-of-haunting'], edition, [['foe', stout(), 8, 5]], { role: 'bard' });
    me.creature = { ...withGear({ ...me.creature, tools: { flute: 4 } }, ['pipes-of-haunting'], edition) };
    const [key] = keysOf(battle, me, /pipes/);
    doByHand(battle, me, { key }, rolls(HIGH));
    expect(one('foe').inured).toEqual([{ name: 'pipes-of-haunting', by: '*' }]);
    me.spent.action = false;
    expect(savesIn(doByHand(battle, me, { key }, rolls(LOW)))).toEqual([]);
  });
});

describe('what takes one through the air', () => {
  it('leaves smoke where a cape takes its wearer out of, and by the older book where it takes them', () => {
    const smokes = (edition: RulesEdition) => {
      const { battle, me } = wearing(['cape-of-the-mountebank'], edition, [['foe', stout(), 16, 16]]);
      const [key] = keysOf(battle, me, /dimension-door.*cape/);
      doByHand(battle, me, { key, at: at(12, 12) }, rolls());
      const lying = () => battle.standing.map(({ cells }) => cells);
      const now = lying();
      endTurn(battle, me, rolls());
      beginTurn(battle, me, rolls());
      const later = lying().length;
      endTurn(battle, me, rolls());
      return { now, later, over: lying().length };
    };
    expect(smokes('5.1')).toEqual({ now: [[at(5, 5)], [at(12, 12)]], later: 2, over: 0 });
    expect(smokes('5.2.1')).toEqual({ now: [[at(5, 5)]], later: 1, over: 0 });
  });

  it('bears one on a broom the slower for one who is heavy, till they are down again', () => {
    const ridden = (tags: string[]) => {
      const { battle, me } = wearing(['broom-of-flying'], '5.2.1', [['foe', stout(), 16, 16]]);
      me.creature = { ...me.creature, tags };
      const [key] = keysOf(battle, me, /broom/);
      doByHand(battle, me, { key }, rolls());
      return { battle, me, fly: speedOf(battle, me, 'fly') };
    };
    expect([ridden(['elf']).fly, ridden(['dragonborn']).fly]).toEqual([50, 30]);
    const { battle, me } = ridden(['elf']);
    const flyingAt = (up: number | undefined): number => {
      me.up = up;
      settleStanding(battle, rolls());
      return speedOf(battle, me, 'fly');
    };
    expect([flyingAt(undefined), flyingAt(10), flyingAt(undefined)]).toEqual([50, 50, 0]);
  });
});
