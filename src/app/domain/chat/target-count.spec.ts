import type { GameCharacter } from '@axe/domain/character/game-character';
import type { ChatMessageTargetContext } from '@axe/domain/chat/chat-message';
import {
  fillTargetCount,
  holdsTargetCount,
  isTargetCountReference,
  targetCountOf,
} from '@axe/domain/chat/target-count';

describe('target-count', () => {
  describe('fillTargetCount()', () => {
    it('fills it with how many pieces the line goes to, nought, one or many', () => {
      expect(fillTargetCount(':MP-{対象数}*2', () => 0)).toBe(':MP-0*2');
      expect(fillTargetCount(':MP-{対象数}*2', () => 1)).toBe(':MP-1*2');
      expect(fillTargetCount('2d6+{対象数}', () => 3)).toBe('2d6+3');
    });

    it('fills every one in a line, in either width, leaving one read from the target', () => {
      expect(fillTargetCount('{対象数}体 ｛ 対象数 ｝ t{対象数} ｔ｛対象数｝', () => 2)).toBe(
        '2体 2 t{対象数} ｔ｛対象数｝'
      );
    });

    it('leaves the number to beat and every other reference as they are', () => {
      expect(fillTargetCount('2d6+{対象数}>={目標値} {HP} {対象}', () => 4)).toBe('2d6+4>={目標値} {HP} {対象}');
    });

    it('asks for the count only where the line holds the reference', () => {
      const count = vi.fn(() => 2);

      expect(fillTargetCount('2d6+{HP} t{対象数}', count)).toBe('2d6+{HP} t{対象数}');
      expect(count).not.toHaveBeenCalled();
    });
  });

  describe('holdsTargetCount() and isTargetCountReference()', () => {
    it('tell the reference to the count apart from one read from the target and from any other', () => {
      expect(holdsTargetCount(':MP-{対象数}')).toBe(true);
      expect(holdsTargetCount(':MP-t{対象数}')).toBe(false);
      expect(holdsTargetCount(':MP-{目標値}')).toBe(false);
      expect(isTargetCountReference(' 対象数 ')).toBe(true);
      expect(isTargetCountReference('対象')).toBe(false);
    });
  });

  describe('targetCountOf()', () => {
    const piece = (name: string) => ({ name }) as unknown as GameCharacter;

    it('counts nought for a line said with no copies, or with one aimed at nobody', () => {
      expect(targetCountOf(undefined)).toBe(0);
      expect(targetCountOf(null)).toBe(0);
      expect(targetCountOf([])).toBe(0);
      expect(targetCountOf([{ text: '2d6', object: null }])).toBe(0);
    });

    it('counts each piece a line aimed at them one at a time goes to', () => {
      const contexts: ChatMessageTargetContext[] = [
        { text: '2d6', object: piece('A') },
        { text: '2d6', object: piece('B') },
      ];

      expect(targetCountOf(contexts)).toBe(2);
    });

    it('counts everyone a line aimed at them all at once goes to', () => {
      const together = ['A', 'B', 'C'];
      const contexts: ChatMessageTargetContext[] = together.map((name) => ({
        text: '2d6',
        object: piece(name),
        together,
      }));

      expect(targetCountOf(contexts)).toBe(3);
    });
  });
});
