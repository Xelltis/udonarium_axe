import { classesOf, drawnSourcesUnder, openingTags, tagCarries } from '@axe/testing/drawn-sources';

/** The tags across the app's drawn sources that pass a test, each named with the file it is in. */
function tagsWhere(test: (tag: string) => boolean): string[] {
  return drawnSourcesUnder('src/app').flatMap(({ path, text }) =>
    openingTags(text)
      .filter(test)
      .map((tag) => `${path}: ${tag.replace(/\s+/g, ' ')}`)
  );
}

/** Whether a tag paints a ground of the panel's own under what it holds. */
function paintsGround(tag: string): boolean {
  return classesOf(tag).some((name) => /^bg-ui-(panel|elevated)$/.test(name));
}

describe('a panel docked flat against the edge', () => {
  it('lets the island show through the ground a panel paints under its main part', () => {
    const painted = tagsWhere(
      (tag) => tag.startsWith('<main') && paintsGround(tag) && !tagCarries(tag, 'data-panel-ground')
    );

    expect(painted).toEqual([]);
  });

  it('draws no ground under a bar that stays put over a column once it stands still in a band', () => {
    const painted = tagsWhere(
      (tag) =>
        classesOf(tag).includes('low:static') && paintsGround(tag) && !classesOf(tag).includes('low:bg-transparent')
    );

    expect(painted).toEqual([]);
  });

  it('flattens a row of tabs drawn in a box of its own', () => {
    const boxed = tagsWhere((tag) => {
      const classes = classesOf(tag);
      return (
        /\srole="tablist"/.test(tag) &&
        classes.includes('border') &&
        classes.some((name) => name.startsWith('rounded')) &&
        !tagCarries(tag, 'data-panel-card')
      );
    });

    expect(boxed).toEqual([]);
  });
});
