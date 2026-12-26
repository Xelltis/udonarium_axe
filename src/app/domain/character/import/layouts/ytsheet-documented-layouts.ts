import { SheetLayout } from '@axe/domain/character/import/sheet-layout';

// The service lists what the keys of its sheets mean at https://yutorize.2-d.jp/?ytsheet2-json, which is where
// these words come from: a sheet of Double Cross to fill in is only shown to those signed in there, and some
// fields of the other systems are put on the page only once it is open.

const ABILITIES = [
  ['Body', '肉体'],
  ['Sense', '感覚'],
  ['Mind', '精神'],
  ['Social', '社会'],
] as const;

const FIXED_SKILLS = [
  ['Melee', '白兵'],
  ['Dodge', '回避'],
  ['Ranged', '射撃'],
  ['Percept', '知覚'],
  ['RC', 'RC'],
  ['Will', '意志'],
  ['Negotiate', '交渉'],
  ['Procure', '調達'],
] as const;

const NAMED_SKILLS = [
  ['Ride', '運転'],
  ['Art', '芸術'],
  ['Know', '知識'],
  ['Info', '情報'],
] as const;

const SUB_ABILITIES = [
  ['maxHp', '最大HP'],
  ['stock', '常備化ポイント'],
  ['saving', '財産ポイント'],
  ['initiative', '行動値'],
  ['move', '戦闘移動'],
  ['dash', '全力移動'],
] as const;

const grid = (entries: [string, [string, string]][]): Record<string, [string, string]> => Object.fromEntries(entries);

/** How the sheets of Double Cross The 3rd Edition at the sheet service are laid out. */
export const YTSHEET_DX3_LAYOUT: SheetLayout = [
  {
    title: 'プロフィール',
    fields: {
      playerName: 'プレイヤー',
      aka: 'コードネーム',
      characterNameRuby: 'ふりがな',
      age: '年齢',
      gender: '性別',
      sign: '星座',
      height: '身長',
      weight: '体重',
      blood: '血液型',
      works: 'ワークス',
      cover: 'カヴァー',
      breed: 'ブリード',
      syndrome1: 'シンドローム1',
      syndrome2: 'シンドローム2',
      syndrome3: 'シンドローム3',
    },
  },
  {
    title: '能力値',
    grid: grid(
      ABILITIES.flatMap(([key, label]) => [
        [`sttTotal${key}`, [label, '合計']],
        [`sttSyn1${key}`, [label, 'シンドローム1']],
        [`sttSyn2${key}`, [label, 'シンドローム2']],
        [`sttGrow${key}`, [label, '成長']],
        [`sttAdd${key}`, [label, 'その他修正']],
      ])
    ),
  },
  {
    title: '副能力値',
    grid: grid(
      SUB_ABILITIES.flatMap(([key, label]) => [
        [`${key}Total`, [label, '合計']],
        [`${key}Add`, [label, '修正']],
      ])
    ),
  },
  {
    title: '技能',
    grid: grid(
      FIXED_SKILLS.flatMap(([key, label]) => [
        [`skillTotal${key}`, [label, 'レベル']],
        [`skillAdd${key}`, [label, '修正']],
      ])
    ),
  },
  ...NAMED_SKILLS.map(([key, label]) => ({
    title: `${label}の技能`,
    list: { [`skill${key}#Name`]: '名称', [`skillTotal${key}#`]: 'レベル', [`skillAdd${key}#`]: '修正' },
  })),
  {
    title: 'ライフパス',
    grid: {
      lifepathOrigin: ['出自', '内容'],
      lifepathOriginNote: ['出自', '備考'],
      lifepathExperience: ['経験', '内容'],
      lifepathExperienceNote: ['経験', '備考'],
      lifepathEncounter: ['邂逅', '内容'],
      lifepathEncounterNote: ['邂逅', '備考'],
      lifepathAwaken: ['覚醒', '内容'],
      lifepathAwakenEncroach: ['覚醒', '侵蝕値'],
      lifepathAwakenNote: ['覚醒', '備考'],
      lifepathImpulse: ['衝動', '内容'],
      lifepathImpulseEncroach: ['衝動', '侵蝕値'],
      lifepathImpulseNote: ['衝動', '備考'],
      lifepathOtherEncroach: ['その他の修正', '侵蝕値'],
      lifepathOtherNote: ['その他の修正', '備考'],
    },
  },
  {
    title: 'ロイス',
    list: {
      'lois#Name': '名前',
      'lois#Relation': '関係',
      'lois#EmoPosi': 'ポジティブ',
      'lois#EmoNega': 'ネガティブ',
      'lois#Color': '属性',
      'lois#State': '状態',
      'lois#Note': '備考',
    },
  },
  {
    title: 'メモリー',
    list: { 'memory#Name': '名前', 'memory#Relation': '関係', 'memory#Emo': '感情', 'memory#Note': '備考' },
  },
  {
    title: 'エフェクト',
    list: {
      'effect#Name': '名称',
      'effect#Lv': 'レベル',
      'effect#Timing': 'タイミング',
      'effect#Skill': '技能',
      'effect#Dfclty': '難易度',
      'effect#Target': '対象',
      'effect#Range': '射程',
      'effect#Encroach': '侵蝕値',
      'effect#Restrict': '制限',
      'effect#Note': '効果',
    },
  },
  {
    title: 'コンボ',
    list: {
      'combo#Name': '名称',
      'combo#Combo': '組み合わせ',
      'combo#Timing': 'タイミング',
      'combo#Skill': '技能',
      'combo#Dfclty': '難易度',
      'combo#Target': '対象',
      'combo#Range': '射程',
      'combo#Encroach': '侵蝕値',
      ...Object.fromEntries(
        [1, 2, 3, 4, 5].flatMap((count) => [
          [`combo#Condition${count}`, `条件${count}`],
          [`combo#Dice${count}`, `ダイス${count}`],
          [`combo#Crit${count}`, `C値${count}`],
          [`combo#Fixed${count}`, `基準値${count}`],
          [`combo#Atk${count}`, `攻撃力${count}`],
        ])
      ),
      'combo#Note': '解説',
    },
  },
  {
    title: '武器',
    list: {
      'weapon#Name': '名称',
      'weapon#Stock': '常備化',
      'weapon#Exp': '経験点',
      'weapon#Type': '種別',
      'weapon#Skill': '技能',
      'weapon#Acc': '命中',
      'weapon#Atk': '攻撃力',
      'weapon#Guard': 'ガード値',
      'weapon#Range': '射程',
      'weapon#Note': '解説',
    },
  },
  {
    title: '防具',
    list: {
      'armor#Name': '名称',
      'armor#Stock': '常備化',
      'armor#Exp': '経験点',
      'armor#Type': '種別',
      'armor#Initiative': '行動',
      'armor#Dodge': 'ドッジ',
      'armor#Armor': '装甲値',
      'armor#Note': '解説',
    },
  },
  {
    title: 'ヴィークル',
    list: {
      'vehicle#Name': '名称',
      'vehicle#Stock': '常備化',
      'vehicle#Exp': '経験点',
      'vehicle#Type': '種別',
      'vehicle#Skill': '技能',
      'vehicle#Initiative': '行動',
      'vehicle#Atk': '攻撃力',
      'vehicle#Armor': '装甲値',
      'vehicle#Dash': '全力移動',
      'vehicle#Note': '解説',
    },
  },
  {
    title: 'アイテム',
    list: {
      'item#Name': '名称',
      'item#Stock': '常備化',
      'item#Exp': '経験点',
      'item#Type': '種別',
      'item#Skill': '技能',
      'item#Note': '解説',
    },
  },
  { title: 'メモ', fields: { freeNote: '容姿・経歴・その他メモ', freeHistory: '履歴' } },
  {
    title: 'セッション履歴',
    list: {
      'history#Title': 'タイトル',
      'history#Date': '日付',
      'history#Exp': '経験点',
      'history#Gm': 'GM',
      'history#Member': '参加者',
      'history#Note': '備考',
    },
  },
];

