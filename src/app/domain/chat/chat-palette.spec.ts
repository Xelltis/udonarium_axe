import { TestBed } from '@angular/core/testing';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  aimsAtOnce,
  BuffPalette,
  ChatPalette,
  DiceTablePalette,
  evaluateCharacterReferences,
  paletteVariableSite,
  textTargetsCharacter,
  withoutAimMarks,
} from '@axe/domain/chat/chat-palette';
import { DataElement, DataElementFieldType } from '@axe/domain/data/data-element';
import { applyBuffEdit } from '@axe/domain/data/resource-edit-helpers';

describe('ChatPalette', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({});
  });

  describe('the defaults of the synchronised fields', () => {
    it('starts with the default dice bot', () => {
      const palette = new ChatPalette();
      palette.initialize();
      expect(palette.dicebot).toBe('DiceBot');
    });
  });

  describe('getPalette / setPalette', () => {
    it('reads the palette it is given', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('2d6+3\n1d20\nCC<=50');
      const lines = palette.getPalette();
      expect(lines).toContain('2d6+3');
      expect(lines).toContain('1d20');
      expect(lines).toContain('CC<=50');
    });

    it('returns nothing for an empty one', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('');
      expect(palette.getPalette()).toEqual(['']);
    });
  });

  describe('paletteLines', () => {
    it('returns the rows without the variable lines', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('2d6\n//HP=10\n1d20');
      const lines = palette.paletteLines;
      expect(lines).toHaveLength(2);
      expect(lines[0].palette).toBe('2d6');
      expect(lines[1].palette).toBe('1d20');
    });
  });

  describe('paletteVariables', () => {
    it('reads a line that defines a variable', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('//HP=10\n//MP=20\n2d6');
      const vars = palette.paletteVariables;
      expect(vars).toHaveLength(2);
      expect(vars[0].name).toBe('HP');
      expect(vars[0].value).toBe('10');
      expect(vars[1].name).toBe('MP');
      expect(vars[1].value).toBe('20');
    });

    it('reads the full-width forms of both marks', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('／／ATK＝5');
      const vars = palette.paletteVariables;
      expect(vars).toHaveLength(1);
      expect(vars[0].name).toBe('ATK');
      expect(vars[0].value).toBe('5');
    });
  });

  describe('paletteIndex', () => {
    it('reads a heading in one form', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('//---戦闘---\n2d6\n//---探索---\n1d100');
      const index = palette.paletteIndex;
      expect(index).toHaveLength(2);
      expect(index[0].name).toBe('戦闘');
      expect(index[1].name).toBe('探索');
    });

    it('reads one in another', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('◆技能\n1d100\n◆ステータス\n2d6');
      const index = palette.paletteIndex;
      expect(index).toHaveLength(2);
      expect(index[0].name).toBe('技能');
      expect(index[1].name).toBe('ステータス');
    });
  });

  describe('paletteMatch()', () => {
    it('finds a row holding a piece of text', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('2d6+3 攻撃\n1d20 命中\n2d6 ダメージ');
      const matches = palette.paletteMatch('2d6');
      expect(matches).toHaveLength(2);
    });
  });

  describe('paletteMatchLine()', () => {
    it('returns which row the nth match falls in', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('line0\nmatch1\nline2\nmatch2');
      expect(palette.paletteMatchLine('match', 0)).toBe(1);
      expect(palette.paletteMatchLine('match', 1)).toBe(3);
    });

    it('returns nothing when none matches', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('abc');
      expect(palette.paletteMatchLine('xyz', 0)).toBe(-1);
    });
  });

  describe('checkTargetCharacter()', () => {
    it('finds one form of the target pattern', () => {
      const palette = new ChatPalette();
      palette.initialize();
      expect(palette.checkTargetCharacter('2d6 t{ATK}')).toBe(true);
    });

    it('finds the other', () => {
      const palette = new ChatPalette();
      palette.initialize();
      expect(palette.checkTargetCharacter('T:ターゲット名')).toBe(true);
    });

    it('is false when there is none', () => {
      const palette = new ChatPalette();
      palette.initialize();
      expect(palette.checkTargetCharacter('2d6+3')).toBe(false);
    });
  });

  it('lists the headings, but not the lines that open a tab', () => {
    const palette = new ChatPalette();
    palette.initialize();
    palette.setPalette('◆◆戦闘\n◆攻撃\n2d6\n◆◆◆飾り');

    expect(palette.paletteIndex.map((index) => index.name)).toEqual(['攻撃', '◆◆飾り']);
  });

  it('lists the sub-headings among the headings, as the palette is drawn', () => {
    const palette = new ChatPalette();
    palette.initialize();
    palette.setPalette('■前\n◆戦闘\n■攻撃\n2d6');
    expect(palette.paletteIndex).toEqual([
      { name: '戦闘', line: 1 },
      { name: '攻撃', line: 2 },
    ]);

    palette.setPalette('■攻撃\n2d6');
    expect(palette.paletteIndex).toEqual([]);
  });

  describe('evaluate()', () => {
    it('expands the variables', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('//HP=10\n2d6+{HP}');
      const result = palette.evaluate('2d6+{HP}');
      expect(result).toBe('2d6+10');
    });

    it('expands one it does not know to nothing', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('2d6');
      const result = palette.evaluate('2d6+{UNDEFINED}');
      expect(result).toBe('2d6+');
    });

    it('keeps the number to beat for the line to fill in as it is sent, unless the palette names it', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('//生命抵抗=7\n2d+{生命抵抗}>={目標値}');

      expect(palette.evaluate('2d+{生命抵抗}>={目標値}')).toBe('2d+7>={目標値}');
      expect(palette.evaluate('2d>=t{目標値}')).toBe('2d>=');

      palette.setPalette('//目標値=10');
      expect(palette.evaluate('2d>={目標値}')).toBe('2d>=10');
    });

    it('keeps the count of pieces aimed at for the line to fill in as it is sent, unless the palette or the sheet names it', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('//消費={対象数}*2\n:MP-{消費}');

      expect(palette.evaluate(':MP-{消費} 2d6+{対象数}')).toBe(':MP-{対象数}*2 2d6+{対象数}');
      expect(palette.evaluate('2d6+t{対象数}')).toBe('2d6+');

      const sheet = DataElement.create('character', '');
      sheet.appendChild(DataElement.create('対象数', 5, {}));
      expect(palette.evaluate('2d6+{対象数}', sheet)).toBe('2d6+5');

      palette.setPalette('//対象数=4');
      expect(palette.evaluate('2d6+{対象数}', sheet)).toBe('2d6+4');
    });

    it('keeps the count of pieces aimed at in a line typed into chat, even where it is joined onto a roll', () => {
      expect(evaluateCharacterReferences('2d+10{対象数} {知らない}', null).text).toBe('2d+10{対象数} {知らない}');
      expect(evaluateCharacterReferences('2d+10{知らない}', null).text).toBe('2d+10');
    });

    it('adds a buff appended to a roll where the sheet wears it, and leaves it out where it does not', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('2d+10{加護}');
      const sheet = DataElement.create('character', '');
      sheet.appendChild(DataElement.create('加護', 3, { type: 'numberResource', currentValue: '+10' }));

      expect(palette.evaluate('2d+10{加護}', sheet)).toBe('2d+10+10');
      expect(palette.evaluate('2d+10{加護}', DataElement.create('character', ''))).toBe('2d+10');
    });

    it('builds the name of a reference out of another one, filling in the inner one first', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('//属性=火\n2d6+{{武器}威力} {{属性}耐性}');
      const sheet = DataElement.create('character', '');
      sheet.appendChild(DataElement.create('武器', 'ロングソード'));
      sheet.appendChild(DataElement.create('ロングソード威力', '7'));
      sheet.appendChild(DataElement.create('火耐性', '3'));

      expect(palette.evaluate('2d6+{{武器}威力} {{属性}耐性}', sheet)).toBe('2d6+7 3');
    });

    it('works from a row as well', () => {
      const palette = new ChatPalette();
      palette.initialize();
      palette.setPalette('//ATK=5\n2d6+{ATK}');
      const lines = palette.paletteLines;
      const attackLine = lines.find((l) => l.palette.includes('ATK'));
      if (attackLine) {
        const result = palette.evaluate(attackLine);
        expect(result).toBe('2d6+5');
      }
    });

    it('expands by the full path where two variables share a short name', () => {
      const palette = new ChatPalette();
      palette.initialize();
      const detail = DataElement.create('detail', '');
      const section = DataElement.create('戦闘特技', '');
      const skillA = DataElement.create('最終能力', '');
      const skillB = DataElement.create('Lv1', '');
      const nameA = DataElement.create('名称', 'オーバークリエイト');
      const nameB = DataElement.create('名称', 'ストラグチャアタック');
      detail.appendChild(section);
      section.appendChild(skillA);
      section.appendChild(skillB);
      skillA.appendChild(nameA);
      skillB.appendChild(nameB);

      expect(palette.evaluate('{名称}', detail)).toBe('');
      expect(palette.evaluate('{戦闘特技/最終能力/名称}', detail)).toBe('オーバークリエイト');
      expect(palette.evaluate('{戦闘特技/Lv1/名称}', detail)).toBe('ストラグチャアタック');
    });

    it('gathers a reference to an image field as an attached picture', () => {
      const palette = new ChatPalette();
      palette.initialize();
      const detail = DataElement.create('detail', '');
      const profile = DataElement.create('プロフィール', '');
      const basic = DataElement.create('基本', '');
      const image = DataElement.create('参考画像', 'image-stamp-id', { fieldType: DataElementFieldType.IMAGE });
      detail.appendChild(profile);
      profile.appendChild(basic);
      basic.appendChild(image);

      const result = palette.evaluateWithAttachments('確認 {プロフィール/基本/参考画像}', detail);

      expect(result.text).toBe('確認 ');
      expect(result.attachmentImageIdentifiers).toEqual(['image-stamp-id']);
      expect(palette.evaluate('確認 {プロフィール/基本/参考画像}', detail)).toBe('確認 image-stamp-id');
    });
  });

  describe('BuffPalette / DiceTablePalette', () => {
    it('the buff palette is a palette', () => {
      const bp = new BuffPalette();
      bp.initialize();
      expect(bp).toBeInstanceOf(ChatPalette);
    });

    it('the table palette is one too', () => {
      const dtp = new DiceTablePalette();
      dtp.initialize();
      expect(dtp).toBeInstanceOf(ChatPalette);
    });
  });

  describe('evaluateCharacterReferences()', () => {
    function makeCharacter(withPalette: boolean, hp = '13'): GameCharacter {
      const character = new GameCharacter();
      character.initialize();
      character.createDataElements();
      const detail = DataElement.create('detail', '');
      const status = DataElement.create('ステータス', '');
      status.appendChild(DataElement.create('HP', hp));
      detail.appendChild(status);
      character.rootDataElement?.appendChild(detail);

      if (withPalette) {
        const palette = new ChatPalette();
        palette.initialize();
        palette.setPalette('//ATK=7\n2d6+{ATK}');
        character.appendChild(palette);
      }
      return character;
    }

    it('reads the sheet of a piece that keeps no palette', () => {
      const character = makeCharacter(false);

      expect(evaluateCharacterReferences('2d6+{HP}', character).text).toBe('2d6+13');
    });

    it('reads the variables of a piece that keeps one', () => {
      const character = makeCharacter(true);

      expect(evaluateCharacterReferences('2d6+{ATK}', character).text).toBe('2d6+7');
    });

    it('reads the piece it is aimed at through t{}', () => {
      const speaker = makeCharacter(false);
      const target = makeCharacter(false, '4');

      expect(evaluateCharacterReferences('{HP} t{HP}', speaker, target).text).toBe('13 4');
    });

    it('builds the name of a reference out of another one, from the speaker or from the target', () => {
      const speaker = makeCharacter(true);
      speaker.detailDataElement!.appendChild(DataElement.create('部位', 'ステータス'));
      const target = makeCharacter(false, '4');

      expect(evaluateCharacterReferences('{{部位}/HP} t{{部位}/HP}', speaker, target).text).toBe('13 4');
    });

    describe('a buff named where a number is worked out', () => {
      function wearing(character: GameCharacter, command: string): GameCharacter {
        character.addBuffDataElement();
        applyBuffEdit({ command, object: character, targeted: false }, character);
        return character;
      }

      it('lends the number its note carries, to the amount the target is hit for', () => {
        const attacker = wearing(makeCharacter(false), '&練技/攻撃+2/3');
        const target = wearing(makeCharacter(false, '4'), '&守り/防護+3/3');

        expect(evaluateCharacterReferences('t:HP-{練技}', attacker, target).text).toBe('t:HP-2');
        expect(evaluateCharacterReferences('t:HP-({HP}+{練技}-t{守り})', attacker, target).text).toBe('t:HP-(13+2-3)');
      });

      it('brackets a number below nought after an operator, and keeps the sign of one joined on', () => {
        const cursed = wearing(wearing(makeCharacter(false), '&呪い/攻撃-1/3'), '&加護/+10/3');

        expect(evaluateCharacterReferences(':HP+{呪い}', cursed).text).toBe(':HP+(-1)');
        expect(evaluateCharacterReferences('2d6+10{加護}', cursed).text).toBe('2d6+10+10');
      });

      it('joins on a number written without a sign with a plus, so it is not run into the one before', () => {
        const guarded = wearing(makeCharacter(false), '&加護/防護3/3');

        expect(evaluateCharacterReferences('2d6+10{加護}', guarded).text).toBe('2d6+10+3');
        expect(evaluateCharacterReferences(':HP-10{加護}', guarded).text).toBe(':HP-10+3');
      });

      it('lends the number as it is where it stands inside a number of its own, after a letter or a mark', () => {
        const guarded = wearing(makeCharacter(false), '&加護/防護3/3');

        expect(evaluateCharacterReferences('2d{加護}', guarded).text).toBe('2d3');
        expect(evaluateCharacterReferences('K20@{加護}', guarded).text).toBe('K20@3');
        expect(evaluateCharacterReferences('choice[{加護},x]', guarded).text).toBe('choice[3,x]');
      });

      it('lends a number with a plus inside a number of its own without the plus', () => {
        const guarded = wearing(makeCharacter(false), '&加護/防護+3/3');

        expect(evaluateCharacterReferences('2d{加護}', guarded).text).toBe('2d3');
        expect(evaluateCharacterReferences('K20@{加護}', guarded).text).toBe('K20@3');
      });

      it('lends a roll its note carries, dice and all, to the roll the line starts with', () => {
        const blessed = wearing(makeCharacter(false), '&ブレス/+1d4/10');

        expect(evaluateCharacterReferences('1d20+5{ブレス}', blessed).text).toBe('1d20+5+1d4');
        expect(evaluateCharacterReferences('1d20+5+{ブレス}', blessed).text).toBe('1d20+5+1d4');
        expect(evaluateCharacterReferences(':HP-{ブレス}', blessed).text).toBe(':HP-1d4');
      });

      it('brackets a note of more than one term after an operator, so the operator takes all of it', () => {
        const blessed = wearing(wearing(makeCharacter(false), '&祝福/+1d4+1/3'), '&呪い/-1d4/3');

        expect(evaluateCharacterReferences('2d6-{祝福}', blessed).text).toBe('2d6-(1d4+1)');
        expect(evaluateCharacterReferences(':HP-{祝福}', blessed).text).toBe(':HP-(1d4+1)');
        expect(evaluateCharacterReferences('2d6+10{祝福}', blessed).text).toBe('2d6+10+1d4+1');
        expect(evaluateCharacterReferences('2d6+{呪い}', blessed).text).toBe('2d6+(-1d4)');
        expect(evaluateCharacterReferences('2d6+10{呪い}', blessed).text).toBe('2d6+10-1d4');
      });

      it('lends the number in a roll repeated by a count before it', () => {
        const attacker = wearing(makeCharacter(false), '&練技/攻撃+2/3');

        expect(evaluateCharacterReferences('3 2d6+{練技}', attacker).text).toBe('3 2d6+2');
      });

      it('reads the words of the note in the text a > command writes, which is no number', () => {
        const cursed = wearing(makeCharacter(false), '&呪い/攻撃-1/3');

        expect(evaluateCharacterReferences(':メモ>状態-{呪い}', cursed).text).toBe(':メモ>状態-攻撃-1');
      });

      it('lends the number in a roll that a stamp put right after it ends, as a space would', () => {
        const guarded = wearing(makeCharacter(false), '&加護/防護3/3');

        expect(evaluateCharacterReferences('2d6+{加護}［x:seal:ok］ 攻撃', guarded).text).toBe(
          '2d6+3［x:seal:ok］ 攻撃'
        );
      });

      it('takes a note with no number as nought after an operator, and as nothing joined on', () => {
        const poisoned = wearing(wearing(makeCharacter(false), '&毒/苦しい/3'), '&加護/攻撃+0/3');

        expect(evaluateCharacterReferences('2d6+{加護}', poisoned).text).toBe('2d6+0');
        expect(evaluateCharacterReferences(':HP-{毒}', poisoned).text).toBe(':HP-0');
        expect(evaluateCharacterReferences('2d6+10{加護}', poisoned).text).toBe('2d6+10');
      });

      it('still reads the words of the note anywhere else in the line', () => {
        const attacker = wearing(makeCharacter(false), '&練技/攻撃+2/3');

        expect(evaluateCharacterReferences('2d6 {練技}が効いている', attacker).text).toBe('2d6 攻撃+2が効いている');
      });
    });

    describe('what the target gives whoever aims at it', () => {
      function wearing(character: GameCharacter, command: string): GameCharacter {
        character.addBuffDataElement();
        applyBuffEdit({ command, object: character, targeted: false }, character);
        return character;
      }

      it("adds a 相手の buff of the target's to the speaker's value in a number worked out, and only aimed at it", () => {
        const speaker = makeCharacter(false);
        const weak = wearing(makeCharacter(false, '4'), '&!弱点/相手の HP+2/none');
        const plain = makeCharacter(false, '4');

        expect(evaluateCharacterReferences('2d6+{HP}', speaker, weak).text).toBe('2d6+15');
        expect(evaluateCharacterReferences('2d6+{HP}', speaker, plain).text).toBe('2d6+13');
        expect(evaluateCharacterReferences('2d6+{HP}', speaker).text).toBe('2d6+13');
        expect(weak.rootDataElement?.getFirstElementByName('HP')?.value).toBe('4');
      });

      it('adds up the 相手の items of every buff, a plain buff and those of several at once among them', () => {
        const speaker = makeCharacter(false);
        const weak = wearing(
          wearing(makeCharacter(false, '4'), '&!弱点/相手の物理特攻+2,相手の命中修正+1/none'),
          '&看破/相手の物理特攻+1'
        );

        expect(evaluateCharacterReferences('k20+{物理特攻}', speaker, weak).text).toBe('k20+3');
        expect(evaluateCharacterReferences('2d6+{命中修正}', speaker, weak).text).toBe('2d6+1');
      });

      it('brackets a sum below nought after an operator, joins one on with its sign, and leaves words alone', () => {
        const speaker = makeCharacter(false);
        const tough = wearing(makeCharacter(false, '4'), '&硬い/相手の HP-20/none');

        expect(evaluateCharacterReferences('2d6+{HP}', speaker, tough).text).toBe('2d6+(-7)');
        expect(evaluateCharacterReferences('2d6+10{HP}', speaker, tough).text).toBe('2d6+10-7');
        expect(evaluateCharacterReferences('2d6 {HP}', speaker, tough).text).toBe('2d6 13');
      });
    });

    it('leaves the line alone when nobody is speaking it', () => {
      expect(evaluateCharacterReferences('2d6+{HP}', null).text).toBe('2d6+{HP}');
    });

    it('leaves what it cannot fill in rather than eating it', () => {
      const character = makeCharacter(false);

      expect(evaluateCharacterReferences('やった{歓喜}', character).text).toBe('やった{歓喜}');
    });

    it('adds a buff appended to a roll, carrying its own sign, where the piece wears it', () => {
      const character = makeCharacter(false);
      character.rootDataElement
        ?.getFirstElementByName('detail')
        ?.appendChild(DataElement.create('加護', 3, { type: 'numberResource', currentValue: '+10' }));

      expect(evaluateCharacterReferences('2d+10{加護}', character).text).toBe('2d+10+10');
    });

    it('leaves out a buff appended to a roll where the piece does not wear it, so the roll still goes', () => {
      const character = makeCharacter(false);

      expect(evaluateCharacterReferences('2d+10{加護}', character).text).toBe('2d+10');
      expect(evaluateCharacterReferences('2d+10{加護}{祝福} 攻撃', character).text).toBe('2d+10 攻撃');
      expect(evaluateCharacterReferences('CC<=(50){加護}', character).text).toBe('CC<=(50)');
    });

    it('still leaves what it cannot fill in where a roll waits on it, a letter runs into it, or words hold it', () => {
      const character = makeCharacter(false);

      expect(evaluateCharacterReferences('2d6+{攻撃力}', character).text).toBe('2d6+{攻撃力}');
      expect(evaluateCharacterReferences('2D{面数}', character).text).toBe('2D{面数}');
      expect(evaluateCharacterReferences('2d6 やった10{歓喜}', character).text).toBe('2d6 やった10{歓喜}');
      expect(evaluateCharacterReferences('やった10{歓喜}', character).text).toBe('やった10{歓喜}');
    });

    it('leaves a calculating field alone where the formula cannot be worked out', () => {
      const character = makeCharacter(false);
      const calc = DataElement.create('攻撃力', '', {
        fieldType: DataElementFieldType.CALC,
        formula: '存在しない項目 * 2',
      });
      character.rootDataElement?.getFirstElementByName('detail')?.appendChild(calc);

      // '?' reads as a hint on the sheet, but in a command it is only a broken roll.
      expect(evaluateCharacterReferences('2d6+{攻撃力}', character).text).toBe('2d6+{攻撃力}');
    });
  });

  describe('a calculating field among the references', () => {
    it('gives the result rather than the empty value it stores', () => {
      const palette = new ChatPalette();
      palette.initialize();
      const detail = DataElement.create('detail', '');
      detail.appendChild(DataElement.create('筋力', '8'));
      const calc = DataElement.create('攻撃力', '', {
        fieldType: DataElementFieldType.CALC,
        formula: '筋力 * 2',
      });
      detail.appendChild(calc);

      expect(palette.evaluate('2d6+{攻撃力}', detail)).toBe('2d6+16');
    });

    it('reads a resource it works from at what that is now', () => {
      const palette = new ChatPalette();
      palette.initialize();
      const detail = DataElement.create('detail', '');
      detail.appendChild(DataElement.create('HP', 20, { type: 'numberResource', currentValue: 7 }));
      const calc = DataElement.create('残り', '', { fieldType: DataElementFieldType.CALC, formula: 'HP' });
      detail.appendChild(calc);

      expect(palette.evaluate('{残り}', detail)).toBe('7');
    });
  });

  describe('evaluateCharacterReferences() leaving every reference nothing answers', () => {
    function speakerWith(fields: Record<string, string>, palette = ''): GameCharacter {
      const character = GameCharacter.create('話者', 1, '');
      character.chatPalette?.setPalette(palette);
      for (const [name, value] of Object.entries(fields)) {
        character.detailDataElement!.appendChild(DataElement.create(name, value));
      }
      return character;
    }
    const filled = (line: string, speaker: GameCharacter | null) =>
      evaluateCharacterReferences(line, speaker, undefined, 'always').text;

    it("fills in the speaker's references and leaves the target's as typed", () => {
      const speaker = speakerWith({ 項目A: '3', 項目C: '{項目A}+t{項目B}' });

      expect(filled('{項目C}', speaker)).toBe('3+t{項目B}');
    });

    it('leaves a target reference joined onto a roll, which a target may yet answer', () => {
      const speaker = speakerWith({}, '//攻撃=2d6+10t{加護}');

      expect(filled('{攻撃}', speaker)).toBe('2d6+10t{加護}');
    });

    it('leaves a reference of nobody as typed', () => {
      expect(filled('2d6+{攻撃}', null)).toBe('2d6+{攻撃}');
    });
  });

  describe('textTargetsCharacter()', () => {
    it('counts a t{} reference as aiming at the marked pieces', () => {
      expect(textTargetsCharacter('2d6 t{ATK}')).toBe(true);
    });

    it('leaves a plain roll alone', () => {
      expect(textTargetsCharacter('2d6+3')).toBe(false);
    });

    it('counts a t: standing as a word of its own as aiming, and one inside a word as nothing', () => {
      expect(textTargetsCharacter('2d+8 魔法行使 t:')).toBe(true);
      expect(textTargetsCharacter('ｔ： 2d+8')).toBe(true);
      expect(textTargetsCharacter('ポイントt: 2d+8')).toBe(false);
      expect(textTargetsCharacter('2d+8 at:')).toBe(false);
    });

    it('counts a t:範囲 or a t:area standing as a word of its own as aiming at them all at once, and takes it out', () => {
      for (const line of ['2d+8 魔法行使 t:範囲', 'ｔ：範囲 2d+8 魔法行使', '2d+8 魔法行使 T:Area']) {
        expect(textTargetsCharacter(line)).toBe(true);
        expect(aimsAtOnce(line)).toBe(true);
        expect(withoutAimMarks(line)).toBe('2d+8 魔法行使');
      }
      expect(aimsAtOnce('2d+8 魔法行使 t:')).toBe(false);
      expect(aimsAtOnce('2d+8 t:範囲外')).toBe(false);
      expect(withoutAimMarks('2d+8 t:範囲外')).toBe('2d+8 t:範囲外');
    });

    it('takes such a t: out of the line with the space beside it, keeping the lines apart', () => {
      expect(withoutAimMarks('2d+8 魔法行使 t:')).toBe('2d+8 魔法行使');
      expect(withoutAimMarks('t: 2d+8 魔法行使')).toBe('2d+8 魔法行使');
      expect(withoutAimMarks('2d+8 t: 魔法行使\nt:\n抵抗せよ')).toBe('2d+8 魔法行使\n\n抵抗せよ');
      expect(withoutAimMarks('t:HP-3 ポイントt:')).toBe('t:HP-3 ポイントt:');
      expect(withoutAimMarks('2d+8 魔法行使［にこ:sfx:smile］t:')).toBe('2d+8 魔法行使［にこ:sfx:smile］');
      expect(withoutAimMarks('［にこ:sfx:smile］t: 2d+8')).toBe('［にこ:sfx:smile］2d+8');
    });

    it('counts a secret command aimed at targets as aiming, as the command is carried out', () => {
      expect(textTargetsCharacter('st&呪い-')).toBe(true);
      expect(textTargetsCharacter('攻撃 st:HP-1')).toBe(true);
      expect(textTargetsCharacter('S&W St&W')).toBe(false);
    });
  });
});

describe('paletteVariableSite', () => {
  it('places the name and the value of a variable line', () => {
    const line = ' //ＳＴＲ = 3+2';
    const site = paletteVariableSite(line)!;
    expect(site).toMatchObject({ name: 'STR', value: '3+2' });
    expect(line.slice(site.nameFrom, site.nameTo)).toBe('ＳＴＲ');
    expect(line.slice(site.valueFrom)).toBe('3+2');
  });

  it('answers null for a line that sets nothing', () => {
    expect(paletteVariableSite('2d6 //攻撃')).toBeNull();
  });

  describe('a line aimed at the pieces marked', () => {
    it('is aimed by a targeted command a stamp put right before it starts, as a space would', () => {
      expect(textTargetsCharacter('攻撃［いいね:seal:ok］t:HP-1')).toBe(true);
      expect(textTargetsCharacter('攻撃［いいね:seal:ok］t&加護/防護+2/3')).toBe(true);
      expect(textTargetsCharacter('攻撃t:HP-1')).toBe(false);
    });
  });
});
