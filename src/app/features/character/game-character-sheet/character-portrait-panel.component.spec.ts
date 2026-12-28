import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { addPortraitFolder, portraitScaleOf, putPortraitsIn } from '@axe/domain/character/portrait-folders';
import { DataElement } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  CharacterPortraitPanelComponent,
  MAX_PORTRAIT_POSITION,
} from '@axe/features/character/game-character-sheet/character-portrait-panel.component';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TileSortDirective } from '@axe/ui/dragging/tile-sort.directive';

describe('CharacterPortraitPanelComponent', () => {
  let component: CharacterPortraitPanelComponent;
  let fixture: ComponentFixture<CharacterPortraitPanelComponent>;
  let character: GameCharacter;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CharacterPortraitPanelComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    character = GameCharacter.create('立ち絵持ち', 1, '');
    character.addExtendData();
    character.imageDataElement!.appendChild(DataElement.create('imageIdentifier', 'img-1', { type: 'image' }, ''));
    fixture = TestBed.createComponent(CharacterPortraitPanelComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('character', character);
    fixture.detectChanges();
  });

  afterEach(() => character.destroy());

  function changeEvent(value: string): Event {
    return { target: { value } } as unknown as Event;
  }

  describe('naming a portrait', () => {
    it('starts with no name on any portrait', () => {
      expect(component.portraitName()).toBe('');
      expect(component.portraitImages().map((portrait) => portrait.name)).toEqual(['', '']);
    });

    it('writes the name onto the portrait that is picked out', () => {
      component.setKomaIndex(1);
      component.setPortraitName(changeEvent('笑顔'));

      expect(component.portraitName()).toBe('笑顔');
      expect(component.portraitImages().map((portrait) => portrait.name)).toEqual(['', '笑顔']);
    });

    it('leaves the other portraits alone', () => {
      component.setKomaIndex(0);
      component.setPortraitName(changeEvent('通常'));
      component.setKomaIndex(1);
      component.setPortraitName(changeEvent('笑顔'));

      expect(component.portraitImages().map((portrait) => portrait.name)).toEqual(['通常', '笑顔']);
    });
  });

  it('picks which portrait the piece shows, within the ones it has', () => {
    component.setKomaIndex(5);

    expect(component.komaImageIndex()).toBe(1);
  });

  it('removes a portrait and keeps the piece on the picture it showed', () => {
    character.imageDataElement!.appendChild(DataElement.create('imageIdentifier', 'img-2', { type: 'image' }, ''));
    component.setKomaIndex(2);

    component.removePortrait(0);

    expect(component.portraitImages()).toHaveLength(2);
    expect(component.komaImageIndex()).toBe(1);
  });

  it('never removes the last portrait', () => {
    component.removePortrait(1);
    component.removePortrait(0);

    expect(component.portraitImages()).toHaveLength(1);
  });

  it('keeps the place in the chat within the places there are', () => {
    component.setPortraitPos(MAX_PORTRAIT_POSITION + 3);
    expect(character.portraitPosition).toBe(MAX_PORTRAIT_POSITION);

    component.setPortraitPos(-1);
    expect(character.portraitPosition).toBe(0);
  });

  describe('keeping the portraits in order', () => {
    const root = () => fixture.nativeElement as HTMLElement;
    const pictures = () => character.imageDataElement!.children as DataElement[];
    const tiles = () => [...root().querySelectorAll<HTMLElement>('[data-sort-tile]')];
    const read = () => pictures().map((picture) => `${picture.value}`);
    const sorter = () => fixture.debugElement.query(By.directive(TileSortDirective)).injector.get(TileSortDirective);

    function told(): void {
      TestBed.inject(ObjectChangeService).notifyChanged(character.identifier);
      fixture.detectChanges();
    }

    beforeEach(() => {
      PeerCursor.myCursor = Object.assign(new PeerCursor('me'), { role: PeerRole.GameMaster });
      for (const value of ['img-2', 'img-3']) {
        character.imageDataElement!.appendChild(DataElement.create('imageIdentifier', value, { type: 'image' }, ''));
      }
      pictures()[0].value = 'img-0';
      told();
    });

    afterEach(() => TestBed.inject(SnackbarService).dismiss());

    it('moves a portrait dropped beside another, the piece still showing the one it showed', () => {
      component.setKomaIndex(1);

      sorter().tileDropped.emit({ held: [pictures()[3].identifier], over: pictures()[0].identifier, side: 'before' });

      expect(read()).toEqual(['img-3', 'img-0', 'img-1', 'img-2']);
      expect(component.komaImageIndex()).toBe(2);
    });

    it('moves one from its menu as well', () => {
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      tiles()[1].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      const [, actions] = open.mock.calls[0];
      expect(actions.map(({ name }) => name)).toEqual(['先頭へ', '1つ前へ', '1つ後ろへ', '末尾へ', '整理']);

      actions[3].action!();

      expect(read()).toEqual(['img-0', 'img-2', 'img-3', 'img-1']);
      open.mockRestore();
    });

    it('lists the folder in use alone, turned to from its tab, and takes a portrait dropped on a tab into it', () => {
      addPortraitFolder(character.imageDataElement!, '戦闘');
      putPortraitsIn([pictures()[1], pictures()[2]], '戦闘');
      told();
      const tabs = () => [...root().querySelectorAll<HTMLElement>('[data-testid="sheet-portrait-folders"] button')];
      expect(tabs().map((tab) => tab.textContent!.trim())).toEqual(['すべて', '戦闘']);

      tabs()[1].click();
      told();
      expect(tiles().map((tile) => tile.dataset['sortTile'])).toEqual([
        pictures()[1].identifier,
        pictures()[2].identifier,
      ]);

      sorter().tileHanded.emit({ held: [pictures()[1].identifier], into: '' });
      told();
      expect(tiles()).toHaveLength(1);
    });

    it('opens the window they are put in order in', () => {
      const open = vi
        .spyOn(TestBed.inject(ObjectPanelService), 'openPortraitArranger')
        .mockImplementation(() => undefined);

      root().querySelector<HTMLElement>('[data-testid="sheet-portraits-arrange"]')!.click();

      expect(open).toHaveBeenCalledWith(character);
    });

    it('sets how large the character stands in novel mode once the slider is let go of', () => {
      const slider = root().querySelector<HTMLInputElement>('[data-testid="sheet-novel-size"]')!;
      slider.value = '70';
      slider.dispatchEvent(new Event('input'));
      expect(portraitScaleOf(character.imageDataElement)).toBe(1);

      slider.dispatchEvent(new Event('change'));
      expect(portraitScaleOf(character.imageDataElement)).toBe(0.7);
    });

    it('leaves them as they are for a guest', () => {
      PeerCursor.myCursor!.role = PeerRole.Guest;
      told();

      component['drop']({ held: [pictures()[3].identifier], over: pictures()[0].identifier, side: 'before' });

      expect(read()).toEqual(['img-0', 'img-1', 'img-2', 'img-3']);
      expect(root().querySelector<HTMLInputElement>('[data-testid="sheet-novel-size"]')!.disabled).toBe(true);
    });
  });
});
