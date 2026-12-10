import { scanChatSyntax } from '@axe/domain/chat-syntax/chat-syntax';
import {
  lintPaletteDefinitions,
  variableRoundFrom,
  variableRoundThrough,
  writtenVariables,
} from '@axe/domain/chat-syntax/palette-variable-lint';

describe('palette variable lint', () => {
  const palette = (...lines: string[]) => scanChatSyntax(lines.join('\n'), 'palette');
  const findings = (scan: ReturnType<typeof palette>, sheetHolds?: (name: string) => boolean) =>
    lintPaletteDefinitions(scan, sheetHolds).map((found) => ({
      kind: found.kind,
      name: found.name,
      text: scan.text.slice(found.from, found.to),
      ...(found.route ? { route: found.route } : {}),
    }));

  describe('writtenVariables', () => {
    it('reads each variable with where its name and value stand, and marks a name set again', () => {
      const scan = palette('//攻撃=2d6 攻撃', '2d6 回避', '／／攻撃＝3d6');
      const written = writtenVariables(scan);
      expect(written.map((variable) => [variable.name, variable.value, variable.repeated])).toEqual([
        ['攻撃', '2d6 攻撃', false],
        ['攻撃', '3d6', true],
      ]);
      expect(scan.text.slice(written[0].nameAt.from, written[0].nameAt.to)).toBe('攻撃');
      expect(scan.text.slice(written[1].valueAt.from, written[1].valueAt.to)).toBe('3d6');
    });
  });

  describe('rounds', () => {
    const variables = [
      { name: 'A', value: '{B}' },
      { name: 'B', value: '{A}+1' },
      { name: 'X', value: '{A}' },
      { name: 'Y', value: '{HP}+t{A}' },
      { name: 'S', value: '{S}+1' },
    ];

    it('finds the round a name leads into, whether or not it is on it', () => {
      expect(variableRoundFrom('A', variables)).toEqual(['A', 'B', 'A']);
      expect(variableRoundFrom('X', variables)).toEqual(['A', 'B', 'A']);
      expect(variableRoundFrom('S', variables)).toEqual(['S', 'S']);
    });

    it('finds none for a name reading only the sheet or the target', () => {
      expect(variableRoundFrom('Y', variables)).toBeNull();
      expect(variableRoundFrom('HP', variables)).toBeNull();
    });

    it('tells the round a variable is on from itself, and none for one only leading into it', () => {
      expect(variableRoundThrough('A', variables)).toBe('A → B → A');
      expect(variableRoundThrough('B', variables)).toBe('B → A → B');
      expect(variableRoundThrough('S', variables)).toBe('S → S');
      expect(variableRoundThrough('X', variables)).toBeNull();
    });

    it('finds the round of a variable that leads into another round first', () => {
      const both = [
        { name: 'A', value: '{X}{B}' },
        { name: 'X', value: '{Y}' },
        { name: 'Y', value: '{X}' },
        { name: 'B', value: '{A}' },
      ];
      expect(variableRoundThrough('A', both)).toBe('A → B → A');
    });

    it('reads only the first variable of a name', () => {
      expect(
        variableRoundFrom('A', [
          { name: 'A', value: '1' },
          { name: 'A', value: '{A}' },
        ])
      ).toBeNull();
    });
  });

  describe('lintPaletteDefinitions', () => {
    it('finds a name set again on a later line, which is never read', () => {
      expect(findings(palette('//X=1', '//X=2', '{X} 振る'))).toEqual([{ kind: 'duplicate', name: 'X', text: 'X' }]);
    });

    it('finds each variable on a round at its name, and none leading into it', () => {
      expect(findings(palette('//A={B}', '//B={A}', '//C={A}'))).toEqual([
        { kind: 'round', name: 'A', text: 'A', route: 'A → B → A' },
        { kind: 'round', name: 'B', text: 'B', route: 'B → A → B' },
      ]);
    });

    it('finds a line written as a variable that is not read as one, for an empty value or a name it cannot have', () => {
      expect(findings(palette('//攻撃=', '//攻撃 力=2d6', '//{攻撃}=2d6', '  //防御＝'))).toEqual([
        { kind: 'noValue', name: '攻撃', text: '//攻撃=' },
        { kind: 'badName', name: '攻撃 力', text: '//攻撃 力=2d6' },
        { kind: 'badName', name: '{攻撃}', text: '//{攻撃}=2d6' },
        { kind: 'noValue', name: '防御', text: '//防御＝' },
      ]);
    });

    it('leaves a note, a rule and a heading written with // alone', () => {
      expect(findings(palette('// メモ: a=b', '//====', '//---戦闘', '//メモだけ', '◆戦闘'))).toEqual([]);
    });

    it('finds a variable a sheet item of the same name gives way to', () => {
      const sheetHolds = (name: string) => name === 'HP';
      expect(findings(palette('//HP=99', '//攻撃=2d6'), sheetHolds)).toEqual([
        { kind: 'shadowsItem', name: 'HP', text: 'HP' },
      ]);
    });
  });
});
