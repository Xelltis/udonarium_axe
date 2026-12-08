import { TestBed } from '@angular/core/testing';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage, type ChatMessageContext } from '@axe/domain/chat/chat-message';
import { copiedMessageContext } from '@axe/domain/chat/chat-message-copy';
import { ChatTab } from '@axe/domain/chat/chat-tab';

describe('the effects a line said as a piece keeps a copy of (ChatTab.createMessage)', () => {
  const BURNING = 'color:tint/orange glow:orange motion:tremble';
  let tab: ChatTab;
  let hero: GameCharacter;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    tab = new ChatTab('picture-look-tab');
    tab.initialize();
    hero = piece('picture-look-hero', BURNING);
  });

  afterEach(() => {
    for (const one of ObjectStore.instance.getObjects<GameCharacter>(GameCharacter)) one.destroy();
    tab.destroy();
    ObjectStore.instance.clearDeleteHistory();
  });

  function piece(identifier: string, effects = ''): GameCharacter {
    const made = new GameCharacter(identifier);
    made.initialize();
    made.pictureEffects = effects;
    return made;
  }

  function said(context: ChatMessageContext): ChatMessage {
    return tab.addMessage({ from: 'user-1', name: 'ヒロ', text: '行くぞ', timestamp: 1000, ...context });
  }

  function keeps(line: ChatMessage): boolean {
    return Object.hasOwn(line.toAttributes(), 'pictureEffects');
  }

  it('copies what the picture of the piece shows as the line is said', () => {
    const line = said({ sendFrom: hero.identifier, imageIdentifier: 'hero-face', imagePos: 3 });

    expect(line.pictureEffects).toBe(BURNING);
    expect(ObjectSerializer.instance.toXml(line)).toContain(`pictureEffects="${BURNING}"`);
  });

  it('copies them onto a line made for somebody else to place, as every line is made', () => {
    const line = tab.createMessage({ from: 'user-1', name: 'ヒロ', text: '2d6', sendFrom: hero.identifier });

    expect(line.pictureEffects).toBe(BURNING);
  });

  it('keeps showing them however the piece is changed afterwards, or has them taken off', () => {
    const line = said({ sendFrom: hero.identifier });

    hero.pictureEffects = 'color:mono';
    expect(line.pictureEffects).toBe(BURNING);
    hero.pictureEffects = '';
    expect(line.pictureEffects).toBe(BURNING);
  });

  it('writes nothing on a line said as a piece showing none', () => {
    const plain = piece('picture-look-plain');

    const line = said({ sendFrom: plain.identifier });

    expect(keeps(line)).toBe(false);
    expect(ObjectSerializer.instance.toXml(line)).not.toContain('pictureEffects');
  });

  it('writes nothing on a line said as no piece: under somebody’s own name, or under a name of its own', () => {
    expect(keeps(said({ sendFrom: 'cursor-of-somebody' }))).toBe(false);
    expect(keeps(said({ sendFrom: '' }))).toBe(false);
    expect(keeps(said({}))).toBe(false);
  });

  it('writes nothing on a notice from the tool, a dice bot’s answer among them, whatever piece it names', () => {
    const notices: ChatMessageContext[] = [
      { tag: 'system-message', sendFrom: hero.identifier },
      { tag: 'system', from: 'System-BCDice', sendFrom: hero.identifier },
      { tag: 'system secret', sendFrom: hero.identifier },
      { tag: 'DiceBot to-pl-system-message', sendFrom: hero.identifier },
      { from: 'System', sendFrom: hero.identifier },
    ];

    expect(notices.map((notice) => keeps(said(notice)))).toEqual([false, false, false, false, false]);
  });

  it("copies a part's body's effects for a line said as the part", () => {
    const arm = piece('picture-look-arm', 'color:mono');
    arm.ridingOn = hero.identifier;
    arm.rideSeat = 'part';

    expect(said({ sendFrom: arm.identifier }).pictureEffects).toBe(BURNING);
  });

  it('copies the effects laid by hand on a piece that hides its buffs', () => {
    hero.hideBuff = true;

    expect(said({ sendFrom: hero.identifier }).pictureEffects).toBe(BURNING);
  });

  it('keeps the effects a context names itself, and none where it names none, whatever the piece shows', () => {
    expect(said({ sendFrom: hero.identifier, pictureEffects: 'color:sepia' }).pictureEffects).toBe('color:sepia');
    expect(keeps(said({ sendFrom: hero.identifier, pictureEffects: '' }))).toBe(false);
  });

  it('copies into another tab what the line showed as it was said, not what the piece shows now', () => {
    const before = said({ sendFrom: hero.identifier });
    const plain = said({ sendFrom: piece('picture-look-was-plain').identifier });
    hero.pictureEffects = 'color:invert';
    ObjectStore.instance.get<GameCharacter>('picture-look-was-plain')!.pictureEffects = 'color:mono';

    expect(tab.addMessage(copiedMessageContext(before, 2000)).pictureEffects).toBe(BURNING);
    expect(keeps(tab.addMessage(copiedMessageContext(plain, 2000)))).toBe(false);
  });
});
