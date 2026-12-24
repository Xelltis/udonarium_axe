import type { EffectPresetSeed } from '@axe/domain/effect/builtin-effect-presets';
import type { ThrownStyle } from '@axe/domain/effect/effect-kind';

/** The sound a weapon leaves the hand with, and how long it runs. */
const WHOOSH = { soundKey: 'windSmall', soundMs: 1071 } as const;
const SWISH = { soundKey: 'slashSmall', soundMs: 1045 } as const;
const HEAVE = { soundKey: 'slashLarge', soundMs: 1752 } as const;

/** One thing thrown by hand at one target, striking as a weapon does unless it says otherwise. */
function thrown(
  key: string,
  name: string,
  projectileStyle: ThrownStyle,
  grade: number,
  colorPrimary: string,
  colorSecondary: string,
  durationMs: number,
  impactSoundKey: EffectPresetSeed['impactSoundKey'],
  more: Partial<EffectPresetSeed> = {}
): EffectPresetSeed {
  return {
    identifier: `EffectPreset_throw_${key}`,
    name,
    tagName: '投擲',
    kind: 'projectile',
    colorPrimary,
    colorSecondary,
    staggerMs: 80,
    scale: 1,
    targeting: 'single',
    maxTargets: 1,
    ...WHOOSH,
    grade,
    impactKind: 'impact',
    projectileStyle,
    durationMs,
    impactSoundKey,
    ...more,
  };
}

