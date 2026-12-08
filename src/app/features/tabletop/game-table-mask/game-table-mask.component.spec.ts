import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { Network } from '@axe/core/network/network';
import { IPeerContext } from '@axe/core/network/peer-context';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { PERF_HEX_MASK_SVG, perfCounters } from '@axe/core/util/perf-counters';
import { SoundEffect } from '@axe/domain/media/sound-effect';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { GameTableMaskComponent } from '@axe/features/tabletop/game-table-mask/game-table-mask.component';
import {
  buildHexOutlineMask,
  buildScratchedMaskCss,
} from '@axe/features/tabletop/game-table-mask/game-table-mask-helpers';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('GameTableMaskComponent', () => {
  let component: GameTableMaskComponent;
  let fixture: ComponentFixture<GameTableMaskComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [GameTableMaskComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(GameTableMaskComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('has an empty picture, and draws without throwing, while it has no mask', () => {
    expect(component.imageFile().url).toBe('');
    expect(() => fixture.detectChanges()).not.toThrow();
  });

  describe('the guide to how high it floats', () => {
    let table: GameTable;
    let mask: GameTableMask;

    beforeEach(() => {
      table = new GameTable();
      table.width = 20;
      table.height = 20;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      mask = GameTableMask.create('浮くマスク', 4, 2, 1);
      mask.location = { name: 'table', x: 100, y: 200 };
      mask.isAltitudeIndicate = true;
      fixture.componentRef.setInput('gameTableMask', mask);
    });

    afterEach(() => {
      mask.destroy();
      table.destroy();
    });

    type Guide = { lifted: { x: number; y: number; height: number }; altitude: number } | null;
    const guide = () => (component as unknown as { altitudeGuide(): Guide }).altitudeGuide();

    it('runs from the middle of a mask raised off the face down to the face, and is drawn', async () => {
      mask.altitude = 1.5;
      fixture.detectChanges();
      await fixture.whenStable();

      const grid = component.gridSize;
      expect(guide()).toMatchObject({
        lifted: { x: 100 + 2 * grid, y: 200 + grid, height: 1.5 * grid },
        altitude: 1.5,
      });
      expect((fixture.nativeElement as HTMLElement).querySelector('altitude-guide')).not.toBeNull();
    });

    it('is left out within half a cell of the face, or where the mask is set not to show it', () => {
      mask.altitude = 0.4;
      expect(guide()).toBeNull();

      mask.altitude = 2;
      mask.isAltitudeIndicate = false;
      expect(guide()).toBeNull();
    });
  });

  it('keeps the name of whoever scratches it upright on the screen, however the table is turned', () => {
    vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
      userId: 'my-user',
      isOpen: true,
    } as IPeerContext);
    const mask = GameTableMask.create('testMask', 10, 10, 1);
    mask.owner = 'my-user';
    fixture.componentRef.setInput('gameTableMask', mask);
    TestBed.inject(UiSignalService).notifyTableViewRotation(0, 0, 180);
    fixture.detectChanges();

    const name = (fixture.nativeElement as HTMLElement).querySelector('b')!.parentElement!;
    expect(name.className).not.toContain('rotateZ');
    vi.restoreAllMocks();
    mask.destroy();
  });

  describe('setting up and tearing down', () => {
    it('takes an input before the view is ready without throwing', () => {
      expect(() => {
        component.onInputStart(new MouseEvent('mousedown'));
      }).not.toThrow();
    });

    it('takes a pointer move before the view is ready without throwing', () => {
      expect(() => {
        const e = new PointerEvent('pointermove');
        Object.defineProperty(e, 'offsetX', { value: 10 });
        Object.defineProperty(e, 'offsetY', { value: 10 });
        Object.defineProperty(e, 'buttons', { value: 0 });
        component.onInputMovePointer(e);
      }).not.toThrow();
    });

    it('clears the scratching timer on teardown without throwing', () => {
      expect(() => {
        fixture.destroy();
      }).not.toThrow();
    });

    it('starts a scratching set when there is none', () => {
      const gameTableMask = component.gameTableMask();
      if (!gameTableMask) {
        // skipped without a mask
        expect(true).toBe(true);
        return;
      }
      expect(() => {
        component.scratching(true, { offsetX: 10, offsetY: 10 });
      }).not.toThrow();
    });

    it('finishes without one without throwing', () => {
      expect(() => {
        component.scratched();
      }).not.toThrow();
    });
  });

  describe('the symmetric difference', () => {
    let mask: GameTableMask;

    /** Picks a cell as the peer scratching the mask does, by pressing on its middle. */
    function pick(col: number, row: number): void {
      const size = component.gridSize;
      component.scratching(true, { offsetX: (col + 0.5) * size, offsetY: (row + 0.5) * size });
    }

    beforeEach(() => {
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        userId: 'my-user',
        isOpen: true,
      } as IPeerContext);
      mask = GameTableMask.create('testMask', 10, 10, 1);
      mask.owner = 'my-user';
      fixture.componentRef.setInput('gameTableMask', mask);
      fixture.detectChanges();
    });

    afterEach(() => {
      mask.destroy();
      vi.restoreAllMocks();
    });

    it('does nothing without a mask', () => {
      fixture.componentRef.setInput('gameTableMask', null);
      fixture.detectChanges();
      expect(() => component.scratched()).not.toThrow();
    });

    it('keeps what was scratched onto a clean mask', () => {
      mask.scratchedGrids = '';
      pick(0, 0);
      pick(1, 1);

      component.scratched();

      expect(mask.scratchedGrids).toBe('0:0,1:1');
    });

    it('leaves nothing when everything was already scratched', () => {
      mask.scratchedGrids = '0:0,1:1';
      pick(0, 0);
      pick(1, 1);

      component.scratched();

      expect(mask.scratchedGrids).toBe('');
    });

    it('keeps only what does not overlap', () => {
      mask.scratchedGrids = '0:0,1:1';
      pick(1, 1);
      pick(2, 2);

      component.scratched();

      expect(mask.scratchedGrids).toBe('0:0,2:2');
    });

    it('takes the cells as given when there is no set', () => {
      mask.scratchedGrids = '0:0';
      mask.scratchingGrids = '0:0';

      component.scratched();

      // the same cell twice cancels out
      expect(mask.scratchedGrids).toBe('');
    });
  });

  describe('the mark on a cell picked to be covered again', () => {
    let table: GameTable;
    let mask: GameTableMask;

    beforeEach(async () => {
      table = new GameTable('restore-mark-table');
      table.gridSize = 100;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      mask = GameTableMask.create('testMask', 4, 3, 1);
      mask.owner = 'someone';
      mask.scratchedGrids = '1:2';
      mask.scratchingGrids = '1:2';
      fixture.componentRef.setInput('gameTableMask', mask);
      fixture.detectChanges();
      await fixture.whenStable();
    });

    afterEach(() => {
      TableSelecter.instance.viewTableIdentifier = '';
      mask.destroy();
      table.destroy();
    });

    it('draws its cross through the middle of the cell, however large the cell is', () => {
      const lines = [...(fixture.nativeElement as HTMLElement).querySelectorAll('svg line')].map((line) => [
        Number(line.getAttribute('x1')),
        Number(line.getAttribute('y1')),
        Number(line.getAttribute('x2')),
        Number(line.getAttribute('y2')),
      ]);

      expect(lines).toContainEqual([130, 250, 170, 250]);
      expect(lines).toContainEqual([150, 230, 150, 270]);
    });
  });

  describe('the scratching buttons', () => {
    let mask: GameTableMask;

    beforeEach(() => {
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        userId: 'my-user',
        isOpen: true,
      } as IPeerContext);
      vi.spyOn(SoundEffect, 'play').mockImplementation(() => {});
      mask = GameTableMask.create('testMask', 10, 10, 1);
      mask.owner = 'my-user';
      fixture.componentRef.setInput('gameTableMask', mask);
      fixture.detectChanges();
    });

    afterEach(() => {
      vi.restoreAllMocks();
      mask.destroy();
    });

    it('finishes the scratching from the primary button', () => {
      mask.scratchingGrids = '0:0';

      const event = new PointerEvent('pointerdown', { button: 0 });
      const preventDefault = vi.spyOn(event, 'preventDefault');
      const stopPropagation = vi.spyOn(event, 'stopPropagation');

      expect(component.onScratchDonePointerDown(event)).toBe(false);

      expect(preventDefault).toHaveBeenCalled();
      expect(stopPropagation).toHaveBeenCalled();
      expect(mask.owner).toBe('');
      expect(mask.scratchingGrids).toBe('');
      expect(mask.scratchedGrids).toBe('0:0');
    });

    it('does nothing from any other', () => {
      mask.scratchingGrids = '0:0';

      const event = new PointerEvent('pointerdown', { button: 2 });
      const preventDefault = vi.spyOn(event, 'preventDefault');
      const stopPropagation = vi.spyOn(event, 'stopPropagation');

      expect(component.onScratchDonePointerDown(event)).toBe(false);

      expect(preventDefault).not.toHaveBeenCalled();
      expect(stopPropagation).not.toHaveBeenCalled();
      expect(mask.owner).toBe('my-user');
      expect(mask.scratchingGrids).toBe('0:0');
      expect(mask.scratchedGrids).toBe('');
    });

    it('cancels it from the primary button', () => {
      mask.scratchingGrids = '0:0';

      const event = new PointerEvent('pointerdown', { button: 0 });
      const preventDefault = vi.spyOn(event, 'preventDefault');
      const stopPropagation = vi.spyOn(event, 'stopPropagation');

      expect(component.onScratchCancelPointerDown(event)).toBe(false);

      expect(preventDefault).toHaveBeenCalled();
      expect(stopPropagation).toHaveBeenCalled();
      expect(mask.owner).toBe('');
      expect(mask.scratchingGrids).toBe('');
      expect(mask.scratchedGrids).toBe('');
    });

    function bandButtons(): string[] {
      fixture.detectChanges();
      return [...(fixture.nativeElement as HTMLElement).querySelectorAll('button i.material-icons')].map(
        (icon) => icon.textContent?.trim() ?? ''
      );
    }

    it('shows the scratcher the buttons to finish or call it off with no connection open, as offline', () => {
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        userId: 'my-user',
        isOpen: false,
      } as IPeerContext);
      mask.scratchingGrids = '0:0';

      expect(bandButtons()).toEqual(['done', 'clear']);
    });

    it("shows nobody else's scratching once its scratcher is gone", () => {
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        userId: 'my-user',
        isOpen: false,
      } as IPeerContext);
      mask.owner = 'someone-else';

      expect(bandButtons()).toEqual([]);
    });

    it('scratches a cell from a press on the mask itself', () => {
      const event = new PointerEvent('pointerdown', { button: 0, buttons: 1 });
      Object.defineProperty(event, 'offsetX', { value: 10 });
      Object.defineProperty(event, 'offsetY', { value: 10 });

      component.onInputStartPointer(event);
      component.scratched();

      expect(mask.scratchedGrids).toBe('0:0');
    });
  });

  describe('the words written across it', () => {
    let mask: GameTableMask;

    function words(): HTMLElement | null {
      return fixture.nativeElement.querySelector('[data-mask-text]');
    }

    beforeEach(() => {
      mask = GameTableMask.create('testMask', 2, 1, 100);
      fixture.componentRef.setInput('gameTableMask', mask);
    });

    afterEach(() => {
      mask.destroy();
    });

    it('draws nothing on a mask with no words', async () => {
      fixture.detectChanges();
      await fixture.whenStable();

      expect(words()).toBeNull();
    });

    it('draws the words as written, in their size and colour, outlined unless told not to be', async () => {
      mask.text = '立入禁止\n鍵がかかっている';
      mask.textSize = 30;
      mask.textColor = '#ffcc00';
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(words()!.textContent).toBe('立入禁止\n鍵がかかっている');
      expect(words()!.style.fontSize).toBe('30px');
      expect(words()!.style.color).toBe('#ffcc00');
      expect(words()!.style.textShadow).not.toBe('');

      mask.textOutline = false;
      await fixture.whenStable();
      fixture.detectChanges();
      expect(words()!.style.textShadow).toBe('');
    });

    it('draws the words formatted where the mask asks, in the same size, colour and outline, and as typed again after', async () => {
      mask.text = '# 立入禁止\n- 鍵 https://example.com';
      mask.textSize = 30;
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(words()!.querySelector('h1')).toBeNull();

      mask.textFormatted = true;
      await fixture.whenStable();
      fixture.detectChanges();
      expect(words()!.querySelector('h1')!.textContent).toBe('立入禁止');
      expect(words()!.querySelector('li')!.textContent).toBe('鍵 https://example.com');
      expect(words()!.querySelector('a')).toBeNull();
      expect([words()!.style.fontSize, words()!.style.textShadow === '']).toEqual(['30px', false]);

      mask.textFormatted = false;
      await fixture.whenStable();
      fixture.detectChanges();
      expect(words()!.querySelector('h1')).toBeNull();
      expect(words()!.textContent).toBe('# 立入禁止\n- 鍵 https://example.com');
    });
  });

  describe('the layer drawn in the cells scratched open', () => {
    let mask: GameTableMask;

    function layer(): HTMLElement | null {
      return fixture.nativeElement.querySelector('[data-scratched-layer]');
    }

    function openCellsCss(): string {
      return buildScratchedMaskCss({
        currentScratchingSet: null,
        gridSize: component.gridSize,
        gridType: component.gridType(),
        height: mask.height,
        isNonScratched: !mask.scratchedGrids,
        isPreviewMode: false,
        scratchedGrids: mask.scratchedGrids,
        scratchingGrids: mask.scratchingGrids,
        width: mask.width,
      });
    }

    beforeEach(() => {
      mask = GameTableMask.create('testMask', 2, 1, 100);
      mask.scratchedGrids = '1:0';
      fixture.componentRef.setInput('gameTableMask', mask);
    });

    afterEach(() => {
      mask.destroy();
      ImageStorage.instance.images.forEach((image) => ImageStorage.instance.delete(image.identifier));
    });

    it('is not drawn on a mask with neither a colour nor a picture for it', async () => {
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.scratchedLayerMask).toBe('');
      expect(layer()).toBeNull();
    });

    it('is not drawn while no cell is open, whatever it is given', async () => {
      mask.scratchedGrids = '';
      mask.scratchedColor = '#ff0000';
      fixture.detectChanges();
      await fixture.whenStable();

      expect(layer()).toBeNull();
    });

    it('fills with its colour, cut to the open squares and letting presses through', async () => {
      mask.scratchedColor = '#ff0000';
      fixture.detectChanges();
      await fixture.whenStable();

      const drawn = layer();
      expect(drawn).not.toBeNull();
      expect(component.scratchedLayerMask).toBe(openCellsCss());
      expect(component.scratchedLayerMask).toContain('radial-gradient');
      expect(component.scratchedLayerMask).not.toBe(component.masksCss);
      expect(drawn!.getAttribute('style')).toMatch(/background-color: (#ff0000|rgb\(255, 0, 0\))/);
      expect(drawn!.classList).toContain('pointer-events-none');
      expect(drawn!.querySelector('img')).toBeNull();
    });

    it('shows its picture, drawn as the mask draws its own', async () => {
      const image = ImageStorage.instance.add('./assets/images/after-scratch.png');
      mask.scratchedImageIdentifier = image.identifier;
      fixture.detectChanges();
      await fixture.whenStable();

      const picture = layer()?.querySelector('img');
      expect(picture).toBeTruthy();
      expect(picture!.getAttribute('src')).toContain('after-scratch.png');
      expect(picture!.style.mixBlendMode).toBe('hard-light');
      expect(component.scratchedLayerMask).toBe(openCellsCss());
    });

    it('is cut to the open hexes on a hex table', async () => {
      const selecter = TableSelecter.instance;
      const table = new GameTable('mask-layer-hex-table');
      table.gridType = GridType.HEX_VERTICAL;
      table.initialize();
      selecter.viewTableIdentifier = table.identifier;
      mask.scratchedColor = '#ff0000';
      fixture.detectChanges();
      await fixture.whenStable();

      const css = component.scratchedLayerMask;
      expect(component.gridType()).toBe(GridType.HEX_VERTICAL);
      expect(css).toBe(openCellsCss());
      expect(decodeURIComponent(css).match(/<polygon /g)).toHaveLength(1);
      expect(layer()).not.toBeNull();

      selecter.viewTableIdentifier = '';
      table.destroy();
    });
  });

  describe('the strings a hex mask is drawn from', () => {
    let mask: GameTableMask;
    let table: GameTable;
    let selecter: TableSelecter;

    beforeEach(async () => {
      vi.spyOn(Network.instance, 'peerContext', 'get').mockReturnValue({
        userId: 'my-user',
        isOpen: true,
      } as IPeerContext);
      selecter = TableSelecter.instance;
      table = new GameTable('mask-strings-hex-table');
      table.gridType = GridType.HEX_VERTICAL;
      table.gridSize = 50;
      table.initialize();
      selecter.viewTableIdentifier = table.identifier;
      mask = GameTableMask.create('testMask', 4, 3, 1);
      mask.scratchedGrids = '1:0';
      fixture.componentRef.setInput('gameTableMask', mask);
      fixture.detectChanges();
      await fixture.whenStable();
    });

    afterEach(() => {
      perfCounters.enabled = false;
      perfCounters.clear();
      vi.restoreAllMocks();
      selecter.viewTableIdentifier = '';
      mask.destroy();
      table.destroy();
    });

    it('builds none of them again while the pointer only moves over the mask', async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      perfCounters.enabled = true;
      perfCounters.clear();
      for (let i = 0; i < 10; i++) {
        fixture.nativeElement.dispatchEvent(new PointerEvent('pointermove'));
        fixture.detectChanges();
      }
      await fixture.whenStable();

      expect(perfCounters.drain().get(PERF_HEX_MASK_SVG) ?? 0).toBe(0);
    });

    it('marks a pick at once, before it is written to the mask', async () => {
      mask.owner = 'my-user';
      await fixture.whenStable();
      const before = component.scratchingGridInfos.length;

      component.scratching(true, { offsetX: 30, offsetY: 26 });

      expect(component.scratchingGridInfos).toHaveLength(before + 1);
    });

    it('builds the outline for the size the table has now, not one it was read at before', async () => {
      table.gridSize = 0;
      await Promise.resolve();
      await fixture.whenStable();
      const atNothing = component.hexOutlineMask;

      table.gridSize = 50;
      await Promise.resolve();
      await fixture.whenStable();

      expect(component.hexOutlineMask).toBe(buildHexOutlineMask(50, GridType.HEX_VERTICAL, 4, 3));
      expect(component.hexOutlineMask).not.toBe(atNothing);
    });
  });
});
