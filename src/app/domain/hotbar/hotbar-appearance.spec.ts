import {
  hotbarSlotColor,
  hotbarSlotFormula,
  hotbarSlotIcon,
  hotbarSlotLabel,
} from '@axe/domain/hotbar/hotbar-appearance';
import { menuCommandOf } from '@axe/domain/ui/menu-command';

describe('how a hotbar slot shows itself', () => {
  describe('the icon', () => {
    it('takes the one it was given', () => {
      expect(hotbarSlotIcon('chat', '2d6', 'star')).toBe('star');
    });

    it('reads a chat macro to guess what it does', () => {
      expect(hotbarSlotIcon('chat', '2d6+3 攻撃')).toBe('casino');
      expect(hotbarSlotIcon('chat', ':HP-5')).toBe('favorite');
      expect(hotbarSlotIcon('chat', '&!毒/継続/3')).toBe('auto_fix_high');
      expect(hotbarSlotIcon('chat', '《炎》を放つ')).toBe('auto_awesome');
      expect(hotbarSlotIcon('chat', 'こんばんは')).toBe('chat_bubble');
    });

    it('wears the icon of the slot that does as a token does: an effect’s, or a look’s on a piece’s picture', () => {
      expect(hotbarSlotIcon('chat', '《見た目:毒》')).toBe(hotbarSlotIcon('appearance', ''));
      expect(hotbarSlotIcon('chat', 't: 《look:Tremble》')).toBe('masks');
      expect(hotbarSlotIcon('chat', '《爆炎》')).toBe(hotbarSlotIcon('effect', ''));
      expect(hotbarSlotIcon('chat', '《見た目:毒》《爆炎》')).toBe('auto_awesome');
      expect(hotbarSlotIcon('chat', '2d6 《見た目:毒》')).toBe('masks');
    });

    it('wears the battle cut-in’s own icon for 《vs》, and a speech bubble for a motion, which goes by no icon', () => {
      expect(hotbarSlotIcon('chat', '2d6+3 t:HP-10 《vs》')).toBe(menuCommandOf('battleCutIn')?.icon);
      expect(hotbarSlotIcon('chat', '《vs》')).toBe('sports_martial_arts');
      expect(hotbarSlotIcon('chat', '《爆炎》《vs》')).toBe('auto_awesome');
      expect(hotbarSlotIcon('chat', '《動き:Wave》')).toBe('chat_bubble');
    });

    it('takes no ruby for an effect', () => {
      expect(hotbarSlotIcon('chat', '|炎《ほのお》よ')).toBe('chat_bubble');
      expect(hotbarSlotIcon('chat', '|炎《ほのお》よ《爆炎》')).toBe('auto_awesome');
    });

    it('goes by the kind for everything else', () => {
      expect(hotbarSlotIcon('sound', 'dice-roll')).toBe('volume_up');
      expect(hotbarSlotIcon('range', 'LINE')).toBe('radar');
    });
  });

  describe('the colour', () => {
    it('takes a buff colour word, so the vocabulary carries over', () => {
      expect(hotbarSlotColor('chat', '赤')).toBe('#c62828');
      expect(hotbarSlotColor('chat', '#123456')).toBe('#123456');
    });

    it('falls back to the colour of its kind', () => {
      expect(hotbarSlotColor('effect')).toBe('#6a1b9a');
      expect(hotbarSlotColor('effect', 'nonsense')).toBe('#6a1b9a');
    });
  });

  describe('the label', () => {
    it('takes the one it was given', () => {
      expect(hotbarSlotLabel('2d6', '全力攻撃')).toBe('全力攻撃');
    });

    it('names what it points at, so a rename shows through', () => {
      expect(hotbarSlotLabel('effect-id', '', '爆炎')).toBe('爆炎');
    });

    it('falls back to the first line that says anything, by the name after its command as a palette lists it', () => {
      expect(hotbarSlotLabel('\n\n  2d6+3 攻撃\n:HP-5')).toBe('攻撃');
      expect(hotbarSlotLabel(':HP-5')).toBe(':HP-5');
      expect(hotbarSlotLabel('「下がっていろ」 と叫ぶ')).toBe('「下がっていろ」 と叫ぶ');
      expect(hotbarSlotLabel('   ')).toBe('');
    });
  });

  describe('what it rolls or does', () => {
    it('is the command its line opens with, whatever the slot is called', () => {
      expect(hotbarSlotFormula('2d6+3 攻撃')).toBe('2d6+3');
      expect(hotbarSlotFormula('2d6+3 攻撃', '斬る')).toBe('2d6+3');
    });

    it('is the whole line under a label of its own, and nothing where that says the name again', () => {
      expect(hotbarSlotFormula(':HP-5', 'HPを減らす')).toBe(':HP-5');
      expect(hotbarSlotFormula(':HP-5')).toBe('');
      expect(hotbarSlotFormula(':HP-5', ' :HP-5 ')).toBe('');
    });
  });
});
