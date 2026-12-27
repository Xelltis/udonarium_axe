import { each, plain, SheetNumbers } from '@axe/domain/character/import/sheet-numbers';

const SRS_ABILITIES: Readonly<Record<string, string>> = {
  体力: 'strong',
  反射: 'reflex',
  知覚: 'sense',
  理知: 'intellect',
  意志: 'will',
  幸運: 'bllesing',
};

/**
 * The systems built on the Standard RPG System share one sheet, and call the values of a fight by words of
 * their own.
 */
function srs(
  battle: Readonly<Record<string, string>>,
  spent: Readonly<Record<string, string>>,
  abilities: Readonly<Record<string, string>> = SRS_ABILITIES
): SheetNumbers {
  const values = Object.fromEntries(Object.entries(battle).map(([name, key]) => [name, `outfits.total.${key}`]));
  const bonuses = Object.keys(abilities).map((name) => `${name}B`);
  return {
    spent: Object.fromEntries(Object.entries(spent).map(([name, key]) => [name, `outfits.total.${key}`])),
    values: {
      レベル: 'base.level',
      ...Object.fromEntries(Object.entries(abilities).map(([name, key]) => [name, `abl.${key}.total`])),
      ...Object.fromEntries(Object.entries(abilities).map(([name, key]) => [`${name}B`, `abl.${key}.bonus`])),
      ...values,
    },
    rolls: [
      plain('', '2d6 【判定】'),
      each('能力値', bonuses, (name) => `2d6+{${name}} 【${name.slice(0, -1)}判定】`),
      each(
        '戦闘',
        Object.entries(battle)
          .filter(([, key]) => ['hit', 'dodge', 'magic', 'countermagic'].includes(key))
          .map(([name]) => name),
        (name) => `2d6+{${name}} 【${name}】`
      ),
    ],
  };
}

const FANTASY_BATTLE = { 命中: 'hit', 回避: 'dodge', 魔導: 'magic', 抗魔: 'countermagic', 行動: 'action' };

const NOVA_ABILITIES: Readonly<Record<string, string>> = {
  理性: 'reason',
  感情: 'passion',
  生命: 'life',
  外界: 'mundane',
};

/** The four abilities of the systems of Tokyo Nova, each with the value it is held against. */
const nova = (values: Readonly<Record<string, string>> = {}): SheetNumbers => ({
  values: {
    ...Object.fromEntries(Object.entries(NOVA_ABILITIES).map(([name, key]) => [name, `ability.${key}.abl`])),
    ...Object.fromEntries(Object.entries(NOVA_ABILITIES).map(([name, key]) => [`${name}制御値`, `ability.${key}.ctl`])),
    ...values,
  },
});

const ARCANA_ABILITIES: Readonly<Record<string, string>> = {
  体格: 'strength',
  反射: 'reflexes',
  共感: 'empathy',
  知性: 'intelligence',
  希望: 'hope',
};

const BLADE_OF_ARCANA: SheetNumbers = {
  spent: { 生命力: 'subability.hp.total', 尊厳値: 'subability.dp.total' },
  values: {
    ...Object.fromEntries(Object.entries(ARCANA_ABILITIES).map(([name, key]) => [name, `ability.${key}.value`])),
    行動値: 'subability.ap.total',
    移動力: 'subability.mv.total',
  },
  rolls: [each('能力値', Object.keys(ARCANA_ABILITIES), (name) => `2A{${name}} 【${name}】`)],
};

const DEMON_ABILITIES = ['運動', '操作', '反応', '意志', '魅力'];

const HERO_SKILLS: readonly (readonly [ability: string, key: string, skills: readonly string[]])[] = [
  ['肉体', 'body', ['白兵', '射撃', '運動', '生存', '操縦']],
  ['精神', 'mental', ['霊能', '心理', '意志', '知覚', '追憶']],
  ['環境', 'env', ['作戦', '隠密', '交渉', '科学', '経済']],
];

/**
 * The numbers of the pieces of each system at the sheet warehouse, by its slug, for those with no profile of
 * their own. The names are the words the system's own page puts over them.
 */
