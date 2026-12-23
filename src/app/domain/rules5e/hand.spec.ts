import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { outlookOf } from '@axe/domain/rules5e/choose';
import { canAct, feetLeft, hasCondition } from '@axe/domain/rules5e/conditions';
import {
  cellsToPutAt,
  doByHand,
  HAND_STAND,
  HAND_WALK,
  type HandOrder,
  handReach,
  type HandUse,
  handUsesOf,
  likeliestCell,
  type Prospect,
  prospectsOf,
  takenBy,
  useBehind,
} from '@axe/domain/rules5e/hand';
import type { AttackAction, Creature } from '@axe/domain/rules5e/rules-data';
import { actionNamed } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cellAt = (col: number, row: number) => row * COLS + col;
const hero = (role: AdventurerRole, level: number): Creature => adventurerOf(role, level, '5.2.1');
const BLADE = 'action/blow/Longsword';

describe('what a hand may have a fighter do', () => {
  let battle: Battle;
  let mover: Fighter;

  function setOut(creature: Creature, at: readonly [number, number], ...foes: (readonly [number, number])[]): void {
    const rest = foes.map(([col, row], index) => [`foe${index + 1}`, dummy(), col, row] as const);
    battle = battleOf([['me', creature, ...at], ...rest]);
    mover = fighterIn(battle, 'me');
  }

  const uses = (): HandUse[] => handUsesOf(battle, mover);
  const useOf = (key: string): HandUse => uses().find((one) => one.key === key)!;
  const prospects = (key: string): Prospect[] => prospectsOf(battle, mover, key, handReach(battle, mover));
  const order = (asked: HandOrder, seed = 1): Beat[] | null => doByHand(battle, mover, asked, seededDraw(seed));
  const kinds = (beats: Beat[] | null): string[] => (beats ?? []).map(({ is }) => is);

  it('tells of every blow, by how many of them an action comes to, and of what is left of it after one', () => {
    setOut(hero('fighter', 5), [5, 5], [6, 5]);
    expect(useOf(BLADE)).toMatchObject({ as: 'action', sort: 'blow', asks: 'foe', times: 2, isReady: true });
    expect(useOf('action/blow/Javelin')).toMatchObject({ times: 2 });
    expect(uses().some(({ name }) => name === 'Extra Attack')).toBe(false);

    order({ key: BLADE, targets: ['foe1'] });
    expect(mover.spent.action).toBe(true);
    expect(useOf(BLADE)).toMatchObject({ times: 1, isReady: true });
    expect(useOf('action/plain/dodge')).toMatchObject({ isReady: false });
    order({ key: 'action/blow/Javelin', targets: ['foe1'] });
    expect(useOf(BLADE)).toMatchObject({ times: 2, isReady: false });
    expect(order({ key: BLADE, targets: ['foe1'] })).toBeNull();
  });

  it('tells a blow struck from afar from any other, and what takes nothing of the turn', () => {
    setOut(hero('rogue', 2), [5, 5], [6, 5]);
    expect(useOf('action/blow/Shortbow').isFar).toBe(true);
    expect(useOf('action/blow/Shortsword').isFar).toBeUndefined();
    setOut(hero('wizard', 3), [5, 5], [6, 5]);
    expect(useOf('action/spell/fire-bolt/0').isFar).toBeUndefined();
    setOut(hero('fighter', 2), [5, 5], [6, 5]);
    expect(useOf('bonus/deed/Action Surge').isFree).toBe(true);
    expect([useOf(BLADE).isFree, useOf('bonus/deed/Second Wind').isFree]).toEqual([undefined, undefined]);
  });

  it('gives back what is behind a use for it to be told of, done already or not', () => {
    setOut(hero('wizard', 3), [5, 5], [9, 5]);
    const missile = 'action/spell/magic-missile/2';
    expect(useBehind(battle, mover, missile)?.cast).toMatchObject({ level: 2, slot: 2 });
    mover.spent.action = true;
    expect(useOf(missile).isReady).toBe(false);
    expect(useBehind(battle, mover, missile)?.cast).toMatchObject({ level: 2 });
    expect(useBehind(battle, mover, 'action/blow/Nothing')).toBeUndefined();
  });

  it('tells how often what runs out may still be done, and what only the rest of the turn brings', () => {
    setOut(hero('fighter', 2), [5, 5], [6, 5]);
    expect(useOf('bonus/deed/Second Wind')).toMatchObject({ as: 'bonus', asks: 'nothing', left: 2 });
    expect(useOf('bonus/deed/Action Surge')).toMatchObject({ left: 1, isReady: false, after: 'action' });
    expect(order({ key: 'bonus/deed/Action Surge' })).toBeNull();
    mover.hp = 3;
    expect(kinds(order({ key: 'bonus/deed/Second Wind' }))).toEqual(['use', 'heal']);
    expect(useOf('bonus/deed/Second Wind')).toMatchObject({ left: 1, isReady: false });
    order({ key: BLADE, targets: ['foe1'] });
    expect(useOf('bonus/deed/Action Surge')).toMatchObject({ left: 1, isReady: true });
    expect(useOf('bonus/deed/Action Surge').after).toBeUndefined();
    order({ key: 'bonus/deed/Action Surge' });
    expect(useOf(BLADE).isReady).toBe(true);
    expect(useOf('bonus/deed/Action Surge')).toMatchObject({ left: 0, isReady: false });
    expect(useOf('bonus/deed/Action Surge').after).toBeUndefined();
  });

  it.each([
    ['5.2.1', 'action', 'action/plain/dodge'],
    ['5.1', 'bonus', 'action/plain/dodge'],
    ['5.1', 'bonus', 'bonus/deed/Cunning Action: Dash'],
  ] as const)(
    'says a second weapon waits for a blow of the first while one may come, %s %s %s',
    (edition, as, other) => {
      const offHand = `${as}/blow/Off-Hand Dagger`;
      setOut(adventurerOf('rogue', 2, edition), [5, 5], [6, 5]);
      expect(useOf(offHand)).toMatchObject({ isReady: false, after: 'blow' });
      order({ key: 'action/blow/Shortsword', targets: ['foe1'] });
      expect(useOf(offHand)).toMatchObject({ isReady: true });
      expect(useOf(offHand).after).toBeUndefined();

      setOut(adventurerOf('rogue', 2, edition), [5, 5], [6, 5]);
      expect(order({ key: other })).not.toBeNull();
      expect(useOf(offHand)).toMatchObject({ isReady: false });
      expect(useOf(offHand).after).toBeUndefined();
    }
  );

  it('has a second weapon wait on where it is part of the action and only the bonus action is gone', () => {
    setOut(hero('rogue', 2), [5, 5], [6, 5]);
    order({ key: 'bonus/deed/Cunning Action: Dash' });
    expect(mover.spent.bonus).toBe(true);
    expect(useOf('action/blow/Off-Hand Dagger')).toMatchObject({ isReady: false, after: 'blow' });
  });

  it('waits for nothing once it can be done, though the action be given back', () => {
    const rogue = adventurerOf('rogue', 2, '5.1');
    const surge = { kind: 'surge', name: 'Action Surge', text: '', free: true } as const;
    setOut({ ...rogue, bonus: [...(rogue.bonus ?? []), surge] }, [5, 5], [6, 5]);
    order({ key: 'action/blow/Shortsword', targets: ['foe1'] });
    order({ key: 'bonus/deed/Action Surge' });
    expect(mover.spent.action).toBeUndefined();
    expect(useOf('bonus/blow/Off-Hand Dagger')).toMatchObject({ isReady: true });
    expect(useOf('bonus/blow/Off-Hand Dagger').after).toBeUndefined();
  });

  it('lists a spell once for each level of slot it can take, with the slots left', () => {
    setOut(hero('wizard', 3), [5, 5], [10, 5]);
    const missiles = uses().filter(({ name }) => name === 'magic-missile');
    expect(missiles.map(({ slot, most, left }) => ({ slot, most, left }))).toEqual([
      { slot: 1, most: 3, left: 4 },
      { slot: 2, most: 4, left: 2 },
    ]);
    expect(uses().some(({ name }) => name === 'shield' || name === 'counterspell')).toBe(false);
    order({ key: 'action/spell/magic-missile/1', targets: ['foe1'] });
    expect(useOf('action/spell/magic-missile/1')).toMatchObject({ left: 3, isReady: false });
    mover.spent = freshTurn();
    mover.used['slot:1'] = 4;
    expect(useOf('action/spell/magic-missile/1')).toMatchObject({ left: 0, isReady: false });
  });

  it('leaves out a spell there is nobody here to turn it on', () => {
    const spells = [{ spell: 'counterspell' }, { spell: 'fire-bolt' }];
    const caster = dummy({ actions: [{ kind: 'spells', name: 'Spellcasting', text: '', ability: 'int', spells }] });
    setOut(caster, [5, 5], [8, 5]);
    expect(uses().flatMap(({ sort, name }) => (sort === 'spell' ? [name] : []))).toEqual(['fire-bolt']);
  });

  it('has magic dispelled on anybody in reach a spell lies on, friend or foe, and nobody else', () => {
    const spells = [{ spell: 'dispel-magic', slot: 3 }];
    const caster = dummy({
      actions: [{ kind: 'spells', name: 'Spellcasting', text: '', ability: 'int', spells, slots: { 3: 1 } }],
    });
    setOut(caster, [5, 5], [8, 5], [9, 6]);
    const dispel = 'action/spell/dispel-magic/3';
    expect(useOf(dispel)).toMatchObject({ asks: 'anyone', most: 1 });
    expect(prospects(dispel)).toEqual([]);
    fighterIn(battle, 'foe2').effects.push({ name: 'bless', from: 'foe1', boon: { rolls: '1d4' }, level: 1 });
    mover.effects.push({ name: 'bane', from: 'foe1', boon: { rolls: '-1d4' }, level: 1 });
    expect(prospects(dispel).map(({ who }) => who)).toEqual(['me', 'foe2']);
    expect(kinds(order({ key: dispel, targets: ['foe2'] }))).toEqual(['use', 'boon']);
  });

  it('weighs a blow up from where it would be struck, the nearest cell that brings the target in reach', () => {
    setOut(hero('fighter', 1), [2, 5], [6, 5], [15, 5]);
    const blade = actionNamed(mover, 'Longsword') as AttackAction;
    expect(prospects(BLADE)).toHaveLength(1);
    const [near] = prospects(BLADE);
    expect(near).toMatchObject({ who: 'foe1', feet: 15, isDaring: false, is: 'hit' });
    expect(mover.at).toBe(cellAt(2, 5));
    mover.at = near.from;
    const { chance, harm } = outlookOf(battle, mover, blade, fighterIn(battle, 'foe1'));
    expect(near).toMatchObject({ chance, amount: harm });
    mover.at = cellAt(2, 5);

    const beats = order({ key: BLADE, targets: ['foe1'], to: near.from });
    expect(kinds(beats).slice(0, 2)).toEqual(['walk', 'attack']);
    expect(mover.at).toBe(near.from);
    expect(feetLeft(battle, mover)).toBe(15);
  });

  it('strikes from where it stands where that is near enough', () => {
    setOut(hero('rogue', 1), [2, 5], [12, 5]);
    expect(prospects('action/blow/Shortbow')).toEqual([expect.objectContaining({ from: mover.at, feet: 0 })]);
  });

  it('tells the cover a creature in between gives one struck from afar, and none to one struck at with nobody there', () => {
    setOut(hero('wizard', 3), [5, 5], [8, 5], [11, 5]);
    const at = Object.fromEntries(prospects('action/spell/fire-bolt/0').map(({ who, cover }) => [who, cover]));
    expect(at).toEqual({ foe1: undefined, foe2: 2 });
  });

  it('goes round whoever would strike at it where it can, and says so where it cannot', () => {
    setOut(hero('fighter', 1), [5, 5], [6, 5], [8, 5]);
    const reach = handReach(battle, mover);
    expect(reach.isDaring(cellAt(5, 4))).toBe(false);
    expect(reach.isDaring(cellAt(3, 5))).toBe(true);
    expect(reach.cells).not.toContain(cellAt(6, 5));
    expect(reach.cells).not.toContain(mover.at);

    const [, second] = prospects(BLADE);
    expect(second).toMatchObject({ who: 'foe2', isDaring: false });
    const beats = order({ key: HAND_WALK, to: cellAt(3, 5) });
    expect(beats).toEqual(
      expect.arrayContaining([expect.objectContaining({ is: 'use', who: 'foe1', as: 'reaction', targets: ['me'] })])
    );
    expect(mover.at).toBe(cellAt(3, 5));
  });

  it('leaves the rest undone where a blow cuts the walk short', () => {
    setOut(hero('wizard', 1), [5, 5], [5, 6], [5, 1]);
    mover.hp = 1;
    mover.reacted = true;
    const beats = doByHand(
      battle,
      mover,
      { key: 'action/blow/Dagger', targets: ['foe2'], to: cellAt(5, 2) },
      rolls([15, 20], [1, 6])
    );
    expect(kinds(beats)).toContain('down');
    expect(beats!.some((beat) => beat.is === 'attack' && beat.who === 'me')).toBe(false);
  });

  it('strikes at nobody from where a blow held it fast on the way', () => {
    setOut(hero('fighter', 1), [5, 5], [5, 6], [5, 1]);
    const holder = fighterIn(battle, 'foe1');
    const [club] = holder.creature.actions as AttackAction[];
    const holds = { ...club, hit: { conditions: [{ is: 'grappled' as const, escape: 12 }] } };
    holder.creature = { ...holder.creature, actions: [holds] };
    const asked = { key: BLADE, targets: ['foe2'], to: cellAt(5, 2) };
    const beats = doByHand(battle, mover, asked, rolls([19, 20]));
    expect(canAct(mover)).toBe(true);
    expect(mover.at).not.toBe(cellAt(5, 2));
    expect(beats!.some((beat) => beat.is === 'attack' && beat.who === 'me')).toBe(false);
    expect(useOf(BLADE).isReady).toBe(true);
  });

  it('strikes at nobody where it falls as it gets there', () => {
    setOut(hero('fighter', 1), [10, 5], [5, 5], [7, 4]);
    mover.hp = 1;
    battle.standing.push({ spell: 'spirit-guardians', from: 'foe1', level: 3, dc: 40, bonus: 0, plus: 0, turns: 9 });
    const beats = order({ key: BLADE, targets: ['foe2'], to: cellAt(8, 5) });
    expect(mover.at).toBe(cellAt(8, 5));
    expect(kinds(beats)).toContain('down');
    expect(kinds(beats)).not.toContain('attack');
  });

  it('would sooner strike from where nobody gets a blow at it for leaving, of two cells as near', () => {
    setOut(hero('fighter', 1), [5, 5], [6, 5], [5, 7]);
    const second = prospects(BLADE).find(({ who }) => who === 'foe2')!;
    expect(second).toMatchObject({ from: cellAt(5, 6), feet: 5, isDaring: false });
  });

  it('is turned on nobody who is down, out of it, or not of the kind it is for', () => {
    setOut(hero('cleric', 3), [5, 5], [6, 5], [6, 6]);
    const [first, second] = [fighterIn(battle, 'foe1'), fighterIn(battle, 'foe2')];
    const hammer = () => prospects('action/blow/Warhammer').map(({ who }) => who);
    expect(hammer()).toEqual(['foe1', 'foe2']);
    first.hp = 0;
    expect(hammer()).toEqual(['foe2']);
    first.hp = 20;
    first.gone = true;
    expect(hammer()).toEqual(['foe2']);
    first.gone = undefined;

    const hold = () => prospects('action/spell/hold-person/2').map(({ who }) => who);
    expect(hold()).toEqual(['foe1', 'foe2']);
    second.creature = { ...second.creature, type: 'beast' };
    expect(hold()).toEqual(['foe1']);
    expect(order({ key: 'action/spell/hold-person/2', targets: ['foe1', 'foe1'] })).toBeNull();
  });

  it('offers a save asked by a creature to none of those it spares', () => {
    const stench = {
      kind: 'save',
      name: 'Stench',
      text: '',
      save: 'con',
      dc: 12,
      range: 30,
      spares: ['undead'],
    } as const;
    const ghoul = dummy({ actions: [{ ...stench, spares: [...stench.spares] }] });
    battle = battleOf([
      ['foe1', ghoul, 5, 5],
      ['me', dummy(), 7, 5],
      ['dead', dummy({ type: 'undead' }), 7, 6],
    ]);
    mover = fighterIn(battle, 'foe1');
    expect(prospects('action/deed/Stench').map(({ who }) => who)).toEqual(['me']);
  });

  it('strikes with a weapon that hovers elsewhere from where that is', () => {
    setOut(hero('cleric', 3), [2, 2], [12, 12], [2, 5]);
    const weapon = 'bonus/spell/spiritual-weapon/2';
    expect(order({ key: weapon, targets: ['foe2'] })).not.toBeNull();
    battle.standing[0].at = cellAt(11, 12);
    battle.round += 1;
    mover.spent = { feet: 0, dashed: 0, walks: 0 };
    const standing = 'bonus/standing/spiritual-weapon';
    expect(useOf(standing)).toMatchObject({ asks: 'place', isReady: true });
    expect(takenBy(battle, mover, standing, cellAt(13, 13))).toEqual({
      cells: [cellAt(13, 13)],
      caught: [{ who: 'foe1', isFriend: false }],
      strikes: true,
    });
    expect(kinds(order({ key: standing, at: cellAt(13, 13) }))).toEqual(['shift', 'attack', 'hurt']);
    expect(battle.standing[0].at).toBe(cellAt(13, 13));
  });

  it('takes in everybody a spell put on a cell catches, friends with foes, and nobody out of its range', () => {
    setOut(hero('wizard', 5), [2, 10], [15, 10], [16, 10], [2, 2]);
    battle.fighters.push({ ...fighterIn(battle, 'foe1'), id: 'friend', side: 'party', at: cellAt(14, 10) });
    const fireball = 'action/spell/fireball/3';
    expect(useOf(fireball)).toMatchObject({ asks: 'place' });
    expect(prospects(fireball)).toEqual([]);
    const taken = takenBy(battle, mover, fireball, cellAt(15, 10))!;
    expect(taken.caught).toEqual([
      { who: 'foe1', isFriend: false },
      { who: 'foe2', isFriend: false },
      { who: 'friend', isFriend: true },
    ]);
    expect(taken.cells).toContain(cellAt(13, 9));

    battle.ground = openGround(COLS, COLS);
    for (let row = 5; row < 20; row++) battle.ground.cells[cellAt(8, row)] = GROUND.solid | GROUND.opaque;
    expect(takenBy(battle, mover, fireball, cellAt(15, 10))).toBeNull();
    expect(order({ key: fireball, at: cellAt(15, 10) })).toBeNull();
    expect(kinds(order({ key: fireball, at: cellAt(3, 3) }))).toContain('save');
  });

  it('has the caster walk into what keeps spells out before casting at one beyond it', () => {
    setOut(hero('wizard', 1), [5, 5], [12, 5]);
    for (let row = 0; row < COLS; row++) battle.ground.cells[cellAt(8, row)] = GROUND.noSpells;
    const missile = prospects('action/spell/magic-missile/1').find(({ who }) => who === 'foe1');
    expect(missile?.feet).toBeGreaterThan(0);
    expect(missile?.from).not.toBe(mover.at);
  });

  it('turns a cone from the caster toward a cell', () => {
    setOut(hero('wizard', 1), [5, 5], [7, 5], [5, 8]);
    const hands = 'action/spell/burning-hands/1';
    expect(takenBy(battle, mover, hands, cellAt(9, 5))!.caught.map(({ who }) => who)).toEqual(['foe1']);
    expect(takenBy(battle, mover, hands, cellAt(5, 9))!.caught.map(({ who }) => who)).toEqual(['foe2']);
    expect(takenBy(battle, mover, hands, mover.at)).toBeNull();
  });

  it('shows whom what goes out from the fighter itself takes in, and does it with nothing pointed at', () => {
    setOut(hero('cleric', 2), [5, 5], [7, 5]);
    const turn = 'action/deed/Turn Undead';
    expect(useOf(turn)).toMatchObject({ asks: 'around', left: 2 });
    expect(takenBy(battle, mover, turn, mover.at)!.caught).toEqual([]);
    const foe = fighterIn(battle, 'foe1');
    foe.creature = { ...foe.creature, type: 'undead', saves: [0, 0, 0, 0, -20, 0] };
    expect(takenBy(battle, mover, turn, mover.at)!.caught).toEqual([{ who: 'foe1', isFriend: false }]);
    order({ key: turn });
    expect(hasCondition(foe, 'frightened')).toBe(true);
  });

  it('turns what heals on the own side, walking up to one it has to touch, and no more than is missing', () => {
    setOut(hero('cleric', 1), [5, 5], [15, 15]);
    battle.fighters.push({ ...fighterIn(battle, 'foe1'), id: 'friend', side: 'party', at: cellAt(9, 5), hp: 18 });
    const cure = 'action/spell/cure-wounds/1';
    expect(useOf(cure)).toMatchObject({ asks: 'ally', most: 1 });
    const found = prospects(cure);
    expect(found.map(({ who, feet, is, amount }) => ({ who, feet, is, amount }))).toEqual([
      { who: 'me', feet: 0, is: 'heals', amount: 0 },
      { who: 'friend', feet: 15, is: 'heals', amount: 2 },
    ]);
    const word = prospects('bonus/spell/healing-word/1');
    expect(word.find(({ who }) => who === 'friend')).toMatchObject({ feet: 0 });
    expect(prospects('action/spell/spare-the-dying/0')).toEqual([]);
  });

  it('knows where something thrown may land, and where it would do the most good', () => {
    setOut(hero('wizard', 5), [5, 5], [15, 10], [16, 10], [5, 8]);
    const fireball = 'action/spell/fireball/3';
    for (let row = 0; row < 4; row++) battle.ground.cells[cellAt(8, row)] = GROUND.solid | GROUND.opaque;
    const cells = cellsToPutAt(battle, mover, fireball);
    expect(cells).toContain(cellAt(15, 10));
    expect(cells).not.toContain(cellAt(12, 0));
    const at = likeliestCell(battle, mover, fireball)!;
    expect(takenBy(battle, mover, fireball, at)!.caught.map(({ who }) => who)).toEqual(['foe1', 'foe2']);

    const hands = 'action/spell/burning-hands/1';
    expect(cellsToPutAt(battle, mover, hands)).toEqual([]);
    expect(takenBy(battle, mover, hands, likeliestCell(battle, mover, hands)!)!.caught).toHaveLength(1);

    const step = 'bonus/spell/misty-step/2';
    expect(cellsToPutAt(battle, mover, step)).toContain(cellAt(10, 5));
    expect(cellsToPutAt(battle, mover, step)).not.toContain(cellAt(5, 8));
    expect(likeliestCell(battle, mover, step)).toBeNull();
    expect([cellsToPutAt(battle, mover, 'none'), likeliestCell(battle, mover, 'none')]).toEqual([[], null]);
  });

  it('has nowhere to begin from where nobody would be caught', () => {
    setOut(hero('wizard', 1), [2, 2], [18, 18]);
    expect(likeliestCell(battle, mover, 'action/spell/burning-hands/1')).toBeNull();
  });

  it('tells a save from a blow from what never misses', () => {
    setOut(hero('cleric', 1), [5, 5], [8, 5]);
    const flame = prospects('action/spell/sacred-flame/0')[0];
    expect(flame).toMatchObject({ is: 'fails' });
    expect(flame.chance).toBeGreaterThan(0.3);
    setOut(hero('wizard', 1), [5, 5], [8, 5]);
    expect(prospects('action/spell/magic-missile/1')[0]).toMatchObject({
      is: 'sure',
      chance: 1,
      amount: 3.5,
      times: 3,
    });
    expect(prospects('action/spell/fire-bolt/0')[0]).toMatchObject({ is: 'hit', times: 1 });
    setOut(hero('wizard', 3), [5, 5], [8, 5]);
    expect(prospects('action/spell/scorching-ray/2')[0]).toMatchObject({ is: 'hit', times: 3 });
  });

  it('steps through the air only onto ground it sees and nobody stands on', () => {
    setOut(hero('wizard', 3), [5, 5], [8, 5]);
    const step = 'bonus/spell/misty-step/2';
    expect(useOf(step)).toMatchObject({ asks: 'place' });
    expect(takenBy(battle, mover, step, cellAt(8, 5))).toBeNull();
    expect(takenBy(battle, mover, step, cellAt(12, 5))).toBeNull();
    battle.ground = openGround(COLS, COLS);
    battle.ground.cells[cellAt(5, 8)] = GROUND.solid;
    expect(takenBy(battle, mover, step, cellAt(5, 8))).toBeNull();
    expect(order({ key: step, at: cellAt(10, 5) })).not.toBeNull();
    expect(mover.at).toBe(cellAt(10, 5));
  });

  it('offers what anybody may do, helping against one it has to stand beside', () => {
    setOut(hero('fighter', 1), [5, 5], [8, 5]);
    const plain = uses().filter(({ sort }) => sort === 'plain');
    expect(plain.map(({ name }) => name)).toEqual([
      ...['Unarmed Strike', 'Grapple', 'Shove (Push)', 'Shove (Prone)', 'Improvised Weapon'],
      ...['Dodge', 'Disengage', 'Dash', 'Hide', 'Search', 'Help'],
      ...['Assist', 'Assist', 'Assist', 'Assist', 'Assist'],
      ...['Influence', 'Influence', 'Influence', 'Influence', 'Let Saves Fail'],
    ]);
    expect(prospects('action/plain/help')).toEqual([expect.objectContaining({ who: 'foe1', feet: 10, is: 'helps' })]);
    order({ key: 'action/plain/dash' });
    expect(feetLeft(battle, mover)).toBe(60);
    expect(order({ key: 'action/plain/dodge' })).toBeNull();
  });

  it('offers breaking loose only to one who is held', () => {
    setOut(hero('fighter', 1), [5, 5], [6, 5]);
    expect(uses().some(({ name }) => name === 'Escape')).toBe(false);
    mover.effects.push({ name: 'Grapple', from: 'foe1', condition: 'grappled', escape: 5 });
    expect(useOf('action/plain/escape').isReady).toBe(true);
    expect(kinds(order({ key: 'action/plain/escape' }))).toContain('save');
  });

  it('gets up for half its speed, and only once it lies', () => {
    setOut(hero('fighter', 1), [5, 5], [8, 5]);
    expect(order({ key: HAND_STAND })).toBeNull();
    mover.effects.push({ name: 'Shove', from: 'foe1', condition: 'prone' });
    expect(kinds(order({ key: HAND_STAND }))).toContain('stand');
    expect(feetLeft(battle, mover)).toBe(15);
  });

  it('begins the attack of several a blow belongs to for a monster a hand plays as well', () => {
    battle = battleOf([
      ['foe1', rulesShelf('5.2.1').monster('brown-bear'), 5, 5],
      ['me', dummy({ hp: 200 }), 7, 5],
    ]);
    mover = fighterIn(battle, 'foe1');
    const blows = uses().filter(({ sort }) => sort === 'blow');
    expect(blows.length).toBeGreaterThan(1);
    order({ key: blows[0].key, targets: ['me'] });
    expect(
      uses()
        .filter(({ sort, isReady }) => sort === 'blow' && isReady)
        .map(({ key }) => key)
    ).toEqual([blows[1].key]);
  });

  it('does nothing out of turn, for one who cannot act, or for what is out of reach', () => {
    setOut(hero('fighter', 1), [2, 5], [15, 5]);
    expect(order({ key: BLADE, targets: ['foe1'] })).toBeNull();
    expect(order({ key: BLADE })).toBeNull();
    expect(order({ key: 'action/blow/Halberd', targets: ['foe1'] })).toBeNull();
    expect(order({ key: HAND_WALK, to: cellAt(19, 19) })).toBeNull();
    expect(order({ key: HAND_WALK })).toBeNull();
    expect(order({ key: HAND_WALK, to: mover.at })).toBeNull();
    battle.turn = 'foe1';
    expect(order({ key: 'action/plain/dodge' })).toBeNull();
    battle.turn = 'me';
    mover.effects.push({ name: 'Hold', from: 'foe1', condition: 'paralyzed' });
    expect(canAct(mover)).toBe(false);
    expect(uses()).toEqual([]);
    expect(order({ key: 'action/plain/dodge' })).toBeNull();
  });
});
