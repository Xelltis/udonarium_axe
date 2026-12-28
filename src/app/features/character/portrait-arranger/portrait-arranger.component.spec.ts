import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { type ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { setPortraitNameOf } from '@axe/domain/character/character-portrait';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  addPortraitFolder,
  portraitFolderInUse,
  portraitFolderOf,
  portraitFoldersOf,
  putPortraitsIn,
} from '@axe/domain/character/portrait-folders';
import { DataElement } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { PortraitArrangerComponent } from '@axe/features/character/portrait-arranger/portrait-arranger.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TileSortDirective } from '@axe/ui/dragging/tile-sort.directive';

describe('PortraitArrangerComponent', () => {
  let fixture: ComponentFixture<PortraitArrangerComponent>;
  let character: GameCharacter;
  let menu: ReturnType<typeof vi.spyOn>;

  const root = () => fixture.nativeElement as HTMLElement;
  const pictures = () => character.imageDataElement!.children as DataElement[];
  const read = () =>
    pictures()
      .map((picture) => `${picture.value}`)
      .join('');
  const tiles = () => [...root().querySelectorAll<HTMLElement>('[role="option"]')];
  const by = <T extends HTMLElement>(testId: string) => root().querySelector<T>(`[data-testid="${testId}"]`)!;
  const rows = () => [...root().querySelectorAll<HTMLElement>('[data-testid="portrait-folder-row"]')];
  const chosen = () => tiles().flatMap((tile, index) => (tile.getAttribute('aria-selected') === 'true' ? [index] : []));
  const folders = () => pictures().map(portraitFolderOf);

  /** The list of folders and the grid of portraits, each with the hand that moves what is on it. */
  const sorters = () =>
    fixture.debugElement
      .queryAll(By.directive(TileSortDirective))
      .map((found) => found.injector.get(TileSortDirective));

  function told(): void {
    TestBed.inject(ObjectChangeService).notifyChanged(character.identifier);
    fixture.detectChanges();
  }

  function press(index: number, more: MouseEventInit = {}): void {
    tiles()[index].dispatchEvent(new MouseEvent('click', { bubbles: true, ...more }));
    fixture.detectChanges();
  }

  function pressTool(testId: string): void {
    by(testId).click();
    told();
  }

  function type(testId: string, words: string): void {
    const input = by<HTMLInputElement>(testId);
    input.value = words;
    input.dispatchEvent(new Event('change'));
    told();
  }

  /** The names of the last menu opened, and its entry of a name to be pressed. */
  const offered = () => (menu.mock.calls.at(-1)![1] as ContextMenuAction[]).map(({ name }) => name);
  const choose = (name: string) => {
    (menu.mock.calls.at(-1)![1] as ContextMenuAction[]).find((action) => action.name === name)!.action!();
    told();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [PortraitArrangerComponent], providers: [...TEST_PROVIDERS] });
    PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
    menu = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
    character = GameCharacter.create('変身する人', 1, 'a');
    character.addExtendData();
    for (const value of ['b', 'c', 'd', 'e']) {
      character.imageDataElement!.appendChild(DataElement.create('imageIdentifier', value, { type: 'image' }, ''));
    }
    setPortraitNameOf(pictures()[1], '笑顔');
    addPortraitFolder(character.imageDataElement!, '戦闘');
    addPortraitFolder(character.imageDataElement!, '変身後');
    putPortraitsIn([pictures()[3], pictures()[4]], '戦闘');
    fixture = TestBed.createComponent(PortraitArrangerComponent);
    fixture.componentInstance.character.set(character);
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.inject(SnackbarService).dismiss();
    fixture.destroy();
    character.destroy();
    vi.restoreAllMocks();
  });

  it('lists every portrait, the one the piece shows marked, and the folders with how many are in each', () => {
    expect(tiles().map((tile) => tile.title)).toEqual(['立ち絵 1', '笑顔', '立ち絵 3', '立ち絵 4', '立ち絵 5']);
    expect(tiles()[0].querySelector('[data-testid="portrait-shown"]')).not.toBeNull();
    expect(rows().map((row) => row.textContent!.replace(/\s+/g, ''))).toEqual(['folder戦闘2', 'folder変身後0']);
  });

  describe('choosing', () => {
    it('chooses one, one more with Ctrl, and a run with Shift, and lets go of them on Escape or beside them', () => {
      press(1);
      expect(chosen()).toEqual([1]);
      press(3, { ctrlKey: true });
      expect(chosen()).toEqual([1, 3]);
      press(1, { ctrlKey: true });
      expect(chosen()).toEqual([3]);
      press(0);
      press(2, { shiftKey: true });
      expect(chosen()).toEqual([0, 1, 2]);
      expect(by('portraits-chosen').textContent).toContain('3枚');

      root().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect(chosen()).toEqual([]);

      press(2);
      by('portraits').click();
      fixture.detectChanges();
      expect(chosen()).toEqual([]);
    });

    it('lifts all that are chosen with one of them, and one that is not alone', () => {
      press(0);
      press(2, { ctrlKey: true });
      const [, grid] = sorters();
      const identifiers = pictures().map(({ identifier }) => identifier);

      expect(grid.tileSortHeld()(identifiers[2])).toEqual([identifiers[0], identifiers[2]]);
      expect(grid.tileSortHeld()(identifiers[4])).toEqual([identifiers[4]]);
      fixture.detectChanges();
      expect(chosen()).toEqual([4]);
    });
  });

  describe('putting them in order', () => {
    it('moves what was carried beside the portrait it was let go of on', () => {
      const [a, , c, d] = pictures().map(({ identifier }) => identifier);

      sorters()[1].tileDropped.emit({ held: [a, c], over: d, side: 'after' });

      expect(read()).toBe('bdace');
    });

    it('moves the chosen to the head and the foot of what is listed, within the folder looked at', () => {
      rows()[0].click();
      told();
      expect(tiles()).toHaveLength(2);
      press(1);
      pressTool('portraits-front');
      expect(read()).toBe('abced');

      by('portrait-folder-every').click();
      fixture.detectChanges();
      press(0);
      pressTool('portraits-back');
      expect(read()).toBe('bceda');
    });
  });

  describe('the folders', () => {
    it('opens on the folder in use, and looks at another without taking it into use until asked to', () => {
      expect(by('portrait-folder-every').textContent).toContain('使用中');
      rows()[0].click();
      told();
      expect(portraitFolderInUse(character.imageDataElement)).toBe('');

      pressTool('portrait-folder-use');
      expect(portraitFolderInUse(character.imageDataElement)).toBe('戦闘');
      expect(by<HTMLButtonElement>('portrait-folder-use').disabled).toBe(true);

      const again = TestBed.createComponent(PortraitArrangerComponent);
      again.componentInstance.character.set(character);
      again.detectChanges();
      expect(again.nativeElement.querySelectorAll('[role="option"]')).toHaveLength(2);
      again.destroy();
    });

    it('takes what is let go of over one, or moved by the menu, and gives it back to no folder', () => {
      sorters()[1].tileHanded.emit({ held: [pictures()[0].identifier, pictures()[3].identifier], into: '変身後' });
      told();
      expect(folders()).toEqual(['変身後', '', '', '変身後', '戦闘']);

      press(4);
      pressTool('portraits-move');
      expect(offered()).toEqual(['フォルダなし', '戦闘', '変身後', '新しいフォルダ']);
      choose('フォルダなし');
      expect(folders()).toEqual(['変身後', '', '', '変身後', '']);
    });

    it('is made with a name to be typed at once, and keeps its own where the one typed is taken', () => {
      pressTool('portrait-folder-add');
      type('portrait-folder-name', '別衣装');
      const names = () => portraitFoldersOf(character.imageDataElement).map(({ name }) => name);
      expect(names()).toEqual(['戦闘', '変身後', '別衣装']);

      rows()[2].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      fixture.detectChanges();
      type('portrait-folder-name', '戦闘');
      expect(names()).toEqual(['戦闘', '変身後', '別衣装']);
    });

    it('stands in the order it is put in by hand', () => {
      sorters()[0].tileDropped.emit({ held: ['変身後'], over: '戦闘', side: 'before' });

      expect(portraitFoldersOf(character.imageDataElement).map(({ name }) => name)).toEqual(['変身後', '戦闘']);
    });

    it('is asked about before it is taken away with portraits in it, which stay in the list', async () => {
      const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);
      rows()[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      choose('このフォルダを削除');
      await fixture.whenStable();

      expect(ask).toHaveBeenCalledOnce();
      expect(portraitFoldersOf(character.imageDataElement).map(({ name }) => name)).toEqual(['変身後']);
      expect(read()).toBe('abcde');
    });

    it('has the piece show the picture chosen for it once it is taken into use, until that is given up', () => {
      rows()[0].click();
      told();
      press(1);
      pressTool('portrait-folder-piece');
      expect(by('portrait-folder-settings').textContent).toContain('決めた絵に替わる');
      expect(character.shownPicture).toBe(0);

      pressTool('portrait-folder-use');
      expect(character.shownPicture).toBe(4);
    });
  });

  it('names a portrait on F2, and leaves the name as it was on Escape', () => {
    press(2);
    root().dispatchEvent(new KeyboardEvent('keydown', { key: 'F2' }));
    fixture.detectChanges();
    type('portrait-name', ' 怒り ');
    expect(tiles()[2].title).toBe('怒り');

    pressTool('portraits-rename');
    const input = by<HTMLInputElement>('portrait-name');
    input.value = '涙';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(tiles()[2].title).toBe('怒り');
  });

  it('has the piece show the portrait chosen', () => {
    press(3);
    pressTool('portraits-show');

    expect(character.shownPicture).toBe(3);
  });

  it('adds a picture to the folder looked at, and puts another in place of one', async () => {
    const pick = vi.spyOn(TestBed.inject(ModalService), 'open').mockResolvedValue('new');
    rows()[1].click();
    told();
    by('portraits-add').click();
    await fixture.whenStable();
    told();
    expect(folders().at(-1)).toBe('変身後');
    expect(chosen()).toEqual([0]);

    pick.mockResolvedValue('other');
    by('portraits-replace').click();
    await fixture.whenStable();
    expect(pictures().at(-1)!.value).toBe('other');
  });

  it('takes the chosen off only once that was said yes to', async () => {
    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(false);
    press(0);
    press(1, { shiftKey: true });
    by('portraits-delete').click();
    await fixture.whenStable();
    expect(read()).toBe('abcde');

    ask.mockResolvedValue(true);
    root().dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
    await fixture.whenStable();
    expect(read()).toBe('cde');
  });

  it('only shows them to a guest', () => {
    PeerCursor.myCursor!.role = PeerRole.Guest;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor!.identifier);
    told();
    press(0);

    expect(tiles()).toHaveLength(5);
    expect(['portraits-add', 'portraits-move', 'portrait-folder-add'].map((testId) => by(testId))).toEqual([
      null,
      null,
      null,
    ]);
    expect(sorters().map((sorter) => sorter.appTileSort())).toEqual(['off', 'off']);
  });
});
