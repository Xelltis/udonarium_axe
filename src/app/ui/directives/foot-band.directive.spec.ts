import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BAND_TOP_PROPERTY } from '@axe/application/ui/foot-bands.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { FootBandDirective } from '@axe/ui/directives/foot-band.directive';

@Component({
  imports: [FootBandDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div appFootBand>{{ said() }}</div>`,
})
class HostComponent {
  readonly said = signal('');
}

describe('FootBandDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let box: DOMRect;
  let sizedAnew: () => void;
  const tableWidth = signal(1280);

  beforeEach(async () => {
    tableWidth.set(1280);
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [...TEST_PROVIDERS] });
    vi.spyOn(TestBed.inject(PanelDockService), 'tableRange').mockImplementation(() => ({
      left: 0,
      top: 0,
      right: tableWidth(),
      bottom: 800,
      width: tableWidth(),
      height: 800,
    }));
    box = new DOMRect(0, 600, 400, 80);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(told: () => void) {
          sizedAnew = told;
        }
        observe() {}
        disconnect() {}
      }
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => box);
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
  });

  afterEach(() => {
    document.documentElement.style.removeProperty(BAND_TOP_PROPERTY);
    document.documentElement.style.removeProperty('--axe-table-bottom');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const top = () => document.documentElement.style.getPropertyValue(BAND_TOP_PROPERTY);
  const band = () => fixture.nativeElement.querySelector('div') as HTMLElement;

  it('leaves where it stands across to its styles, in the middle of the table whatever else is there', () => {
    expect(band().style.left).toBe('');
  });

  it('says how far up from the foot of the screen its top stands, for as long as it stands', async () => {
    band().style.bottom = '112px';
    window.dispatchEvent(new Event('resize'));
    expect(top()).toBe('200px');
    box = new DOMRect(0, 560, 400, 120);
    sizedAnew();
    expect(top()).toBe('240px');
    fixture.destroy();
    expect(top()).toBe('');
  });

  it('says so again once what it is stood over is written on the root of the page', async () => {
    band().style.bottom = '162px';
    document.documentElement.style.setProperty('--axe-table-bottom', '50px');
    await new Promise((resolve) => setTimeout(resolve));
    expect(top()).toBe('250px');
  });

  it('is not measured again as the page is drawn for anything else', async () => {
    const measured = vi.mocked(HTMLElement.prototype.getBoundingClientRect);
    measured.mockClear();
    for (const said of ['one', 'two', 'three']) {
      fixture.componentInstance.said.set(said);
      await fixture.whenStable();
    }
    expect(measured).not.toHaveBeenCalled();
  });

  it('leaves how high it goes as it was while it is not drawn', () => {
    band().style.bottom = '112px';
    window.dispatchEvent(new Event('resize'));
    box = new DOMRect(0, 0, 0, 0);
    window.dispatchEvent(new Event('resize'));
    expect(top()).toBe('200px');
  });

  it('marks the band for what is in it to be drawn small where the table is narrow', async () => {
    expect(band().hasAttribute('data-band-narrow')).toBe(false);
    tableWidth.set(600);
    await fixture.whenStable();
    expect(band().hasAttribute('data-band-narrow')).toBe(true);
    tableWidth.set(1280);
    await fixture.whenStable();
    expect(band().hasAttribute('data-band-narrow')).toBe(false);
  });
});
