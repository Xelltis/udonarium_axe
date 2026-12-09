import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pictureLookOf, showsPictureLook, statusAilmentLooksOn } from '@axe/domain/character/picture-look-of';
import { newStatusAilment, type StatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { plantStatusAilment } from '@axe/domain/character/status-ailment-plant';
import { ChatTab } from '@axe/domain/chat/chat-tab';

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

  it('reads its own for a piece whose body is gone from the room, standing alone, and none for a part of a part', () => {
    const lost = piece('look-lost-arm', 'color:mono');
    lost.ridingOn = 'look-nobody';
    lost.rideSeat = 'part';
    const top = piece('look-top', BURNING);
    const middle = partOf(top, 'look-middle', 'color:sepia');
    const bottom = partOf(middle, 'look-bottom', 'color:mono');

    expect(pictureLookOf(lost)).toBe('color:mono');
    expect(pictureLookOf(bottom)).toBe('');
  });

  it('reads the effects laid by hand on a piece that hides its buffs', () => {
    const hiding = piece('look-hiding', BURNING);
    hiding.hideBuff = true;

    expect(pictureLookOf(hiding)).toBe(BURNING);
  });

  describe('with the looks of the states a piece wears', () => {
    const poison: StatusAilment = { ...newStatusAilment('毒'), look: 'blink:flash/green' };
    const fear: StatusAilment = { ...newStatusAilment('恐怖'), look: 'color:dark motion:tremble' };
    const sleep: StatusAilment = { ...newStatusAilment('睡眠'), look: 'color:mono motion:sway' };
    const silence: StatusAilment = newStatusAilment('沈黙');

    beforeEach(() => {
      StatusAilmentCatalog.instance.ailments = [poison, fear, sleep, silence];
      StatusAilmentCatalog.instance.showsLooksOnPictures = true;
    });

    afterEach(() => {
      StatusAilmentCatalog.instance.ailments = [];
      StatusAilmentCatalog.instance.showsLooksOnPictures = false;
    });

    function wearing(identifier: string, ...states: StatusAilment[]): GameCharacter {
      const made = piece(identifier);
      made.createDataElements();
      for (const state of states) plantStatusAilment(made, state);
      return made;
    }

    it('shows none of them while the room does not ask for them, as a room never asked does not', () => {
      StatusAilmentCatalog.instance.showsLooksOnPictures = false;

      expect(pictureLookOf(wearing('look-unasked', poison, fear))).toBe('');
    });

    it('shows the looks of the states it wears beneath the effects laid by hand, and nothing of a state it does not', () => {
      const scared = wearing('look-scared', fear);

      expect(pictureLookOf(scared)).toBe('color:dark motion:tremble');
      expect(statusAilmentLooksOn(scared).map((worn) => worn.name)).toEqual(['恐怖']);
    });

    it('lets the effects laid by hand win their families, and of two states the one the room lists first', () => {
      const sleeper = wearing('look-sleeper', sleep, fear, poison);
      sleeper.pictureEffects = 'color:sepia';

      expect(pictureLookOf(sleeper)).toBe('color:sepia motion:tremble blink:flash/green');
      expect(statusAilmentLooksOn(sleeper).map((worn) => worn.name)).toEqual(['毒', '恐怖', '睡眠']);
    });

    it('stops showing the look of a state once it is taken off', () => {
      const poisoned = wearing('look-poisoned', poison);
      poisoned.buffs.delete('毒');

      expect(pictureLookOf(poisoned)).toBe('');
    });

    it('shows nothing of a state with no look, or one it cannot draw, nor of a buff the room lists no state for', () => {
      StatusAilmentCatalog.instance.ailments = [silence, { ...newStatusAilment('呪い'), look: 'aura:spin' }];
      const cursed = wearing('look-cursed', silence, newStatusAilment('呪い'), newStatusAilment('毒'));

      expect(pictureLookOf(cursed)).toBe('');
      expect(statusAilmentLooksOn(cursed)).toEqual([]);
    });

    it('shows none of them on a piece that hides its buffs, whose states the picture would tell, and still the effects laid by hand', () => {
      const hiding = wearing('look-hiding-states', poison, fear);
      hiding.pictureEffects = 'glow:white';
      hiding.hideBuff = true;

      expect(pictureLookOf(hiding)).toBe('glow:white');
      expect(statusAilmentLooksOn(hiding)).toEqual([]);
    });

    it("shows a part the looks of its body's states, and none of its own, as its body hides them or not", () => {
      const body = wearing('look-states-body', fear);
      const part = partOf(body, 'look-states-arm');
      part.createDataElements();
      plantStatusAilment(part, poison);

      expect(statusAilmentLooksOn(part).map((worn) => worn.name)).toEqual(['毒']);
      expect(pictureLookOf(part)).toBe('color:dark motion:tremble');

      body.hideBuff = true;
      expect(pictureLookOf(part)).toBe('');
    });

    it('shows nothing of them in a room keeping no list of states, and makes none', () => {
      const poisoned = wearing('look-no-catalog', poison);
      ObjectStore.instance.remove(StatusAilmentCatalog.instance);

      expect(pictureLookOf(poisoned)).toBe('');
      expect(StatusAilmentCatalog.inRoom()).toBeNull();
    });

    it('is what a line said as the piece keeps a copy of, and none of the looks of a piece hiding its buffs', () => {
      const tab = new ChatTab('look-copy-tab');
      tab.initialize();
      const scared = wearing('look-said', fear);
      scared.pictureEffects = 'glow:white';
      const hiding = wearing('look-said-hiding', fear);
      hiding.pictureEffects = 'glow:white';
      hiding.hideBuff = true;
      try {
        const said = tab.addMessage({ from: 'gm', sendFrom: scared.identifier, name: 'a', text: 'x', timestamp: 1 });
        const hid = tab.addMessage({ from: 'gm', sendFrom: hiding.identifier, name: 'b', text: 'y', timestamp: 2 });

        expect(said.pictureEffects).toBe('color:dark glow:white motion:tremble');
        expect(hid.pictureEffects).toBe('glow:white');
      } finally {
        tab.destroy();
      }
    });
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
