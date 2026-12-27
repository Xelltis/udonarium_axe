import { dice, each, plain, plus, SheetNumbers, SheetRolls, things } from '@axe/domain/character/import/sheet-numbers';

const SWORD_WORLD_ABILITIES = ['器用', '敏捷', '筋力', '生命', '知力', '精神'];

// The checks a class of Sword World is good at, by the end of the keys the sheet totals them under.
const SWORD_WORLD_PACKAGES: Readonly<Record<string, string>> = {
  スカウト技巧: 'packScoTec',
  スカウト運動: 'packScoAgi',
  スカウト観察: 'packScoObs',
  レンジャー技巧: 'packRanTec',
  レンジャー運動: 'packRanAgi',
  レンジャー観察: 'packRanObs',
  セージ知識: 'packSagKno',
  バード見識: 'packBarKno',
  ライダー運動: 'packRidAgi',
  ライダー観察: 'packRidObs',
  ライダー知識: 'packRidKno',
  アルケミスト知識: 'packAlcKno',
};

const SWORD_WORLD_MAGIC: Readonly<Record<string, string>> = {
  真語魔法: 'magicPowerSor',
  操霊魔法: 'magicPowerCon',
  神聖魔法: 'magicPowerPri',
  魔動機術: 'magicPowerMag',
  妖精魔法: 'magicPowerFai',
  森羅魔法: 'magicPowerDru',
  召異魔法: 'magicPowerDem',
  秘奥魔法: 'magicPowerGri',
  奈落魔法: 'magicPowerAby',
  呪歌: 'magicPowerBar',
  賦術: 'magicPowerAlc',
  占瞳: 'magicPowerMys',
};

const SWORD_WORLD: SheetNumbers = {
  values: {
    冒険者レベル: 'level',
    器用: 'sttDex',
    器用B: 'bonusDex',
    敏捷: 'sttAgi',
    敏捷B: 'bonusAgi',
    筋力: 'sttStr',
    筋力B: 'bonusStr',
    生命: 'sttVit',
    生命B: 'bonusVit',
    知力: 'sttInt',
    知力B: 'bonusInt',
    精神: 'sttMnd',
    精神B: 'bonusMnd',
    生命抵抗: 'vitResistTotal',
    精神抵抗: 'mndResistTotal',
    回避力: 'defenseTotal1Eva',
    防護点: 'defenseTotal1Def',
    先制力: 'initiative',
    魔物知識: 'monsterLore',
    移動力: 'mobilityTotal',
  },
  some: {
    ...Object.fromEntries(Object.entries(SWORD_WORLD_MAGIC).map(([magic, key]) => [`${magic}の魔力`, key])),
    ...SWORD_WORLD_PACKAGES,
  },
  rolls: [
    plain('', '2d6 【平目】'),
    each(
      '能力値',
      SWORD_WORLD_ABILITIES.map((name) => `${name}B`),
      (name) => `2d6+{冒険者レベル}+{${name}} 【冒険者+${name.slice(0, -1)}】`
    ),
    each('判定', [...Object.keys(SWORD_WORLD_PACKAGES), '先制力', '魔物知識'], (name) => `2d6+{${name}} 【${name}】`),
    each('抵抗・回避', ['生命抵抗', '精神抵抗', '回避力'], (name) => `2d6+{${name}} 【${name}】`),
    each(
      '魔法',
      Object.keys(SWORD_WORLD_MAGIC).map((magic) => `${magic}の魔力`),
      (name) => `2d6+{${name}} 【${name.replace(/の魔力$/, '')} 行使】`
    ),
    things('武器', 'weapon#Name', ({ name, at }) => {
      const hit = plus('2d6', at('weapon#AccTotal'));
      const critical = Number(at('weapon#Crit'));
      const from = critical >= 7 && critical <= 13 ? `@${critical}` : '';
      const damage = /^\d+$/.test(at('weapon#Rate')) ? `K${at('weapon#Rate')}${from}` : '';
      return [
        hit && `${hit} 【${name} 命中】`,
        damage && `${plus(damage, at('weapon#DmgTotal')) || damage} 【${name} 打撃】`,
      ];
    }),
  ],
};

