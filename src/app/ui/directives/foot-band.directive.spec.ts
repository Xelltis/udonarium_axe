import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { BAND_TOP_PROPERTY, FootBandDirective } from '@axe/ui/directives/foot-band.directive';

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
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => box);
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
  });

  afterEach(() => {
    document.documentElement.style.removeProperty(BAND_TOP_PROPERTY);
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
    fixture.componentInstance.said.set('taller');
    await fixture.whenStable();
    expect(top()).toBe('240px');
    fixture.destroy();
    expect(top()).toBe('');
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
