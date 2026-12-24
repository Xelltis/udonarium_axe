import { callingsTold, originOf } from '@axe/application/adventure/pick-names';
import { RulesWords, signed } from '@axe/application/adventure/rules-words';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import {
  markRulesField,
  markRulesSection,
  RULES_FIELDS,
  rulesFieldOf,
  rulesSectionsOf,
  unmarkRulesField,
} from '@axe/domain/adventure/rules-fields';
import { type RulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import type { GameCharacter } from '@axe/domain/character/game-character';
import {
  createEmptyImportedCharacter,
  type ImportedField,
  type ImportedSection,
  paletteWords,
} from '@axe/domain/character/import/imported-character';
import { ImportedCharacterFactory } from '@axe/domain/character/import/imported-character-factory';
import { DataElement, DataElementAttribute } from '@axe/domain/data/data-element';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { PASSIVE_SHIFT } from '@axe/domain/rules5e/conditions';
import { sizeMet } from '@axe/domain/rules5e/own-shapes';
import {
  ABILITIES,
  CELLS_OF_SIZE,
  type Creature,
  type CreatureAction,
  modifierOf,
  proficiencyOf,
  STEEL,
} from '@axe/domain/rules5e/rules-data';
import { versedChecksOf } from '@axe/domain/rules5e/versed';
import { walkOf } from '@axe/domain/rules5e/wearing';

const GROUP = 'feature.dungeonRun.sheet';

/** A creature's passive perception as its sheet has it, the more where it notices everything the better. */
function passiveOf({ passivePerception, traits = [] }: Creature): number {
  return passivePerception + (traits.some(({ boon }) => boon?.noticesWell === true) ? PASSIVE_SHIFT : 0);
}

/** What a sheet is written from besides the creature itself. */
export interface SheetAsked {
  readonly key: RulesKey;
  readonly name: string;
  /** The picture the piece is drawn as, already in the room's storage. */
  readonly imageIdentifier: string;
  readonly t: TranslateFn;
  readonly words: RulesWords;
}

/**
 * Makes a piece of a creature of the rules, with a sheet anybody can read and play it by hand from: its
 * hit points as a gauge, its armour class, initiative and speed in cells, its abilities, what it does,
 * and a chat palette with a line for each blow. Where it stands is for whoever asked to say.
 *
 * The numbers a fight reads and writes are marked for the rules, so that the piece goes on being played
 * by them however the sheet is renamed.
 */
export function makeCreaturePiece(
  creature: Creature,
  { key, name, imageIdentifier, t, words }: SheetAsked
): GameCharacter {
  const label = {
    hp: 'HP',
    ac: 'AC',
    initiative: t(`${GROUP}.initiative`),
    speed: t(`${GROUP}.speed`),
    order: t(`${GROUP}.order`),
  };
  const piece = ImportedCharacterFactory.create(
    {
      ...createEmptyImportedCharacter('udonarium'),
      name,
      size: CELLS_OF_SIZE[sizeMet(creature)],
      statuses: [{ label: label.hp, value: creature.hp, max: creature.hp }],
      params: [
        { label: label.ac, value: `${creature.ac}` },
        { label: label.initiative, value: `${creature.initiative}` },
        { label: label.speed, value: `${cellsOf(creature)}` },
        { label: label.order, value: '' },
      ],
      commands: paletteOf(creature, t, words),
    },
    imageIdentifier
  );
  const root = piece.rootDataElement;
  for (const field of RULES_FIELDS) {
    const element = root && DataElement.findElementByReference(root, label[field]);
    if (!element) continue;
    markRulesField(element, field);
    if (field === 'hp') dressGauge(element);
    if (field === 'speed') element.setAttribute(DataElementAttribute.UNIT, t(`${GROUP}.cells`));
  }
  writeSections(piece, creature, t, words);
  piece.rulesKey = writeRulesKey(key);
  return piece;
}

/**
 * Gives a character of somebody's own an item for what it rolls for who acts first, in a section of its
 * own, so that nothing of its sheet is written over. One copied off a piece the rules made has that item
 * already. {@link takeOrderItemAway} takes away what was given.
 */
export function addOrderItem(piece: GameCharacter, t: TranslateFn): void {
  const label = t(`${GROUP}.order`);
  const other = rulesFieldOf(piece, 'order');
  if (other?.name === label) return;
  if (other) unmarkRulesField(other, 'order');
  const fields: ImportedField[] = [{ label, value: '', kind: 'number' }];
  const [section] = ImportedCharacterFactory.writeSections(piece, [
    { label: t('feature.dungeonRun.title'), groups: [{ label: t(`${GROUP}.basic`), fields }] },
  ]);
  markRulesSection(section, 'lent');
  markRulesField(section.children[0].children[0], 'order');
}

/** Takes away what {@link addOrderItem} gave a piece. */
export function takeOrderItemAway(piece: GameCharacter): void {
  for (const section of rulesSectionsOf(piece, 'lent')) section.destroy();
}

/**
 * Writes the sheet of one who has grown: what they gained goes on top of what somebody may have changed by
 * hand, their hit points with it unless they are down, and whatever is told of them is told anew. The
 * lines of the palette that were not of the rules' making stay as they are, after those that are.
 * Answers the most hit points they had before it and have with it.
 */
export function growSheet(
  piece: GameCharacter,
  from: Creature,
  to: Creature,
  { key, t, words }: Pick<SheetAsked, 'key' | 't' | 'words'>
): { before: number; after: number } {
  const hp = rulesFieldOf(piece, 'hp');
  const before = Number(hp?.value) || from.hp;
  const after = before + to.hp - from.hp;
  if (hp) {
    const now = Number(hp.currentValue) || 0;
    hp.value = after;
    if (now > 0) hp.currentValue = now + after - before;
  }
  const ac = rulesFieldOf(piece, 'ac');
  if (ac) ac.value = (Number(ac.value) || from.ac) + to.ac - from.ac;
  const initiative = rulesFieldOf(piece, 'initiative');
  if (initiative) initiative.value = (Number(initiative.value) || 0) + to.initiative - from.initiative;
  const speed = rulesFieldOf(piece, 'speed');
  if (speed) speed.value = Math.max(0, (Number(speed.value) || 0) + cellsOf(to) - cellsOf(from));
  for (const section of rulesSectionsOf(piece)) section.destroy();
  writeSections(piece, to, t, words);

  const palette = piece.chatPalette;
  if (palette) {
    const told = new Set(paletteOf(from, t, words).split('\n'));
    const others = palette.getPalette().filter((line) => !told.has(line));
    palette.setPalette([paletteOf(to, t, words), ...others].join('\n'));
  }
  piece.rulesKey = writeRulesKey(key);
  return { before, after };
}

/** The cells a creature walks, as its sheet has them. */
function cellsOf(creature: Creature): number {
  return Math.floor(walkOf(creature) / FEET_A_CELL);
}

function writeSections(piece: GameCharacter, creature: Creature, t: TranslateFn, words: RulesWords): void {
  const sections = [abilitiesOf(creature, t, words), ...doingsOf(creature, t, words)];
  for (const section of ImportedCharacterFactory.writeSections(piece, sections)) markRulesSection(section);
}

function dressGauge(element: DataElement): void {
  for (const attribute of [
    DataElementAttribute.PIECE_GAUGE,
    DataElementAttribute.CHANGE_EFFECT,
    DataElementAttribute.CHANGE_SOUND,
  ]) {
    element.setAttribute(attribute, 'true');
  }
}

function abilitiesOf(creature: Creature, t: TranslateFn, words: RulesWords): ImportedSection {
  const scores: ImportedField[] = ABILITIES.map((ability, at) => ({
    label: words.ability(ability),
    value: creature.scores[at],
    kind: 'number',
  }));
  const saves = ABILITIES.map((ability, at) => `${words.ability(ability)}${signed(creature.saves[at])}`).join(' ');
  return {
    label: t(`${GROUP}.abilities`),
    groups: [
      { label: t(`${GROUP}.scores`), fields: scores },
      {
        label: t(`${GROUP}.more`),
        fields: moreOf(creature, saves, t, words),
      },
    ],
  };
}

/** What else of a creature a fight may turn on, a line each, those it has nothing to say in left out. */
function moreOf(creature: Creature, saves: string, t: TranslateFn, words: RulesWords): ImportedField[] {
  const kinds = (list: readonly string[] | undefined): string =>
    (list ?? []).map((one) => (one === 'nonmagical' ? ofSteel : words.damage(one as never))).join(t(`${GROUP}.comma`));
  const { hide, weakTo } = creature;
  const comma = t(`${GROUP}.comma`);
  const ofSteel = t(`${GROUP}.nonmagical`, {
    kinds: (hide?.of ?? STEEL).map((one) => words.damage(one)).join(t(`${GROUP}.dot`)),
    but: hide?.but ? t(`${GROUP}.but.${hide.but}`) : '',
  });
  const weak = weakTo
    ? t(`${GROUP}.weakTo.${weakTo.wielded}`, { kind: words.damage(weakTo.type), spell: words.spell('bless') })
    : '';
  const senses = Object.entries(creature.senses ?? {}).map(([sense, feet]) => t(`${GROUP}.sense.${sense}`, { feet }));
  const tongues = (creature.tongues ?? []).map((tongue) => t(`${GROUP}.tongue.${tongue}`));
  const skills = [
    ...Object.entries(creature.skills ?? {}).map(([skill, bonus]) => `${words.skill(skill)}${signed(bonus)}`),
    ...versedChecksOf(creature)
      .filter(({ better }) => !better)
      .map((one) => `${words.versedCheck(one)}${signed(one.bonus)}`),
  ];
  const tools = Object.entries(creature.tools ?? {}).map(([tool, bonus]) => `${words.skill(tool)}${signed(bonus)}`);
  const lines: readonly (readonly [string, string])[] = [
    ...(creature.origin
      ? [
          ['origin', originOf(creature.origin, t)] as const,
          ['level', t(`${GROUP}.levelIs`, { level: creature.cr, skill: signed(proficiencyOf(creature.cr)) })] as const,
          ...(creature.callings ? [['callings', callingsTold(creature, t)] as const] : []),
        ]
      : [['type', words.creatureType(creature.type)] as const]),
    ['acProne', creature.acProne === undefined ? '' : `${creature.acProne}`],
    ['saves', saves],
    ['skills', skills.join(' ')],
    ['tools', tools.join(' ')],
    ['senses', [...senses, t(`${GROUP}.passive`, { value: passiveOf(creature) })].join(t(`${GROUP}.comma`))],
    ['languages', tongues.join(t(`${GROUP}.comma`))],
    [
      'resists',
      [
        kinds(creature.resists),
        ...(creature.withstands ?? []).map((one) => t(`${GROUP}.butMagic`, { kind: words.damage(one) })),
      ]
        .filter((one) => one)
        .join(t(`${GROUP}.comma`)),
    ],
    [
      'immune',
      [kinds(creature.immune), ...(creature.conditionImmune ?? []).map((one) => words.condition(one))]
        .filter((one) => one)
        .join(t(`${GROUP}.comma`)),
    ],
    ['vulnerable', [kinds(creature.vulnerable), weak].filter((one) => one).join(comma)],
  ];
  return lines
    .filter(([, value]) => value !== '')
    .map(([label, value]) => ({ label: t(`${GROUP}.${label}`), value, kind: 'text' }));
}

function doingsOf(creature: Creature, t: TranslateFn, words: RulesWords): ImportedSection[] {
  const entry = (name: string, line: string, text: string): string =>
    [t(`${GROUP}.${line ? 'entry' : 'bareEntry'}`, { name, line }), text].filter((one) => one).join('\n');
  const traits = (creature.traits ?? []).map(({ name, text, dice, cantrips = [], deals }) => {
    const chosen = [...cantrips.map((id) => words.spell(id)), ...(deals ? [words.damage(deals)] : [])];
    return entry(words.trait(name), dice ?? chosen.join(t(`${GROUP}.comma`)), words.told(text));
  });
  const told = (list: readonly CreatureAction[] | undefined) =>
    (list ?? []).map((action) => {
      const limit = words.limit(action);
      const name = words.action(action.name);
      return entry(limit ? t(`${GROUP}.limited`, { name, limit }) : name, words.line(action), words.told(action.text));
    });
  const notes: readonly (readonly [string, readonly string[]])[] = [
    ['traits', traits],
    ['actions', told(creature.actions)],
    ['bonusActions', told(creature.bonus)],
    ['reactions', told(creature.reactions)],
    ['legendary', told(creature.legendary)],
  ];
  const fields: ImportedField[] = notes
    .filter(([, lines]) => lines.length > 0)
    .map(([label, lines]) => ({
      label: t(`${GROUP}.${label}`),
      value: lines.join('\n\n'),
      kind: 'note',
      formatted: true,
    }));
  if (fields.length < 1) return [];
  return [{ label: t(`${GROUP}.doings`), groups: [{ label: t(`${GROUP}.basic`), fields }] }];
}

function paletteOf(creature: Creature, t: TranslateFn, words: RulesWords): string {
  const lines = [`1d20${signed(creature.initiative)} ${t(`${GROUP}.initiative`)}`];
  for (const action of [...(creature.actions ?? []), ...(creature.bonus ?? [])]) {
    if (action.kind !== 'attack') continue;
    const name = paletteWords(words.action(action.name));
    lines.push(`1d20${signed(action.bonus)} ${name}`);
    for (const { dice, type } of action.hit?.damage ?? []) {
      const kind = type === 'same' || Array.isArray(type) ? '' : ` ${words.damage(type)}`;
      lines.push(`${dice} ${name}${kind}`);
    }
  }
  ABILITIES.forEach((ability, at) => {
    lines.push(`1d20${signed(modifierOf(creature.scores[at]))} ${words.ability(ability)}`);
    lines.push(`1d20${signed(creature.saves[at])} ${t(`${GROUP}.saveWith`, { ability: words.ability(ability) })}`);
  });
  for (const one of versedChecksOf(creature)) {
    lines.push(`${one.better ? '2d20kh1' : '1d20'}${signed(one.bonus)} ${paletteWords(words.versedCheck(one))}`);
  }
  return lines.join('\n');
}
