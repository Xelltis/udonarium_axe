import { pictureEffectsSaid } from '@axe/application/character/picture-effect-label';

const t = (key: string) => key.split('.').slice(-2).join(':');

describe('pictureEffectsSaid()', () => {
  it('names the state the effects are, as the menus name it', () => {
    expect(pictureEffectsSaid('blink:flash/green', t)).toBe('preset:poison');
  });

  it('names each effect by its kind otherwise, its colour after it by name or as written', () => {
    expect(pictureEffectsSaid('color:tint/green motion:tremble glow:#12ab34', t)).toBe(
      'kind:tint(colour:green)・kind:glow(#12ab34)・kind:tremble'
    );
  });

  it('says nothing of a code naming no effect', () => {
    expect(pictureEffectsSaid('aura:spin', t)).toBe('');
    expect(pictureEffectsSaid('', t)).toBe('');
  });
});
