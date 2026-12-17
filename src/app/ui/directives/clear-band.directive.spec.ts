import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';
import { BAND_ROOM_PROPERTY, BAND_TOP_PROPERTY, ClearBandDirective } from '@axe/ui/directives/clear-band.directive';

@Component({
  imports: [ClearBandDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div appClearBand>{{ said() }}</div>
    @if (hasOver()) {
      <p appClearBand="over"></p>
    }`,
})
class HostComponent {
  readonly said = signal('');
  readonly hasOver = signal(false);
}

describe('ClearBandDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let clearAcross: ReturnType<typeof vi.fn>;
  let roomAcross: ReturnType<typeof vi.fn>;
  let box: DOMRect;

  beforeEach(async () => {
    clearAcross = vi.fn(() => 120);
    roomAcross = vi.fn(() => 900);
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [{ provide: ScreenPlacesService, useValue: { clearAcross, roomAcross } }],
    });
    box = new DOMRect(0, 600, 400, 80);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => box);
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
  });

  afterEach(() => vi.restoreAllMocks());

  const top = () => document.documentElement.style.getPropertyValue(BAND_TOP_PROPERTY);
  const band = () => fixture.nativeElement.querySelector('div') as HTMLElement;
  const left = () => band().style.left;

  it('stands the middle of the band where it is clear at the height it is at', () => {
    expect(clearAcross).toHaveBeenLastCalledWith({ width: 400, height: 80 }, 600);
    expect(left()).toBe('320px');
  });

  it('stands clear by its foot, whatever opens over that', async () => {
    box = new DOMRect(0, 280, 400, 400);
    fixture.componentInstance.said.set('opened');
    await fixture.whenStable();
    expect(clearAcross).toHaveBeenLastCalledWith({ width: 400, height: 160 }, 520);
    expect(left()).toBe('320px');
  });

  it('says how wide it may be there, and marks it where that is little', async () => {
    const room = () => band().style.getPropertyValue(BAND_ROOM_PROPERTY);
    expect(roomAcross).toHaveBeenLastCalledWith(160, 520);
    expect([room(), band().hasAttribute('data-band-narrow')]).toEqual(['900px', false]);
    roomAcross.mockReturnValue(380);
    window.dispatchEvent(new Event('resize'));
    expect([room(), band().hasAttribute('data-band-narrow')]).toEqual(['380px', true]);
    roomAcross.mockReturnValue(900);
    window.dispatchEvent(new Event('resize'));
    expect(band().hasAttribute('data-band-narrow')).toBe(false);
  });

  it('measures it again as what it says changes, as the window is resized and as a pointer is let go', async () => {
    clearAcross.mockReturnValue(40);
    fixture.componentInstance.said.set('longer');
    await fixture.whenStable();
    expect(left()).toBe('240px');
    clearAcross.mockReturnValue(50);
    window.dispatchEvent(new Event('resize'));
    expect(left()).toBe('250px');
    clearAcross.mockReturnValue(60);
    document.dispatchEvent(new Event('pointerup'));
    expect(left()).toBe('260px');
  });

  it('says how far up from the foot of the screen it is clear of, for as long as it stands', async () => {
    const div = fixture.nativeElement.querySelector('div') as HTMLElement;
    div.style.bottom = '112px';
    window.dispatchEvent(new Event('resize'));
    expect(top()).toBe('200px');
    box = new DOMRect(0, 560, 400, 120);
    fixture.componentInstance.said.set('taller');
    await fixture.whenStable();
    expect(top()).toBe('240px');
    fixture.destroy();
    expect(top()).toBe('');
  });

  it('has what stands over the band keep clear as it does, and leave it to the band to say how high it goes', async () => {
    band().style.bottom = '112px';
    window.dispatchEvent(new Event('resize'));
    const { hasOver } = fixture.componentInstance;
    box = new DOMRect(0, 300, 200, 100);
    hasOver.set(true);
    await fixture.whenStable();
    const over = fixture.nativeElement.querySelector('p') as HTMLElement;
    expect([over.style.left, top()]).toEqual(['220px', '220px']);
    box = new DOMRect(0, 0, 0, 0);
    hasOver.set(false);
    await fixture.whenStable();
    expect(top()).toBe('220px');
  });

  it('leaves it where it is while it is not drawn', () => {
    box = new DOMRect(0, 0, 0, 0);
    clearAcross.mockReturnValue(10);
    window.dispatchEvent(new Event('resize'));
    expect(left()).toBe('320px');
  });
});