export const APPSPOT_NUMBERS: Readonly<Record<string, SheetNumbers>> = {
  ainecadette: {
    spent: { HP: 'hp.value', もやもやカウンター: 'moyacounter.value', 絆カウンター: 'bondscounter.value' },
    rising: ['もやもやカウンター', '絆カウンター'],
  },
  al2: srs(FANTASY_BATTLE, { 耐久: 'hp', 精神: 'mp' }),
  amadeus: {
    spent: { 生命力: ['base.hp.current', 'base.hp.max'], 活力: 'base.hp.vitality' },
    rising: ['活力'],
    values: {
      レベル: 'base.level',
      ...Object.fromEntries(
        (
          [
            ['武勇', 'brave'],
            ['技術', 'technic'],
            ['頭脳', 'brain'],
            ['霊力', 'spirit'],
            ['愛', 'love'],
            ['日常', 'mundane'],
          ] as const
        ).flatMap(([name, key]) => [
          [name, `ability.${key}.eval`],
          [`${name}のダイス`, `ability.${key}.dice`],
        ])
      ),
    },
    rolls: [each('能力値', ['武勇', '技術', '頭脳', '霊力', '愛', '日常'], (name) => `R{${name}} 【${name}判定】`)],
  },
  boa: BLADE_OF_ARCANA,
  boa3: BLADE_OF_ARCANA,
  boare: BLADE_OF_ARCANA,
  cocorod: {
    spent: { 生命力: ['condition.hitpoint.current', 'condition.hitpoint.max'], 活力: 'condition.vitality' },
    rising: ['活力'],
  },
  demonspike: {
    spent: Object.fromEntries(
      DEMON_ABILITIES.map((name, index) => [name, [`ability.abl${index + 1}.current`, `ability.abl${index + 1}.max`]])
    ),
  },
  dgp: {
    values: { Violence: 'base.ability.v.total', Intelligence: 'base.ability.i.total', Mental: 'base.ability.m.total' },
  },
  dlh: {
    spent: {
      ライフ: ['energy.life.current', 'energy.life.max'],
      サニティ: ['energy.sanity.current', 'energy.sanity.max'],
      クレジット: ['energy.credit.current', 'energy.credit.max'],
    },
    values: {
      ...Object.fromEntries(HERO_SKILLS.map(([name, key]) => [name, `ability.${key}.value`])),
      ...Object.fromEntries(
        HERO_SKILLS.flatMap(([, key, skills]) =>
          skills.map((skill, index) => [skill, `skills.${key}.s${index + 1}.total`])
        )
      ),
    },
    rolls: [
      each(
        '技能',
        HERO_SKILLS.flatMap(([, , skills]) => [...skills]),
        (name) => `DLH{${name}} 【${name}】`
      ),
    ],
  },
  gehenna: {
    spent: { 生命力: 'battles.total.hp', 気力: 'battles.total.mp' },
    values: {
      筋力: 'abilities.strength.total',
      強靱力: 'abilities.toughness.total',
      敏捷力: 'abilities.agility.total',
      感覚: 'abilities.sense.total',
      精神力: 'abilities.mental.total',
      知力: 'abilities.intelligence.total',
      イニシアチブ: 'battles.total.ini',
      全力移動: 'battles.total.maxmove',
      戦闘移動: 'battles.total.battlemove',
    },
  },
  juin: {
    spent: { 命運: ['ability.fate', 'ability.maxfate'], 希望: 'ability.hope' },
    values: {
      体力: 'ability.physical',
      敏捷: 'ability.agility',
      知性: 'ability.intelligence',
      精神: 'ability.mind',
      幸運: 'ability.luck',
    },
  },
  kenzen: srs(
    { 命中: 'hit', 防御: 'dodge', 組手: 'magic', 受身: 'countermagic', 行動: 'action' },
    { 耐久: 'hp', 精神: 'mp' }
  ),
  krcry: {
    spent: { 理性: 'reason.value' },
    values: { 頭脳: 'ability.brain', 精神: 'ability.mind', 肉体: 'ability.body', 侵蝕初期値: 'erosion.initialvalue' },
  },
  lostrecord: {
    spent: { 電力: ['ability.electricpower.value', 'ability.electricpower.max'] },
    values: { 闘争: 'ability.struggle', 調和: 'ability.harmony', 生存: 'ability.survival' },
  },
  lostroyal: { spent: { 命数: 'hitpoint.value' } },
  lrq: nova({ CS: 'ability.cs' }),
  mar: srs(
    { 命中: 'hit', 回避: 'dodge', 心魂: 'magic', 魂魄: 'countermagic', 行動: 'action', 力場: 'fp' },
    { 耐久: 'hp', 精神: 'mp' }
  ),
  mglg: {
    spent: { 魔力: ['magic.value', 'magic.max'], 一時的魔力: 'magic.temp' },
    rising: ['一時的魔力'],
    values: { 階梯: 'base.level', 攻撃力: 'base.attack', 防御力: 'base.defense', 根源力: 'base.source' },
    rolls: [plain('', '2D6>=5 【判定】')],
  },
  mgr: srs(
    { 命中: 'hit', 回避: 'dodge', 砲撃: 'magic', 防壁: 'countermagic', 行動: 'action', 力場: 'fp' },
    { 耐久: 'hp', 感応: 'mp' }
  ),
  mnt: srs(
    { 命中: 'hit', 回避: 'dodge', 術操: 'magic', 抵抗: 'countermagic', 行動: 'action' },
    { 耐久: 'hp', 精神: 'mp' },
    {
      肉体: 'body',
      知覚: 'sense',
      意志: 'will',
      感応: 'sympathy',
      社会: 'society',
      縫製: 'sewing',
    }
  ),
  monobeast: { spent: { モラル: 'morals.value' } },
  mura: {
    spent: {
      活力: ['subability.vitality.current', 'subability.vitality.max'],
      行動力: ['subability.activity.current', 'subability.activity.max'],
    },
    values: {
      武力: 'ability.strength.normal',
      速度: 'ability.speed.normal',
      耐性: 'ability.resistance.normal',
      精度: 'ability.accuracy.normal',
      魅力: 'ability.charisma.normal',
    },
  },
  neginegi: {
    spent: {
      ヘルス: 'health.value',
      クロガネ: 'kurogane.value',
      スクラップ: 'scrap.value',
      イニシアティブ: 'initiative.value',
    },
    rising: ['クロガネ', 'スクラップ', 'イニシアティブ'],
  },
  satasupe: {
    values: {
      犯罪: 'base.abl.crime.value',
      生活: 'base.abl.life.value',
      恋愛: 'base.abl.love.value',
      教養: 'base.abl.culture.value',
      戦闘: 'base.abl.combat.value',
      肉体: 'base.gift.body.value',
      精神: 'base.gift.mind.value',
      反応力: 'base.power.initiative',
      攻撃力: 'base.power.attack',
      破壊力: 'base.power.destroy',
      戦闘力: 'base.power.total.value',
      性業値: 'base.emotion',
      装備限界: 'outfitstotal.limit',
    },
    rolls: [
      each(
        '能力値',
        ['犯罪', '生活', '恋愛', '教養', '戦闘', '肉体', '精神'],
        (name) => `{${name}}R>=5 【${name}判定】`
      ),
      each('性業値', ['性業値'], (name) => `SR{${name}} 【${name}判定】`),
    ],
  },
  skynauts: {
    spent: { 生命点: ['hitpoint.value', 'hitpoint.max'] },
    values: {
      技術: 'ability.technic',
      感覚: 'ability.sense',
      教養: 'ability.culture',
      身体: 'ability.body',
      移動力: 'move.point',
    },
  },
  skynauts2: {
    spent: { 生命点: ['hitpoint.value', 'hitpoint.max'] },
    values: {
      技術: 'ability.technic.value',
      感覚: 'ability.sense.value',
      教養: 'ability.culture.value',
      身体: 'ability.body.value',
    },
  },
  smbl: { spent: { 生命力: 'hitpoint.total' }, values: { レベル: 'base.level' } },
  tenka: srs(FANTASY_BATTLE, { 耐久: 'hp', 精神: 'mp' }),
  tgs: srs(
    { 命中: 'hit', 回避: 'dodge', 電脳: 'magic', 防壁: 'countermagic', 行動: 'action' },
    { 耐久: 'hp', 精神: 'mp' }
  ),
  tiw: {
    spent: {
      余裕: ['status.margin.value', 'status.margin.limit'],
      予算: ['status.budget.value', 'status.budget.limit'],
    },
    values: {
      移動: 'base.ability.move',
      格闘: 'base.ability.fight',
      射撃: 'base.ability.shooting',
      制作: 'base.ability.create',
      察知: 'base.ability.awareness',
      自制: 'base.ability.restraint',
    },
  },
  tnd: nova(),
  tnm: nova({ CS: 'ability.cs' }),
  tnx: nova({ CS: 'ability.cs' }),
  tsb2: srs(FANTASY_BATTLE, { 耐久: 'hp', 精神: 'mp' }),
  '2s': { spent: { 余裕: 'mental.margin' } },
};
