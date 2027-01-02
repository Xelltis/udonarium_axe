import { type GlidePlace, PieceGlide } from '@axe/domain/tabletop/move/piece-glide';

const CELL = 50;
const at = (col: number, row: number, z = 0): GlidePlace => ({ x: col * CELL, y: row * CELL, z });

/** Where a piece moved a cell every so often is shown at each picture, sixty of them a second, until it is there. */
function shownOver(way: readonly GlidePlace[], everyMs: number): GlidePlace[] {
  const glide = new PieceGlide(way[0], CELL);
  const places = [glide.at];
  let told = 1;
  for (let now = 0; now < 5000; now += 1000 / 60) {
    while (told < way.length && now >= (told - 1) * everyMs) glide.goTo(way[told++], now);
    glide.goOn(1000 / 60);
    places.push(glide.at);
    if (told === way.length && glide.isThere) break;
  }
  return places;
}
const between = (places: readonly GlidePlace[]) =>
  places.slice(1).map((to, index) => Math.hypot(to.x - places[index].x, to.y - places[index].y));

describe('PieceGlide', () => {
  it.each([90, 140, 260])(
    'goes evenly along a way it is moved by a cell every %i ms, never leaping nor standing',
    (everyMs) => {
      const steps = between(
        shownOver(
          [0, 1, 2, 3, 4, 5, 6].map((col) => at(col, 0)),
          everyMs
        )
      );
      const even = (CELL * 1000) / 60 / everyMs;
      const onTheWay = steps.slice(Math.ceil(400 / (1000 / 60)), Math.floor((everyMs * 5) / (1000 / 60)));
      expect(onTheWay.length).toBeGreaterThan(1);
      for (const step of onTheWay) expect(Math.abs(step - even) / even).toBeLessThan(0.35);
      expect(Math.max(...steps)).toBeLessThan(even * 2.2);
    }
  );

  it('comes to stand just where the piece does, soon after that does', () => {
    const way = [at(0, 0), at(1, 0), at(1, 1, 25)];
    const places = shownOver(way, 90);
    expect(places.at(-1)).toEqual(way[2]);
    expect(places.length * (1000 / 60)).toBeLessThan(90 + 600);
  });

  it('goes by the way the piece was moved, round a corner rather than across it', () => {
    const places = shownOver([at(0, 0), at(1, 0), at(2, 0), at(2, 1), at(2, 2)], 90);
    const off = places.map(({ x, y }) => Math.min(Math.hypot(Math.max(0, x - 2 * CELL), y), Math.abs(x - 2 * CELL)));
    expect(Math.max(...off)).toBeLessThan(CELL * 0.3);
  });

  it('hurries on rather than fall far behind a piece moved faster than it goes', () => {
    const glide = new PieceGlide(at(0, 0), CELL);
    for (let col = 1; col <= 10; col++) glide.goTo(at(col, 0), (col - 1) * 400);
    let pictures = 0;
    while (!glide.isThere && pictures < 200) {
      glide.goOn(1000 / 60);
      pictures++;
    }
    expect(pictures * (1000 / 60)).toBeLessThan(1800);
    expect(glide.at).toEqual(at(10, 0));
  });
});
