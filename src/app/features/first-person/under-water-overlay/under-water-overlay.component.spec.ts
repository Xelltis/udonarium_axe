import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MotionService } from '@axe/application/ui/motion.service';
import {
  UnderWaterOverlayComponent,
  type WaterRoundEye,
} from '@axe/features/first-person/under-water-overlay/under-water-overlay.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const POND: WaterRoundEye = { color: '#c8f0ff', density: 0.6, current: null };

describe('UnderWaterOverlayComponent', () => {
  let fixture: ComponentFixture<UnderWaterOverlayComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [UnderWaterOverlayComponent], providers: [...TEST_PROVIDERS] });
    TestBed.inject(MotionService).set('on');
    // What drifts in the water is settled by the domain specs. This watches only what is laid
    // over the view, so it never takes hold of a 2D context, which differs between runtimes.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as never);
    fixture = TestBed.createComponent(UnderWaterOverlayComponent);
    fixture.componentRef.setInput('water', POND);
  });

  afterEach(() => vi.restoreAllMocks());

  function canvases(): number {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelectorAll('effect-canvas').length;
  }

  it('lays the colour of the water over the view before it knows its size, and nothing drifting', () => {
    // Drawing before the observer has run would make a canvas no pixels wide.
    expect(canvases()).toBe(0);
    expect((fixture.nativeElement as HTMLElement).querySelector('div')?.style.background.length).toBeGreaterThan(0);
  });

  it('draws what drifts in the water once the size is known', () => {
    fixture.componentInstance['size'].set({ width: 1280, height: 720 });
    expect(canvases()).toBe(1);
  });

  it('leaves what drifts to the scene where the whole map is under water, and with motion turned off', () => {
    fixture.componentInstance['size'].set({ width: 1280, height: 720 });
    fixture.componentRef.setInput('driftsInScene', true);
    expect(canvases()).toBe(0);

    fixture.componentRef.setInput('driftsInScene', false);
    TestBed.inject(MotionService).set('off');
    expect(canvases()).toBe(0);
    expect(fixture.componentInstance.wash().length).toBeGreaterThan(0);
  });

  it('stays behind the panels', () => {
    // The panels set no stacking order, so an overlay that has one would cover them.
    const host = fixture.nativeElement as HTMLElement;
    expect(host.className).not.toMatch(/(^|\s)z-/);
    expect(host.style.zIndex).toBe('');
  });
});
