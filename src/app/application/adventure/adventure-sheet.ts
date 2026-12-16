import { RulesWords, signed } from '@axe/application/adventure/rules-words';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { markRulesField } from '@axe/domain/adventure/rules-fields';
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
import {
  ABILITIES,
  CELLS_OF_SIZE,
  type Creature,
  type CreatureAction,
  modifierOf,
} from '@axe/domain/rules5e/rules-data';

const GROUP = 'feature.dungeonRun.sheet';

/** What a cell measures in feet, by which the speeds of the books are told in cells. */
const FEET_A_CELL = 5;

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
  };
  const piece = ImportedCharacterFactory.create(
    {
      ...createEmptyImportedCharacter('udonarium'),
      name,
      size: CELLS_OF_SIZE[creature.size],
      statuses: [{ label: label.hp, value: creature.hp, max: creature.hp }],
      params: [
        { label: label.ac, value: `${creature.ac}` },
        { label: label.initiative, value: `${creature.initiative}` },
        { label: label.speed, value: `${Math.floor(creature.speed.walk / FEET_A_CELL)}` },
      ],
      sections: [abilitiesOf(creature, t, words), ...doingsOf(creature, t, words)],
      commands: paletteOf(creature, t, words),
    },
    imageIdentifier
  );
  const root = piece.rootDataElement;
  for (const field of ['hp', 'ac', 'initiative', 'speed'] as const) {
    const element = root && DataElement.findElementByReference(root, label[field]);
    if (!element) continue;
    markRulesField(element, field);
    if (field === 'hp') dressGauge(element);
    if (field === 'speed') element.setAttribute(DataElementAttribute.UNIT, t(`${GROUP}.cells`));
  }
  piece.rulesKey = writeRulesKey(key);
  return piece;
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
        fields: [{ label: t(`${GROUP}.saves`), value: saves, kind: 'text' }, ...moreOf(creature, t, words)],
      },
    ],
  };
}

/** What else of a creature a fight may turn on, a line each, those it has nothing to say in left out. */
function moreOf(creature: Creature, t: TranslateFn, words: RulesWords): ImportedField[] {
  const kinds = (list: readonly string[] | undefined): string =>
    (list ?? [])
      .map((one) => (one === 'nonmagical' ? t(`${GROUP}.nonmagical`) : words.damage(one as never)))
      .join(t(`${GROUP}.comma`));
  const senses = Object.entries(creature.senses ?? {}).map(([sense, feet]) => t(`${GROUP}.sense.${sense}`, { feet }));
  const skills = Object.entries(creature.skills ?? {}).map(([skill, bonus]) => `${words.skill(skill)}${signed(bonus)}`);
  const lines: readonly (readonly [string, string])[] = [
    ['skills', skills.join(' ')],
    ['senses', [...senses, t(`${GROUP}.passive`, { value: creature.passivePerception })].join(t(`${GROUP}.comma`))],
    ['resists', kinds(creature.resists)],
    [
      'immune',
      [kinds(creature.immune), ...(creature.conditionImmune ?? []).map((one) => words.condition(one))]
        .filter((one) => one)
        .join(t(`${GROUP}.comma`)),
    ],
    ['vulnerable', kinds(creature.vulnerable)],
  ];
  return lines
    .filter(([, value]) => value !== '')
    .map(([label, value]) => ({ label: t(`${GROUP}.${label}`), value, kind: 'text' }));
}

function doingsOf(creature: Creature, t: TranslateFn, words: RulesWords): ImportedSection[] {
  const entry = (name: string, line: string, text: string): string =>
    [t(`${GROUP}.${line ? 'entry' : 'bareEntry'}`, { name, line }), text].filter((one) => one).join('\n');
  const traits = (creature.traits ?? []).map(({ name, text }) => entry(words.trait(name), '', text));
  const told = (list: readonly CreatureAction[] | undefined) =>
    (list ?? []).map((action) => {
      const limit = words.limit(action);
      const name = words.action(action.name);
      return entry(limit ? t(`${GROUP}.limited`, { name, limit }) : name, words.line(action), action.text);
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
    .map(([label, lines]) => ({ label: t(`${GROUP}.${label}`), value: lines.join('\n'), kind: 'note' }));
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
  return lines.join('\n');
}
