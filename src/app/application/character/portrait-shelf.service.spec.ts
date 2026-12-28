import { TestBed } from '@angular/core/testing';
import { PortraitShelfService } from '@axe/application/character/portrait-shelf.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { GameCharacter } from '@axe/domain/character/game-character';
import { addPortraitFolder, portraitFolderInUse, putPortraitsIn } from '@axe/domain/character/portrait-folders';
import { DataElement } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PortraitShelfService', () => {
  let service: PortraitShelfService;
  let character: GameCharacter;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.Player });
    service = TestBed.inject(PortraitShelfService);
    const url = 'assets/images/portrait-shelf-spec.png';
    TestBed.inject(ImageStorage).add(url);
    character = GameCharacter.create('変身する人', 1, url);
    const images = character.imageDataElement!;
    const changed = images.appendChild(DataElement.create('imageIdentifier', 'not-here', { type: 'image' }, ''))!;
    changed.currentValue = '変身';
    addPortraitFolder(images, '変身後');
    putPortraitsIn([changed], '変身後');
  });

  afterEach(() => character.destroy());

  it('reads the portraits of a character with their folders, one whose picture is not here with none', () => {
    expect(service.of(character.identifier)).toEqual({
      choices: [
        { index: 0, name: '', url: 'assets/images/portrait-shelf-spec.png', folder: '' },
        { index: 1, name: '変身', url: '', folder: '変身後' },
      ],
      folders: ['変身後'],
      folder: '',
    });
  });

  it('is empty for a speaker that is no character', () => {
    expect(service.of('nobody')).toEqual({ choices: [], folders: [], folder: '' });
    expect(service.mayKeep('nobody')).toBe(false);
  });

  it('turns the character to a folder, but not for a guest', () => {
    service.use(character.identifier, '変身後');
    expect(service.of(character.identifier).folder).toBe('変身後');

    PeerCursor.myCursor!.role = PeerRole.Guest;
    service.use(character.identifier, '');
    expect(portraitFolderInUse(character.imageDataElement)).toBe('変身後');
  });
});
