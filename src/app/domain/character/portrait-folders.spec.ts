import {
  addPortraitFolder,
  copyPortraitFolders,
  orderPortraitFolders,
  PortraitAttribute,
  portraitFolderInUse,
  portraitFolderOf,
  portraitFoldersOf,
  portraitPlacesIn,
  portraitScaleOf,
  putPortraitsIn,
  removePortraitFolder,
  renamePortraitFolder,
  setFolderPiece,
  setPortraitScale,
} from '@axe/domain/character/portrait-folders';
import { DataElement } from '@axe/domain/data/data-element';

/** Five pictures: the second and the fourth in 戦闘, the fifth in 変身後, and the others in no folder. */
function portraits(): { images: DataElement; pictures: DataElement[] } {
  const images = DataElement.create('image', '', {}, `images-${Math.random()}`);
  images.initialize();
  const pictures = ['a', 'b', 'c', 'd', 'e'].map((value) =>
    images.appendChild(DataElement.create('imageIdentifier', value, { type: 'image' }, ''))!
  );
  addPortraitFolder(images, '戦闘');
  addPortraitFolder(images, '変身後');
  putPortraitsIn([pictures[1], pictures[3]], '戦闘');
  putPortraitsIn([pictures[4]], '変身後');
  return { images, pictures };
}

const names = (images: DataElement) => portraitFoldersOf(images).map(({ name }) => name);

describe('the folders of a character’s portraits', () => {
  it('are none for a list that has had none made, whose pictures are all in use', () => {
    const images = DataElement.create('image', '', {}, `images-plain-${Math.random()}`);
    images.appendChild(DataElement.create('imageIdentifier', 'a', { type: 'image' }, ''));

    expect(portraitFoldersOf(images)).toEqual([]);
    expect(portraitFolderInUse(images)).toBe('');
    expect(portraitPlacesIn(images, '')).toEqual([0]);
  });

  it('hold the pictures put in them, in the order they stand in the whole list', () => {
    const { images, pictures } = portraits();

    expect(names(images)).toEqual(['戦闘', '変身後']);
    expect(portraitPlacesIn(images, '戦闘')).toEqual([1, 3]);
    expect(portraitPlacesIn(images, '')).toEqual([0, 1, 2, 3, 4]);

    putPortraitsIn([pictures[1]], '');
    expect(portraitFolderOf(pictures[1])).toBe('');
    expect(portraitPlacesIn(images, '戦闘')).toEqual([3]);
  });

  it('go by names of their own, trimmed, none of them empty or taken', () => {
    const { images } = portraits();

    expect(addPortraitFolder(images, '  別　衣装  ')).toBe('別 衣装');
    expect(addPortraitFolder(images, '戦闘')).toBeNull();
    expect(addPortraitFolder(images, '   ')).toBeNull();
    expect(renamePortraitFolder(images, '変身後', '戦闘')).toBeNull();
  });

  it('keep their pictures and stay in use under another name', () => {
    const { images, pictures } = portraits();
    images.setAttribute(PortraitAttribute.FOLDER_IN_USE, '戦闘');

    expect(renamePortraitFolder(images, '戦闘', '本気')).toBe('本気');

    expect(names(images)).toEqual(['本気', '変身後']);
    expect(portraitFolderInUse(images)).toBe('本気');
    expect(pictures.map(portraitFolderOf)).toEqual(['', '本気', '', '本気', '変身後']);
  });

  it('leave their pictures in the list as they are taken away, and are no longer in use', () => {
    const { images, pictures } = portraits();
    images.setAttribute(PortraitAttribute.FOLDER_IN_USE, '戦闘');

    removePortraitFolder(images, '戦闘');

    expect(names(images)).toEqual(['変身後']);
    expect(portraitFolderInUse(images)).toBe('');
    expect(images.children).toEqual(pictures);
    expect(pictures.map(portraitFolderOf)).toEqual(['', '', '', '', '変身後']);
  });

  it('stand in the order they are put in, each keeping the picture its piece shows', () => {
    const { images } = portraits();
    setFolderPiece(images, '変身後', 'e');

    orderPortraitFolders(images, ['変身後', 'ない', '戦闘']);

    expect(portraitFoldersOf(images)).toEqual([
      { name: '変身後', piece: 'e' },
      { name: '戦闘', piece: '' },
    ]);
  });

  it('come with the pictures copied from another list, in place of those it had', () => {
    const { images: from } = portraits();
    setFolderPiece(from, '変身後', 'e');
    const { images: to, pictures } = portraits();
    renamePortraitFolder(to, '戦闘', '前の');
    putPortraitsIn([pictures[0]], '前の');
    to.setAttribute(PortraitAttribute.FOLDER_IN_USE, '前の');

    copyPortraitFolders(from, to);

    expect(portraitFoldersOf(to)).toEqual(portraitFoldersOf(from));
    expect(pictures.map(portraitFolderOf)).toEqual(['', '戦闘', '', '戦闘', '変身後']);
    expect(portraitFolderInUse(to)).toBe('');
  });

  it('are read from the pictures where the list says nothing of them, or says what is no folder', () => {
    const { images } = portraits();

    images.setAttribute(PortraitAttribute.FOLDERS, '[{"name":"変身後"},{"name":""},7,{"name":"変身後"}]');
    expect(names(images)).toEqual(['変身後', '戦闘']);

    images.setAttribute(PortraitAttribute.FOLDERS, 'これは一覧ではない');
    expect(names(images)).toEqual(['戦闘', '変身後']);
  });
});

describe('how large a character stands in novel mode', () => {
  it('is the usual size until it is set, and is held between half and half as large again', () => {
    const { images } = portraits();
    expect(portraitScaleOf(images)).toBe(1);

    setPortraitScale(images, 0.8);
    expect(portraitScaleOf(images)).toBe(0.8);

    setPortraitScale(images, 9);
    expect(portraitScaleOf(images)).toBe(1.5);

    setPortraitScale(images, 1);
    expect(images.getAttribute(PortraitAttribute.SCALE)).toBe('');
  });
});
