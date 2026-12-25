import {
  CONDITION_LOOKS,
  lookOfAttack,
  lookOfCondition,
  lookOfDeath,
  lookOfSnare,
  lookOfUse,
  scenesOf,
} from '@axe/domain/adventure/beat-look';
import { DEFAULT_EFFECT_PRESET_SEEDS } from '@axe/domain/effect/builtin-effect-presets';
import type { Beat } from '@axe/domain/rules5e/battle';
import { gearName } from '@axe/domain/rules5e/gear-names';
import { CONDITION_NAMES, DAMAGE_KINDS, type DamageKind, type EffectArea } from '@axe/domain/rules5e/rules-data';
import { calledSnare, SNARE_KINDS } from '@axe/domain/rules5e/snares';

const use = (over: Partial<Extract<Beat, { is: 'use' }>> = {}): Extract<Beat, { is: 'use' }> => ({
  is: 'use',
  who: 'a',
  name: 'Something',
  as: 'action',
  targets: ['b'],
  ...over,
});
const blow = (name: string, ...types: DamageKind[]) => ({ name, far: false, types });
const attack = (over: Partial<Extract<Beat, { is: 'attack' }>> = {}): Beat => ({
  is: 'attack',
  who: 'a',
  target: 'b',
  name: 'Club',
  roll: { faces: [10], mode: 'plain', bonus: 0, total: 10 },
  ac: 10,
  hit: true,
  crit: false,
  far: false,
  types: ['bludgeoning'],
  ...over,
});

