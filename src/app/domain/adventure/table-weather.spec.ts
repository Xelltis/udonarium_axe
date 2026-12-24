import { skyOfTable } from '@axe/domain/adventure/table-weather';

describe('skyOfTable', () => {
  it('has a table out of doors that shows a sky, or that rain or snow falls on, and no other', () => {
    expect(skyOfTable({ skyKind: 'clock', weatherKind: '' })).toEqual({ outdoors: true });
    expect(skyOfTable({ skyKind: '', weatherKind: 'rain' })).toMatchObject({ outdoors: true });
    expect(skyOfTable({ skyKind: 'dark', weatherKind: 'snow' })).toMatchObject({ outdoors: true });
    expect(skyOfTable({ skyKind: '', weatherKind: 'sand' })).toMatchObject({ outdoors: true });
    for (const [skyKind, weatherKind] of [
      ['', ''],
      ['dark', ''],
      ['', 'fog'],
      ['', 'underwater'],
    ]) {
      expect(skyOfTable({ skyKind, weatherKind })).toEqual({});
    }
  });

  it('has a table out of doors under weather there is only under the sky', () => {
    for (const weatherKind of ['blizzard', 'hail', 'gale', 'clouds', 'rainbow', 'aurora', 'meteors']) {
      expect(skyOfTable({ skyKind: '', weatherKind }), weatherKind).toMatchObject({ outdoors: true });
    }
    for (const weatherKind of ['petals', 'fireflies', 'gloom', 'ember', 'signs']) {
      expect(skyOfTable({ skyKind: '', weatherKind }), weatherKind).toEqual({});
    }
  });

  it('has a thunderstorm over one whose weather is that', () => {
    expect(skyOfTable({ skyKind: '', weatherKind: 'storm' })).toMatchObject({
      outdoors: true,
      stormy: true,
    });
  });

  it('has as much weather as falls or blows there in earnest, and none that is laid on thinly', () => {
    const over = (weatherKind: string, weatherDensity?: number) =>
      skyOfTable({ skyKind: '', weatherKind, weatherDensity }).weather;
    expect(over('rain')).toEqual({ falls: 'rain' });
    expect(over('snow')).toEqual({ falls: 'snow' });
    expect(over('storm')).toEqual({ falls: 'rain', wind: true });
    expect(over('sand')).toEqual({ wind: true, sand: true });
    expect(over('blizzard')).toEqual({ falls: 'snow', wind: true });
    expect(over('gale')).toEqual({ wind: true });
    expect([over('hail'), over('petals'), over('aurora')]).toEqual([undefined, undefined, undefined]);
    expect(over('rain', 0.6)).toEqual({ falls: 'rain' });
    expect([over('rain', 0.5), over('fog'), over('')]).toEqual([undefined, undefined, undefined]);
    expect(skyOfTable({ skyKind: 'clock', weatherKind: 'constructor' })).toEqual({ outdoors: true });
  });
});