const DOUBLE_CROSS_ABILITIES = ['肉体', '感覚', '精神', '社会'] as const;

/** The skills of Double Cross under the ability each is rolled with, and those of them a sheet names itself. */
const DOUBLE_CROSS_SKILLS: readonly (readonly [
  ability: string,
  skills: readonly string[],
  named: string,
  key: string,
])[] = [
  ['肉体', ['白兵', '回避'], '運転', 'Ride'],
  ['感覚', ['射撃', '知覚'], '芸術', 'Art'],
  ['精神', ['RC', '意志'], '知識', 'Know'],
  ['社会', ['交渉', '調達'], '情報', 'Info'],
];

const doubleCrossRoll = (ability: string, level: string): string => plus(`{${ability}}DX`, level) || `{${ability}}DX`;

const DOUBLE_CROSS_COMBOS: SheetRolls = things('コンボ', 'combo#Name', ({ name, at }) =>
  [1, 2, 3, 4, 5].flatMap((count) => {
    const [pool, critical, fixed, attack] = ['Dice', 'Crit', 'Fixed', 'Atk'].map((part) => at(`combo#${part}${count}`));
    const roll = /^\d+$/.test(pool) ? `${pool}DX${/^\d+$/.test(critical) ? critical : ''}` : '';
    const when = at(`combo#Condition${count}`);
    const words = `${name}${when === '' ? '' : ` ${when}`}`.replace(/\s+/g, ' ');
    return [roll && `${plus(roll, fixed) || roll} 【${words}${attack === '' ? '' : ` 攻撃力${attack}`}】`];
  })
);

const GOBLIN_CHECKS: Readonly<Record<string, string>> = Object.fromEntries(
  [
    ['体力', 'Str'],
    ['魂魄', 'Psy'],
    ['技量', 'Tec'],
    ['知力', 'Int'],
  ].flatMap(([first, key]) =>
    [
      ['集中', 'Foc'],
      ['持久', 'Edu'],
      ['反射', 'Ref'],
    ].map(([second, end]) => [`${first}${second}`, `ability${key}${end}`])
  )
);

const GRANCREST_ABILITIES: Readonly<Record<string, string>> = {
  筋力: 'Str',
  反射: 'Ref',
  感覚: 'Per',
  知力: 'Int',
  精神: 'Mnd',
  共感: 'Emp',
};

const VISION_VALUES: Readonly<Record<string, string>> = {
  バイタリティ: 'vitality',
  テクニック: 'technic',
  クレバー: 'clever',
  カリスマ: 'carisma',
  命中値: 'battleTotalAcc',
  詠唱値: 'battleTotalSpl',
  回避値: 'battleTotalEva',
  攻撃値: 'battleTotalAtk',
  意志値: 'battleTotalDet',
  物防値: 'battleTotalDef',
  魔防値: 'battleTotalMdf',
  行動値: 'battleTotalIni',
  耐久値: 'battleTotalStr',
};

const MAMONO_STATUSES: Readonly<Record<string, string>> = {
  身体: 'statusPhysical',
  異質: 'statusSpecial',
  社会: 'statusSocial',
};

/**
 * The numbers of the pieces of each system at the sheet service, by its place in the service's addresses.
 *
 * What a piece spends is not among them: the sheets say that themselves, as the units they are shown to the
 * other tools by. The names are the words the service's own pages and palettes use.
 */