/** What the sheets of every system at the sheet service add up. */
export const YTSHEET_TOTALS: SheetLayout = [
  {
    title: '経験点・所持金',
    fields: {
      expTotal: '経験点の合計',
      expUsed: '使用した経験点',
      expRest: '残りの経験点',
      moneyTotal: '所持金の合計',
      historyMoneyTotal: '得た金額の合計',
      honor: '名誉点',
      dishonor: '不名誉点',
      sessionTotal: 'セッション数',
    },
  },
];

const numbered = (key: string, label: string): Record<string, string> => ({ [`${key}#`]: label });

/** The fields of Sword World at the sheet service that its page to fill in is not made with. */
export const YTSHEET_SWORD_WORLD_LAYOUT: SheetLayout = [
  { title: '種族特徴', fields: { raceAbility: '種族特徴' } },
  {
    title: '戦闘特技',
    fields: {
      combatFeatsAuto: '自動習得',
      ...Object.fromEntries(Array.from({ length: 17 }, (_, index) => [`combatFeatsLv${index + 1}`, `Lv${index + 1}`])),
    },
  },
  ...(
    [
      ['craftEnhance', '練技'],
      ['craftSong', '呪歌'],
      ['craftRiding', '騎芸'],
      ['craftAlchemy', '賦術'],
      ['craftCommand', '鼓咆'],
      ['craftDivination', '占瞳'],
      ['craftPotential', '魔装'],
      ['craftSeal', '呪印'],
      ['craftDignity', '貴格'],
      ['craftPsychokinesis', '操気'],
      ['magicGramarye', '秘奥魔法'],
      ['mysticArts', '秘伝'],
    ] as const
  ).map(([key, label]) => ({ title: label, list: numbered(key, label) })),
  { title: '言語', list: { 'language#': '名称', 'language#Talk': '会話', 'language#Read': '読文' } },
  { title: '名誉アイテム', list: { 'honorItem#': '名称', 'honorItem#Pt': '点数' } },
];

/** The skills of GranCrest, whose names the page prints beside their levels rather than in a field. */
export const YTSHEET_GRANCREST_LAYOUT: SheetLayout = (
  [
    ['Str', '筋力'],
    ['Ref', '反射'],
    ['Per', '感覚'],
    ['Int', '知力'],
    ['Mnd', '精神'],
    ['Emp', '共感'],
  ] as const
).map(([key, label]) => ({
  title: `${label}の技能`,
  list: { [`skill${key}#Label`]: '名称', [`skill${key}#Lv`]: 'レベル' },
}));
