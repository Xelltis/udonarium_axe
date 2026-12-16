import { BALLOON_SHAPES } from '@axe/domain/chat/balloon-shape';
import { vnBubbleEnterClass, vnBubbleMotionClass } from '@axe/ui/visual-novel/vn-bubble-look';

describe('how a balloon comes up and moves', () => {
  it('brings each shape up its own way, a pop where the line asks for it, and none held still', () => {
    expect(vnBubbleEnterClass('normal', 'none', false)).toBe('vn-enter-normal');
    expect(vnBubbleEnterClass('shout', 'shake', false)).toBe('vn-enter-shout');
    expect(vnBubbleEnterClass('scream', 'none', false)).toBe('vn-enter-scream');
    expect(vnBubbleEnterClass('thought', 'pop', false)).toBe('animate-vn-pop');
    expect(vnBubbleEnterClass('thought', 'pop', true)).toBe('');
  });

  it('has every shape come up some way, and none while motion is held still', () => {
    for (const shape of BALLOON_SHAPES) {
      expect(vnBubbleEnterClass(shape, 'none', false)).toMatch(/^vn-enter-[a-z]+$/);
      expect(vnBubbleEnterClass(shape, 'none', true)).toBe('');
    }
  });

  it('keeps a balloon moving as the line asks, and still where motion is held still', () => {
    expect(vnBubbleMotionClass('shake', false)).toBe('animate-vn-shake');
    expect(vnBubbleMotionClass('float', false)).toBe('animate-vn-float');
    expect(vnBubbleMotionClass('pop', false)).toBe('');
    expect(vnBubbleMotionClass('shake', true)).toBe('');
  });
});
