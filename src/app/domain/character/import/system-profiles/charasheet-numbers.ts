import { dice, each, plain, plus, SheetNumbers, SheetRolls, things } from '@axe/domain/character/import/sheet-numbers';

const isCount = (words: string): boolean => /^\d+$/.test(words) && Number(words) > 0;

/** A weapon of Sword World: its hit roll, and its damage by the power table. */
const SWORD_WORLD_WEAPONS: SheetRolls = things('武器', 'arms_name[]', ({ name, at }) => {
  const critical = Number(at('arms_critical[]'));
  const from = critical >= 7 && critical <= 13 ? `@${critical}` : '';
  const hit = plus('2d6', at('arms_hit[]'));
  const damage = /^\d+$/.test(at('arms_iryoku[]')) ? `K${at('arms_iryoku[]')}${from}` : '';
  return [
    hit && `${hit} 【${name} 命中】`,
    damage && `${plus(damage, at('arms_damage[]')) || damage} 【${name} 打撃】`,
  ];
});

const SWORD_WORLD_CHECKS = ['生命抵抗', '精神抵抗', '魔物知識', '先制力'];

const swordWorldRolls = (abilities: readonly string[]): SheetRolls[] => [
  plain('', '2d6 【判定】'),
  each(
    '能力値',
    abilities.map((name) => `${name}B`),
    (name) => `2d6+{${name}} 【${name.slice(0, -1)}判定】`
  ),
  each('抵抗・判定', SWORD_WORLD_CHECKS, (name) => `2d6+{${name}} 【${name}】`),
  SWORD_WORLD_WEAPONS,
];

/** The classes of Sword World 2.0 that cast spells, by the numbers their levels go by. */
const SWORD_WORLD_CASTERS = [5, 6, 7, 8, 9, 17, 21, 24, 27];

/**
 * The feats of Sword World 2.0 that come by themselves with the level of a class: the ending their keys have, the
 * numbers the levels of the classes go by, and the level each comes at.
 */
const SWORD_WORLD_FEATS: readonly (readonly [ending: string, classes: readonly number[], from: number])[] = [
  ['fig1', [1], 7],
  ['grp1', [2], 1],
  ['grp2', [2], 1],
  ['grp3', [2], 7],
  ['grp4', [2], 5],
  ['bdc1', [26], 7],
  ['figgrp', [1, 2, 26], 13],
  ['magicmaster', SWORD_WORLD_CASTERS, 11],
  ...[5, 7, 9, 12, 15].flatMap((from, index) =>
    (
      [
        ['scout', 10],
        ['ranger', 11],
        ['sage', 12],
      ] as const
    ).map(([name, number]) => [`${name}${index + 1}`, [number], from] as const)
  ),
];

/** The names of a system's abilities and the number the first of their keys ends in, which goes on by one. */
const inTurn = (names: readonly string[], prefix: string, suffix = '', from = 1): Record<string, string> =>
  Object.fromEntries(names.map((name, index) => [`${name}${suffix}`, `${prefix}${index + from}`]));

const DND_ABILITIES = ['筋力', '耐久', '敏捷', '知力', '判断', '魅力'];
const GRANCREST_ABILITIES = ['筋力', '反射', '感覚', '知力', '精神', '共感'];
const PARASITE_ABILITIES = ['肉体', '機敏', '感覚', '幸運', '知力', '精神'];
const KONOSUBA_ABILITIES = ['筋力', '器用', '敏捷', '知力', '感知', '精神', '幸運'];
const HORIZON_ABILITIES = ['筋力', '敏捷', '器用', '感覚', '知性', '運'];
const NIGHT_WIZARD_ABILITIES = ['筋力', '器用', '感覚', '理知', '意思', '幸運'];
const KAMIGAKARI_ABILITIES = ['体力', '敏捷', '知性', '精神', '幸運'];
const RYUTAMA_ABILITIES = ['体力', '敏捷', '知力', '精神'];
const PARANOIA_SKILLS = ['マネジメント', 'ステルス', 'バイオレンス', 'ハードウェア', 'ソフトウェア', 'ウェットウェア'];
const GOBLIN_FIRST = ['体力', '魂魄', '技量', '知力'];
const GOBLIN_SECOND = ['集中', '持久', '反射'];

