import { writePictureEffects } from '@axe/domain/character/picture-effect';
import { pictureLooksFromStates, type StatusAilmentLook } from '@axe/domain/character/status-ailment-looks';

describe('pictureLooksFromStates()', () => {
  const POISON: StatusAilmentLook = { name: '毒', look: 'color:tint/green blink:flash/green' };
  const SLEEP: StatusAilmentLook = { name: '睡眠', look: 'color:dark motion:sway' };
  const told = (own: string, worn: readonly StatusAilmentLook[]) =>
    pictureLooksFromStates(own, worn).map(({ effect, from }) => [writePictureEffects([effect]), from]);

  it('names the state each family shows the look of, the first the list holds that has one', () => {
    expect(told('', [POISON, SLEEP])).toEqual([
      ['color:tint/green', '毒'],
      ['motion:sway', '睡眠'],
      ['blink:flash/green', '毒'],
    ]);
  });

  it('names none for a family laid by hand, the same effect laid by hand included', () => {
    expect(told(' color:tint/green ', [POISON, SLEEP])).toEqual([
      ['motion:sway', '睡眠'],
      ['blink:flash/green', '毒'],
    ]);
    expect(told('color:mono motion:tremble blink:flash/red', [POISON, SLEEP])).toEqual([]);
  });
});
