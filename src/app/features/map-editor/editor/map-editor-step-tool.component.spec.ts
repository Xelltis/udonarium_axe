import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GROUND_SHAPES } from '@axe/domain/map-editor/ground-shapes';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorStepToolComponent } from '@axe/features/map-editor/editor/map-editor-step-tool.component';
import { MapEditorSteps } from '@axe/features/map-editor/editor/map-editor-steps';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MapEditorStepToolComponent', () => {
  let fixture: ComponentFixture<MapEditorStepToolComponent>;
  let steps: MapEditorSteps;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MapEditorStepToolComponent],
      providers: [...TEST_PROVIDERS, MapEditorState, MapEditorStoreys, MapEditorSteps],
    }).compileComponents();
    fixture = TestBed.createComponent(MapEditorStepToolComponent);
    steps = TestBed.inject(MapEditorSteps);
    await fixture.whenStable();
  });

  const found = (id: string) => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`);
  const shown = async () => {
    await fixture.whenStable();
    return ['ways', 'rise', 'brush', 'width', 'faces'].filter((name) => found(`map-editor-step-${name}`));
  };

  it('offers every shape, and with each only what it is drawn by', async () => {
    expect(GROUND_SHAPES.every((shape) => found(`map-editor-step-${shape}`))).toBe(true);
    expect(await shown()).toEqual(['ways', 'rise', 'faces']);
    steps.way.set('brush');
    expect(await shown()).toEqual(['ways', 'rise', 'brush', 'faces']);
    for (const shape of ['stairs', 'ramp', 'bridge'] as const) {
      (found(`map-editor-step-${shape}`) as HTMLElement).click();
      expect(steps.shape()).toBe(shape);
      expect(await shown()).toEqual(['rise', 'width', 'faces']);
    }
    (found('map-editor-step-clear') as HTMLElement).click();
    expect(await shown()).toEqual(['ways', 'brush']);
  });

  it('offers a bridge what bears one, one of earth as one of rock', async () => {
    steps.face.set('earth');
    expect(found('map-editor-step-face-earth')).not.toBeNull();
    steps.shape.set('bridge');
    await fixture.whenStable();
    expect(found('map-editor-step-face-earth')).toBeNull();
    expect(found('map-editor-step-face-rock')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('takes a height typed into it no further than ground may be raised at once', () => {
    const input = found('map-editor-step-rise') as HTMLInputElement;
    const type = (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('change'));
      return steps.rise();
    };
    expect([type('2.25'), type('40'), type('')]).toEqual([2.25, 6, 6]);
  });
});
