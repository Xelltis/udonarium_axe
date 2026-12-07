import { computed } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementRole,
  DataElementType,
  DataElementViewMode,
} from '@axe/domain/data/data-element';
import { Config } from '@axe/domain/peer/config';
import { GameDataElementFieldOptionsComponent } from '@axe/features/data-element/game-data-element-field-options/game-data-element-field-options.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('GameDataElementFieldOptionsComponent', () => {
  let component: GameDataElementFieldOptionsComponent;
  let fixture: ComponentFixture<GameDataElementFieldOptionsComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [GameDataElementFieldOptionsComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    fixture = TestBed.createComponent(GameDataElementFieldOptionsComponent);
    component = fixture.componentInstance;
  });

  function show(element: DataElement, kind: 'field' | 'container' = 'field'): HTMLElement {
    fixture.componentRef.setInput('element', element);
    fixture.componentRef.setInput('kind', kind);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  describe('the default a field goes back to (spec 3, settings)', () => {
    const input = (host: HTMLElement, name: string) => host.querySelector<HTMLInputElement>(`[name="${name}"]`);

    it('offers a number one box for its default, with a placeholder saying it keeps none', () => {
      const host = show(DataElement.create('命中', 5, { fieldType: DataElementFieldType.NUMBER }));

      expect(input(host, 'data-default')?.type).toBe('number');
      expect(input(host, 'data-default')?.placeholder).toBe('なし');
      expect(input(host, 'data-default-max')).toBeNull();
    });

    it('offers a resource a box for what is left and one for its maximum', () => {
      const host = show(DataElement.create('HP', 20, { type: DataElementType.NUMBER_RESOURCE, currentValue: 4 }));

      expect(input(host, 'data-default')).not.toBeNull();
      expect(input(host, 'data-default-max')).not.toBeNull();
    });

    it('writes a default as it is typed, a 0 among them, and takes it away when the box is emptied', () => {
      const element = DataElement.create('命中', 5, { fieldType: DataElementFieldType.NUMBER });
      show(element);

      component.defaultText = 0;
      expect(element.getAttribute(DataElementAttribute.DEFAULT)).toBe('0');
      expect(component.defaultText).toBe('0');

      component.defaultText = null;
      expect(element.toAttributes()).not.toHaveProperty(DataElementAttribute.DEFAULT);
      expect(component.defaultText).toBe('');

      component.defaultText = '  ';
      expect(element.toAttributes()).not.toHaveProperty(DataElementAttribute.DEFAULT);
    });

    it('writes the default of a maximum on an attribute of its own', () => {
      const element = DataElement.create('HP', 20, { type: DataElementType.NUMBER_RESOURCE, currentValue: 4 });
      show(element);

      component.defaultMaxText = 20;
      component.defaultText = 18;

      expect(element.getAttribute(DataElementAttribute.DEFAULT_MAX)).toBe('20');
      expect(element.getAttribute(DataElementAttribute.DEFAULT)).toBe('18');
      component.defaultMaxText = '';
      expect(element.toAttributes()).not.toHaveProperty(DataElementAttribute.DEFAULT_MAX);
      expect(element.getAttribute(DataElementAttribute.DEFAULT)).toBe('18');
    });

    it('offers a checkbox a choice of none, ticked and unticked', () => {
      const element = DataElement.create('転倒', 0, {
        type: DataElementType.CHECK,
        fieldType: DataElementFieldType.CHECK,
      });
      const host = show(element);

      expect(host.querySelector('select[name="data-default"]')?.querySelectorAll('option')).toHaveLength(3);
      component.defaultText = '1';
      expect(element.getAttribute(DataElementAttribute.DEFAULT)).toBe('1');
      component.defaultText = '';
      expect(element.toAttributes()).not.toHaveProperty(DataElementAttribute.DEFAULT);
    });

    it('offers a line of text the box while it holds a number or keeps a default, and not a line of prose', () => {
      expect(input(show(DataElement.create('命中', '5')), 'data-default')).not.toBeNull();
      expect(input(show(DataElement.create('命中', '封印中', { 'cs-default': '5' })), 'data-default')).not.toBeNull();
      expect(input(show(DataElement.create('種族', '人間')), 'data-default')).toBeNull();
    });

    it('offers no box to a kind that may keep none', () => {
      const host = show(
        DataElement.create('姿勢', '立ち', { fieldType: DataElementFieldType.SELECT, choices: '立ち' })
      );

      expect(input(host, 'data-default')).toBeNull();
    });
  });

  describe('the bounds of a number', () => {
    it('writes the maximum onto the attribute', () => {
      const element = DataElement.create('Str', 10, { fieldType: DataElementFieldType.NUMBER });
      show(element);

      component.maxText = 100;

      expect(element.getAttribute(DataElementAttribute.MAX)).toBe('100');
    });

    it('stores the bounds as attributes even when they arrive as numbers', () => {
      const element = DataElement.create('Str', 10, { fieldType: DataElementFieldType.NUMBER });
      show(element);

      component.maxText = 300;
      component.minText = 0;

      expect(element.getAttribute(DataElementAttribute.MAX)).toBe('300');
      expect(element.getAttribute(DataElementAttribute.MIN)).toBe('0');
    });

    it('removes the attribute when a bound is cleared', () => {
      const element = DataElement.create('Str', 10, { fieldType: DataElementFieldType.NUMBER, max: '300' });
      show(element);

      component.maxText = null;

      expect(element.getAttribute(DataElementAttribute.MAX)).toBe('');
    });

    it('shows the bounds of a number and not those of a resource', () => {
      const host = show(DataElement.create('Str', 10, { fieldType: DataElementFieldType.NUMBER }));

      expect(host.querySelector('input[name="data-min"]')).not.toBeNull();
      expect(host.querySelector('input[name="data-max-base"]')).toBeNull();
    });
  });

  describe('the maximum of a resource', () => {
    function resource(): DataElement {
      return DataElement.create('HP', 20, {
        type: DataElementType.NUMBER_RESOURCE,
        currentValue: 20,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.RESOURCE,
      });
    }

    it('follows its base and correction once they are set', () => {
      const element = resource();
      show(element);

      component.maxBaseText = 30;
      expect(Number(element.value)).toBe(30);

      component.maxCorrectionText = 5;
      expect(Number(element.value)).toBe(35);
    });

    it('reads the plain maximum as the base where no base is set', () => {
      const element = resource();
      element.setAttribute(DataElementAttribute.MAX, '25');
      show(element);

      expect(component.maxBaseText).toBe('25');
    });
  });

  it('stores the field metadata as attributes', () => {
    const element = DataElement.create('種族', '人間', { fieldType: DataElementFieldType.SELECT });
    show(element);

    component.choicesText = '人間\nエルフ';
    component.unitText = '点';
    component.minText = '0';
    component.maxText = '100';

    expect(element.getAttribute(DataElementAttribute.CHOICES)).toBe('人間\nエルフ');
    expect(element.getAttribute(DataElementAttribute.UNIT)).toBe('点');
    expect(element.getAttribute(DataElementAttribute.MIN)).toBe('0');
    expect(element.getAttribute(DataElementAttribute.MAX)).toBe('100');

    component.unitText = '';

    expect(element.getAttribute(DataElementAttribute.UNIT)).toBe('');
  });

  it('keeps the formula of a calculated field', () => {
    const element = DataElement.create('合計', '', { fieldType: DataElementFieldType.CALC });
    show(element);

    component.formulaText = 'HP + MP';

    expect(element.getAttribute(DataElementAttribute.FORMULA)).toBe('HP + MP');
    expect(component.formulaText).toBe('HP + MP');
  });

  describe('a cell of a table', () => {
    function cellOfTable(): DataElement {
      const table = DataElement.create('技能表', '', {
        role: DataElementRole.SECTION,
        viewMode: DataElementViewMode.TABLE,
      });
      const row = DataElement.create('ギャップ', '', { role: DataElementRole.GROUP });
      const cell = DataElement.create('ギャップ1', 0, {
        role: DataElementRole.FIELD,
        fieldType: DataElementFieldType.CHECK,
      });
      table.appendChild(row);
      row.appendChild(cell);
      return cell;
    }

    it('is told apart from a field outside a table', () => {
      show(cellOfTable());
      expect(component.isTableCellField()).toBe(true);

      show(DataElement.create('メモ', '', { role: DataElementRole.FIELD }));
      expect(component.isTableCellField()).toBe(false);
    });

    it('is told again as the table above it is set to show as a list', async () => {
      const cell = cellOfTable();
      show(cell);
      await Promise.resolve();
      const isCell = computed(() => component.isTableCellField());
      expect(isCell()).toBe(true);

      (cell.parent!.parent as DataElement).setAttribute(DataElementAttribute.VIEW_MODE, DataElementViewMode.NORMAL);
      await Promise.resolve();

      expect(isCell()).toBe(false);
    });

    it('sets the cell metadata', () => {
      const cell = cellOfTable();
      show(cell);

      component.columnLabelText = 'G';
      component.columnGroupText = '技巧';
      component.tableCellText = '技巧-身体';
      component.isGapCell = true;

      expect(cell.getAttribute(DataElementAttribute.COLUMN_LABEL)).toBe('G');
      expect(cell.getAttribute(DataElementAttribute.COLUMN_GROUP)).toBe('技巧');
      expect(cell.getAttribute(DataElementAttribute.CELL_TEXT)).toBe('技巧-身体');
      expect(cell.getAttribute(DataElementAttribute.CELL_KIND)).toBe('gap');

      component.isGapCell = false;

      expect(cell.getAttribute(DataElementAttribute.CELL_KIND)).toBe('');
    });

    it('gives a gap cell a heading where it has none', () => {
      const cell = cellOfTable();
      show(cell);

      component.isGapCell = true;

      expect(cell.getAttribute(DataElementAttribute.COLUMN_LABEL)).not.toBe('');
    });
  });

  it('sets the row heading of a table', () => {
    const table = DataElement.create('技能表タイプ2', '', {
      role: DataElementRole.SECTION,
      viewMode: DataElementViewMode.TABLE,
    });
    show(table, 'container');

    component.rowHeaderLabelText = '技能';

    expect(table.getAttribute(DataElementAttribute.ROW_HEADER_LABEL)).toBe('技能');
  });

  it('offers the judgement settings only once judgement is on', () => {
    const table = DataElement.create('技能表', '', {
      role: DataElementRole.SECTION,
      viewMode: DataElementViewMode.TABLE,
    });
    const host = show(table, 'container');
    expect(host.querySelector('input[name="data-base-difficulty"]')).toBeNull();

    component.toggleJudgeModeEnabled();
    fixture.detectChanges();

    expect(host.querySelector('input[name="data-base-difficulty"]')).not.toBeNull();
  });

  it('switches the full-size pop-up of an image on and off', () => {
    const element = DataElement.create('参考画像', '', { fieldType: DataElementFieldType.IMAGE });
    show(element);

    expect(component.isImagePopupOriginal()).toBe(false);

    component.toggleImagePopupOriginal();

    expect(component.isImagePopupOriginal()).toBe(true);
    expect(element.getAttribute(DataElementAttribute.IMAGE_POPUP_ORIGINAL)).toBe('true');

    component.toggleImagePopupOriginal();

    expect(component.isImagePopupOriginal()).toBe(false);
    expect(element.getAttribute(DataElementAttribute.IMAGE_POPUP_ORIGINAL)).toBe('');
  });

  describe('the colour of a resource’s bar', () => {
    function hp(): DataElement {
      return DataElement.create('HP', 20, {
        type: DataElementType.NUMBER_RESOURCE,
        currentValue: 20,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.RESOURCE,
      });
    }

    it('is set apart from the resource growing worse as it rises, and put back to follow how full it stands', async () => {
      const element = hp();
      const host = show(element);
      const box = () => host.querySelector('input[name="data-gauge-color"]') as HTMLInputElement;

      box().value = '#e53935';
      box().dispatchEvent(new Event('change'));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.getAttribute(DataElementAttribute.GAUGE_COLOR)).toBe('#e53935');
      expect(element.getAttribute(DataElementAttribute.GAUGE_INVERTED)).toBe('');

      host.querySelector<HTMLButtonElement>('[data-testid="data-gauge-color-auto"]')!.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(element.getAttribute(DataElementAttribute.GAUGE_COLOR)).toBe('');
      expect(host.querySelector('[data-testid="data-gauge-color-auto"]')).toBeNull();
    });

    it('is not offered for anything that is not a resource', () => {
      const host = show(DataElement.create('メモ', 'テキスト'));

      expect(host.querySelector('input[name="data-gauge-color"]')).toBeNull();
    });
  });

  describe('the bar a resource shows on its piece', () => {
    /** Whether a version that knew nothing of the room's names would draw the bar: only for `true`. */
    const olderVersionDraws = (element: DataElement) =>
      element.getAttribute(DataElementAttribute.PIECE_GAUGE) === 'true';

    function resource(name: string, own?: string): DataElement {
      return DataElement.create(name, 20, {
        type: DataElementType.NUMBER_RESOURCE,
        currentValue: 20,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.RESOURCE,
        ...(own === undefined ? {} : { [DataElementAttribute.PIECE_GAUGE]: own }),
      });
    }

    const box = (host: HTMLElement) => host.querySelector('input[name="data-piece-gauge"]') as HTMLInputElement;

    afterEach(() => {
      Config.instance.pieceGaugeNames = '';
    });

    it('is ticked for a resource the room names, and unticking it keeps this one resource off, in any version', () => {
      Config.instance.pieceGaugeNames = 'HP,MP';
      const element = resource('HP');
      const host = show(element);
      expect(box(host).checked).toBe(true);

      box(host).click();
      fixture.detectChanges();

      expect(element.getAttribute(DataElementAttribute.PIECE_GAUGE)).toBe('false');
      expect(box(host).checked).toBe(false);
      expect(olderVersionDraws(element)).toBe(false);

      box(host).click();
      fixture.detectChanges();

      expect(element.getAttribute(DataElementAttribute.PIECE_GAUGE)).toBe('true');
      expect(box(host).checked).toBe(true);
    });

    it('writes the choice down either way where the room names nothing, as it always drew it', () => {
      const element = resource('SAN', 'true');
      const host = show(element);
      expect(box(host).checked).toBe(true);

      box(host).click();
      fixture.detectChanges();

      expect(element.getAttribute(DataElementAttribute.PIECE_GAUGE)).toBe('false');
      expect(box(host).checked).toBe(false);
      expect(olderVersionDraws(element)).toBe(false);
    });

    it('follows the room naming the resource and taking it off again', async () => {
      Config.instance.pieceGaugeNames = '';
      const element = resource('MP');
      const host = show(element);
      expect(box(host).checked).toBe(false);

      Config.instance.pieceGaugeNames = 'MP';
      await fixture.whenStable();
      fixture.detectChanges();
      expect(box(host).checked).toBe(true);

      Config.instance.pieceGaugeNames = '';
      await fixture.whenStable();
      fixture.detectChanges();
      expect(box(host).checked).toBe(false);
    });
  });

  describe('a resource set to go over its maximum', () => {
    function bonus(): DataElement {
      return DataElement.create('命中V', 1, {
        type: DataElementType.NUMBER_RESOURCE,
        currentValue: 1,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.RESOURCE,
      });
    }

    it('is set with a box in the resource’s options, and starts out held at its maximum', () => {
      const element = bonus();
      const host = show(element);
      const box = () => host.querySelector('input[name="data-over-resource"]') as HTMLInputElement;
      expect(box().checked).toBe(false);

      box().click();
      fixture.detectChanges();

      expect(element.getAttribute(DataElementAttribute.OVER_RESOURCE)).toBe('true');
      expect(box().checked).toBe(true);
    });

    it('brings a value over the maximum back to it when held there again', () => {
      const element = bonus();
      show(element);
      component.toggleOverResource();
      element.currentValue = 3;

      component.toggleOverResource();

      expect(component.isOverResource()).toBe(false);
      expect(Number(element.currentValue)).toBe(1);
    });

    it('is not offered for anything that is not a resource', () => {
      const note = DataElement.create('メモ', 'テキスト');
      const host = show(note);

      component.toggleOverResource();

      expect(host.querySelector('input[name="data-over-resource"]')).toBeNull();
      expect(note.getAttribute(DataElementAttribute.OVER_RESOURCE)).toBe('');
    });
  });

  describe('what a resource does when it moves', () => {
    function resourceField(): DataElement {
      return DataElement.create('HP', 200, {
        type: DataElementType.NUMBER_RESOURCE,
        currentValue: 200,
        [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.RESOURCE,
      });
    }

    it('is asked about only for a resource', () => {
      show(DataElement.create('メモ', 'テキスト'));
      expect(component.canShowChangeFeedback()).toBe(false);

      show(resourceField());
      expect(component.canShowChangeFeedback()).toBe(true);
    });

    it('starts out neither seen nor heard', () => {
      show(resourceField());

      expect(component.playsEffectOnChange()).toBe(false);
      expect(component.playsSoundOnChange()).toBe(false);
    });

    it('turns each one on and off again', () => {
      show(resourceField());

      component.toggleChangeEffect();
      expect(component.playsEffectOnChange()).toBe(true);
      component.toggleChangeEffect();
      expect(component.playsEffectOnChange()).toBe(false);

      component.toggleChangeSound();
      expect(component.playsSoundOnChange()).toBe(true);
      component.toggleChangeSound();
      expect(component.playsSoundOnChange()).toBe(false);
    });

    it('picks the sound of flesh or of a machine', () => {
      const element = resourceField();
      show(element);

      expect(component.soundSetOnChange()).toBe('flesh');

      component.setSoundSetOnChange('mech');
      expect(component.soundSetOnChange()).toBe('mech');
      expect(element.getAttribute(DataElementAttribute.CHANGE_SOUND_SET)).toBe('mech');

      component.setSoundSetOnChange('flesh');
      expect(component.soundSetOnChange()).toBe('flesh');
    });

    it('offers the type only once the sound is on, showing what is stored', async () => {
      const element = resourceField();
      element.setAttribute(DataElementAttribute.CHANGE_SOUND_SET, 'mech');
      const host = show(element);

      const query = () => host.querySelector('select[name="data-change-sound-set"]');
      expect(query()).toBeNull();

      component.toggleChangeSound();
      fixture.detectChanges();
      await fixture.whenStable();

      const select = query() as HTMLSelectElement;
      expect(select).toBeTruthy();
      expect(select.value).toBe('mech');
    });

    it('floats the number of a change to begin with, and keeps it back from a box beside the effect and the sound', async () => {
      const element = resourceField();
      const host = show(element);
      const box = () => host.querySelector<HTMLInputElement>('input[name="data-change-number-hidden"]')!;
      const boxes = [...host.querySelectorAll('input[type="checkbox"]')].map((input) => input.getAttribute('name'));
      const effectAt = boxes.indexOf('data-change-effect');

      expect(boxes.slice(effectAt, effectAt + 3)).toEqual([
        'data-change-effect',
        'data-change-sound',
        'data-change-number-hidden',
      ]);
      expect(component.hidesNumberOnChange()).toBe(false);
      expect(box().checked).toBe(false);

      box().dispatchEvent(new Event('change'));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(element.getAttribute(DataElementAttribute.CHANGE_NUMBER_HIDDEN)).toBe('true');
      expect(component.hidesNumberOnChange()).toBe(true);
      expect(box().checked).toBe(true);

      box().dispatchEvent(new Event('change'));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(element.getAttribute(DataElementAttribute.CHANGE_NUMBER_HIDDEN)).toBe('false');
      expect(component.hidesNumberOnChange()).toBe(false);
      expect(box().checked).toBe(false);
    });

    it('shows the box unticked for a setting another version left empty or wrote in a way this one does not know', () => {
      for (const value of ['', 'yes', 'TRUE']) {
        const element = resourceField();
        element.setAttribute(DataElementAttribute.CHANGE_NUMBER_HIDDEN, value);
        const host = show(element);

        expect(host.querySelector<HTMLInputElement>('input[name="data-change-number-hidden"]')!.checked, value).toBe(
          false
        );
      }
    });

    it('leaves anything that is not a resource alone', () => {
      const note = DataElement.create('メモ', 'テキスト');
      const host = show(note);

      component.toggleChangeSound();
      component.setSoundSetOnChange('mech');
      component.togglePieceGauge();
      component.toggleResourceSlider();
      component.toggleChangeNumberHidden();

      expect(note.getAttribute(DataElementAttribute.CHANGE_SOUND)).toBe('');
      expect(note.getAttribute(DataElementAttribute.CHANGE_SOUND_SET)).toBe('');
      expect(note.getAttribute(DataElementAttribute.PIECE_GAUGE)).toBe('');
      expect(note.getAttribute(DataElementAttribute.RESOURCE_SLIDER)).toBe('');
      expect(note.getAttribute(DataElementAttribute.CHANGE_NUMBER_HIDDEN)).toBe('');
      expect(host.querySelector('input[name="data-change-number-hidden"]')).toBeNull();
    });
  });
});