export const YTSHEET_NUMBERS: Readonly<Record<string, SheetNumbers>> = {
  blp: { values: { 練度: 'level' } },
  dx3rd: {
    values: {
      肉体: 'sttTotalBody',
      感覚: 'sttTotalSense',
      精神: 'sttTotalMind',
      社会: 'sttTotalSocial',
      白兵: 'skillTotalMelee',
      回避: 'skillTotalDodge',
      射撃: 'skillTotalRanged',
      知覚: 'skillTotalPercept',
      RC: 'skillTotalRC',
      意志: 'skillTotalWill',
      交渉: 'skillTotalNegotiate',
      調達: 'skillTotalProcure',
      戦闘移動: 'moveTotal',
      全力移動: 'dashTotal',
      常備化ポイント: 'stockTotal',
    },
    rolls: [
      each('能力値', DOUBLE_CROSS_ABILITIES, (name) => `{${name}}DX 【${name}】`),
      {
        title: '技能',
        lines: (sheet) =>
          DOUBLE_CROSS_SKILLS.flatMap(([ability, skills, named, key]) => [
            ...skills.map((skill) => `{${ability}}DX${sheet.has(skill) ? `+{${skill}}` : ''} 【${skill}】`),
            ...things('', `skill${key}#Name`, ({ name, at }) => [
              `${doubleCrossRoll(ability, at(`skillTotal${key}#`))} 【${named}:${name}】`,
            ]).lines(sheet),
          ]),
      },
      DOUBLE_CROSS_COMBOS,
    ],
  },
  gc: {
    values: {
      レベル: 'level',
      ...Object.fromEntries(Object.entries(GRANCREST_ABILITIES).map(([name, key]) => [name, `stt${key}CheckTotal`])),
    },
    rolls: [
      {
        title: '技能',
        lines: (sheet) =>
          Object.entries(GRANCREST_ABILITIES).flatMap(([ability, key]) =>
            things('', `skill${key}#Label`, ({ name, at }) => [
              sheet.has(ability) ? `${at(`skill${key}#Lv`) || '2'}D+{${ability}} 【${name}】` : '',
            ]).lines(sheet)
          ),
      },
      ...(['actionSet', 'reactionSet'] as const).map((family, index) =>
        things(['攻撃', '回避'][index], `${family}#Name`, ({ name, at }) => {
          const pool = at(`${family}#Dice`);
          const roll = /^\d+$/.test(pool) ? `${pool}D` : '';
          return [roll && `${plus(roll, at(`${family}#Check`)) || roll} 【${name}】`];
        })
      ),
    ],
  },
  gs: {
    values: {
      冒険者レベル: 'level',
      ...GOBLIN_CHECKS,
      呪文抵抗: 'statusResist',
      移動力: 'statusMove',
      回避: 'armor1DodgeTotal',
      盾受け: 'shield1BlockTotal',
    },
    rolls: [
      each('能力値', Object.keys(GOBLIN_CHECKS), (name) => `GS{${name}} 【${name}】`),
      each('戦闘', ['回避', '盾受け', '呪文抵抗'], (name) => `GS{${name}} 【${name}】`),
      things('武器', 'weapon#Name', ({ name, at }) => {
        const hit = /^\d+$/.test(at('weapon#HitTotal')) ? `GS${at('weapon#HitTotal')}` : '';
        const power = dice(at('weapon#Power'));
        return [
          hit && `${hit} 【${name} 命中】`,
          power && `${plus(power, at('weapon#PowerMod')) || power} 【${name} 威力】`,
        ];
      }),
    ],
  },
  ms: {
    values: MAMONO_STATUSES,
    rolls: [
      {
        title: '判定',
        lines: ({ has }) =>
          Object.keys(MAMONO_STATUSES)
            .filter(has)
            .flatMap((name) => [1, 2, 3].map((count) => `${count}MS<={${name}} 【${name}】`)),
      },
    ],
  },
  'sw2.0': SWORD_WORLD,
  'sw2.5': SWORD_WORLD,
  vc: {
    values: { レベル: 'level', ...VISION_VALUES },
    rolls: [each('判定', Object.keys(VISION_VALUES), (name) => `2d6+{${name}} 【${name}】`)],
  },
};
