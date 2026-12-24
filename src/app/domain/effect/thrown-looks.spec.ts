import { THROWN_STYLES } from '@axe/domain/effect/effect-kind';
import { castRoleOf } from '@axe/domain/effect/effect-model-acts';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { effectShakeOf } from '@axe/domain/effect/effect-shake';
import {
  mayBeThrownOtherwise,
  sticksWhereItStrikes,
  THROWN_LOOKS,
  thrownLookOf,
} from '@axe/domain/effect/thrown-looks';

function shot(style: string, more: Partial<EffectPreset> = {}): EffectPreset {
  const preset = new EffectPreset();
  Object.assign(preset, { kind: 'projectile', projectileStyle: style, impactKind: 'impact', grade: 2, ...more });
  return preset;
}

describe('how a weapon thrown behaves', () => {
  it('is as the weapon does where nothing is chosen, and nothing for a shot not thrown by hand', () => {
    for (const style of THROWN_STYLES) expect(thrownLookOf(shot(style))).toBe(THROWN_LOOKS[style]);
    expect(thrownLookOf(shot('arrow'))).toBeNull();
    expect(thrownLookOf(shot('axe', { kind: 'burst' }))).toBeNull();
  });

  it('is as was chosen, but for what does one thing alone', () => {
    expect(thrownLookOf(shot('axe', { thrownFlight: 'flat', thrownEnd: 'recalled' }))).toMatchObject({
      flight: 'flat',
      ends: 'recalled',
      weight: THROWN_LOOKS.axe.weight,
    });
    expect(thrownLookOf(shot('axe', { thrownFlight: 'sideways', thrownEnd: 'vanishes' }))).toBe(THROWN_LOOKS.axe);
    expect(mayBeThrownOtherwise('net')).toBe(false);
    expect(thrownLookOf(shot('net', { thrownEnd: 'returns' }))).toBe(THROWN_LOOKS.net);
  });

  it('strikes a large target on its near side where it is left standing in it', () => {
    expect(sticksWhereItStrikes(shot('arrow'))).toBe(true);
    expect(sticksWhereItStrikes(shot('axe'))).toBe(true);
    expect(sticksWhereItStrikes(shot('spear'))).toBe(true);
    expect(sticksWhereItStrikes(shot('boomerang'))).toBe(false);
    expect(sticksWhereItStrikes(shot('bullet'))).toBe(false);
  });

  it('is thrown with a blow rather than a spell', () => {
    expect(castRoleOf(shot('axe'))).toBe('attack');
    expect(castRoleOf(shot('bolt'))).toBe('cast');
    expect(castRoleOf(shot('bolt', { kind: 'slash' }))).toBe('attack');
  });

  it('shakes the screen by how heavy it is', () => {
    const preset = (style: string, grade: number) => effectShakeOf(shot(style, { grade }));
    expect(preset('hammer', 2)).toBe(preset('bullet', 2));
    expect(preset('knife', 1)).toBe(preset('arrow', 1));
    expect(preset('knife', 3)).toBe(preset('arrow', 3));
  });
});
