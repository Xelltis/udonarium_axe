import { askingWith } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isMagical } from '@axe/domain/rules5e/blows';
import { canSee, findsOut } from '@axe/domain/rules5e/conditions';
import { coverFrom } from '@axe/domain/rules5e/cover';
import { disarm } from '@axe/domain/rules5e/dropped-weapons';
import { inflict } from '@axe/domain/rules5e/harm';
import { asImbued } from '@axe/domain/rules5e/imbued';
import { glowsOf } from '@axe/domain/rules5e/light-sources';
import type { AttackAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { doPlain, usesOf } from '@axe/domain/rules5e/uses';
import { askedBy, facing, handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { dealtTo, dummy, rolls } from '@axe/testing/rules5e-fights';

const NEWER: RulesEdition = '5.2.1';
const OLDER: RulesEdition = '5.1';
const SACRED = 'Sacred Weapon';
const HIT = [15, 20] as const;

const paladin = (level: number, edition: RulesEdition = NEWER, foe = dummy({ hp: 200 })) =>
  facing(heroOf('paladin', level, edition), edition, foe);
const isOn = (who: Fighter, name: string) => who.effects.some((one) => one.name === name);
const isReady = (battle: Battle, who: Fighter, name: string) => offered(battle, who, name).some((use) => use.isReady);
const attackOf = (beats: readonly Beat[]) => beats.find((one): one is Beat & { is: 'attack' } => one.is === 'attack');
const cha = (who: Fighter) => Math.floor((who.creature.scores[5] - 10) / 2);

describe('Sacred Weapon', () => {
  it('fills one melee weapon as the Attack action is taken, and has what is left of the turn be that action', () => {
    const ask = paladin(5);
    ask.me.grip = ['Longsword', 'Javelin'];
    const asked = askedBy(ask.battle, () => handDoes(ask.battle, ask.me, SACRED));
    const { battle, me } = paladin(5);
    expect([asked.about.is, asked.options.map(({ id }) => id)]).toEqual(['wields', ['Longsword', 'Javelin']]);
    handDoes(battle, me, SACRED);
    expect(me.used).toEqual({ 'Channel Divinity': 1 });
    const plus = cha(me);
    const sword = handDoes(battle, me, 'Longsword', { targets: ['foe'] }, rolls(HIT));
    const own = heroOf('paladin', 5).actions!.find(({ name }) => name === 'Longsword') as { bonus: number };
    expect(attackOf(sword)?.roll.total).toBe(15 + own.bonus + plus);
    const thrown = handDoes(battle, me, 'Javelin', { targets: ['foe'] }, rolls(HIT));
    expect(attackOf(thrown)?.roll.total).toBe(15 + own.bonus);
  });

  it('leaves no other action to take, and is not there once the action has gone on something else', () => {
    const filled = paladin(5);
    handDoes(filled.battle, filled.me, SACRED);
    expect(doPlain(filled.battle, filled.me, 'dodge', 'action', rolls())).toEqual([]);
    expect(isReady(filled.battle, filled.me, 'Dodge')).toBe(false);
    const left = usesOf(filled.battle, filled.me, 'action');
    expect(left.filter(({ cast, action }) => cast || (action.kind === 'save' && !action.anybodys))).toEqual([]);
    expect(left.some(({ action }) => action.kind === 'multi')).toBe(true);
    const dodged = paladin(5);
    doPlain(dodged.battle, dodged.me, 'dodge', 'action', rolls());
    expect(isReady(dodged.battle, dodged.me, SACRED)).toBe(false);
    const between = paladin(5);
    handDoes(between.battle, between.me, 'Longsword', { targets: ['foe'] }, rolls(HIT));
    expect(isReady(between.battle, between.me, SACRED)).toBe(true);
    handDoes(between.battle, between.me, 'Longsword', { targets: ['foe'] }, rolls(HIT));
    expect(isReady(between.battle, between.me, SACRED)).toBe(false);
  });

  it('has each hit deal radiant damage where that harms the more, which that of the older rules does not', () => {
    const tough = dummy({ hp: 200, resists: ['slashing'] });
    const newer = paladin(3, NEWER, tough);
    handDoes(newer.battle, newer.me, SACRED);
    const struck = handDoes(newer.battle, newer.me, 'Longsword', { targets: ['foe'] }, rolls(HIT));
    expect(Object.keys(dealtTo(struck, 'foe'))).toEqual(['radiant']);
    const older = paladin(3, OLDER, tough);
    handDoes(older.battle, older.me, SACRED);
    expect(older.me.spent.action).toBe(true);
    beginTurn(older.battle, older.me, rolls());
    const hit = handDoes(older.battle, older.me, 'Longsword', { targets: ['foe'] }, rolls(HIT));
    expect(Object.keys(dealtTo(hit, 'foe'))).toEqual(['slashing']);
  });

  it('is magical by the older rules, against what no plain weapon harms', () => {
    const { battle, me } = paladin(3, OLDER);
    const sword = usesOf(battle, me, 'action').find(({ action }) => action.name === 'Longsword')
      ?.action as AttackAction;
    expect(isMagical(me, asImbued(me, sword))).toBe(false);
    handDoes(battle, me, SACRED);
    expect(isMagical(me, asImbued(me, sword))).toBe(true);
    const sling = { ...sword, name: 'Sling' };
    expect(isMagical(me, asImbued(me, sling))).toBe(false);
  });

  it('lights up what is about, and ends as it is let go of, thrown, dropped, or laid down with no action', () => {
    const { battle, me } = paladin(3);
    handDoes(battle, me, SACRED);
    expect(glowsOf(battle)).toMatchObject([{ spell: SACRED, shed: { bright: 20, dim: 20 } }]);
    handDoes(battle, me, 'End Sacred Weapon');
    expect([isOn(me, SACRED), me.spent.action ?? false]).toEqual([false, false]);
    const lost = paladin(3);
    handDoes(lost.battle, lost.me, SACRED);
    disarm(lost.battle, lost.foe, lost.me, 0, 0, { at: lost.me.at, item: 'Longsword' });
    expect(isOn(lost.me, SACRED)).toBe(false);
  });

  it('goes out as its paladin falls unconscious and lets go of it, and is no plus to one its god does not hear', () => {
    for (const edition of [NEWER, OLDER] as const) {
      const { battle, me, foe } = paladin(3, edition);
      handDoes(battle, me, SACRED);
      inflict(battle, foe, me, { conditions: [{ is: 'stunned' }] }, { name: 'gaze', by: foe.id }, {}, rolls());
      expect([edition, isOn(me, SACRED)]).toEqual([edition, true]);
      inflict(battle, foe, me, { conditions: [{ is: 'unconscious' }] }, { name: 'sleep', by: foe.id }, {}, rolls());
      expect([edition, isOn(me, SACRED)]).toEqual([edition, false]);
    }
    const { battle, me } = paladin(3);
    const sword = me.creature.actions!.find((one): one is AttackAction => one.name === 'Longsword')!;
    handDoes(battle, me, SACRED);
    expect(asImbued(me, sword).bonus).toBe(sword.bonus + cha(me));
    me.stilled = true;
    expect(asImbued(me, sword)).toBe(sword);
  });

  it('ends on a javelin that is thrown, and stays on one thrust from near', () => {
    const both = (at: ReturnType<typeof paladin>) => {
      at.me.grip = ['Longsword', 'Javelin'];
      return at;
    };
    const ask = both(paladin(5));
    const { key } = askedBy(ask.battle, () => handDoes(ask.battle, ask.me, SACRED));
    const { battle, me, foe } = both(paladin(5));
    battle.asking = askingWith(() => true, [{ key, pick: 'Javelin' }]);
    handDoes(battle, me, SACRED);
    battle.asking = undefined;
    handDoes(battle, me, 'Javelin', { targets: ['foe'] }, rolls(HIT));
    expect(isOn(me, SACRED)).toBe(true);
    foe.at += 3;
    handDoes(battle, me, 'Javelin', { targets: ['foe'] }, rolls(HIT));
    expect(isOn(me, SACRED)).toBe(false);
  });
});

describe('Radiant Strikes', () => {
  it.each([NEWER, OLDER])('go with a melee weapon that is thrown too, %s', (edition) => {
    const { battle, me, foe } = paladin(11, edition);
    const near = handDoes(battle, me, 'Longsword', { targets: ['foe'] }, rolls(HIT));
    foe.at += 3;
    const far = handDoes(battle, me, 'Javelin', { targets: ['foe'] }, rolls(HIT));
    expect([near, far].map((beats) => 'radiant' in dealtTo(beats, 'foe'))).toEqual([true, true]);
  });
});

describe('Smite of Protection', () => {
  it('gives those in the aura half cover till the next turn of the paladin as it casts Divine Smite', () => {
    const smitten = (level: number) => {
      const { battle, me, foe, friend } = paladin(level);
      handDoes(battle, me, 'Longsword', { targets: ['foe'] }, rolls(HIT));
      handDoes(battle, me, 'divine-smite', { targets: ['foe'] });
      return { battle, me, foe, friend };
    };
    const { battle, me, foe, friend } = smitten(15);
    expect([me, friend].map((one) => coverFrom(battle, foe, one))).toEqual([2, 2]);
    friend.at = me.at + 4;
    expect(coverFrom(battle, foe, friend)).toBe(0);
    beginTurn(battle, me, rolls());
    expect(coverFrom(battle, foe, me)).toBe(0);
    const early = smitten(14);
    expect(coverFrom(early.battle, early.foe, early.me)).toBe(0);
  });
});

describe('Cleansing Touch', () => {
  it('ends one spell its paladin picks on itself or a friend, of any level and with no check, and only by the older rules', () => {
    const { battle, me, friend } = paladin(14, OLDER);
    const ask = paladin(14, OLDER);
    const lay = (who: Fighter, name: string, from: string, level: number) =>
      who.effects.push({ name, from, level, boon: { ac: 1 }, turns: 100 });
    for (const one of [friend, ask.friend]) {
      lay(one, 'bane', 'foe', 9);
      lay(one, 'bless', 'me', 1);
    }
    const run = (at: typeof ask) => handDoes(at.battle, at.me, 'cleansing-touch', { targets: ['friend'] });
    const asked = askedBy(ask.battle, () => run(ask));
    expect([asked.about.is, asked.options.map(({ name }) => name)]).toEqual(['rids', ['bane', 'bless']]);
    run({ ...ask, battle, me });
    expect(friend.effects.map(({ name }) => name)).toEqual(['bless']);
    expect([me.used['Cleansing Touch'], me.spent.action]).toEqual([1, true]);
    const newer = paladin(14);
    expect(offered(newer.battle, newer.me, 'cleansing-touch')).toEqual([]);
  });
});

describe('Divine Sense', () => {
  const hideAway = (who: Fighter) => (who.hidden = 30);

  it('finds out the fiends, the undead and the celestials that hide near, and no others', () => {
    const undead = paladin(3, NEWER, dummy({ hp: 200, type: 'undead' }));
    const beast = paladin(3, NEWER, dummy({ hp: 200, type: 'beast' }));
    for (const { battle, me, foe } of [undead, beast]) {
      hideAway(foe);
      expect(canSee(battle, me, foe)).toBe(false);
      handDoes(battle, me, 'Divine Sense');
      expect([me.spent.bonus, me.used['Channel Divinity']]).toEqual([true, 1]);
    }
    expect([undead, beast].map(({ battle, me, foe }) => findsOut(battle, me, foe))).toEqual([true, false]);
  });

  it('takes an action by the older rules, so many times a day, and lasts till the next turn is over', () => {
    const { battle, me, foe } = paladin(1, OLDER, dummy({ hp: 200, type: 'fiend' }));
    hideAway(foe);
    handDoes(battle, me, 'Divine Sense');
    expect([me.spent.action, findsOut(battle, me, foe)]).toEqual([true, true]);
    endTurn(battle, me, rolls());
    beginTurn(battle, me, rolls());
    expect(findsOut(battle, me, foe)).toBe(true);
    endTurn(battle, me, rolls());
    expect(findsOut(battle, me, foe)).toBe(false);
    const [use] = heroOf('paladin', 1, OLDER).actions!.filter(({ name }) => name === 'Divine Sense');
    expect(use.perDay).toBe(1 + cha(me));
  });

  it('does not make what is invisible seen', () => {
    const { battle, me, foe } = paladin(3, NEWER, dummy({ hp: 200, type: 'fiend' }));
    foe.effects.push({ name: 'invisibility', from: 'foe', condition: 'invisible' });
    handDoes(battle, me, 'Divine Sense');
    expect(canSee(battle, me, foe)).toBe(false);
  });
});
