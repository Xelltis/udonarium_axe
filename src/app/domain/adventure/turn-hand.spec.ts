import type { RunCast } from '@axe/domain/adventure/run-board';
import { actsByItself, answererOf, keptOver, keptToOrders, playedBy } from '@axe/domain/adventure/turn-hand';
import type { GameCharacter } from '@axe/domain/character/game-character';
import type { EffectOn } from '@axe/domain/rules5e/battle';
import { fighterFrom } from '@axe/domain/rules5e/battle';
import { dummy } from '@axe/testing/rules5e-fights';

describe('actsByItself', () => {
  it('has foes see to themselves unless told not to, and the party only where told to', () => {
    const band = { id: '0', room: 0, mood: 'guard' as const, boss: false, pieces: [], roused: true };
    const of = (autoPlay: string, isFoe: boolean) =>
      actsByItself({ piece: { autoPlay } as GameCharacter, band: isFoe ? band : null });
    expect(['', '0', '1'].map((set) => [of(set, true), of(set, false)])).toEqual([
      [true, false],
      [false, false],
      [true, true],
    ]);
  });
});

describe('those in the power of another', () => {
  const band = { id: '0', room: 0, mood: 'guard' as const, boss: false, pieces: [], roused: true };
  const castOf = (
    mark: string,
    isFoe: boolean,
    autoPlay: string,
    effects: EffectOn[] = [],
    home?: 'party' | 'foes'
  ) => {
    const fighter = fighterFrom(mark, isFoe ? 'foes' : 'party', dummy(), 0, 1);
    Object.assign(fighter, { effects, ...(home ? { home } : {}) });
    return { mark, piece: { autoPlay }, band: isFoe ? band : null, fighter } as unknown as RunCast;
  };
  const gripped: EffectOn = { name: 'dominate-monster', from: 'mage', boon: { gripped: true } };
  const worded: EffectOn = { name: 'suggestion', from: 'mage', boon: { worded: true } };
  const [mage, idle] = [castOf('mage', false, ''), castOf('mage', false, '1')];

  it('are played by whoever has total control of them, and by nobody where that one plays itself', () => {
    const ogre = castOf('ogre', true, '', [gripped], 'foes');
    expect(playedBy([mage, ogre], ogre)).toBe(mage);
    expect(playedBy([idle, ogre], ogre)).toBeUndefined();
    expect(playedBy([ogre], ogre)).toBeUndefined();
  });

  it('are played by a hand where they do what they were told in words, though they would play themselves', () => {
    const ogre = castOf('ogre', true, '', [worded]);
    expect(playedBy([mage, ogre], ogre)).toBe(ogre);
    expect(playedBy([mage], castOf('ogre', true, ''))).toBeUndefined();
  });

  it('are played by nobody where they fight for a side that is not their own', () => {
    const lost = castOf('hero', false, '', [], 'foes');
    expect(playedBy([mage, lost], lost)).toBeUndefined();
    const own = castOf('hero', false, '');
    expect(playedBy([mage, own], own)).toBe(own);
  });

  it('have whoever rules over them answer for them, and others answer for themselves', () => {
    const inTurn: EffectOn = { name: 'dominate-monster', from: 'mage', condition: 'charmed', commanded: 'inTurn' };
    const orders: EffectOn = { ...inTurn, commanded: 'anyTime' };
    const [held, seized, told] = [[inTurn], [gripped], [orders]].map((on) => castOf('ogre', true, '', on));
    expect([held, seized, told].map((one) => answererOf([mage, one], one).mark)).toEqual(['mage', 'mage', 'ogre']);
    expect(answererOf([held], held)).toBe(held);
  });

  it('are played by nobody where they go by commands, but for the turn their maker decides all of', () => {
    const heeds: EffectOn = {
      name: 'animate-dead',
      from: 'mage',
      binds: true,
      heeds: { within: 60, unbidden: 'defends' },
    };
    const minded: EffectOn = { ...heeds, order: { does: 'heed' } };
    const [zombie, led] = [castOf('zombie', false, '', [heeds]), castOf('zombie', false, '', [minded])];
    expect([playedBy([mage, zombie], zombie), playedBy([mage, led], led)]).toEqual([undefined, led]);
    const kept = JSON.stringify({ one: { effects: [heeds] }, other: { effects: [minded] }, third: {} });
    expect(['one', 'other', 'third'].map((mark) => keptToOrders(kept, mark))).toEqual([true, false, false]);
    expect(keptToOrders('{}', 'one')).toBe(false);
  });

  it('are told by what is kept of them', () => {
    const kept = JSON.stringify({ ogre: { effects: [gripped] }, elf: { effects: [worded] }, orc: { effects: [] } });
    expect(['ogre', 'elf', 'orc', 'nobody'].map((mark) => keptOver(kept, mark))).toEqual([
      'mage',
      'elf',
      undefined,
      undefined,
    ]);
    expect(keptOver('{}', 'ogre')).toBeUndefined();
  });
});
