import { ComponentRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PictureEffectService } from '@axe/application/character/picture-effect.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementRole,
  DataElementType,
  DataElementViewMode,
} from '@axe/domain/data/data-element';
import { saveElementTemplate } from '@axe/domain/data/data-element-templates';
import { GameCharacterSettingsTabComponent } from '@axe/features/character/game-character-sheet/game-character-settings-tab.component';
import { PictureEffectPanelOpenerService } from '@axe/features/character/picture-effect-panel/picture-effect-panel-opener.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('GameCharacterSettingsTabComponent', () => {
  let component: GameCharacterSettingsTabComponent;
  let fixture: ComponentFixture<GameCharacterSettingsTabComponent>;
  let componentRef: ComponentRef<GameCharacterSettingsTabComponent>;
  let pointerDeviceService: PointerDeviceService;
  let character: GameCharacter;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [GameCharacterSettingsTabComponent],
      providers: [...TEST_PROVIDERS],
    });
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(GameCharacterSettingsTabComponent);
    component = fixture.componentInstance;
    componentRef = fixture.componentRef;
    pointerDeviceService = TestBed.inject(PointerDeviceService);
    character = GameCharacter.create('settings-test', 1, '');
    componentRef.setInput('character', character);
  });

  afterEach(() => {
    character.destroy();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('shows one who may not hide a name that it is hidden, and that the master alone may show it', () => {
    vi.spyOn(TestBed.inject(RolePermissionService), 'canSeeHidden').mockReturnValue(false);
    character.hideName = true;
    fixture.detectChanges();

    const told = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="settings-hide-name-gm-only"]');
    expect(told?.querySelector('input')?.disabled).toBe(true);
    expect(told?.textContent).toContain('GMのみ');
  });

  it('keeps the piece from every aim by its box, ticked as the piece is kept so, and lets it be aimed at again', async () => {
    const box = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('[data-testid="settings-untargetable"]')!;
    character.targeted = true;
    fixture.detectChanges();
    await fixture.whenStable();
    expect(box().checked).toBe(false);

    box().click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect([character.isUntargetable, character.targeted, box().checked]).toEqual([true, false, true]);

    box().click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect([character.isUntargetable, box().checked]).toEqual([false, false]);

    character.setUntargetable(true);
    TestBed.inject(ObjectChangeService).notifyChanged(character.identifier);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(box().checked).toBe(true);
  });

  it('files the piece under the folder typed as the path is stored, showing it so, and writes nothing where it is filed already', () => {
    const input = document.createElement('input');
    const typed = (value: string) => {
      input.value = value;
      component.onSetFolder({ target: input } as unknown as Event);
    };

    typed(' 敵 ／ ボス / ');

    expect(character.folderName).toBe('敵/ボス');
    expect(input.value).toBe('敵/ボス');

    const written = vi.spyOn(character, 'folderName', 'set');
    typed('敵/ボス ');

    expect(written).not.toHaveBeenCalled();
    expect(input.value).toBe('敵/ボス');
  });

  describe("how high a mount's riders stand", () => {
    async function field(): Promise<HTMLInputElement | null> {
      TestBed.inject(ObjectChangeService).notifyChanged(character.identifier);
      await fixture.whenStable();
      return (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('[data-testid="seat-height"]');
    }

    function type(input: HTMLInputElement, value: string): void {
      input.value = value;
      input.dispatchEvent(new Event('change'));
    }

    it('is asked only of a mount', async () => {
      expect(await field()).toBeNull();

      character.mountable = '1';

      expect(await field()).not.toBeNull();
    });

    it('takes any number in the unit chosen, keeps the riders where they stand as the unit changes, and empties to the default', async () => {
      character.mountable = '1';
      character.specifyKomaImageFlag = true;
      character.komaImageHeight = 500;
      const input = (await field())!;
      expect(component.seatHeightField()).toEqual({ value: null, unit: 'px' });

      type(input, '380');
      expect(character.mountSeatHeight).toBe('380px');

      component.setSeatHeightUnit('percent');
      expect(character.mountSeatHeight).toBe('76%');

      type(input, '-5');
      expect(character.mountSeatHeight).toBe('76%');

      type(input, '');
      expect(character.mountSeatHeight).toBe('');
    });
  });

  describe('templates kept on the piece', () => {
    function partTables(): readonly DataElement[] {
      return character.detailDataElement!.getFirstElementByName('パーツ')!.children;
    }

    it('lists the templates the piece keeps', () => {
      saveElementTemplate(character, partTables()[0]);

      expect(component.elementTemplates().map((template) => template.name)).toEqual(['頭']);
    });

    it('leaves the sheet and its names where they were found', () => {
      const root = character.rootDataElement!;
      saveElementTemplate(character, partTables()[0]);

      expect(character.rootDataElement).toBe(root);
      expect(character.detailDataElement?.parent).toBe(root);
      expect(DataElement.findElementByReference(root, '義眼')).toBe(partTables()[0].children[0]);
    });

    it('opens every template in an editor of its own', () => {
      const [head, arm] = partTables();
      saveElementTemplate(character, head);
      saveElementTemplate(character, arm);

      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).querySelectorAll('.elm-template-editor')).toHaveLength(2);
    });

    it('adds a template to the end of the sheet as a section of its own', () => {
      saveElementTemplate(character, partTables()[0]);

      component.addTemplateToSheet(component.elementTemplates()[0]);

      const added = character.detailDataElement!.children.at(-1)!;
      expect(added.name).toBe('頭');
      expect(added.fieldRole).toBe(DataElementRole.SECTION);
      expect(added.viewMode).toBe(DataElementViewMode.TABLE);
      expect(added.children.map((row) => row.name)).toEqual(['義眼', 'センサー']);
    });
  });

  describe("the piece's size in cells", () => {
    function sizeField(): DataElement {
      return character.commonDataElement!.getFirstElementByName('size')!;
    }

    function controls() {
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      return {
        range: host.querySelector<HTMLInputElement>('[data-testid="piece-size-range"]')!,
        number: host.querySelector<HTMLInputElement>('[data-testid="piece-size-number"]')!,
        cells: () => host.querySelector<HTMLElement>('[data-testid="piece-size-cells"]')!.textContent?.trim(),
      };
    }

    function drag(range: HTMLInputElement, value: string): void {
      range.value = value;
      range.dispatchEvent(new Event('input'));
    }

    function letGo(field: HTMLInputElement, value: string): void {
      field.value = value;
      field.dispatchEvent(new Event('change'));
    }

    function given(value: number): Event {
      return { target: { valueAsNumber: value, value: `${value}` } } as unknown as Event;
    }

    async function settled(): Promise<void> {
      await Promise.resolve();
      fixture.detectChanges();
    }

    afterEach(() => {
      vi.useRealTimers();
    });

    it('offers half a cell to twenty cells, half a cell at a time, on the slider and the number alike', () => {
      const { range, number } = controls();

      for (const field of [range, number]) {
        expect([field.min, field.max, field.step]).toEqual(['0.5', '20', '0.5']);
      }
    });

    it('moves the piece as the slider is dragged, a few times a second, and settles it where it is let go', () => {
      vi.useFakeTimers();
      const { range } = controls();
      const written = vi.spyOn(character, 'size', 'set');

      drag(range, '2');
      drag(range, '2.5');
      drag(range, '3');
      expect(character.size).toBe(1);

      vi.advanceTimersByTime(66);
      expect(character.size).toBe(3);
      expect(written).toHaveBeenCalledTimes(1);

      drag(range, '4');
      letGo(range, '4.5');
      expect(character.size).toBe(4.5);

      vi.advanceTimersByTime(66);
      expect(character.size).toBe(4.5);
      expect(written).toHaveBeenCalledTimes(2);
    });

    it('shows the size dragged to in the number beside the slider, and the size the piece has in cells', async () => {
      const { range, number, cells } = controls();
      expect(cells()).toBe('1マス');

      drag(range, '6.5');
      fixture.detectChanges();
      expect(number.value).toBe('6.5');
      expect(range.value).toBe('6.5');

      letGo(range, '6.5');
      await settled();
      expect(cells()).toBe('6.5マス');
      expect(number.value).toBe('6.5');
    });

    it('holds a size past either end within its bounds, and keeps the size for a number it cannot read', () => {
      const { number } = controls();

      letGo(number, '50');
      expect(character.size).toBe(20);
      expect(number.value).toBe('20');

      letGo(number, '0.1');
      expect(character.size).toBe(0.5);
      expect(number.value).toBe('0.5');

      letGo(number, '');
      expect(character.size).toBe(0.5);
      expect(number.value).toBe('0.5');

      vi.useFakeTimers();
      component.onPieceSizeInput(given(-4));
      vi.advanceTimersByTime(66);
      expect(character.size).toBe(0.5);
      component.onPieceSizeInput(given(80));
      vi.advanceTimersByTime(66);
      expect(character.size).toBe(20);
    });

    it('writes the size field of its basic information that typing on the sheet writes, and adds no field', async () => {
      const { number, range, cells } = controls();
      const fields = character.commonDataElement!.children.length;

      letGo(number, '3');
      expect(Number(sizeField().value)).toBe(3);
      expect(character.commonDataElement!.children).toHaveLength(fields);

      sizeField().value = '7';
      await settled();
      expect(number.value).toBe('7');
      expect(range.value).toBe('7');
      expect(cells()).toBe('7マス');
    });

    it('lets a seat that may not handle the piece move nothing', () => {
      vi.spyOn(TestBed.inject(RolePermissionService), 'canHandle').mockReturnValue(false);
      const { range, number } = controls();
      expect(range.disabled).toBe(true);
      expect(number.disabled).toBe(true);

      vi.useFakeTimers();
      component.onPieceSizeInput(given(5));
      vi.advanceTimersByTime(66);
      component.onPieceSizeChange(given(6));

      expect(character.size).toBe(1);
      expect(component.pieceSizeShown()).toBe(1);
    });

    it('puts the piece the slider was dragged for at its size, though the sheet turns to another first', () => {
      vi.useFakeTimers();
      const other = GameCharacter.create('settings-test-other', 1, '');
      try {
        component.onPieceSizeInput(given(4));
        componentRef.setInput('character', other);
        expect(component.pieceSizeShown()).toBe(1);

        vi.advanceTimersByTime(66);
        expect(character.size).toBe(4);
        expect(other.size).toBe(1);
      } finally {
        other.destroy();
      }
    });

    it('asks of the piece a size dragged a moment before is written to, not of the one the sheet turned to', () => {
      vi.useFakeTimers();
      const other = GameCharacter.create('settings-test-other', 1, '');
      const handled = new Set<GameCharacter>([character, other]);
      vi.spyOn(TestBed.inject(RolePermissionService), 'canHandle').mockImplementation((piece) =>
        handled.has(piece as GameCharacter)
      );
      try {
        component.onPieceSizeInput(given(4));
        handled.delete(other);
        componentRef.setInput('character', other);
        vi.advanceTimersByTime(66);
        expect(character.size).toBe(4);

        componentRef.setInput('character', character);
        component.onPieceSizeInput(given(5));
        handled.delete(character);
        handled.add(other);
        componentRef.setInput('character', other);
        vi.advanceTimersByTime(66);
        expect(character.size).toBe(4);
      } finally {
        other.destroy();
      }
    });

    it('writes a size still waiting when the sheet closes', () => {
      vi.useFakeTimers();
      component.onPieceSizeInput(given(6));

      fixture.destroy();

      expect(character.size).toBe(6);
    });
  });

  it('clamps the piece size, ends the drag and says it changed', () => {
    const objectChange = TestBed.inject(ObjectChangeService);
    const notifySpy = vi.spyOn(objectChange, 'notifyChanged');
    character.komaImageHeight = 120;
    pointerDeviceService.isDragging = true;

    component.chkKomaSize(900);

    expect(character.komaImageHeight).toBe(750);
    expect(pointerDeviceService.isDragging).toBe(false);
    expect(notifySpy).toHaveBeenCalledWith(character.identifier);
  });

  it('keeps the size it had for a value it cannot read', () => {
    character.komaImageHeight = 180;
    component.chkKomaSize(Number.NaN);
    expect(character.komaImageHeight).toBe(180);
  });

  it('sets the flag and says it changed', () => {
    const objectChange = TestBed.inject(ObjectChangeService);
    const notifySpy = vi.spyOn(objectChange, 'notifyChanged');

    component.setSpecifyKomaImageFlag(true);

    expect(character.specifyKomaImageFlag).toBe(true);
    expect(notifySpy).toHaveBeenCalledWith(character.identifier);
  });

  describe("the picture's width and the chain linking it to the height", () => {
    function loaded(naturalWidth: number, naturalHeight: number): Event {
      return { target: { naturalWidth, naturalHeight } } as unknown as Event;
    }

    function typed(value: number): Event {
      return { target: { valueAsNumber: value } } as unknown as Event;
    }

    beforeEach(() => {
      character.specifyKomaImageFlag = true;
      character.komaImageHeight = 300;
      component.onKomaImageLoad(loaded(200, 400));
    });

    it("keeps the picture's proportions to begin with, showing the width they give at the height", () => {
      expect(component.komaSize()).toEqual({ height: 300, width: 150, linked: true });
    });

    it('moves the height with a width typed while linked, and leaves the width to follow', () => {
      component.onChkKomaWidth(typed(100));

      expect(character.komaImageHeight).toBe(200);
      expect(character.komaImageWidth).toBe(0);
      expect(component.komaSize()).toEqual({ height: 200, width: 100, linked: true });
    });

    it('unlinks from where the proportions put the width, then sets the width and height apart', () => {
      component.toggleKomaAspectLink();
      expect(character.komaImageWidth).toBe(150);
      expect(component.komaSize().linked).toBe(false);

      component.onChkKomaWidth(typed(400));
      component.chkKomaSize(250);

      expect(component.komaSize()).toEqual({ height: 250, width: 400, linked: false });
    });

    it("goes back to the picture's own proportions at the height it has once linked again", () => {
      component.toggleKomaAspectLink();
      component.onChkKomaWidth(typed(400));

      component.toggleKomaAspectLink();

      expect(character.komaImageWidth).toBe(0);
      expect(component.komaSize()).toEqual({ height: 300, width: 150, linked: true });
    });
  });

  it('shows no width, and changes nothing for one typed, before the picture has loaded', () => {
    character.specifyKomaImageFlag = true;
    character.komaImageHeight = 300;

    expect(component.komaSize().width).toBeNull();
    component.onChkKomaWidth({ target: { valueAsNumber: 100 } } as unknown as Event);
    expect(character.komaImageHeight).toBe(300);
    expect(character.komaImageWidth).toBe(0);
  });

  it('turns the old check fields into proper tables', () => {
    const section = DataElement.create('旧情報', '', { [DataElementAttribute.ROLE]: DataElementRole.SECTION });
    const group = DataElement.create('基本', '', { [DataElementAttribute.ROLE]: DataElementRole.GROUP });
    const legacy = DataElement.create('旧表', '|項目|済み|\n|灯火|[]|', {
      [DataElementAttribute.ROLE]: DataElementRole.FIELD,
      [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.CHECK_TABLE,
      type: DataElementType.CHECK_TABLE,
    });
    section.appendChild(group);
    group.appendChild(legacy);
    character.detailDataElement!.appendChild(section);

    component.convertLegacyCheckTables();

    const migrated = character.detailDataElement!.children.find((child) => child.name === '旧表');
    const checkCell = migrated?.children[0].getFirstElementByName('済み');
    expect(migrated?.fieldRole).toBe(DataElementRole.SECTION);
    expect(migrated?.viewMode).toBe(DataElementViewMode.TABLE);
    expect(checkCell?.fieldType).toBe(DataElementFieldType.CHECK);
    expect(checkCell?.value).toBe(0);
    expect(group.getFirstElementByName('旧表')).toBeNull();
  });

  it('counts what there is to convert', () => {
    expect(component.legacyCheckTableCount()).toBe(0);
  });

  it('emits the change of place and leaves the setting to its parent', () => {
    const emitted: string[] = [];
    component.locationChange.subscribe((v) => emitted.push(v));

    const select = document.createElement('select');
    select.innerHTML = '<option value="table"></option><option value="common"></option>';
    select.value = 'common';
    const event = new Event('change');
    Object.defineProperty(event, 'target', { value: select });

    component.onSetLocation(event);
    expect(emitted).toEqual(['common']);
  });

  it('puts both angles back to nothing', () => {
    character.rotate = 90;
    character.roll = 180;

    component.resetRotate();
    component.resetRoll();

    expect(character.rotate).toBe(0);
    expect(character.roll).toBe(0);
  });

  describe('the effects on the piece’s picture', () => {
    const host = () => fixture.nativeElement as HTMLElement;
    const card = () => host().querySelector('[data-testid="settings-picture-effects"]')!;
    const listed = () =>
      [...card().querySelectorAll('[data-testid="settings-picture-effect-list"] li')].map((item) => [
        item.textContent?.trim(),
        item.getAttribute('title') ?? '',
      ]);
    const openButton = () =>
      card().querySelector<HTMLButtonElement>('[data-testid="settings-picture-effect-open"]') ?? null;

    async function shown(): Promise<void> {
      TestBed.inject(ObjectChangeService).notifyChanged(character.identifier);
      await fixture.whenStable();
    }

    it('tells each effect with its colour, after the state they are exactly', async () => {
      character.pictureEffects = 'motion:wobble blink:flash/red';
      await shown();

      expect(listed()).toEqual([
        ['瀕死', ''],
        ['ふらつく', ''],
        ['色の明滅', '赤'],
      ]);
    });

    it('tells a colour with no name of its own as it is written, and none where the picture has none', async () => {
      character.pictureEffects = 'glow:#12ab34';
      await shown();
      expect(listed()).toEqual([['光る縁', '#12ab34']]);

      character.pictureEffects = '';
      await shown();
      expect(listed()).toEqual([]);
      expect(card().querySelector('[data-testid="settings-picture-effect-none"]')?.textContent).toContain('なし');
    });

    it('opens the panel the effects are chosen in beside the settings', async () => {
      const open = vi.spyOn(TestBed.inject(PictureEffectPanelOpenerService), 'open').mockImplementation(() => {});
      await shown();

      openButton()!.click();

      expect(open).toHaveBeenCalledWith(character, TestBed.inject(PanelService));
    });

    it('offers the panel to no seat that may not change the effects', async () => {
      vi.spyOn(TestBed.inject(PictureEffectService), 'mayChange').mockReturnValue(false);
      await shown();

      expect(openButton()).toBeNull();
    });

    it('tells a part the effects of its body, which it shows, and offers it no panel', async () => {
      const body = GameCharacter.create('竜', 1, '');
      body.pictureEffects = 'color:mono';
      character.ridingOn = body.identifier;
      character.rideSeat = 'part';
      try {
        await shown();

        expect(listed()).toEqual([
          ['石化', ''],
          ['白黒', ''],
        ]);
        expect(card().textContent).toContain('部位は本体の画像効果で描かれます');
        expect(openButton()).toBeNull();
      } finally {
        body.destroy();
      }
    });
  });
});
