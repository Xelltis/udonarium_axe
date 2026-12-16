import { TestBed } from '@angular/core/testing';
import { makeCreaturePiece } from '@axe/application/adventure/adventure-sheet';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { TRANSLATE_FN, type TranslateFn } from '@axe/application/i18n/translate.token';
import { SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { type RulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { ADVENTURER_ROLES, adventurerOf } from '@axe/domain/rules5e/adventurers';
import { type Creature, RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';
import { TranslocoService } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';

describe('makeCreaturePiece', () => {
  let t: TranslateFn;
  let words: RulesWords;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTranslocoTesting() });
    t = TestBed.inject(TRANSLATE_FN);
    words = new RulesWords(t, rulesNames(), (id) => rulesShelf('5.2.1').spellOf(id));
  });

  function pieceOf(creature: Creature, key: RulesKey = { edition: '5.2.1', monster: creature.id }): GameCharacter {
    return makeCreaturePiece(creature, { key, name: words.creature(creature), imageIdentifier: 'face', t, words });
  }

  function valueOf(piece: GameCharacter, name: string): unknown {
    return DataElement.findElementByReference(piece.rootDataElement!, name)?.value;
  }

  it('writes a monster out as a piece anybody can play by hand', () => {
    const piece = pieceOf(rulesShelf('5.2.1').monster('ghoul'));

    expect([piece.name, piece.size, piece.rulesKey]).toEqual(['グール', 1, '5.2.1/ghoul']);
    expect([valueOf(piece, 'AC'), valueOf(piece, 'イニシアチブ'), valueOf(piece, '移動力')]).toEqual([12, 2, 6]);
    const hp = rulesFieldOf(piece, 'hp')!;
    expect([hp.name, Number(hp.value), Number(hp.currentValue), hp.getAttribute('cs-piece-gauge')]).toEqual([
      'HP',
      22,
      22,
      'true',
    ]);
    expect(valueOf(piece, '行動')).toContain(
      '■爪：近接命中+4、間合い5フィート、1d4+2斬撃、難易度10の耐久力セーヴ、失敗すると麻痺'
    );
    expect(valueOf(piece, '行動')).toContain('Constitution Saving Throw: DC 10');
    expect(valueOf(piece, '行動')).toContain('■連続攻撃：かみつきを2回');
    expect(valueOf(piece, '免疫')).toBe('毒、魅了、消耗、毒に侵されている');
    const palette = piece.chatPalette!.getPalette().map((line) => `${line}`);
    expect(palette).toContain('1d20+4 かみつき');
    expect(palette).toContain('1d6+2 かみつき 刺突');
    expect(palette).toContain('1d20-2 魅力セーヴ');
  });

  it('finds its numbers again by their marks, whatever the items are called', () => {
    const piece = pieceOf(rulesShelf('5.2.1').monster('skeleton'));
    rulesFieldOf(piece, 'ac')!.name = '守りの固さ';

    expect(Number(rulesFieldOf(piece, 'ac')!.value)).toBe(14);
    expect(Number(rulesFieldOf(piece, 'speed')!.value)).toBe(6);
    expect(Number(rulesFieldOf(piece, 'initiative')!.value)).toBe(3);
    expect(rulesFieldOf(new GameCharacter(), 'hp')).toBeNull();
  });

  it('spans as many cells as the creature does', () => {
    const { monster } = rulesShelf('5.2.1');
    expect(['rat', 'ogre', 'hill-giant', 'ancient-red-dragon'].map((id) => pieceOf(monster(id)).size)).toEqual([
      1, 2, 3, 4,
    ]);
  });

  it('has words for every adventurer and every monster of both editions, in every language', () => {
    const transloco = TestBed.inject(TranslocoService);
    for (const lang of SUPPORTED_LANGS) {
      transloco.setActiveLang(lang);
      for (const edition of RULES_EDITIONS) {
        const told = new RulesWords(t, lang === 'ja' ? rulesNames() : null, (id) => rulesShelf(edition).spellOf(id));
        const creatures = [
          ...rulesShelf(edition).monsters,
          ...ADVENTURER_ROLES.flatMap((role) => [1, 5].map((level) => adventurerOf(role, level, edition))),
        ];
        for (const creature of creatures) {
          const piece = makeCreaturePiece(creature, {
            key: { edition, monster: creature.id },
            name: told.creature(creature),
            imageIdentifier: '',
            t,
            words: told,
          });
          const written = [...namesAndValues(piece.detailDataElement!), ...piece.chatPalette!.getPalette()].join('\n');
          expect(written, `${lang} ${edition} ${creature.id}`).not.toMatch(/feature\.|undefined|NaN|\{\{/);
          expect(rulesFieldOf(piece, 'speed'), `${lang} ${creature.id}`).not.toBeNull();
          piece.destroy();
        }
        ObjectStore.instance.clearDeleteHistory();
      }
    }
  }, 60_000);

  it('writes what an adventurer is by the rules, for the level to be read back', () => {
    const key: RulesKey = { edition: '5.1', role: 'cleric', level: 3 };
    const piece = pieceOf(adventurerOf('cleric', 3, '5.1'), key);
    expect(piece.rulesKey).toBe(writeRulesKey(key));
    expect(piece.name).toBe('僧侶');
    expect(valueOf(piece, '技能')).toContain('宗教+');
    expect(valueOf(piece, '行動')).toContain('■呪文：難易度13・命中+5：聖なる炎、');
    expect(valueOf(piece, '行動')).toContain('■不死者を退ける（休憩ごとに1回）：周囲30フィート');
  });

  it('says how often something may be done', () => {
    const { monster } = rulesShelf('5.2.1');
    const dragon = pieceOf(monster('young-red-dragon'));
    expect(valueOf(dragon, '行動')).toContain('（1d6で5以上なら戻る）：30フィートの円錐、難易度17の敏捷力セーヴ');
  });
});

function namesAndValues(element: DataElement): string[] {
  return element.children.flatMap((child) =>
    child instanceof DataElement ? [child.name, `${child.value}`, ...namesAndValues(child)] : []
  );
}
