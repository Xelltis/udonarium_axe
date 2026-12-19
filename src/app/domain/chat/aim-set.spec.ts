import {
  aimedCount,
  aimSetsAsMarked,
  drawAimPick,
  drawnAimLine,
  isAimMarkProblem,
  readAimMarks,
  readLineAimMarks,
} from '@axe/domain/chat/aim-set';
import { textTargetsCharacter } from '@axe/domain/chat/chat-palette';

describe('the marks that gather a line’s targets', () => {
  describe('the sets', () => {
    it.each([
      ['t:HP-5', { kind: 'marked' }],
      ['ta:HP-5', { kind: 'all' }],
      ['tc:HP-5', { kind: 'camp' }],
      ['t[パーティ1]:HP-5', { kind: 'party', name: 'パーティ1' }],
    ])('reads %s as its set and writes it with the t mark alone', (line, set) => {
      const marks = readAimMarks(`攻撃 ${line}`);

      expect(marks.set).toEqual(set);
      expect(marks.text).toBe('攻撃 t:HP-5');
      expect(marks.problem).toBeNull();
    });

    it.each(['ta&祝福/3', 'tc&祝福/3', 't[前衛]&祝福/3'])('reads the buff command %s as aimed at the set', (line) => {
      const marks = readAimMarks(line);

      expect(marks.text).toBe('t&祝福/3');
      expect(textTargetsCharacter(line)).toBe(true);
    });

    it.each([
      ['ｔａ：HP-5', 'ｔ：HP-5', 'all'],
      ['TA:HP-5', 'T:HP-5', 'all'],
      ['Tc&祝福/3', 'T&祝福/3', 'camp'],
      ['ｔ［前衛］＆祝福/3', 'ｔ＆祝福/3', 'party'],
    ])('reads %s in full width or upper case', (line, written, kind) => {
      const marks = readAimMarks(line);

      expect(marks.text).toBe(written);
      expect(marks.set?.kind).toBe(kind);
    });

    it('keeps the s that makes the commands secret', () => {
      expect(aimSetsAsMarked('sta:HP-5')).toBe('st:HP-5');
      expect(aimSetsAsMarked('stc&毒/3/!')).toBe('st&毒/3/!');
      expect(aimSetsAsMarked('st[前衛]:HP-5')).toBe('st:HP-5');
    });

    it('reads a lone mark and one aimed at them all at once', () => {
      expect(readAimMarks('2d6 ta:')).toMatchObject({ text: '2d6 t:', set: { kind: 'all' } });
      expect(readAimMarks('2d6 tc:範囲')).toMatchObject({ text: '2d6 t:範囲', set: { kind: 'camp' } });
      expect(readAimMarks('2d6 t[後衛]:area')).toMatchObject({
        text: '2d6 t:area',
        set: { kind: 'party', name: '後衛' },
      });
    });

    it('reads a mark a stamp put right before it starts', () => {
      const line = '攻撃［にこ:sfx:smile］ta:HP-5';

      expect(readAimMarks(line).set).toEqual({ kind: 'all' });
    });

    it('leaves a word that reads as no command once written with the t mark alone', () => {
      expect(readAimMarks('tank: 前に出る')).toMatchObject({ text: 'tank: 前に出る', set: null });
      expect(readAimMarks('data:HP-5')).toMatchObject({ text: 'data:HP-5', set: null });
      expect(readAimMarks('ta&&毒-')).toMatchObject({ text: 'ta&&毒-', set: null });
      expect(readAimMarks('t[前衛]')).toMatchObject({ text: 't[前衛]', set: null });
    });

    it('reads no set in a line with none of the marks', () => {
      expect(readAimMarks('2d6 攻撃 t{回避}')).toMatchObject({ set: null, pick: null, problem: null });
    });

    it('says where each character of the written text was typed', () => {
      const marks = readAimMarks('x ta:HP-5');

      expect(marks.text).toBe('x t:HP-5');
      expect(marks.typedAt).toEqual([0, 1, 2, 4, 5, 6, 7, 8, 9]);
    });
  });

  describe('the draws', () => {
    it.each([
      ['t:rand', { count: 1, repeats: false }],
      ['t:rand3', { count: 3, repeats: false }],
      ['ta:RAND2', { count: 2, repeats: false }],
      ['t:ｒａｎｄ３', { count: 3, repeats: false }],
      ['t:rand3重複', { count: 3, repeats: true }],
      ['tc:rand3dup', { count: 3, repeats: true }],
    ])('reads %s as a draw and writes it as a lone t:', (word, pick) => {
      const marks = readAimMarks(`2d6+5 ${word}`);

      expect(marks.pick).toEqual(pick);
      expect(marks.text).toBe('2d6+5 t:');
      expect(marks.problem).toBeNull();
    });

    it('writes a draw with an s as a lone t:, the s keeping nothing secret on its own', () => {
      expect(aimSetsAsMarked('st:rand2 ta&祝福/3')).toBe('t: t&祝福/3');
    });

    it('says where the draw was typed, its lone t: reaching to the end of the word', () => {
      const marks = readAimMarks('ta:rand2 x');

      expect(marks.text).toBe('t: x');
      expect(marks.typedAt).toEqual([0, 2, 8, 9, 10]);
    });

    it('reads a draw with an area', () => {
      expect(readAimMarks('2d6 ta:範囲 ta:rand2')).toMatchObject({
        text: '2d6 t:範囲 t:',
        set: { kind: 'all' },
        pick: { count: 2, repeats: false },
        problem: null,
      });
    });

    it('reads no draw in a word that only starts like one', () => {
      expect(readAimMarks('t:random-1')).toMatchObject({ text: 't:random-1', pick: null });
    });
  });

  describe('marks that cannot be read as one way to aim a line', () => {
    it('finds two sets in one line', () => {
      expect(readAimMarks('t:HP-5 ta&祝福/3').problem).toBe('mixed');
      expect(readAimMarks('t[前衛]:HP-1 t[後衛]:HP-1').problem).toBe('mixed');
      expect(readAimMarks('2d6 t:範囲 ta:rand2').problem).toBe('mixed');
    });

    it('takes the same set written twice as one', () => {
      expect(readAimMarks('ta:HP-5 ta&祝福/3').problem).toBeNull();
    });

    it('finds two different draws in one line', () => {
      expect(readAimMarks('t:rand2 t:rand3').problem).toBe('picks');
      expect(readAimMarks('t:rand2 t:rand2重複').problem).toBe('picks');
      expect(readAimMarks('t:rand2 t:rand2').problem).toBeNull();
    });

    it.each(['t:rand0', 't:rand21', 't:rand999999999999'])('finds %s asking for too few or too many', (word) => {
      expect(readAimMarks(`2d6 ${word}`).problem).toBe('count');
    });

    it('lets a draw take twenty', () => {
      expect(readAimMarks('2d6 t:rand20').problem).toBeNull();
    });

    it('finds a draw that repeats written with an area', () => {
      expect(readAimMarks('2d6 t:範囲 t:rand2重複').problem).toBe('repeatsAtOnce');
      expect(readAimMarks('2d6 t:範囲 t:rand2').problem).toBeNull();
    });

    it('tells the problems of the marks from a set that gathers nobody', () => {
      expect(['mixed', 'picks', 'count', 'repeatsAtOnce'].every((refusal) => isAimMarkProblem(refusal as never))).toBe(
        true
      );
      expect(isAimMarkProblem('noneOnTable')).toBe(false);
      expect(isAimMarkProblem('none')).toBe(false);
    });
  });

  describe('a line read as typed and as its references fill it in', () => {
    it('reads a set a reference brings in', () => {
      expect(readLineAimMarks('{全体攻撃}', '2d6 ta:範囲').set).toEqual({ kind: 'all' });
    });

    it('finds a set a reference brings in that the line as typed does not agree with', () => {
      expect(readLineAimMarks('{全体攻撃} t:HP-1', '2d6 ta:範囲 t:HP-1').problem).toBe('mixed');
    });
  });

  describe('drawing the pieces', () => {
    const pieces = ['A', 'B', 'C', 'D'];
    const randoms = (...values: number[]) => {
      let next = 0;
      return () => values[next++ % values.length];
    };

    it('draws each piece once, in the order drawn', () => {
      expect(drawAimPick(pieces, { count: 2, repeats: false }, randoms(0.99, 0))).toEqual(['D', 'A']);
    });

    it('draws every piece where the draw asks for more than there are', () => {
      expect(drawAimPick(pieces, { count: 9, repeats: false }, randoms(0)).sort()).toEqual(pieces);
    });

    it('draws a piece again where the draw repeats', () => {
      expect(drawAimPick(pieces, { count: 3, repeats: true }, randoms(0.5, 0.5, 0))).toEqual(['C', 'C', 'A']);
    });

    it('draws nobody from nobody', () => {
      expect(drawAimPick([], { count: 3, repeats: true }, randoms(0))).toEqual([]);
    });

    it('tells what a draw was made from and what it drew, as choice tells it', () => {
      expect(drawnAimLine({ count: 2, repeats: false }, pieces, ['D', 'A'], '重複')).toBe('(rand2[A,B,C,D]) ＞ D,A');
      expect(drawnAimLine({ count: 3, repeats: true }, ['A', 'B'], ['B', 'B', 'A'], 'dup')).toBe(
        '(rand3dup[A,B]) ＞ B,B,A'
      );
    });

    it('counts the pieces a line goes to', () => {
      expect(aimedCount(4, null)).toBe(4);
      expect(aimedCount(4, { count: 2, repeats: false })).toBe(2);
      expect(aimedCount(1, { count: 3, repeats: false })).toBe(1);
      expect(aimedCount(1, { count: 3, repeats: true })).toBe(3);
      expect(aimedCount(0, { count: 3, repeats: true })).toBe(0);
    });
  });
});
