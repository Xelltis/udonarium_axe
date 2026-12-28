import { TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { ChatMessage, ChatMessageContext } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { portraitSlotLines } from '@axe/domain/chat/portrait-slot-lines';

describe('portraitSlotLines()', () => {
  /** The effects each slot shows, as its line kept them. */
  const portraitSlotLooks = (of: ChatTab, slots: number[]) =>
    portraitSlotLines(of, slots).map((line) => `${line?.pictureEffects ?? ''}`);

  const BURNING = 'color:tint/orange glow:orange motion:tremble';
  let tab: ChatTab;
  let at = 1000;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    tab = new ChatTab('slot-look-tab');
    tab.initialize();
  });

  afterEach(() => {
    tab.destroy();
    ObjectStore.instance.clearDeleteHistory();
  });

  /** A line said to everyone from a slot, standing its picture there, as a seat of this version or an older one says it. */
  function said(context: ChatMessageContext): ChatMessage {
    return tab.addMessage({ from: 'user-1', text: '…', timestamp: at++, ...context });
  }

  it('reads, slot by slot, the effects of the line that stood the picture there', () => {
    said({ name: 'ヒロ', imageIdentifier: 'hero-face', imagePos: 2, pictureEffects: BURNING });
    said({ name: 'ミラ', imageIdentifier: 'mira-face', imagePos: 5 });

    const looks = portraitSlotLooks(tab, [2, 5]);

    expect(looks).toHaveLength(12);
    expect(looks[2]).toBe(BURNING);
    expect(looks[5]).toBe('');
  });

  it('reads the last of the lines that stood the same picture under the same name', () => {
    said({ name: 'ヒロ', imageIdentifier: 'hero-face', imagePos: 2, pictureEffects: 'color:mono' });
    said({ name: 'ヒロ', imageIdentifier: 'hero-face', imagePos: 2, pictureEffects: BURNING });

    expect(portraitSlotLooks(tab, [2])[2]).toBe(BURNING);
  });

  it('leaves no effects behind once a line of a version that kept no copy changes the picture', () => {
    said({ name: 'ヒロ', imageIdentifier: 'hero-face', imagePos: 2, pictureEffects: BURNING });
    said({ name: 'ヒロ', imageIdentifier: 'hero-angry', imagePos: 2 });

    expect(portraitSlotLooks(tab, [2])[2]).toBe('');
  });

  it('reads none once the line that stood the picture is gone, rather than those of earlier lines that stood another', () => {
    said({ name: 'ヒロ', imageIdentifier: 'hero-angry', imagePos: 2, pictureEffects: 'color:mono' });
    said({ name: 'ミラ', imageIdentifier: 'hero-face', imagePos: 2, pictureEffects: 'color:sepia' });
    const standing = said({ name: 'ヒロ', imageIdentifier: 'hero-face', imagePos: 2, pictureEffects: BURNING });

    standing.destroy();

    expect(tab.imageIdentifier[2]).toBe('hero-face');
    expect(portraitSlotLooks(tab, [2])[2]).toBe('');
  });

  it('passes over a whisper, which stands no picture, and a line from another slot', () => {
    said({ name: 'ヒロ', imageIdentifier: 'hero-face', imagePos: 2, pictureEffects: BURNING });
    said({ name: 'ヒロ', imageIdentifier: 'hero-face', imagePos: 2, to: 'user-2', pictureEffects: 'color:mono' });
    said({ name: 'ミラ', imageIdentifier: 'mira-face', imagePos: 5, pictureEffects: 'color:sepia' });

    expect(portraitSlotLooks(tab, [2])[2]).toBe(BURNING);
  });

  it('reads a slot written as text, as a room saved by an older version holds it', () => {
    const line = said({ name: 'ヒロ', imageIdentifier: 'hero-face', imagePos: 2, pictureEffects: BURNING });
    line.setAttribute('imagePos', '2');

    expect(portraitSlotLooks(tab, [2])[2]).toBe(BURNING);
  });

  it('reads none for a slot not asked after, and for one whose line has gone from the tab', () => {
    const line = said({ name: 'ヒロ', imageIdentifier: 'hero-face', imagePos: 2, pictureEffects: BURNING });

    expect(portraitSlotLooks(tab, [])[2]).toBe('');
    line.destroy();
    expect(portraitSlotLooks(tab, [2])[2]).toBe('');
  });
});