/** The weapons and other things thrown by hand that come with the tool. */
export const THROWN_SEEDS: readonly EffectPresetSeed[] = [
  thrown('stone_1', '投石', 'stone', 1, '#e9dcc3', '#8a6f4d', 800, 'stoneHit'),
  thrown('knife_1', '投げナイフ', 'knife', 1, '#f4f8ff', '#b3423a', 720, 'bowPierce', SWISH),
  thrown('knife_2', 'ナイフの乱れ投げ', 'knife', 2, '#ffe3ea', '#d8344a', 1150, 'bowPierce', {
    ...SWISH,
    targeting: 'multi',
    maxTargets: 3,
    shots: 6,
    shotInterval: 90,
  }),
  thrown('kunai_1', '苦無', 'kunai', 1, '#e8ecf6', '#4a5f8f', 640, 'bowPierce', SWISH),
  thrown('kunai_2', '爆裂の苦無', 'kunai', 2, '#ffd27a', '#ff6a1f', 1000, 'explosionSmall', {
    ...SWISH,
    impactKind: 'burst',
  }),
  thrown('shuriken_1', '手裏剣', 'shuriken', 1, '#e6ecff', '#5a6bc4', 660, 'bowPierce', SWISH),
  thrown('shuriken_2', '手裏剣の乱れ打ち', 'shuriken', 2, '#dfd0ff', '#7a2fff', 1250, 'bowPierce', {
    soundKey: 'slashCombo',
    soundMs: 2712,
    targeting: 'multi',
    maxTargets: 3,
    shots: 9,
    shotInterval: 75,
  }),
  thrown('shuriken_3', '大手裏剣', 'shuriken', 3, '#c9f4ff', '#1f8fff', 900, 'damageLarge', { ...HEAVE, scale: 1.9 }),
  thrown('card_1', 'カード投げ', 'card', 1, '#ffe7b0', '#d8344a', 720, 'slashSmall', SWISH),
  thrown('card_2', 'カードの嵐', 'card', 2, '#ffd6f2', '#c22fd0', 1350, 'slashSmall', {
    soundKey: 'slashCombo',
    soundMs: 2712,
    targeting: 'multi',
    maxTargets: 4,
    shots: 12,
    shotInterval: 65,
  }),
  thrown('axe_1', '投げ斧', 'axe', 1, '#ffe4b8', '#a8562a', 900, 'damageMedium'),
  thrown('axe_3', '旋風の投げ斧', 'axe', 3, '#d6ffd9', '#1fa85a', 1050, 'damageLarge', { ...HEAVE, scale: 1.35 }),
  thrown('sword_2', '剣の投擲', 'sword', 2, '#e2f1ff', '#3d7ae0', 950, 'damageMedium', HEAVE),
  thrown('javelin_1', '投げ槍', 'javelin', 1, '#fff0cf', '#c2543a', 950, 'bowPierce'),
  thrown('javelin_3', '流星の投げ槍', 'javelin', 3, '#fff6b8', '#ff9a1f', 1150, 'damageLarge', {
    soundKey: 'slashCharged',
    soundMs: 2256,
    scale: 1.3,
  }),
  thrown('trident_2', '三叉槍', 'trident', 2, '#c4f7ff', '#1596c4', 950, 'damageMedium'),
  thrown('scythe_3', '死神の大鎌', 'scythe', 3, '#e6c2ff', '#5a1fb0', 1050, 'slashLarge', { ...HEAVE, scale: 1.15 }),
  thrown('sickle_2', '鎖鎌', 'sickle', 2, '#ffe0c2', '#b8461f', 1100, 'statusBind', SWISH),
  thrown('flail_2', '鎖鉄球', 'flail', 2, '#ffe6c4', '#c25a1f', 950, 'bashLarge', HEAVE),
  thrown('hammer_2', '投げ槌', 'hammer', 2, '#ffe9b0', '#c9781f', 1050, 'bashLarge', HEAVE),
  thrown('hammer_3', '雷神の投げ槌', 'hammer', 3, '#fff7a8', '#3f7dff', 1300, 'thunderLarge', {
    ...HEAVE,
    scale: 1.25,
    impactKind: 'bolt',
  }),
  thrown('spear_3', '戻ってくる槍', 'spear', 3, '#fff3b0', '#2f6fff', 1050, 'damageLarge', {
    soundKey: 'slashCharged',
    soundMs: 2256,
    scale: 1.15,
  }),
  thrown('mallet_3', '戻ってくるハンマー', 'mallet', 3, '#d8f3ff', '#2f7dff', 1050, 'bashLarge', {
    ...HEAVE,
    scale: 1.2,
  }),
  thrown('boomerang_1', 'ブーメラン', 'boomerang', 1, '#ffe8bd', '#d06a2a', 1000, 'bashSmall'),
  thrown('chakram_2', '戦輪', 'chakram', 2, '#fff1b0', '#e08a1f', 900, 'slashSmall', SWISH),
  thrown('shield_2', '盾投げ', 'shield', 2, '#e4eeff', '#c4303a', 950, 'reflect', HEAVE),
  thrown('net_1', '投網', 'net', 1, '#f4e6c4', '#8a6f4d', 900, 'statusBind'),
  thrown('flask_1', '毒の瓶', 'flask', 1, '#c9ff7a', '#3f9b2f', 1300, 'poison', { impactKind: 'miasma' }),
  thrown('flask_2', '火炎瓶', 'flask', 2, '#ffd27a', '#ff5a1f', 1300, 'fireMedium', { impactKind: 'flame' }),
  thrown('flask_heal', '癒しの薬瓶', 'flask', 1, '#d9ffe6', '#3fcf8a', 1300, 'cureSmall', { impactKind: 'heal' }),
  thrown('flask_holy', '聖水の瓶', 'flask', 1, '#fffbe0', '#d9b84a', 1300, 'holy', { impactKind: 'smite' }),
  thrown('flask_oil', '油の瓶', 'flask', 1, '#d9b36a', '#5c3d1a', 1100, 'stoneHit'),
  thrown('bomb_2', '爆弾', 'bomb', 2, '#ffd27a', '#ff5a33', 1300, 'explosionSmall', {
    impactKind: 'burst',
    scale: 1.2,
  }),
  thrown('grenade_2', '手榴弾', 'grenade', 2, '#ffe0a0', '#ff6a2b', 1500, 'explosionSmall', {
    impactKind: 'burst',
    scale: 1.15,
  }),
];
