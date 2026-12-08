import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ImageService } from '@axe/application/storage/image.service';
import { PictureSizeService } from '@axe/application/storage/picture-size.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PanelService } from '@axe/application/ui/panel.service';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ImageFile } from '@axe/core/storage/image-file';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { FloorPictureMenuService } from '@axe/features/tabletop/floor-picture/floor-picture-menu.service';
import { FloorPictureSheetComponent } from '@axe/features/tabletop/floor-picture/floor-picture-sheet.component';
import { expectClosesForAGuest } from '@axe/testing/closes-for-a-guest';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

interface DeletedChannel {
  _objectDeleted$: { emit(event: { aliasName: string; identifier: string; isSendFromSelf: boolean }): void };
}

describe('FloorPictureSheetComponent', () => {
  let fixture: ComponentFixture<FloorPictureSheetComponent>;
  let component: FloorPictureSheetComponent;
  let table: GameTable;
  let picture: FloorPicture;
  let pictureSize: { width: number; height: number } | null;
  const changePicture = vi.fn(() => Promise.resolve());

  function field(name: string): HTMLInputElement {
    return fixture.nativeElement.querySelector(`[data-field="${name}"]`);
  }

  function action(name: string): HTMLButtonElement {
    return fixture.nativeElement.querySelector(`[data-action="${name}"]`);
  }

  /** Waits for a change to reach the view, the translations the template asks for among it. */
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  beforeEach(async () => {
    pictureSize = { width: 900, height: 300 };
    PeerCursor.createMyCursor().role = PeerRole.Player;
    vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
    await TestBed.configureTestingModule({
      imports: [FloorPictureSheetComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    TestBed.overrideProvider(PanelService, { useValue: { close: vi.fn() } });
    TestBed.overrideProvider(FloorPictureMenuService, { useValue: { changePicture } });
    vi.spyOn(TestBed.inject(ImageService), 'getEmptyOr').mockImplementation(
      (identifier) => ({ url: identifier ? `blob:${identifier}` : '' }) as ImageFile
    );
    vi.spyOn(TestBed.inject(PictureSizeService), 'sizeOf').mockImplementation(() => pictureSize);

    table = new GameTable();
    table.gridSize = 50;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    picture = FloorPicture.create('地図', 'map', 4, 2);
    table.appendChild(picture);
    fixture = TestBed.createComponent(FloorPictureSheetComponent);
    component = fixture.componentInstance;
    component.picture = picture;
    fixture.detectChanges();
    await settle();
  });

  afterEach(() => {
    table.destroy();
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
    changePicture.mockClear();
  });

  it('closes once its seat may no longer change the pictures', () => {
    expectClosesForAGuest(() => TestBed.createComponent(FloorPictureSheetComponent));
  });

  it('shows the name, the size, the turn and how opaque the picture is, and follows a change to it', async () => {
    expect([field('name').value, field('width').value, field('height').value]).toEqual(['地図', '4', '2']);
    expect([field('rotate').value, field('opacity').value]).toEqual(['0', '100']);

    picture.rotate = 30;
    picture.width = 5;
    await settle();

    expect([field('rotate').value, field('width').value]).toEqual(['30', '5']);
  });

  it('lets the other side follow in the picture’s proportions while asked, and not otherwise', () => {
    component.width = 6;
    expect([picture.width, picture.height]).toEqual([6, 2]);

    field('keep-proportion').click();
    component.height = 1;
    expect([picture.width, picture.height]).toEqual([6, 1]);
  });

  it('keeps a side to a tenth of a cell at the least, and leaves the size alone for what is no size', () => {
    field('keep-proportion').click();
    component.width = 0.01;
    expect(picture.width).toBe(0.1);

    component.height = '' as unknown as number;
    component.height = -3;
    expect(picture.height).toBe(2);
  });

  it('sizes the picture off its own pixels, at the pixels to a cell typed, once its size is known', async () => {
    const pixels = field('pixels-per-cell');
    expect(pixels.value).toBe('225');

    pixels.value = '100';
    pixels.dispatchEvent(new Event('change'));
    action('size-from-picture').click();
    expect([picture.width, picture.height]).toEqual([9, 3]);

    pictureSize = null;
    component.picture = FloorPicture.create('敷物', 'rug', 1, 1);
    await settle();
    expect(action('size-from-picture').disabled).toBe(true);
    component.picture.destroy();
  });

  it('writes the turn, how opaque it is and its lock, with the sound of the lock', () => {
    component.rotate = 90;
    component.opacity = 40;
    component.isLock = true;

    expect([picture.rotate, picture.opacityPercent, picture.isLock]).toEqual([90, 40, true]);
    expect(SoundEffect.play).toHaveBeenCalledWith(PresetSound.lock);
  });

  it('puts the picture over or under the rest of its table, and asks for another picture', () => {
    const other = FloorPicture.create('上', 'map', 1, 1);
    other.zindex = 5;
    table.appendChild(other);

    action('bring-to-front').click();
    expect(picture.zindex).toBeGreaterThan(other.zindex);
    action('send-to-back').click();
    expect(picture.zindex).toBeLessThan(other.zindex);

    action('change-picture').click();
    expect(changePicture).toHaveBeenCalledWith(picture);
  });

  it('says under its fields how many in the room run a version that knows nothing of the pictures', async () => {
    const note = () => fixture.nativeElement.querySelector('[data-testid="floor-picture-unaware"]');
    expect(note()).toBeNull();

    setPeerContextProvider({
      peerContext: { userId: 'sheet-spec' } as IPeerContext,
      peerContexts: [],
      peerIds: ['older'],
      peerId: PeerCursor.myCursor!.peerId,
    });
    const older = new PeerCursor('floor-picture-sheet-older');
    older.initialize();
    older.peerId = 'older';
    await settle();
    expect(note()?.textContent).toContain('1');

    older.floorPictureProtocol = '1';
    TestBed.inject(ObjectChangeService).notifyChanged(older.identifier);
    await settle();
    expect(note()).toBeNull();
  });

  it('closes once the picture is deleted, and not for another', () => {
    const close = TestBed.inject(PanelService).close as ReturnType<typeof vi.fn>;
    const channel = TestBed.inject(ObjectChangeService) as unknown as DeletedChannel;
    const deleted = (identifier: string) =>
      channel._objectDeleted$.emit({ aliasName: FloorPicture.aliasName, identifier, isSendFromSelf: true });

    deleted('another');
    expect(close).not.toHaveBeenCalled();
    deleted(picture.identifier);
    expect(close).toHaveBeenCalledOnce();
  });
});
