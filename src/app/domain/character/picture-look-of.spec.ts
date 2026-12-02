import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pictureLookOf, showsPictureLook } from '@axe/domain/character/picture-look-of';

describe('pictureLookOf()', () => {
  const BURNING = 'color:tint/orange glow:orange motion:tremble';

  afterEach(() => {
    for (const piece of ObjectStore.instance.getObjects<GameCharacter>(GameCharacter)) piece.destroy();
    ObjectStore.instance.clearDeleteHistory();
  });

  function piece(identifier: string, effects = ''): GameCharacter {
    const made = new GameCharacter(identifier);
    made.initialize();
    made.pictureEffects = effects;
    return made;
  }

  function partOf(body: GameCharacter, identifier: string, effects = ''): GameCharacter {
    const part = piece(identifier, effects);
    part.ridingOn = body.identifier;
    part.rideSeat = 'part';
    return part;
  }

  it('reads the effects kept on a piece as they were written', () => {
    expect(pictureLookOf(piece('look-burning', ` ${BURNING} `))).toBe(BURNING);
  });

  it('reads none for a piece carrying none', () => {
    expect(pictureLookOf(piece('look-bare'))).toBe('');
  });

  it('keeps the words of a family a later version knows', () => {
    expect(pictureLookOf(piece('look-later', `${BURNING} aura:spin`))).toBe(`${BURNING} aura:spin`);
  });

  it("reads a part's body's effects, and none of its own", () => {
    const body = piece('look-body', BURNING);
    const part = partOf(body, 'look-arm', 'color:mono');

    expect(pictureLookOf(part)).toBe(BURNING);
  });

  it('reads none for a part whose body is gone, or is itself a part', () => {
    const lost = piece('look-lost-arm', 'color:mono');
    lost.ridingOn = 'look-nobody';
    lost.rideSeat = 'part';
    const top = piece('look-top', BURNING);
    const middle = partOf(top, 'look-middle', 'color:sepia');
    const bottom = partOf(middle, 'look-bottom', 'color:mono');

    expect(pictureLookOf(lost)).toBe('');
    expect(pictureLookOf(bottom)).toBe('');
  });

  it('reads the effects laid by hand on a piece that hides its buffs', () => {
    const hiding = piece('look-hiding', BURNING);
    hiding.hideBuff = true;

    expect(pictureLookOf(hiding)).toBe(BURNING);
  });
});

describe('showsPictureLook()', () => {
  it('is true for a code naming an effect this version draws', () => {
    expect(showsPictureLook('blink:flash/green')).toBe(true);
    expect(showsPictureLook('aura:spin color:mono')).toBe(true);
  });

  it('is false for none, for words this version cannot read, and for anything but text', () => {
    expect(showsPictureLook('')).toBe(false);
    expect(showsPictureLook('aura:spin color:rainbow')).toBe(false);
    expect(showsPictureLook(undefined)).toBe(false);
    expect(showsPictureLook(7)).toBe(false);
  });
});