/**
 * The numbers of the pieces of each system at the sheet archive, by the token its sheets give.
 *
 * The names are the words the system's own page puts over its totals. Where the page rolls nothing out, as for
 * a guild or a country, only the numbers are given; a system whose dice are not known here has no palette.
 */
export const CHARASHEET_NUMBERS: Readonly<Record<string, SheetNumbers>> = {
  aeng: {
    spent: { HP: 'NP5', MP: 'NP6', ウィル: 'NP7' },
    values: {
      ...inTurn(['体', '知', '速', '運'], 'NP'),
      体の目標値: 'NHan1',
      知の目標値: 'NHan2',
      速の目標値: 'NHan3',
      運の目標値: 'Nhan4',
      白兵命中: 'BSUM1R',
      白兵回避: 'BSUM3',
      射撃命中: 'BSUM4R',
      射撃回避: 'BSUM6',
      行動値: 'BSUM7',
      防御力: 'BSUM8',
    },
    rolls: [
      each(
        '一般判定',
        ['体', '知', '速', '運'].map((name) => `${name}の目標値`),
        (name) => `AE{${name}} 【${name[0]}】`
      ),
      each('戦闘', ['白兵命中', '白兵回避', '射撃命中', '射撃回避'], (name) => `AE{${name}} 【${name}】`),
    ],
  },
  araguild: { values: { レベル: 'guild_lv', 成長点: 'guild_get_seichoten' } },
  dnd4: {
    spent: { HP: 'NP7', 回復回数: 'NP9' },
    values: {
      ...inTurn(DND_ABILITIES, 'NP'),
      ...inTurn(DND_ABILITIES, 'NB', '修正'),
      回復力: 'NP8',
      イニシアチブ: 'NP15',
      AC: 'NP11',
      頑健: 'NP12',
      反応: 'NP13',
      意志: 'NP14',
      移動力: 'NP10',
    },
    rolls: [
      plain('', '1d20 【判定】'),
      each(
        '能力値',
        DND_ABILITIES.map((name) => `${name}修正`),
        (name) => `1d20+{${name}} 【${name.slice(0, -2)}判定】`
      ),
      each('戦闘', ['イニシアチブ'], (name) => `1d20+{${name}} 【${name}】`),
      things('攻撃', 'arms_name[]', ({ name, at }) => {
        const hit = plus('1d20', at('arms_hit[]'));
        const damage = dice(at('arms_damage_base[]'));
        return [
          hit && `${hit} 【${name} 命中】`,
          damage && `${plus(damage, at('arms_damage[]')) || damage} 【${name} ダメージ】`,
        ];
      }),
    ],
  },
  dx3: {
    spent: { HP: 'NP5', 侵蝕率: 'NP6' },
    rising: ['侵蝕率'],
    values: { ...inTurn(['肉体', '感覚', '精神', '社会'], 'NP'), 行動値: 'NP7', 戦闘移動: 'NP8' },
    rolls: [
      each('能力値', ['肉体', '感覚', '精神', '社会'], (name) => `{${name}}DX 【${name}】`),
      things('技能', 'skill_total[]', ({ name, at }) => {
        const field = at('skill_memo[]');
        const roll = /^\d+r([-+]\d+)?$/i.exec(at('skill_total[]').replace(/\s/g, ''))?.[0] ?? '';
        return [
          roll && `${roll.replace(/r/i, 'DX')} 【${name}${field === '' || field.length > 12 ? '' : `:${field}`}】`,
        ];
      }),
      things('武器・コンボ', 'arms_name[]', ({ name, at }) => {
        const roll = /^\d+r([-+]\d+)?$/i.exec(at('arms_hit[]').replace(/\s/g, ''))?.[0] ?? '';
        return [roll && `${roll.replace(/r/i, 'DX')} 【${name}】`];
      }),
    ],
  },
  elysion: {
    spent: { 生命力: 'NP6', アウル: 'NP7' },
    values: inTurn(['学力', '青春力', '政治力'], 'NB'),
    rolls: [each('能力値', ['学力', '青春力', '政治力'], (name) => `EL{${name}} 【${name}判定】`)],
  },
  gobusla: {
    spent: { 生命力: 'NP8', 呪文使用回数: 'NP10' },
    values: {
      ...Object.fromEntries(
        GOBLIN_FIRST.flatMap((first, row) =>
          GOBLIN_SECOND.map((second, column) => [`${first}${second}`, `NP${row + 1}${column + 5}`])
        )
      ),
      呪文抵抗: 'NP11',
      回避: 'kaihi',
      盾受け: 'shield_kaihi_total',
      装甲: 'bougo',
      移動力: 'NP9pe',
      冒険者レベル: 'lv',
    },
    rolls: [
      each(
        '能力値',
        GOBLIN_FIRST.flatMap((first) => GOBLIN_SECOND.map((second) => `${first}${second}`)),
        (name) => `GS{${name}} 【${name}】`
      ),
      each('戦闘', ['回避', '盾受け', '呪文抵抗'], (name) => `GS{${name}} 【${name}】`),
      things('武器', 'arms_name[]', ({ name, at }) => {
        const damage = dice(at('arms_iryoku[]'));
        return [
          isCount(at('arms_hit[]')) ? `GS${at('arms_hit[]')} 【${name} 命中】` : '',
          damage && `${plus(damage, at('arms_damage_mod[]')) || damage} 【${name} 威力】`,
        ];
      }),
    ],
  },
  gorder: {
    spent: { 疲労: 'NK6', 軽傷: 'NK7', 重傷: 'NK8', 致命傷: 'NK9' },
    values: {
      ...inTurn(['身体', '感覚', '知力', '意志', '魅力'], 'NK'),
      ...inTurn(['身体', '感覚', '知力', '意志', '魅力'], 'NP', '成功率'),
    },
    rolls: [
      each(
        '能力値',
        ['身体', '感覚', '知力', '意志', '魅力'].map((name) => `${name}成功率`),
        (name) => `GO{${name}} 【${name.slice(0, -3)}】`
      ),
      things('技能', 'TBAP[]', ({ name, at }) => [isCount(at('TBAP[]')) ? `GO${at('TBAP[]')} 【${name}】` : '']),
    ],
  },
  gracre: {
    spent: { HP: 'NP7', MP: 'NP8' },
    values: { レベル: 'level', ...inTurn(GRANCREST_ABILITIES, 'NB'), 行動値: 'armer_total_act' },
    rolls: [
      things('技能', 'skill_total[]', ({ name, at }) => [
        dice(at('skill_total[]')) && `${dice(at('skill_total[]'))} 【${name}】`,
      ]),
      ...(['acts', 'evades', 'arms'] as const).map((family, index) =>
        things(['攻撃', '回避', '武器'][index], `${family}_name[]`, ({ name, at }) => {
          const hit = dice(at(`${family}_hit[]`));
          const power = family === 'evades' ? '' : dice(at(`${family}_power[]`));
          return [hit && `${hit} 【${name}】`, power && `${power} 【${name} 威力】`];
        })
      ),
    ],
  },
  gracreland: { values: { ...inTurn(['食料', '技術', '馬', '鉱石', '森林', '資金'], 'NP'), 国レベル: 'guild_lv' } },
  horabre: {
    spent: { LP: 'NP7', TP: 'NP8', 機体P: 'NP17' },
    values: {
      ...inTurn(HORIZON_ABILITIES, 'NP'),
      ...inTurn(['防御力', '回避', '行動値', '転倒値', '反応値'], 'NP', '', 12),
    },
    rolls: [
      each('能力値', HORIZON_ABILITIES, (name) => `2d6+{${name}} 【${name}判定】`),
      things('技能', 'skill_total[]', ({ name, at }) => [
        plus('2d6', at('skill_total[]')) && `${plus('2d6', at('skill_total[]'))} 【${name}】`,
      ]),
    ],
  },
  horabrevsp: {
    spent: { HP: 'NP1' },
    values: {
      装甲: 'NP2R',
      回避修正: 'NP3R',
      移動修正: 'NP4R',
      装備数: 'NP5',
      格闘: 'NP6',
      射撃: 'NP7',
      戦術: 'NP8',
      行動修正: 'NP9',
      転倒修正: 'NP10',
    },
  },
  kmgkr: {
    spent: { 生命力: 'NP9' },
    values: {
      レベル: 'Level',
      ...inTurn(KAMIGAKARI_ABILITIES, 'NB'),
      ...inTurn(KAMIGAKARI_ABILITIES, 'NK', '基本値'),
      命中: 'NP1',
      回避: 'kaihi',
      発動: 'NP3',
      抵抗: 'NP4',
      看破: 'NP5',
      物D: 'NP6',
      魔D: 'NP7',
      行動値: 'act',
      移動力: 'ido',
      全力移動: 'zenryoku_ido',
      装甲: 'def',
      結界: 'mdef',
      両手攻撃の命中値: 'arms_total_hit',
      両手攻撃のダメージ値: 'arms_total_damage',
    },
    rolls: [
      plain('', '2D6 【判定】'),
      each('能力値', KAMIGAKARI_ABILITIES, (name) => `2D6+{${name}} 【${name}判定】`),
      each('戦闘', ['命中', '回避', '発動', '抵抗', '看破'], (name) => `2D6+{${name}} 【${name}判定】`),
      things('武器', 'arms_name[]', ({ name, at }) => [
        plus('2D6', at('arms_hit[]')) && `${plus('2D6', at('arms_hit[]'))} 【${name}】`,
      ]),
    ],
  },
  konosuba: {
    spent: { HP: 'NP8', MP: 'NP9' },
    values: {
      ...inTurn(KONOSUBA_ABILITIES, 'NP'),
      命中判定: 'BSUM1R',
      攻撃力: 'BSUM2R',
      回避判定: 'BSUM3',
      物理防御: 'BSUM4',
      魔法防御: 'BSUM5',
      行動値: 'BSUM6',
      移動力: 'BSUM7',
    },
    rolls: [
      each('能力値', KONOSUBA_ABILITIES, (name) => `2d6+{${name}} 【${name}判定】`),
      each('戦闘', ['命中判定', '攻撃力', '回避判定'], (name) => `2d6+{${name}} 【${name}】`),
    ],
  },
  mk: {
    spent: { HP: 'NP5', 配下: 'NP8' },
    values: { レベル: 'Level', ...inTurn(['才覚', '魅力', '探索', '武勇'], 'NP'), 器: 'NP6', 回避: 'NP7' },
    rolls: [each('能力値', ['才覚', '魅力', '探索', '武勇'], (name) => `2MK+{${name}} 【${name}判定】`)],
  },
  nechro: {
    values: { 武装: 'NP1', 変異: 'NP2', 改造: 'NP3', 最大行動値: 'Act_Total' },
    rolls: [plain('', '2NC 【行動判定】', '2NA 【攻撃判定】')],
  },
  nheaven: {
    spent: { HP: 'NP7', VP: 'NP8' },
    values: { ...inTurn(['STR', 'CON', 'TEC', 'LUC', 'INT', 'WIL'], 'NP'), Iv: 'NP9', 物防: 'NP11', 魔防: 'NP12' },
  },
  nw3: {
    spent: { 耐久力: 'NP7', 魔法力: 'NP8' },
    values: { ...inTurn(NIGHT_WIZARD_ABILITIES, 'NP'), 内包: 'NP9', CF修正: 'NP10', CL: 'level' },
    rolls: [each('能力値', NIGHT_WIZARD_ABILITIES, (name) => `{${name}}NW 【${name}判定】`)],
  },
  oct: {
    spent: { HP: 'BSUM9', MP: 'BSUM10' },
    values: {
      ...inTurn(['身体', '敏捷', '感覚', '理知', '魅力', '幸運'], 'NP'),
      ...inTurn(['命中', '回避', 'クリ', '物攻', '物防', '属攻', '属防', '速度'], 'BSUM'),
    },
  },
  parabla: {
    spent: { エナジー: 'NP7', 悪魔化時エナジー: 'S7' },
    values: {
      ...inTurn(PARASITE_ABILITIES, 'NP'),
      ...inTurn(PARASITE_ABILITIES, 'NB', '(悪魔化)'),
      衝動: 'NP8',
      行動値: 'NP9',
      '行動値(悪魔化)': 'NB9',
    },
    rolls: [
      each('生身', PARASITE_ABILITIES, (name) => `2d6+{${name}} 【${name}判定】`),
      each(
        '悪魔化',
        PARASITE_ABILITIES.map((name) => `${name}(悪魔化)`),
        (name) => `2d6+{${name}} 【${name}】`
      ),
      things('武器', 'arms_name[]', ({ name, at }) => {
        const hit = plus('2d6', at('arms_hit[]'));
        const changed = plus('2d6', at('arms_extra_hit[]'));
        const damage = dice(at('arms_extra_damage[]'));
        return [
          hit && `${hit} 【${name} 命中】`,
          changed && `${changed} 【${name} 命中(悪魔化)】`,
          damage && `${damage} 【${name} ダメージ(悪魔化)】`,
        ];
      }),
    ],
  },
  parats: {
    values: inTurn(PARANOIA_SKILLS, 'NB'),
    rolls: [
      each('基本技能', PARANOIA_SKILLS, (name) => `1d20<={${name}} 【${name}】`),
      things('技能', 'skill_total[]', ({ name, at }) => [
        isCount(at('skill_total[]')) ? `1d20<=${at('skill_total[]')} 【${name}】` : '',
      ]),
      things('専門技能', 'skill_total2[]', ({ name, at }) => [
        isCount(at('skill_total2[]')) ? `1d20<=${at('skill_total2[]')} 【${name}】` : '',
      ]),
    ],
  },
  pugmire: {
    spent: { スタミナ: 'SB8' },
    values: {
      筋力: 'NP1',
      耐久: 'NP2',
      敏捷: 'NP3',
      知力: 'NP4',
      判断: 'NP5',
      魅力: 'NP6',
      ...inTurn(DND_ABILITIES, 'NB', '修正'),
      ...inTurn(DND_ABILITIES, 'SB', 'セーヴ'),
      DC: 'SB7',
      イニシアチブ: 'SB10',
      移動: 'SB11',
    },
    rolls: [
      each(
        '能力値',
        DND_ABILITIES.map((name) => `${name}修正`),
        (name) => `1d20+{${name}} 【${name.slice(0, -2)}判定】`
      ),
      each(
        'セービングスロー',
        DND_ABILITIES.map((name) => `${name}セーヴ`),
        (name) => `1d20+{${name}} 【${name}】`
      ),
      each('戦闘', ['イニシアチブ'], (name) => `1d20+{${name}} 【${name}】`),
      things('技能', 'skill_total[]', ({ name, at }) => [
        plus('1d20', at('skill_total[]')) && `${plus('1d20', at('skill_total[]'))} 【${name}】`,
      ]),
      things('攻撃', 'arms_name[]', ({ name, at }) => {
        const hit = plus('1d20', at('arms_hit[]'));
        const damage = dice(at('arms_damage_base[]'));
        return [
          hit && `${hit} 【${name} 命中】`,
          damage && `${plus(damage, at('arms_damage[]')) || damage} 【${name} ダメージ】`,
        ];
      }),
    ],
  },
  ryutama: {
    spent: { HP: 'NP5', MP: 'NP6' },
    values: inTurn(RYUTAMA_ABILITIES, 'NP'),
    rolls: [
      {
        title: '能力値',
        // An ability is the die it is rolled with, and one nobody has given a sheet yet is no die.
        lines: ({ reading }) =>
          RYUTAMA_ABILITIES.filter((_, index) => isCount(reading.at(`NP${index + 1}`))).map(
            (name) => `R{${name}} 【${name}】`
          ),
      },
    ],
  },
  ryutamad: { spent: { LP: 'LP' } },
  sengen: {
    spent: { HP: 'NP6', 霊力: 'NP7', DP: 'NP8' },
    values: { ...inTurn(['身体', '耐久', '知性', '感覚', '意志'], 'NP'), DP回復: 'NP9' },
    rolls: [
      each('能力値', ['身体', '耐久', '知性', '感覚', '意志'], (name) => `SGS+{${name}} 【${name}判定】`),
      things('武器', 'arms_name[]', ({ name, at }) => [
        isCount(at('arms_hit[]')) ? `SGS+${at('arms_hit[]')} 【${name} 命中】` : '',
      ]),
    ],
  },
  swordworld: {
    spent: { HP: 'HP', MP: 'MP' },
    values: {
      ...inTurn(['器用', '敏捷', '知力', '筋力', '生命', '精神'], 'NP'),
      ...inTurn(['器用', '敏捷', '知力', '筋力', '生命', '精神'], 'NB', 'B'),
      生命抵抗: 'life_resist',
      精神抵抗: 'mental_resist',
      魔物知識: 'mamono_chishiki',
      移動力: 'ido',
    },
    rolls: swordWorldRolls(['器用', '敏捷', '知力', '筋力', '生命', '精神']),
  },
  swordworld2: {
    spent: { HP: 'HP', MP: 'MP' },
    values: {
      ...inTurn(['器用', '敏捷', '筋力', '生命', '知力', '精神'], 'NP'),
      ...inTurn(['器用', '敏捷', '筋力', '生命', '知力', '精神'], 'NB', 'B'),
      生命抵抗: 'life_resist',
      精神抵抗: 'mental_resist',
      魔物知識: 'mamono_chishiki',
      先制力: 'sensei',
      移動力: 'ido',
    },
    learnt: SWORD_WORLD_FEATS.map(([ending, classes, from]) => ({
      keys: ['kouka', 'zentei', 'page'].map((part) => `ST_${part}_${ending}`),
      levels: classes.map((number) => `V_GLv${number}`),
      from,
    })),
    rolls: swordWorldRolls(['器用', '敏捷', '筋力', '生命', '知力', '精神']),
  },
  utakaze: {
    values: {
      勇気: 'N_Yuuki',
      知恵: 'N_Chie',
      愛情: 'N_Aijou',
      希望: 'N_Kibou',
      ...inTurn(['戦い', '冒険', '騎乗', '狩り', '感覚', '学問', '歌', '説得', '心話'], 'NP'),
    },
    rolls: [
      each('能力', ['勇気', '知恵', '愛情', '希望'], (name) => `{${name}}UK 【${name}】`),
      each(
        'ダイスプール',
        ['戦い', '冒険', '騎乗', '狩り', '感覚', '学問', '歌', '説得', '心話'],
        (name) => `{${name}}UK 【${name}】`
      ),
    ],
  },
  utakazecal: {
    spent: { 耐久力: ['HP', 'maxHP'], ティアストーン: ['stone', 'maxstone'] },
    values: { 機動性: 'NP1', 装甲: 'NP2', 出力: 'NP3', 精度: 'NP4', 威力: 'NP5' },
    rolls: [each('能力', ['機動性', '精度'], (name) => `{${name}}UK 【${name}】`)],
  },
  yukoya: {
    spent: { ふしぎ: 'NP5', 想い: 'NP6' },
    rising: ['ふしぎ', '想い'],
    values: { へんげ: 'NP1', けもの: 'NP2', おとな: 'NP3', こども: 'NP4' },
  },
};
