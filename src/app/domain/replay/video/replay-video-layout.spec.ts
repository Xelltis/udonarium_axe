import { replayVideoLayout } from '@axe/domain/replay/video/replay-video-layout';
import { ReplayVideoStyle } from '@axe/domain/replay/video/replay-video-timeline';

describe('laying out a frame', () => {
  const styles = Object.values(ReplayVideoStyle);

  it.each(styles)('keeps the words of a %s frame within it, wide or upright', (style) => {
    for (const [width, height] of [
      [1920, 1080],
      [1280, 720],
      [720, 1280],
      [1080, 1920],
    ]) {
      const { text } = replayVideoLayout(width, height, style);
      expect(text.x).toBeGreaterThanOrEqual(0);
      expect(text.x + text.maxWidth).toBeLessThanOrEqual(width);
      expect(text.y + text.lineHeight * text.maxLines).toBeLessThanOrEqual(height);
    }
  });

  it.each(styles)('sets the words of an upright %s frame as large as those of a wide one, over more lines', (style) => {
    const wide = replayVideoLayout(1280, 720, style);
    const upright = replayVideoLayout(720, 1280, style);
    expect(upright.text.fontSize).toBe(wide.text.fontSize);
    expect(upright.text.maxLines).toBeGreaterThan(wide.text.maxLines);
    expect(upright.text.maxWidth).toBeLessThan(wide.text.maxWidth);
  });

  it('keeps a portrait from standing wider than an upright frame can show', () => {
    const { portraitHeight, width } = replayVideoLayout(720, 1280, ReplayVideoStyle.Novel);
    expect(portraitHeight).toBeLessThanOrEqual(width * 1.25);
  });
});
