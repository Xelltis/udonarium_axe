import { readFileSync } from 'node:fs';

/** The classes the element of the shell's template with this id is drawn with. */
function classesOf(id: string): string[] {
  const html = readFileSync('src/app/app.component.html', 'utf8');
  const layer = html.slice(html.indexOf(`id="${id}"`));
  return layer.slice(layer.indexOf('class="') + 7, layer.indexOf('"', layer.indexOf('class="') + 7)).split(/\s+/);
}

/**
 * The stacking order inside the table must not leak out of it.
 *
 * Without a stacking context on the table layer, a z-index given to something over the board
 * competes with the panels, and what belongs behind comes out in front.
 *
 * The table, and the view from a piece drawn in its place, span what the panels docked at the sides
 * leave of the screen, so nothing on the table is drawn under them.
 */
describe('table layer', () => {
  it('establishes a stacking context of its own', () => {
    expect(classesOf('app-table-layer')).toContain('isolate');
  });

  it('spans the table and the view from a piece across what the docked panels leave of the screen', () => {
    for (const id of ['app-table-layer', 'app-first-person-layer']) {
      expect(classesOf(id)).toContain('table-inset-x');
      expect(classesOf(id)).not.toContain('w-full');
    }
  });

  it('stands the table and the view from a piece between the bands docked at the top and the bottom', () => {
    const html = readFileSync('src/app/app.component.html', 'utf8');
    for (const id of ['app-table-layer', 'app-first-person-layer']) {
      const layer = html.slice(html.indexOf(`id="${id}"`), html.indexOf('>', html.indexOf(`id="${id}"`)));
      expect(layer).toContain('[class.table-inset-y]="!isTableSplit()"');
      expect(layer).not.toContain('h-full');
    }
  });
});