describe('beat-look', () => {
  it('shows a spring and a blessing of a shrine in light, and a curse of one in a foul air', () => {
    const healed: Beat = { is: 'heal', who: 'a', by: 'a', name: 'holy-spring', amount: 4, hp: 9 };
    const under = (name: string): Beat => ({ is: 'boon', who: 'a', name, on: true });
    const struck: Beat = { is: 'hurt', who: 'a', name: 'omen-toll', amount: 5, parts: [], hp: 3, tempHp: 0 };
    const shown = (...came: Beat[]) => lookOfUse(use({ name: 'old-shrine', targets: ['a'] }), came, true)?.preset;
    expect([healed, under('omen-ward'), under('omen-frailty'), struck].map((beat) => shown(beat))).toEqual([
      'EffectPreset_heal_2',
      'EffectPreset_aura_2',
      'EffectPreset_miasma_2',
      'EffectPreset_miasma_2',
    ]);
  });

  it('sends a bolt where something to go off later is put, and has a burst there as it goes off', () => {
    const bead = { area: { shape: 'sphere' as const, size: 20 }, types: ['fire' as const], aim: 7, targets: [] };
    const shown = (over: Partial<Extract<Beat, { is: 'use' }>>) => lookOfUse(use({ ...bead, ...over }), [], false);
    expect(shown({ charge: 'laid' })).toEqual({ preset: 'EffectPreset_projectile_2', on: 'aim' });
    expect(shown({ charge: 'laid', aim: undefined })).toBeNull();
    expect(shown({ charge: 'bursts' })).toEqual({ preset: 'EffectPreset_burst_2', on: 'aim' });
  });

  it('shows everything by an effect the room has', () => {
    const areas: (EffectArea | undefined)[] = [
      undefined,
      { shape: 'cone', size: 15 },
      { shape: 'sphere', size: 20 },
      { shape: 'emanation', size: 10 },
    ];
    const asked = [
      ...DAMAGE_KINDS.flatMap((kind) => [
        lookOfAttack(blow('Thing', kind)),
        lookOfAttack({ ...blow('Thing', kind), far: true }),
        ...areas.map((area) => lookOfUse(use({ types: [kind], area, aim: 3 }), [], false)?.preset),
      ]),
      ...SNARE_KINDS.flatMap((kind) => lookOfSnare(calledSnare(kind))?.preset ?? []),
      ...['Greataxe', 'Claw', 'Slam', 'Bite'].map((name) => lookOfAttack(blow(name, 'slashing'))),
      ...['Dagger', 'Handaxe', 'Warhammer', 'Javelin', 'Trident', 'Net', 'Sling'].map((name) =>
        lookOfAttack({ ...blow(name, 'piercing'), far: true })
      ),
      ...['Dwarven Thrower', 'Javelin of Lightning'].map((name) =>
        lookOfAttack({ ...blow(name, 'piercing'), far: true })
      ),
      ...['acid', 'alchemists-fire', 'holy-water', 'oil', 'net'].map(
        (id) => lookOfUse(use({ name: gearName(id, 'throw') }), [], false)?.preset
      ),
      ...CONDITION_NAMES.map(lookOfCondition),
      lookOfDeath(true),
      lookOfDeath(false),
      lookOfUse(use(), [{ is: 'heal', who: 'b', by: 'a', name: '', amount: 1, hp: 1 }], true)?.preset,
      lookOfUse(use(), [{ is: 'shielded', who: 'b', amount: 1, tempHp: 1 }], true)?.preset,
      lookOfUse(use(), [{ is: 'boon', who: 'b', name: '', on: true }], true)?.preset,
    ].filter((one): one is string => typeof one === 'string');
    const known = new Set(DEFAULT_EFFECT_PRESET_SEEDS.map(({ identifier }) => identifier));
    expect(asked.length).toBeGreaterThan(80);
    expect(asked.filter((one) => !known.has(one))).toEqual([]);
  });

  it('shows a blow by what it is struck with, and by its harm where that says more', () => {
    expect(lookOfAttack(blow('Claw', 'slashing'))).toBe('EffectPreset_slash_2');
    expect(lookOfAttack(blow('Longsword', 'slashing'))).toBe('EffectPreset_slash_1');
    expect(lookOfAttack(blow('Flaming Claw', 'fire', 'slashing'))).toBe('EffectPreset_flame_2');
    expect(lookOfAttack({ name: 'Claw', far: true, types: ['slashing'] })).toBe('EffectPreset_crescent_wave');
    expect(lookOfAttack(blow('Odd'))).toBe('EffectPreset_bash_1');
  });

  it('throws the weapon that was thrown, but shoots a bow and slings a spell as ever', () => {
    const far = (name: string, ...types: DamageKind[]) => lookOfAttack({ name, far: true, types });
    expect(far('Dagger', 'piercing')).toBe('EffectPreset_throw_knife_1');
    expect(far('Handaxe', 'slashing')).toBe('EffectPreset_throw_axe_1');
    expect(far('Light Hammer', 'bludgeoning')).toBe('EffectPreset_throw_hammer_2');
    expect(far('Spear', 'piercing')).toBe('EffectPreset_throw_javelin_1');
    expect(far('Trident', 'piercing')).toBe('EffectPreset_throw_trident_2');
    expect(far('Sling', 'bludgeoning')).toBe('EffectPreset_throw_stone_1');
    expect(far('Dwarven Thrower', 'bludgeoning')).toBe('EffectPreset_throw_mallet_3');
    expect(far('Longbow', 'piercing')).toBe('EffectPreset_arrow_1');
    expect(far('Rock', 'bludgeoning')).toBe('EffectPreset_stonebolt_2');
    expect(far('Umbral Dagger', 'necrotic')).toBe('EffectPreset_darkbolt_2');
    expect(lookOfAttack(blow('Dagger', 'piercing'))).toBe('EffectPreset_slash_iai');
  });

  it('throws what is thrown of the goods, by either book', () => {
    expect(lookOfAttack({ name: gearName('acid', 'throw'), far: true, types: ['acid'] })).toBe(
      'EffectPreset_throw_flask_1'
    );
    const lobbed = (id: string) => lookOfUse(use({ name: gearName(id, 'throw') }), [], false);
    expect(lobbed('alchemists-fire')).toEqual({ preset: 'EffectPreset_throw_flask_2', on: 'targets' });
    expect(lobbed('holy-water')?.preset).toBe('EffectPreset_throw_flask_holy');
    expect(lobbed('oil')?.preset).toBe('EffectPreset_throw_flask_oil');
    expect(lobbed('net')?.preset).toBe('EffectPreset_throw_net_1');
  });

  it('sends a burst to the cell aimed at, and one about its caster to the caster', () => {
    const sphere: EffectArea = { shape: 'sphere', size: 20 };
    expect(lookOfUse(use({ types: ['fire'], area: sphere, aim: 7 }), [], false)).toEqual({
      preset: 'EffectPreset_burst_2',
      on: 'aim',
    });
    expect(lookOfUse(use({ types: ['fire'], area: sphere }), [], false)?.on).toBe('self');
    const about: EffectArea = { shape: 'emanation', size: 10 };
    expect(lookOfUse(use({ types: ['fire'], area: about, aim: 7 }), [], false)?.on).toBe('self');
    const breath: EffectArea = { shape: 'cone', size: 15 };
    expect(lookOfUse(use({ types: ['fire'], area: breath, aim: 7 }), [], false)?.on).toBe('targets');
  });

  it('shows nothing for a bane, for what is done to nobody, or for healing that came of something else', () => {
    const boon: Beat = { is: 'boon', who: 'b', name: 'bane', on: true };
    expect(lookOfUse(use(), [boon], false)).toBeNull();
    expect(lookOfUse(use({ targets: [] }), [], false)).toBeNull();
    expect(lookOfUse(use({ targets: ['a'], types: ['force'] }), [], false)).toBeNull();
    expect(lookOfUse(use(), [{ is: 'heal', who: 'b', by: 'b', name: '', amount: 1, hp: 1 }], false)).toBeNull();
  });

  it('marks every condition but lying down, which the piece shows by itself', () => {
    expect(CONDITION_NAMES.filter((one) => !CONDITION_LOOKS[one])).toEqual(['prone']);
  });

  it('sends a bolt to the cell of what is nobody, and none for a spell that came to nothing', () => {
    const lit = use({ name: 'light-keg', targets: [], aim: 7, types: ['fire'] });
    expect(lookOfUse(lit, [], false)).toMatchObject({ on: 'aim' });
    expect(lookOfUse({ ...lit, spell: 'fire-bolt' }, [], false)?.on).not.toBe('aim');
  });

  it('has a trap go off with an effect of its own, but for a net and filth, and nothing else with any', () => {
    expect(SNARE_KINDS.filter((kind) => !lookOfSnare(calledSnare(kind)))).toEqual(['net', 'filth']);
    expect(lookOfSnare('Club')).toBeNull();
    expect(lookOfSnare('snare-keg')?.on).toBe('there');
  });

  it('parts what happened into what was done and what came of each', () => {
    const hurt: Beat = { is: 'hurt', who: 'b', name: 'Club', amount: 3, parts: [], hp: 4, tempHp: 0 };
    const turn: Beat = { is: 'turn', who: 'a', round: 1 };
    expect(scenesOf([turn, attack(), hurt, { is: 'down', who: 'b' }, attack({ hit: false })])).toEqual([
      { head: turn, then: [] },
      { head: attack(), then: [hurt, { is: 'down', who: 'b' }] },
      { head: attack({ hit: false }), then: [] },
    ]);
    expect(scenesOf([hurt])).toEqual([{ head: hurt, then: [] }]);
  });

  it('shows a spell that is rolled for by its rolls alone', () => {
    const cast = use({ spell: 'ray-of-frost', name: 'Ray of Frost' });
    const rolled = attack({ name: 'ray-of-frost' });
    expect(scenesOf([cast, rolled, rolled]).map(({ head }) => head)).toEqual([rolled, rolled]);
    expect(scenesOf([cast, attack()]).map(({ head }) => head.is)).toEqual(['use', 'attack']);
    expect(scenesOf([cast, attack({ name: 'ray-of-frost', who: 'c' })])).toHaveLength(2);
  });
});
