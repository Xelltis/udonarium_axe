import { GameCharacter } from '@axe/domain/character/game-character';
import { aimedAt, aimLine, buildMacroMessage } from '@axe/domain/chat/character-macro';
import { DataElement, DataElementFieldType } from '@axe/domain/data/data-element';
import { applyBuffEdit } from '@axe/domain/data/resource-edit-helpers';

describe('building a macro message', () => {
  function speaker(name: string, palette?: string): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    if (palette !== undefined) character.chatPalette?.setPalette(palette);
    return character;
  }

  function withoutPalette(name: string): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    character.chatPalette?.destroy();
    return character;
  }

  beforeEach(() => {});

  it('fills in what a line refers to and keeps one context for the speaker alone', () => {
    const character = speaker('術者', '//威力=7');

    const message = buildMacroMessage(character, '2d6+{威力} 攻撃', [], '対象なし');

    expect(message.text).toBe('2d6+7 攻撃');
    expect(message.targetContexts).toEqual([{ text: '2d6+7 攻撃', object: null }]);
    expect(message.attachmentImageIdentifiers).toEqual([]);
  });

  it('empties a reference nothing answers out of a macro, and keeps it as typed in a line of a chat box', () => {
    const character = speaker('術者');

    expect(buildMacroMessage(character, '{気力} 判定', [], '対象なし').text).toBe(' 判定');
    expect(buildMacroMessage(character, '{気力} 判定', [], '対象なし', 'kept').text).toBe('{気力} 判定');
  });

  it('leaves a line said by no piece as typed, and fills one aimed at a piece in from that piece', () => {
    const target = speaker('的', '//防御=4');

    expect(buildMacroMessage(null, '2d6+1{加護}', [], '対象なし', 'kept').text).toBe('2d6+1{加護}');
    expect(buildMacroMessage(null, '2d6-t{防御}', [target], '対象なし', 'kept').text).toBe('2d6-4 [的]');
  });

  it('works a line aimed at the marked pieces out once for each of them', () => {
    const character = speaker('術者', '');
    const first = speaker('相手A');
    const second = speaker('相手B');

    const message = buildMacroMessage(character, '攻撃 t:HP-5', [first, second], '対象なし');

    expect(message.text).toBe('攻撃 t:HP-5 [相手A]\n攻撃 t:HP-5 [相手B]');
    expect(message.targetContexts.map((context) => context.object?.name)).toEqual(['相手A', '相手B']);
  });

  it('rolls a line marked with a t: of its own once for each marked piece, the mark not said', () => {
    const character = speaker('術者', '');
    const first = speaker('相手A');
    const second = speaker('相手B');

    const message = buildMacroMessage(character, '2d6+8 魔法行使 t:', [first, second], '対象なし');

    expect(message.text).toBe('2d6+8 魔法行使 [相手A]\n2d6+8 魔法行使 [相手B]');
    expect(message.targetContexts.map((context) => context.text)).toEqual(['2d6+8 魔法行使', '2d6+8 魔法行使']);
  });

  it("adds what each marked piece's 相手の buffs give whoever aims at it to the speaker's value, piece by piece", () => {
    const character = speaker('術者', '//物理特攻=3');
    const weak = speaker('弱いゴブリン');
    weak.addBuffDataElement();
    applyBuffEdit({ command: '&!弱点/相手の物理特攻+2/none', object: weak, targeted: false }, weak);
    const plain = speaker('ゴブリン');

    const message = buildMacroMessage(character, 'k20+{物理特攻} 物理 t:', [weak, plain], '対象なし');

    expect(message.text).toBe('k20+5 物理 [弱いゴブリン]\nk20+3 物理 [ゴブリン]');
    expect(buildMacroMessage(character, 'k20+{物理特攻} 物理', [weak], '対象なし').text).toBe('k20+3 物理');
  });

  describe("a target's 相手の buffs, beside a reference named after another", () => {
    /** What a line aimed at a demon weak in some way says, of a speaker whose palette sets these variables. */
    function saidAtDemon(line: string, variables: string, weakness: string): string {
      const character = speaker('術者', variables);
      character.detailDataElement!.appendChild(DataElement.create('属性', '炎'));
      const demon = speaker('魔神');
      demon.addBuffDataElement();
      demon.detailDataElement!.appendChild(DataElement.create('分類', '魔神'));
      applyBuffEdit({ command: `&!弱点/${weakness}/none`, object: demon, targeted: false }, demon);
      return buildMacroMessage(character, line, [demon], '対象なし').text;
    }

    it.each([
      ['2d+5+3+{命中力修正}+{t{分類}命中}', '//命中力修正=0\n//魔神命中=1', '2d+5+3+1+1'],
      ['2d+5+3+{命中力修正}+{t{分類}命中}', '//魔神命中=1', '2d+5+3+1+1'],
      ['2d+5+3+{t{分類}命中}+{命中力修正}', '//命中力修正=0\n//魔神命中=1', '2d+5+3+1+1'],
      ['2d+5+3+{命中力修正}+{t{分類}}', '//命中力修正=0\n//魔神=1', '2d+5+3+1+1'],
      ['2d+5+3＋｛命中力修正｝＋｛ｔ｛分類｝命中｝', '//命中力修正=0\n//魔神命中=1', '2d+5+3＋1＋1'],
      ['2d+{命中力修正}+{{属性}特攻} t:', '//命中力修正=0\n//炎特攻=2', '2d+1+2'],
    ])('are added to the reference they name in %s', (line, variables, said) => {
      expect(saidAtDemon(line, variables, '相手の命中力修正+1')).toBe(`${said} [魔神]`);
    });

    it("leave the strength of the speaker's own buff read as a number in such a line", () => {
      const character = speaker('術者', '//魔神命中=1');
      character.addBuffDataElement();
      applyBuffEdit({ command: '&加護/命中+2/3', object: character, targeted: false }, character);
      const demon = speaker('魔神');
      demon.detailDataElement!.appendChild(DataElement.create('分類', '魔神'));
      expect(buildMacroMessage(character, '2d+{加護}+{t{分類}命中}', [demon], '対象なし').text).toBe('2d+2+1 [魔神]');
    });

    it('are added to that reference itself where they name what it comes to be called', () => {
      expect(saidAtDemon('2d+5+{t{分類}命中}', '//魔神命中=1', '相手の魔神命中+3')).toBe('2d+5+4 [魔神]');
    });
  });

  it('rolls a line marked with a t:範囲 once for every marked piece at once, their names after it', () => {
    const character = speaker('術者', '');
    const first = speaker('相手A');
    const second = speaker('相手B');

    const message = buildMacroMessage(character, '2d6+8 魔法行使 t:範囲 :MP-3', [first, second], '対象なし');

    expect(message.text).toBe('2d6+8 魔法行使 :MP-3 [相手A、相手B]');
    expect(message.targetContexts.map((context) => context.object?.name)).toEqual(['相手A', '相手B']);
    expect(message.targetContexts.map((context) => context.together)).toEqual([
      ['相手A', '相手B'],
      ['相手A', '相手B'],
    ]);
    expect(message.targetContexts[1].text).not.toContain(':MP-3');
  });

  it('fills a line marked with a t:範囲 in for each marked piece with its own 相手の buffs and t{} values, said once', () => {
    const character = speaker('術者', '//命中力修正=0');
    const weak = speaker('弱いゴブリン');
    weak.addBuffDataElement();
    applyBuffEdit({ command: '&!弱点/相手の命中力修正+1/none', object: weak, targeted: false }, weak);
    const plain = speaker('ゴブリン');
    plain.detailDataElement!.appendChild(DataElement.create('回避', '2'));
    weak.detailDataElement!.appendChild(DataElement.create('回避', '1'));

    const message = buildMacroMessage(character, '2d6+5+{命中力修正}-t{回避} 命中 t:範囲', [plain, weak], '対象なし');

    expect(message.text).toBe('2d6+5+0-2 命中 [ゴブリン、弱いゴブリン]');
    expect(message.targetContexts.map((context) => context.text)).toEqual(['2d6+5+0-2 命中', '2d6+5+1-1 命中']);
  });

  it('takes the commands aimed at the speaker out from the second target onwards', () => {
    const character = speaker('術者', '');
    const first = speaker('相手A');
    const second = speaker('相手B');

    const message = buildMacroMessage(character, 't:HP-5 :MP-1 攻撃', [first, second], '対象なし');

    expect(message.text.split('\n')[0]).toContain(':MP-1');
    expect(message.text.split('\n')[1]).not.toContain(':MP-1');
  });

  it('says so, and marks nobody, when the line wants a target and none is marked', () => {
    const character = speaker('術者', '');

    const message = buildMacroMessage(character, '攻撃 t:HP-5', [], '対象がいません');

    expect(message.text).toBe('対象がいません');
    expect(message.targetContexts).toEqual([]);
  });

  describe('a line aimed only through a reference of the speaker', () => {
    function withFields(character: GameCharacter, fields: Record<string, string>): GameCharacter {
      for (const [name, value] of Object.entries(fields)) {
        character.detailDataElement!.appendChild(DataElement.create(name, value));
      }
      return character;
    }

    it('goes to the target a field of the speaker reads through t{}', () => {
      const character = withFields(speaker('A', ''), { 項目A: '3', 項目C: '{項目A}+t{項目B}' });
      const target = withFields(speaker('B'), { 項目B: '5' });

      const message = buildMacroMessage(character, '{項目C}', [target], '対象なし');

      expect(message.text).toBe('3+5 [B]');
      expect(message.targetContexts).toEqual([{ text: '3+5', object: target }]);
    });

    it('goes to the target a variable of the palette reads through t{}', () => {
      const character = speaker('A', '//攻撃=2d6+t{防御}');
      const target = withFields(speaker('B'), { 防御: '4' });

      expect(buildMacroMessage(character, '{攻撃}', [target], '対象なし').text).toBe('2d6+4 [B]');
    });

    it('says so when nobody is marked', () => {
      const character = withFields(speaker('A', ''), { 項目C: '1+t{項目B}' });

      expect(buildMacroMessage(character, '{項目C}', [], '対象がいません').text).toBe('対象がいません');
    });

    it('reads the line alike for every target, the speaker filled in first', () => {
      const character = speaker('A', '//命中=2d6+5');
      const wearing = (name: string) => {
        const target = speaker(name);
        target.addBuffDataElement();
        applyBuffEdit({ command: '&加護/防御+2/3', object: target, targeted: false }, target);
        return target;
      };

      const message = buildMacroMessage(character, '{命中}+t{加護}', [wearing('B'), wearing('C')], '対象なし');

      expect(message.text).toBe('2d6+5+2 [B]\n2d6+5+2 [C]');
    });

    it('sends on the picture a reference of the speaker stands for, in a line aimed at targets', () => {
      const character = speaker('A', '');
      character.detailDataElement!.appendChild(
        DataElement.create('立ち絵', 'portrait-id', { fieldType: DataElementFieldType.IMAGE })
      );

      const message = buildMacroMessage(character, '{立ち絵}t:HP-1', [speaker('B'), speaker('C')], '対象なし');

      expect(message.attachmentImageIdentifiers).toEqual(['portrait-id']);
      expect(message.text).toBe('t:HP-1 [B]\nt:HP-1 [C]');
    });

    it('acts on the speaker once, though the command doing so came in through a reference', () => {
      const character = speaker('A', '//攻撃=:MP-2 t:HP-3');
      const first = speaker('B');
      const second = speaker('C');

      const lines = buildMacroMessage(character, '{攻撃}', [first, second], '対象なし').text.split('\n');

      expect(lines[0]).toBe(':MP-2 t:HP-3 [B]');
      expect(lines[1]).not.toContain(':MP-2');
      expect(lines[1]).toContain('t:HP-3 [C]');
    });
  });

  it('speaks for a character that keeps no palette of its own', () => {
    const character = withoutPalette('パレット無し');

    const message = buildMacroMessage(character, 'こんばんは', [], '対象なし');

    expect(message.text).toBe('こんばんは');
    expect(message.targetContexts).toHaveLength(1);
  });
});

describe('naming the pieces a line is aimed at', () => {
  it('names a piece whose name is hidden by the label, one at a time or all at once', () => {
    const villain = GameCharacter.create('黒幕', 1, '');
    villain.hideName = true;
    const hero = GameCharacter.create('勇者', 1, '');
    const fill = (text: string) => text;

    const each = aimedAt(aimLine('2d6', null), [villain, hero], fill);
    const together = aimedAt({ ...aimLine('2d6', null), atOnce: true }, [villain, hero], fill);

    expect(each.text).toBe('2d6 [？？？]\n2d6 [勇者]');
    expect(together.text).not.toContain('黒幕');
    expect(together.contexts[0].together).toEqual(['？？？', '勇者']);
  });
});
