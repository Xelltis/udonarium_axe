import {
  portraitElementAt,
  portraitEntriesOf,
  portraitNameOf,
  portraitPicturesOf,
  portraitPlaceKept,
  removePortraits,
  setPortraitNameOf,
  usePortraitFolder,
} from '@axe/domain/character/character-portrait';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  addPortraitFolder,
  portraitFolderInUse,
  putPortraitsIn,
  setFolderPiece,
} from '@axe/domain/character/portrait-folders';
import { shownImageIdentifier } from '@axe/domain/character/shown-image';
import { addShownPortrait } from '@axe/domain/character/shown-portrait';
import { DataElement } from '@axe/domain/data/data-element';

function makeCharacter(portraits: number): GameCharacter {
  const character = GameCharacter.create('立ち絵持ち', 1, '');
  const image = character.imageDataElement!;
  for (let i = image.children.length; i < portraits; i++) {
    image.appendChild(DataElement.create('imageIdentifier', `img-${i}`, { type: 'image' }, ''));
  }
  return character;
}

describe('character portrait names', () => {
  it('has no name until one is given', () => {
    const character = makeCharacter(2);
    try {
      expect(portraitNameOf(portraitElementAt(character, 0))).toBe('');
    } finally {
      character.destroy();
    }
  });

  it('keeps the name that was written on the portrait', () => {
    const character = makeCharacter(2);
    try {
      setPortraitNameOf(portraitElementAt(character, 1)!, '笑顔');

      expect(portraitNameOf(portraitElementAt(character, 1))).toBe('笑顔');
      expect(portraitNameOf(portraitElementAt(character, 0))).toBe('');
    } finally {
      character.destroy();
    }
  });

  it('drops the space around a name as it is written down', () => {
    const character = makeCharacter(1);
    try {
      setPortraitNameOf(portraitElementAt(character, 0)!, '  笑顔  ');

      expect(portraitNameOf(portraitElementAt(character, 0))).toBe('笑顔');
    } finally {
      character.destroy();
    }
  });

  it('has nothing to hand back beyond the portraits a piece holds', () => {
    const character = makeCharacter(2);
    try {
      expect(portraitElementAt(character, -1)).toBeNull();
      expect(portraitElementAt(character, 2)).toBeNull();
    } finally {
      character.destroy();
    }
  });

  it('reads a name off nothing as no name', () => {
    expect(portraitNameOf(null)).toBe('');
    expect(portraitNameOf(undefined)).toBe('');
  });
});

describe('a portrait added to be shown', () => {
  it('goes after the portraits a piece has, named as given, and is the one the piece shows', () => {
    const piece = GameCharacter.create('騎士', 1, 'first-picture');

    const added = addShownPortrait(piece, 'model-picture', '3Dモデル');

    expect(portraitPicturesOf(piece)).toEqual(['first-picture', 'model-picture']);
    expect(portraitNameOf(added)).toBe('3Dモデル');
    expect(shownImageIdentifier(piece.imageDataElement, piece.detailDataElement)).toBe('model-picture');
    piece.destroy();
  });

  it('is added to nothing where a piece has no list of pictures', () => {
    const piece = GameCharacter.create('騎士', 1, '');
    piece.imageDataElement?.destroy();

    expect(addShownPortrait(piece, 'model-picture', '')).toBeNull();
    piece.destroy();
  });
});

describe('a character turned to a folder of its portraits', () => {
  /** Five portraits, the third and the fifth in 変身後, for which the piece shows the fifth. */
  function shapes(): { character: GameCharacter; pictures: DataElement[] } {
    const character = makeCharacter(5);
    const images = character.imageDataElement!;
    const pictures = [...images.children] as DataElement[];
    addPortraitFolder(images, '変身後');
    addPortraitFolder(images, '別衣装');
    putPortraitsIn([pictures[2], pictures[4]], '変身後');
    setFolderPiece(images, '変身後', 'img-4');
    return { character, pictures };
  }

  let character: GameCharacter;
  afterEach(() => character.destroy());

  it('shows the picture the folder has for its piece, and keeps its own where the folder has none', () => {
    ({ character } = shapes());

    usePortraitFolder(character, '変身後');
    expect(portraitFolderInUse(character.imageDataElement)).toBe('変身後');
    expect(character.shownPicture).toBe(4);

    usePortraitFolder(character, '別衣装');
    expect(character.shownPicture).toBe(4);
  });

  it('speaks with what was last chosen in each folder, and with the first in it before anything was', () => {
    ({ character } = shapes());
    character.selectedPortraitIndex = 1;

    usePortraitFolder(character, '変身後');
    expect(character.selectedPortraitIndex).toBe(2);
    character.selectedPortraitIndex = 4;

    usePortraitFolder(character, '');
    expect(character.selectedPortraitIndex).toBe(1);

    usePortraitFolder(character, '変身後');
    expect(character.selectedPortraitIndex).toBe(4);
  });

  it('goes on speaking with the same picture as the pictures are put in another order, by whomever', () => {
    ({ character } = shapes());
    const images = character.imageDataElement!;
    character.selectedPortraitIndex = 3;

    images.insertBefore(images.children[3], images.children[0]);
    expect(character.selectedPortraitIndex).toBe(0);

    images.removeChild(images.children[0]);
    expect(character.selectedPortraitIndex).toBe(3);
  });

  it('tells which portraits a name is looked for among first', () => {
    ({ character } = shapes());
    const inUse = () => portraitEntriesOf(character, (identifier) => identifier).map((entry) => entry.isInUse);
    expect(inUse()).toEqual([false, false, false, false, false]);

    usePortraitFolder(character, '変身後');
    expect(inUse()).toEqual([false, false, true, false, true]);
  });

  it('is found by the picture it was kept as wherever that has moved, and by its place once that is gone', () => {
    ({ character } = shapes());
    const images = character.imageDataElement!;
    images.insertBefore(images.children[3], images.children[1]);

    expect(portraitPlaceKept(character, 3, 'img-3')).toBe(1);
    expect(portraitPlaceKept(character, 3, 'gone')).toBe(3);
    expect(portraitPlaceKept(character, 3, '')).toBe(3);
  });
});

describe('taking portraits off', () => {
  it('leaves the piece on the picture it shows, on the first one where that goes, and one at the least', () => {
    const character = makeCharacter(4);
    try {
      const pictures = [...character.imageDataElement!.children] as DataElement[];
      character.showPicture(3);

      removePortraits(character, [pictures[0], pictures[2]]);
      expect(portraitPicturesOf(character)).toEqual(['img-1', 'img-3']);
      expect(character.shownPicture).toBe(1);

      removePortraits(character, [pictures[3]]);
      expect(character.shownPicture).toBe(0);

      removePortraits(character, [pictures[1]]);
      expect(character.imageDataElement!.children).toEqual([pictures[1]]);
    } finally {
      character.destroy();
    }
  });
});
