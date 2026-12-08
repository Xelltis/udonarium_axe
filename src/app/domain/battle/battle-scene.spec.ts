import { battleFighterModelOf, pieceModelOfFighter } from '@axe/domain/battle/battle-fighter-model';
import {
  battleChangeLabel,
  BattleFighter,
  battleGaugeChanges,
  isBattleDefeat,
  normalizeBattleScene,
  withPictureEffects,
} from '@axe/domain/battle/battle-scene';
import { AS_MADE, MODEL_AS_MADE, modelLookOf, writeModelLook } from '@axe/domain/tabletop/model-look';
import { MAX_MODEL_SETUP_TEXT } from '@axe/domain/tabletop/piece-model';

function fighter(identifier: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { identifier, name: identifier, image: '', gauges: [], defeated: false, ...extra };
}

describe('normalizeBattleScene()', () => {
  it('reads a scene as it was sent', () => {
    const scene = normalizeBattleScene({
      key: 'k1',
      attackerSide: 'right',
      attacker: fighter('hero', { gauges: [{ name: 'MP', before: 10, after: 7, max: 20, inverted: false }] }),
      defenders: [fighter('goblin', { defeated: true })],
      effect: 'EffectPreset_slash_1',
      defeatEffect: 'EffectPreset_defeat_dissolve',
      background: 'image-1',
      theme: 'cyberpunk',
      secret: true,
      seed: 42,
    });

    expect(scene).toEqual({
      key: 'k1',
      attackerSide: 'right',
      attacker: {
        identifier: 'hero',
        name: 'hero',
        image: '',
        gauges: [{ name: 'MP', before: 10, after: 7, max: 20, inverted: false, color: '', hidesNumber: false }],
        defeated: false,
        facing: null,
        model: null,
      },
      defenders: [
        { identifier: 'goblin', name: 'goblin', image: '', gauges: [], defeated: true, facing: null, model: null },
      ],
      effect: 'EffectPreset_slash_1',
      defeatEffect: 'EffectPreset_defeat_dissolve',
      background: 'image-1',
      theme: 'cyberpunk',
      secret: true,
      seed: 42,
    });
  });

  it('reads the model a fighter is drawn as, each field as text carried whole or not at all, and none where an older version sent none or it names none', () => {
    const modelOf = (model: unknown) =>
      normalizeBattleScene({
        key: 'k1',
        attackerSide: 'left',
        attacker: fighter('hero', model === undefined ? {} : { model }),
        defenders: [fighter('goblin')],
      })!.attacker.model;

    expect(modelOf({ identifier: 'knight', scale: '2', look: '{"finish":"toon"}', idle: 7 })).toEqual({
      identifier: 'knight',
      scale: '2',
      turn: '',
      idle: '',
      walk: '',
      look: '{"finish":"toon"}',
      motions: '',
      face: '',
    });
    expect(modelOf(undefined)).toBeNull();
    expect(modelOf({ identifier: ' ' })).toBeNull();
    expect(modelOf('knight')).toBeNull();
    const long = writeModelLook({
      ...MODEL_AS_MADE,
      materials: Object.fromEntries(
        Array.from({ length: 64 }, (_, index) => [
          `material_${'m'.repeat(60)}_${index}`,
          {
            ...AS_MADE,
            tint: '#ff0000',
            metalness: 0.5,
            roughness: 0.25,
            glow: '#00ff00',
            glowStrength: 3,
            opacity: 0.5,
          },
        ])
      ),
    });
    expect(long.length).toBeGreaterThan(6000);
    expect(modelOf({ identifier: 'knight', look: long })?.look).toBe(long);
    expect(modelLookOf(modelOf({ identifier: 'knight', look: long })?.look).materials).not.toEqual({});
    expect(modelOf({ identifier: 'knight', look: 'x'.repeat(MAX_MODEL_SETUP_TEXT + 1) })?.look).toBe('');
  });

  it('reads the colour set for a bar, and none where an older version sent none or something not a colour', () => {
    const gauges = (raw: Record<string, unknown>) =>
      normalizeBattleScene({
        key: 'k1',
        attackerSide: 'left',
        attacker: fighter('hero', { gauges: [{ name: 'HP', before: 10, after: 7, max: 20, inverted: false, ...raw }] }),
        defenders: [fighter('goblin')],
      })!.attacker.gauges[0].color;

    expect(gauges({ color: '#E53935' })).toBe('#e53935');
    expect(gauges({})).toBe('');
    expect(gauges({ color: 'red; background: url(x)' })).toBe('');
  });

  it('keeps the number of a bar back only where the sender said so, as an older version says nothing', () => {
    const hides = (raw: Record<string, unknown>) =>
      normalizeBattleScene({
        key: 'k1',
        attackerSide: 'left',
        attacker: fighter('hero', { gauges: [{ name: 'HP', before: 10, after: 7, max: 20, inverted: false, ...raw }] }),
        defenders: [fighter('goblin')],
      })!.attacker.gauges[0].hidesNumber;

    expect(hides({ hidesNumber: true })).toBe(true);
    expect(hides({})).toBe(false);
    expect(hides({ hidesNumber: 'true' })).toBe(false);
    expect(hides({ hidesNumber: 1 })).toBe(false);
  });

  it('plays nothing without somebody striking or somebody struck', () => {
    expect(normalizeBattleScene(null)).toBeNull();
    expect(normalizeBattleScene({ defenders: [fighter('goblin')] })).toBeNull();
    expect(normalizeBattleScene({ attacker: fighter('hero'), defenders: [] })).toBeNull();
    expect(normalizeBattleScene({ attacker: fighter(''), defenders: [fighter('goblin')] })).toBeNull();
  });

  it('stands as many struck as the stage holds and drops the rest', () => {
    const defenders = ['a', 'b', 'c', 'd', 'e'].map((identifier) => fighter(identifier));
    const scene = normalizeBattleScene({ attacker: fighter('hero'), defenders });

    expect(scene?.defenders.map((defender) => defender.identifier)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('reads what an older or broken sender left out as the defaults', () => {
    const scene = normalizeBattleScene({
      attacker: fighter('hero', { gauges: [{ name: 'HP', before: 'x', after: null, max: Infinity }] }),
      defenders: [fighter('goblin'), 'nobody'],
      attackerSide: 'up',
    });

    expect(scene?.attackerSide).toBe('left');
    expect(scene?.theme).toBe('fantasy-day');
    expect(scene?.attacker.gauges).toEqual([
      { name: 'HP', before: 0, after: 0, max: 0, inverted: false, color: '', hidesNumber: false },
    ]);
    expect(scene?.defenders).toHaveLength(1);
    expect(scene?.effect).toBe('');
    expect(scene?.secret).toBe(false);
    expect(scene?.seed).toBe(0);
  });
});

describe('battleGaugeChanges()', () => {
  it('names the resources that moved and which way hurts', () => {
    const struck: BattleFighter = {
      identifier: 'goblin',
      name: 'goblin',
      image: '',
      defeated: false,
      gauges: [
        { name: 'HP', before: 12, after: 4, max: 12, inverted: false },
        { name: 'MP', before: 5, after: 5, max: 5, inverted: false },
        { name: '狂気', before: 1, after: 3, max: 10, inverted: true },
        { name: '気力', before: 1, after: 3, max: 10, inverted: false, hidesNumber: true },
      ],
    };

    expect(battleGaugeChanges(struck)).toEqual([
      { name: 'HP', delta: -8, hurt: true, hidesNumber: false },
      { name: '狂気', delta: 2, hurt: true, hidesNumber: false },
      { name: '気力', delta: 2, hurt: false, hidesNumber: true },
    ]);
  });
});

describe('battleChangeLabel()', () => {
  it('writes a fall with its minus and a rise with a plus', () => {
    expect(battleChangeLabel(-8)).toBe('-8');
    expect(battleChangeLabel(3)).toBe('+3');
    expect(battleChangeLabel(1.5)).toBe('+1.5');
    expect(battleChangeLabel(-0.333333)).toBe('-0.33');
  });
});

describe('isBattleDefeat()', () => {
  it('brings down one that falls from above nothing to nothing or below', () => {
    expect(isBattleDefeat(5, 0, 20, false)).toBe(true);
    expect(isBattleDefeat(5, -3, 20, false)).toBe(true);
    expect(isBattleDefeat(5, 1, 20, false)).toBe(false);
  });

  it('leaves standing one that was at nothing already', () => {
    expect(isBattleDefeat(0, -2, 20, false)).toBe(false);
  });

  it('brings down one whose worsening resource reaches its maximum', () => {
    expect(isBattleDefeat(8, 10, 10, true)).toBe(true);
    expect(isBattleDefeat(10, 12, 10, true)).toBe(false);
    expect(isBattleDefeat(0, 3, 0, true)).toBe(false);
  });
});

describe('the way a fighter faces, carried in a scene', () => {
  const fighter = (facing?: unknown) => ({
    identifier: 'hero',
    name: '勇者',
    image: '',
    gauges: [],
    defeated: false,
    facing,
  });
  const scene = (facing?: unknown) =>
    normalizeBattleScene({ key: 'k', attackerSide: 'left', attacker: fighter(facing), defenders: [fighter()] });

  it('reads the way the picture faces', () => {
    expect(scene('left')?.attacker.facing).toBe('left');
    expect(scene('right')?.attacker.facing).toBe('right');
  });

  it('stands a fighter as drawn where an older version sends no way, or one it does not know', () => {
    expect(scene()?.attacker.facing).toBeNull();
    expect(scene('up')?.attacker.facing).toBeNull();
  });
});

describe('the effects on a fighter’s picture, carried in a scene', () => {
  const scene = (attacker: Record<string, unknown>) =>
    normalizeBattleScene({ key: 'k', attackerSide: 'left', attacker, defenders: [fighter('goblin')] });

  it('reads the effects its picture showed as they were sent', () => {
    expect(scene(fighter('hero', { pictureEffects: ' color:silhouette/black glow:yellow ' }))?.attacker).toMatchObject({
      pictureEffects: 'color:silhouette/black glow:yellow',
    });
  });

  it('carries no field for a fighter showing none, as an older version sends it, or one sent as anything but text', () => {
    for (const sent of [undefined, '', '  ', 7, { kind: 'tint' }]) {
      expect(scene(fighter('hero', { pictureEffects: sent }))?.attacker).not.toHaveProperty('pictureEffects');
    }
    expect(withPictureEffects(fighter('hero') as unknown as BattleFighter, ' ')).not.toHaveProperty('pictureEffects');
  });

  it('passes over a field it does not know, as an older version passes over the effects', () => {
    const read = scene(fighter('hero', { pictureEffects: 'color:mono', aura: 'spin' }))?.attacker;

    expect(read).toMatchObject({ identifier: 'hero', pictureEffects: 'color:mono' });
    expect(read).not.toHaveProperty('aura');
  });
});

describe('the model a fighter is drawn as', () => {
  it('is written down from what its piece keeps, and none for a piece that names no model', () => {
    expect(battleFighterModelOf({ modelIdentifier: 'knight', modelScale: '1.5', modelLook: '{"plain":true}' })).toEqual(
      {
        identifier: 'knight',
        scale: '1.5',
        turn: '',
        idle: '',
        walk: '',
        look: '{"plain":true}',
        motions: '',
        face: '',
      }
    );
    expect(battleFighterModelOf({ modelIdentifier: '' })).toBeNull();
    expect(battleFighterModelOf({})).toBeNull();
  });

  it('is read on the stage as its piece’s is on the table', () => {
    const written = battleFighterModelOf({ modelIdentifier: 'knight', modelScale: '1.5', modelLook: '{"plain":true}' });

    expect(pieceModelOfFighter(written)).toMatchObject({ identifier: 'knight', scale: 1.5, look: '{"plain":true}' });
    expect(pieceModelOfFighter(null)).toBeNull();
    expect(pieceModelOfFighter(undefined)).toBeNull();
  });
});
