import { GameCharacter } from '@axe/domain/character/game-character';
import {
  ImportedCharacter,
  ImportedField,
  ImportedParam,
  ImportedSection,
  ImportedSkillTable,
  ImportedStatus,
} from '@axe/domain/character/import/imported-character';
import { ChatPalette, paletteVariableSite } from '@axe/domain/chat/chat-palette';
import { CHARACTER_REFERENCE, readReferenceName } from '@axe/domain/chat/chat-reference';
import { DEFAULT_CHAT_COLOR_CODES } from '@axe/domain/chat/constants';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementRole,
  DataElementType,
  DataElementViewMode,
} from '@axe/domain/data/data-element';
import { FORMATTED_TEXT } from '@axe/domain/data/formatted-text';
import { createSkillGapTableElement } from '@axe/domain/data/skill-gap-table';

const SECTION_RESOURCE = 'リソース';
const SECTION_PARAM = 'パラメータ';
const SECTION_PROFILE = 'プロフィール';
const GROUP_BASIC = '基本';

/** How many columns a table has at most to stand beside another section of the sheet. */
const WIDE_TABLE = 2;

/**
 * Builds a character piece out of the imported model, and nothing else.
 * It follows the same rules as the default template factory, and asks for nothing to be injected.
 * The picture arrives as an identifier already in storage; resolving it belongs to the layer above.
 */
export class ImportedCharacterFactory {
  /**
   * Builds and initializes a new character piece from the imported model, showing a picture already
   * in storage.
   *
   * Resources, parameters, notes and the source link, the system's own sections and skill tables,
   * the chat colour and the palette with its dice bot all go onto the sheet. The piece is not
   * placed on a table.
   */
  static create(imported: ImportedCharacter, imageIdentifier: string): GameCharacter {
    const character = new GameCharacter();
    character.createDataElements();
    character.initialize();
    ImportedCharacterFactory.build(character, imported, imageIdentifier);
    return character;
  }

  private static build(character: GameCharacter, imported: ImportedCharacter, imageIdentifier: string): void {
    character.createDataElements();

    const name = imported.name.trim() === '' ? 'インポートキャラクター' : imported.name.trim();
    const size = imported.size >= 1 ? imported.size : 1;

    character.commonDataElement!.appendChild(DataElement.create('name', name, {}, `name_${character.identifier}`));
    character.commonDataElement!.appendChild(DataElement.create('size', size, {}, `size_${character.identifier}`));
    character.commonDataElement!.appendChild(DataElement.create('altitude', 0, {}, `altitude_${character.identifier}`));

    const imageIdentifierElement = character.imageDataElement!.getFirstElementByName('imageIdentifier');
    if (imageIdentifierElement) imageIdentifierElement.value = imageIdentifier;

    const usedNames = new Set<string>();
    ImportedCharacterFactory.appendStatuses(character, imported.statuses, usedNames);
    ImportedCharacterFactory.appendParams(character, imported, usedNames);
    ImportedCharacterFactory.writeSections(character, imported.sections);
    ImportedCharacterFactory.appendSkillTables(character, imported.skillTables);

    if (imported.color !== '') character.chatColorCode = [imported.color, ...DEFAULT_CHAT_COLOR_CODES];

    character.addExtendData();
    ImportedCharacterFactory.appendChatPalette(character, imported);
  }

