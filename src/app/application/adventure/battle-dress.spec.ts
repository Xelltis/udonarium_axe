import { dressFighter } from '@axe/application/adventure/battle-dress';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { ObjectStore } from '@axe/core/sync/object-store';
import { markRulesField, rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { buffKindMarkOf } from '@axe/domain/character/buff-kind';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { type EffectOn, type Fighter, fighterFrom } from '@axe/domain/rules5e/battle';
import { dummy, rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

describe('battle-dress', () => {
  const store = ObjectStore.instance;
  const words = new RulesWords(createSyncTranslate('ja'), rulesNames(), rulesShelf('5.2.1').spellOf);
  let piece: GameCharacter;
  let fighter: Fighter;

  beforeEach(() => {
    piece = GameCharacter.create('戦士', 1, '');
    const hp = DataElement.create('HP', 20, { type: 'numberResource', currentValue: '20' });
    markRulesField(hp, 'hp');
    piece.detailDataElement!.appendChild(hp);
    fighter = fighterFrom('a', 'party', dummy(), 0, 1);
  });

  afterEach(() => {
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const dress = (...effects: EffectOn[]) => {
    fighter.effects = effects;
    dressFighter(piece, fighter, (id) => id === 'friend', words);
  };
  const badges = () => piece.buffs.list().map((row) => [row.name, `${row.currentValue}`, buffKindMarkOf(row)]);

  it('writes hit points, the most there are with them, and who lies on the ground', () => {
    fighter.hp = 0;
    fighter.maxHp = 25;
    dress({ name: 'fallen', from: 'a', condition: 'unconscious' }, { name: 'prone', from: 'a', condition: 'prone' });
    const hp = rulesFieldOf(piece, 'hp')!;
    expect([Number(hp.value), Number(hp.currentValue)]).toEqual([25, 0]);
    expect([piece.downed, piece.prone]).toEqual(['1', '1']);
    expect(badges()).toEqual([['気絶', '', 'debuff']]);

    fighter.hp = 3;
    dress();
    expect([piece.downed, piece.prone, badges()]).toEqual(['', '', []]);
  });

  it('never has a foe that died down, as it is gone, and has one down that may get up again', () => {
    fighter = { ...fighter, side: 'foes', hp: 0, dead: true };
    dress();
    expect(piece.downed).toBe('');
    fighter = { ...fighter, dead: undefined };
    dress({ name: 'fallen', from: 'a', condition: 'unconscious' });
    expect(piece.downed).toBe('1');
  });

  it('gives a badge to each condition and each spell, a boon of a friend’s apart from a foe’s bane', () => {
    dress(
      { name: 'hold-person', from: 'foe', condition: 'paralyzed', held: true },
      { name: 'bless', from: 'friend', boon: { rolls: '+1d4' } },
      { name: 'Longsword', from: 'foe', boon: { attacksBadly: true } },
      { name: 'loses turn', from: 'foe', boon: {} }
    );
    expect(badges()).toEqual([
      [words.condition('paralyzed'), '', 'debuff'],
      [words.spell('bless'), '命中とセーヴ+1d4', 'buff'],
      ['長剣', '攻撃が不利', 'debuff'],
    ]);
  });

  it('shows that one of the party goes unseen and what it came to, and tells nothing of a foe that does', () => {
    fighter.hidden = 0;
    dress();
    expect(badges()).toEqual([['隠れている', '隠密 0', 'buff']]);
    fighter = { ...fighter, side: 'foes' };
    dress();
    expect(badges()).toEqual([]);
  });

  it('sheds the light it holds, under a badge, until that is out of its hand', () => {
    piece.rotate = 90;
    fighter.lamp = { id: 'bullseye-lantern', left: 5, way: { x: 1, y: 0 } };
    dress();
    expect(badges()).toEqual([['集光ランタン', '', 'buff']]);
    expect([piece.lightEnabled, piece.lightBrightRadius, piece.lightDirection]).toEqual([true, 12, 270]);
    fighter.lamp = undefined;
    dress();
    expect([piece.lightEnabled, badges()]).toEqual([false, []]);
  });

  it('leaves alone a light somebody gave the piece by hand', () => {
    piece.lightEnabled = true;
    dress();
    dress();
    expect(piece.lightEnabled).toBe(true);
  });

  it('shows a spell its caster keeps up, until it ends', () => {
    fighter.holding = 'bless';
    dress();
    expect(badges()).toEqual([[`集中：${words.spell('bless')}`, '', 'buff']]);
    fighter.holding = undefined;
    dress();
    expect(badges()).toEqual([]);
  });

  it('shows what one of the party keeps on itself for later and for when, and nothing of what a foe does', () => {
    const keeps = {
      known: { spell: 'fire-shield', level: 4 },
      by: 'a',
      dc: 15,
      bonus: 7,
      plus: 4,
      when: 'near' as const,
    };
    dress({ name: 'contingency', from: 'a', keeps });
    expect(badges()).toEqual([['不測の備え：炎の盾（敵が5フィート以内に来たとき）', '', 'buff']]);
    fighter = { ...fighter, side: 'foes' };
    dress({ name: 'contingency', from: 'a', keeps });
    expect(badges()).toEqual([]);
  });

  it('shows what of what it has has corroded and by how much, told anew with each more', () => {
    const [blow] = dummy().actions!;
    fighter.creature = dummy({ wears: 'plate', tags: ['shield'], actions: [{ ...blow, name: 'Longsword' }] });
    fighter.corroded = { armour: { of: 'plate', less: 2 }, weapons: { Longsword: 1 } };
    dress();
    expect(badges()).toEqual([['腐食（鎧−2、長剣−1）', '', 'debuff']]);
    fighter.corroded = { ...fighter.corroded, shield: 2 };
    dress();
    expect(badges()).toEqual([['腐食（鎧−2、盾は壊れた、長剣−1）', '', 'debuff']]);
    fighter.corroded = undefined;
    dress();
    expect(badges()).toEqual([]);
  });

  it('shows one that is out of the world, but for one that is in another body', () => {
    fighter.gone = true;
    dress({ name: 'gone', from: 'foe' });
    expect(badges()).toEqual([['この場にいない', '', 'debuff']]);
    dress({ name: 'gone', from: 'a', riding: true });
    expect(badges()).toEqual([['ほかの体の中', '', 'buff']]);
  });

  it('shows one whose soul is in a container, and one whose soul is in the body of another', () => {
    fighter.gone = true;
    dress({ name: 'gone', from: 'foe', jarred: true });
    expect(badges()).toEqual([['魂が容器の中', '', 'debuff']]);
    fighter.gone = undefined;
    fighter.outside = { left: 'x', host: 'foe' };
    dress();
    expect(badges()).toEqual([['ほかの体の中', '', 'buff']]);
  });

  it('shows how high one is off the ground, a bane to one that would fall and not to one that flies, till they land', () => {
    fighter.up = 30;
    dress();
    expect(badges()).toEqual([['宙づり 30フィート', '', 'debuff']]);
    fighter.up = undefined;
    dress();
    expect(badges()).toEqual([]);
    fighter = { ...fighter, up: 15, creature: dummy({ speed: { walk: 30, fly: 30 } }) };
    dress();
    expect(badges()).toEqual([['宙 15フィート', '', 'buff']]);
  });

  it('takes off only what it put on, and lets a badge of the same name stand for its own', () => {
    piece.addBuffDataElement();
    const poisoned = words.condition('poisoned');
    piece.buffs.addRound(poisoned, '手で付けた', 3);
    piece.buffs.addRound('高揚', '', 3);
    dress({ name: 'Bite', from: 'foe', condition: 'poisoned' }, { name: 'Web', from: 'foe', condition: 'restrained' });
    expect(badges().map(([name]) => name)).toEqual([poisoned, '高揚', words.condition('restrained')]);
    dress();
    expect(badges().map(([name]) => name)).toEqual([poisoned, '高揚']);
  });

  it('writes nothing where nothing has changed', () => {
    const poison: EffectOn = { name: 'Bite', from: 'foe', condition: 'poisoned' };
    dress(poison);
    const update = vi.spyOn(DataElement.prototype, 'update');
    const move = vi.spyOn(piece, 'update');
    dress(poison);
    expect([update.mock.calls.length, move.mock.calls.length]).toEqual([0, 0]);
    update.mockRestore();
  });
});
