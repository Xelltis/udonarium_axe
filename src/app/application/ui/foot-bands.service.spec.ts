import { TestBed } from '@angular/core/testing';
import { BAND_TOP_PROPERTY, FootBandsService } from '@axe/application/ui/foot-bands.service';

describe('FootBandsService', () => {
  let bands: FootBandsService;
  const style = document.documentElement.style;
  const told = () => style.getPropertyValue(BAND_TOP_PROPERTY);

  beforeEach(() => (bands = TestBed.inject(FootBandsService)));
  afterEach(() => style.removeProperty(BAND_TOP_PROPERTY));

  it('tells how high the highest band goes, whichever of them was measured last', () => {
    const [low, high] = [{}, {}];
    bands.stand(high, 240.4);
    bands.stand(low, 200);
    expect(told()).toBe('240px');
    bands.stand(high, 180);
    expect(told()).toBe('200px');
  });

  it('keeps what the band still there says as another goes, and says nothing once none is left', () => {
    const [going, staying] = [{}, {}];
    bands.stand(going, 240);
    bands.stand(staying, 200);
    bands.leave(going);
    expect(told()).toBe('200px');
    bands.leave(staying);
    expect(told()).toBe('');
  });

  it('writes nothing where nothing has changed', () => {
    const band = {};
    bands.stand(band, 200);
    const write = vi.spyOn(style, 'setProperty');
    bands.stand(band, 200.2);
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });
});
