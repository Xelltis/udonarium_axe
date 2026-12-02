import { buffKindMarkOf, buffKindOf } from '@axe/domain/character/buff-kind';
import { GameCharacter } from '@axe/domain/character/game-character';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { plantStatusAilment } from '@axe/domain/character/status-ailment-plant';
import { applyBuffEdit } from '@axe/domain/data/resource-edit-helpers';

describe('putting a state on a piece marks the buff the kind the state is registered as, a debuff unless said', () => {
  const poison = { ...newStatusAilment('毒'), effect: '毎R2点' };
  let character: GameCharacter;

  const edit = (command: string) => applyBuffEdit({ command, object: character, targeted: false }, character);

  beforeEach(() => {
    character = GameCharacter.create('テスト戦士', 1, '');
    StatusAilmentCatalog.instance.ailments = [poison];
  });

  afterEach(() => {
    StatusAilmentCatalog.instance.ailments = [];
    character.destroy();
  });

  it('writes the mark when the state is ticked on', () => {
    plantStatusAilment(character, poison);

    expect(buffKindMarkOf(character.buffs.find('毒')!)).toBe('debuff');
  });

  it('writes the mark when a buff command names the state', () => {
    edit('&毒');

    expect(buffKindMarkOf(character.buffs.find('毒')!)).toBe('debuff');
  });

  it('keeps the buff a debuff once the state is taken out of the room’s list', () => {
    plantStatusAilment(character, poison);

    StatusAilmentCatalog.instance.ailments = [];

    expect(buffKindOf(character.buffs.find('毒')!, StatusAilmentCatalog.instance.ailments)).toBe('debuff');
  });

  it('marks it a buff where the command putting the state on says so', () => {
    edit('&毒/薬になる毒/3/バフ');

    expect(buffKindMarkOf(character.buffs.find('毒')!)).toBe('buff');
  });

  describe('a state registered as a buff', () => {
    const blessing = { ...newStatusAilment('加護'), effect: '防御+1', kind: 'buff' as const };

    beforeEach(() => {
      StatusAilmentCatalog.instance.ailments = [poison, blessing];
    });

    it('is marked a buff when it is ticked on, and when a buff command names it', () => {
      plantStatusAilment(character, blessing);
      expect(buffKindMarkOf(character.buffs.find('加護')!)).toBe('buff');

      character.buffs.delete('加護');
      edit('&加護');
      expect(buffKindMarkOf(character.buffs.find('加護')!)).toBe('buff');
    });

    it('stays a buff once the room registers the state as a debuff again, or takes it off the list', () => {
      plantStatusAilment(character, blessing);

      StatusAilmentCatalog.instance.ailments = [poison, newStatusAilment('加護')];
      expect(buffKindOf(character.buffs.find('加護')!, StatusAilmentCatalog.instance.ailments)).toBe('buff');
      StatusAilmentCatalog.instance.ailments = [];
      expect(buffKindOf(character.buffs.find('加護')!, StatusAilmentCatalog.instance.ailments)).toBe('buff');
    });

    it('is marked a debuff where the command putting it on says so', () => {
      edit('&加護/呪われた加護/3/デバフ');

      expect(buffKindMarkOf(character.buffs.find('加護')!)).toBe('debuff');
    });
  });

  it('keeps the mark as the state is piled on and started over', () => {
    edit('&毒');

    edit('&++毒//2');
    expect(buffKindMarkOf(character.buffs.find('毒')!)).toBe('debuff');

    edit('&毒/弱い毒/1');
    expect(buffKindMarkOf(character.buffs.find('毒')!)).toBe('debuff');
  });
});
