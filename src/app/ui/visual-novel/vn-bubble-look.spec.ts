import { vnBubbleBoxClass, vnBubbleEnterClass, vnBubbleMotionClass } from '@axe/ui/visual-novel/vn-bubble-look';

describe('the look of a balloon of novel mode', () => {
  it('draws each shape in its own box', () => {
    expect(vnBubbleBoxClass('normal')).toContain('vn-bubble-normal');
    expect(vnBubbleBoxClass('thought')).toContain('vn-bubble-thought');
    expect(vnBubbleBoxClass('whisper')).toContain('vn-bubble-whisper');
    expect(vnBubbleBoxClass('shout')).not.toContain('vn-bubble');
  });

  it('brings each shape up its own way, a pop where the line asks for it, and none held still', () => {
    expect(vnBubbleEnterClass('normal', 'none', false)).toBe('vn-enter-normal');
    expect(vnBubbleEnterClass('shout', 'shake', false)).toBe('vn-enter-shout');
    expect(vnBubbleEnterClass('thought', 'pop', false)).toBe('animate-vn-pop');
    expect(vnBubbleEnterClass('thought', 'pop', true)).toBe('');
  });

  it('keeps a balloon moving as the line asks, and still where motion is held still', () => {
    expect(vnBubbleMotionClass('shake', false)).toBe('animate-vn-shake');
    expect(vnBubbleMotionClass('float', false)).toBe('animate-vn-float');
    expect(vnBubbleMotionClass('pop', false)).toBe('');
    expect(vnBubbleMotionClass('shake', true)).toBe('');
  });
});
