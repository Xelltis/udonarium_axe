import { TestBed } from '@angular/core/testing';
import { PortraitKeepingService } from '@axe/application/character/portrait-keeping.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { emptyHotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import { defaultHotbarPayload } from '@axe/domain/hotbar/hotbar-payload';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PortraitKeepingService', () => {
  let service: PortraitKeepingService;
  let snackbar: SnackbarService;
  let character: GameCharacter;

  const pictures = () => [...character.imageDataElement!.children] as DataElement[];
  const read = () => pictures().map((picture) => `${picture.value}`);

  /** The pictures in the order the numbers say, counted from 0 as they stand now. */
  const ordered = (...places: number[]) => places.map((place) => pictures()[place]);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster, userId: 'me' });
    Hotbar.ownerId = 'me';
    service = TestBed.inject(PortraitKeepingService);
    snackbar = TestBed.inject(SnackbarService);
    character = GameCharacter.create('差分持ち', 1, 'a');
    character.addExtendData();
    for (const value of ['b', 'c', 'd']) {
      character.imageDataElement!.appendChild(DataElement.create('imageIdentifier', value, { type: 'image' }, ''));
    }
    character.showPicture(2);
  });

  afterEach(() => {
    snackbar.dismiss();
    Hotbar.mine()?.destroy();
    Hotbar.ownerId = '';
    character.destroy();
  });

  it('puts the portraits in the order given, the piece still showing the picture it showed', () => {
    service.arrange(character, ordered(2, 0, 1, 3));

    expect(read()).toEqual(['c', 'a', 'b', 'd']);
    expect(character.shownPicture).toBe(0);
    expect(character.shownImageIdentifier).toBe('c');
  });

  it('has the lines of the palette go on naming the portraits they named', () => {
    character.chatPalette!.setPalette('「行くぞ」 @1\n「待て」 @3\n:ICON=2 変身\n2d6+3 攻撃');

    service.arrange(character, ordered(1, 2, 3, 0));

    expect(character.chatPalette!.value).toBe('「行くぞ」 @4\n「待て」 @2\n:ICON=1 変身\n2d6+3 攻撃');
    expect(snackbar.current()?.message).toContain('3か所');
  });

  it('has the slots of this seat that change its look go on putting on the same pictures', () => {
    const look = { ...defaultHotbarPayload('appearance'), image: 0, portrait: 3 };
    const put = (index: number, characterIdentifier: string) =>
      Hotbar.ensureMine()!.put(0, index, { ...emptyHotbarSlotDraft('appearance'), characterIdentifier, payload: look });
    put(0, character.identifier);
    put(1, 'someone-else');

    service.arrange(character, ordered(3, 0, 1, 2));

    const [own, other] = Hotbar.mine()!.slots.map((slot) => slot.options);
    expect(own).toMatchObject({ image: 1, portrait: 0 });
    expect(other).toMatchObject({ image: 0, portrait: 3 });
  });

  it('puts everything back as it was on the undo it offers', () => {
    character.chatPalette!.setPalette('「行くぞ」 @1');
    service.arrange(character, ordered(3, 2, 1, 0));

    snackbar.runAction();

    expect(read()).toEqual(['a', 'b', 'c', 'd']);
    expect(character.shownPicture).toBe(2);
    expect(character.chatPalette!.value).toBe('「行くぞ」 @1');
  });

  it('says and changes nothing where they stand in the order already', () => {
    const told = vi.spyOn(character, 'update');

    service.arrange(character, ordered(0, 1, 2, 3));

    expect(snackbar.current()).toBeNull();
    expect(told).not.toHaveBeenCalled();
  });
});
