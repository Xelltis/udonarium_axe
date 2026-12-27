import { colourNameOf } from '@axe/core/util/colour-name';

describe('colourNameOf', () => {
  it.each([
    ['#c62828', 'red'],
    ['#fca5a5', 'red'],
    ['#ef6c00', 'orange'],
    ['#6b5a43', 'brown'],
    ['#fcd34d', 'yellow'],
    ['#1f4d3a', 'green'],
    ['#7dd3fc', 'cyan'],
    ['#1d3557', 'blue'],
    ['#0000ff', 'blue'],
    ['#c4b5fd', 'purple'],
    ['#f9a8d4', 'pink'],
    ['#455a64', 'gray'],
    ['#ffffff', 'white'],
    ['#222222', 'black'],
  ])('tells %s as %s', (hex, name) => {
    expect(colourNameOf(hex)).toBe(name);
  });

  it('tells what is no colour as a grey', () => {
    expect(colourNameOf('')).toBe('gray');
    expect(colourNameOf('var(--ui-text)')).toBe('gray');
  });
});