  private static appendStatuses(character: GameCharacter, statuses: ImportedStatus[], usedNames: Set<string>): void {
    if (statuses.length === 0) return;
    const section = ImportedCharacterFactory.createSection(character, SECTION_RESOURCE);
    const group = ImportedCharacterFactory.createGroup(character, GROUP_BASIC, SECTION_RESOURCE);
    section.appendChild(group);

    for (const status of statuses) {
      const fieldName = ImportedCharacterFactory.uniqueName(status.label, usedNames);
      group.appendChild(
        DataElement.create(fieldName, status.max, {
          [DataElementAttribute.ROLE]: DataElementRole.FIELD,
          [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.RESOURCE,
          type: DataElementType.NUMBER_RESOURCE,
          currentValue: String(status.value),
          ...(status.rises ? { [DataElementAttribute.OVER_RESOURCE]: 'true' } : {}),
        })
      );
    }
  }

  private static appendParams(character: GameCharacter, imported: ImportedCharacter, usedNames: Set<string>): void {
    const fields: ImportedParam[] = [...imported.params];
    if (imported.initiative != null) {
      fields.unshift({ label: 'イニシアチブ', value: String(imported.initiative) });
    }

    const hasParamFields = fields.length > 0;
    const hasProfileFields = imported.memo.trim() !== '' || imported.externalUrl.trim() !== '';
    if (!hasParamFields && !hasProfileFields) return;

    if (hasParamFields) {
      const section = ImportedCharacterFactory.createSection(character, SECTION_PARAM);
      const group = ImportedCharacterFactory.createGroup(character, GROUP_BASIC, SECTION_PARAM);
      section.appendChild(group);
      for (const field of fields) {
        const fieldName = ImportedCharacterFactory.uniqueName(field.label, usedNames);
        const numeric = field.value.trim() !== '' && Number.isFinite(Number(field.value));
        group.appendChild(
          DataElement.create(fieldName, numeric ? Number(field.value) : field.value, {
            [DataElementAttribute.ROLE]: DataElementRole.FIELD,
            [DataElementAttribute.FIELD_TYPE]: numeric ? DataElementFieldType.NUMBER : DataElementFieldType.TEXT,
          })
        );
      }
    }

    if (hasProfileFields) {
      const section = ImportedCharacterFactory.createSection(character, SECTION_PROFILE);
      section.setAttribute('cs-colspan', '2');
      const group = ImportedCharacterFactory.createGroup(character, GROUP_BASIC, SECTION_PROFILE);
      section.appendChild(group);

      if (imported.memo.trim() !== '') {
        group.appendChild(
          DataElement.create(ImportedCharacterFactory.uniqueName('メモ', usedNames), imported.memo, {
            [DataElementAttribute.ROLE]: DataElementRole.FIELD,
            [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.LONG_TEXT,
            type: DataElementType.NOTE,
          })
        );
      }
      if (imported.externalUrl.trim() !== '') {
        group.appendChild(
          DataElement.create(ImportedCharacterFactory.uniqueName('参照元', usedNames), imported.externalUrl.trim(), {
            [DataElementAttribute.ROLE]: DataElementRole.FIELD,
            [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.TEXT,
          })
        );
      }
    }
  }

  /**
   * Spreads the system's own data, such as the skills, combos and weapons, into sections, groups and fields on the sheet.
   * Each element takes a generated identifier, so many fields of one name do not collide. Answers the sections written,
   * one with nothing in it left out.
   */
  static writeSections(character: GameCharacter, sections: readonly ImportedSection[]): DataElement[] {
    const written: DataElement[] = [];
    for (const section of sections) {
      if (section.groups.length === 0) continue;
      const sectionElement = DataElement.create(section.label, '', {
        [DataElementAttribute.ROLE]: DataElementRole.SECTION,
      });
      const columns = new Set(section.groups.flatMap((group) => group.fields.map((field) => field.label)));
      sectionElement.setAttribute('cs-colspan', section.table && columns.size > WIDE_TABLE ? 'full' : '2');
      if (section.table) sectionElement.setViewMode(DataElementViewMode.TABLE);
      character.detailDataElement!.appendChild(sectionElement);
      written.push(sectionElement);

      for (const group of section.groups) {
        const groupElement = DataElement.create(group.label, '', {
          [DataElementAttribute.ROLE]: DataElementRole.GROUP,
        });
        sectionElement.appendChild(groupElement);
        for (const field of group.fields) {
          groupElement.appendChild(ImportedCharacterFactory.createImportedField(field));
        }
        // A row of a table needs a cell to be one, and a single row without any keeps the rest from being a table.
        if (section.table && group.fields.length === 0 && columns.size > 0) {
          const [column] = columns;
          groupElement.appendChild(
            ImportedCharacterFactory.createImportedField({ label: column, value: '', kind: 'text' })
          );
        }
      }
    }
    return written;
  }

  /**
   * Spreads the gapped skill table of those systems into a section shown as a table of checks.
   * It reuses the existing builder, so the shape matches the skill table of the sample character.
   */
  private static appendSkillTables(character: GameCharacter, skillTables: ImportedSkillTable[]): void {
    for (const skillTable of skillTables) {
      if (skillTable.categories.length === 0) continue;
      character.detailDataElement!.appendChild(
        createSkillGapTableElement({
          name: skillTable.name,
          categories: skillTable.categories,
          skillsByCategory: skillTable.skillsByCategory,
          checked: skillTable.checked,
          gaps: skillTable.gaps,
          rowNames: skillTable.rowNames,
          idSuffix: character.identifier,
        })
      );
    }
  }

  private static createImportedField(field: ImportedField): DataElement {
    const attributes: Record<string, string | number> = {
      [DataElementAttribute.ROLE]: DataElementRole.FIELD,
    };
    if (field.kind === 'number') {
      attributes[DataElementAttribute.FIELD_TYPE] = DataElementFieldType.NUMBER;
    } else if (field.kind === 'note') {
      attributes[DataElementAttribute.FIELD_TYPE] = DataElementFieldType.LONG_TEXT;
      attributes['type'] = DataElementType.NOTE;
      if (field.formatted) attributes[DataElementAttribute.TEXT_FORMAT] = FORMATTED_TEXT;
    } else if (field.kind === 'check') {
      attributes[DataElementAttribute.FIELD_TYPE] = DataElementFieldType.CHECK;
    } else {
      attributes[DataElementAttribute.FIELD_TYPE] = DataElementFieldType.TEXT;
    }
    return DataElement.create(field.label, field.value, attributes);
  }

  private static appendChatPalette(character: GameCharacter, imported: ImportedCharacter): void {
    const palette = new ChatPalette(`ChatPalette_${character.identifier}`);
    if (imported.dicebot.trim() !== '') palette.dicebot = imported.dicebot.trim();
    palette.setPalette(ImportedCharacterFactory.settleReferences(character, imported.commands.trim()));
    palette.initialize();
    character.appendChild(palette);
  }

  /**
   * The palette with each reference to the sheet written so that it reads the item it means, and as short as it
   * can be: by name alone where nothing else on the sheet goes by it, and otherwise by its path. A name more
   * than one item goes by, as a weapon named like an ability, means the resource or the parameter, and where
   * neither goes by it the first on the sheet, which is where a system's own numbers come before the rest. One that
   * leads nowhere, one set by the palette itself and one read from a target are left as written.
   */
  private static settleReferences(character: GameCharacter, commands: string): string {
    const sheet = character.rootDataElement;
    if (!sheet) return commands;
    const ownValues = [SECTION_RESOURCE, SECTION_PARAM].map((section) => [section, GROUP_BASIC]);
    const setHere = new Set(commands.split('\n').flatMap((line) => paletteVariableSite(line)?.name ?? []));
    const find = DataElement.elementFinderOn(sheet);
    return commands.replace(CHARACTER_REFERENCE, (reference: string, raw: string) => {
      const { name, useMax } = readReferenceName(raw);
      if (/^[tTｔＴ]/.test(reference) || setHere.has(name)) return reference;
      const meant =
        find(name) ??
        ownValues.map((path) => find(DataElement.joinReferencePath([...path, name]))).find((element) => element) ??
        character.detailDataElement?.getFirstElementByName(name) ??
        null;
      if (!meant) return reference;
      const shortest = [name, meant.name.trim(), DataElement.formatReferencePath(meant)]
        .filter((written) => find(written) === meant)
        .sort((a, b) => a.length - b.length)[0];
      return `{${shortest ?? name}${useMax ? '^' : ''}}`;
    });
  }

  private static createSection(character: GameCharacter, name: string): DataElement {
    const section = DataElement.create(
      name,
      '',
      { [DataElementAttribute.ROLE]: DataElementRole.SECTION },
      `${name}_${character.identifier}`
    );
    character.detailDataElement!.appendChild(section);
    return section;
  }

  private static createGroup(character: GameCharacter, name: string, sectionName: string): DataElement {
    return DataElement.create(
      name,
      '',
      { [DataElementAttribute.ROLE]: DataElementRole.GROUP },
      `${sectionName}_${name}_${character.identifier}`
    );
  }

  private static uniqueName(label: string, usedNames: Set<string>): string {
    const base = label.trim() === '' ? '項目' : label.trim();
    let name = base;
    let counter = 2;
    while (usedNames.has(name)) {
      name = `${base}_${counter}`;
      counter++;
    }
    usedNames.add(name);
    return name;
  }
}
