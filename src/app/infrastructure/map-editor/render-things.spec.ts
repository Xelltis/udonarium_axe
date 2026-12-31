import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import {
  drawnOrder,
  renderThingMarks,
  renderThings,
  type ThingPictures,
} from '@axe/infrastructure/map-editor/render-things';

interface Drawn {
  readonly method: string;
  readonly args: readonly unknown[];
  readonly alpha: number;
  readonly fill: unknown;
}

/** A context that writes down what is drawn on it, with the strength and the fill it is drawn in. */
function context(): { ctx: CanvasRenderingContext2D; drawn: Drawn[] } {
  const drawn: Drawn[] = [];
  const kept: number[] = [];
  const ctx: Record<string, unknown> = { globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1 };
  ctx['save'] = () => kept.push(ctx['globalAlpha'] as number);
  ctx['restore'] = () => (ctx['globalAlpha'] = kept.pop());
  for (const method of 'translate rotate drawImage fillRect strokeRect fillText beginPath moveTo lineTo stroke rect closePath fill arc'.split(
    ' '
  ))
    ctx[method] = (...args: unknown[]) =>
      drawn.push({ method, args, alpha: ctx['globalAlpha'] as number, fill: ctx['fillStyle'] });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}

const TOP = {} as HTMLImageElement;
const FACE = { face: true } as unknown as HTMLImageElement;
const pictures: ThingPictures = {
  modelTop: (model) => (model === 'tree_oak' ? TOP : null),
  wallCap: () => null,
  picture: (identifier) => (identifier === 'moss' ? FACE : null),
};

function thing(over: Partial<SceneThing> = {}, look: Partial<SceneThing['look']> = {}): SceneThing {
  const made = bundledThing(placeableModelOf('tree_oak')!, 'オーク');
  return { ...made, id: 'a', x: 3, y: 4, ...over, look: { ...made.look, ...look } };
}

describe('drawing the things of a map from above', () => {
  it('draws a model by its picture, over the box it stands in and turned as it is', () => {
    const { ctx, drawn } = context();
    const oak = thing({ turn: 90 });

    renderThings(ctx, [oak], 50, pictures);

    const picture = drawn.find(({ method, args }) => method === 'drawImage' && args[0] === TOP)!;
    const [wide, deep] = [oak.width * 50, oak.depth * 50];
    expect(picture.args.slice(1)).toEqual([-wide / 2, -deep / 2, wide, deep]);
    expect(drawn.filter(({ method }) => method === 'translate').at(-1)!.args).toEqual([150, 200]);
    expect(drawn.some(({ method, args }) => method === 'rotate' && args[0] === Math.PI / 2)).toBe(true);
  });

  it('draws a model turned within its box facing the way it does on the table, and marks its front there', () => {
    const { ctx, drawn } = context();
    const long = { width: 3, depth: 1 };
    const twisted = thing({ width: long.depth, depth: long.width }, { modelTurn: '90' });

    renderThings(ctx, [twisted], 50, pictures);
    renderThingMarks(ctx, { picked: [twisted], held: null, band: null }, 50, pictures);

    const picture = drawn.find(({ method, args }) => method === 'drawImage' && args[0] === TOP)!;
    expect(picture.args.slice(3)).toEqual([long.width * 50, long.depth * 50]);
    const turns = drawn.filter(({ method }) => method === 'rotate').map(({ args }) => args[0]);
    expect(new Set(turns)).toEqual(new Set([Math.PI / 2]));
  });

  it('draws the walls of a kit as one band run from cell to cell, over what lies on the floor and under what stands', () => {
    const { ctx, drawn } = context();
    const wall = (x: number) =>
      thing({ id: `${x}`, x, y: 2.5, width: 1, depth: 1 }, { model: 'wall_crypt', name: '壁' });
    const circle = thing({ id: 'circle' }, { height: 0 });
    renderThings(ctx, [thing(), wall(1.5), wall(2.5), circle], 50, pictures);

    const methods = drawn.map(({ method }) => method);
    const pictured = drawn.flatMap(({ method, args }, at) => (method === 'drawImage' && args[0] === TOP ? [at] : []));
    expect(pictured).toHaveLength(2);
    const band = methods.indexOf('rect');
    expect(pictured[0]).toBeLessThan(band);
    expect(pictured[1]).toBeGreaterThan(band);
    expect(methods).not.toContain('fillText');
    // The bands meet halfway between the two cells.
    expect(drawn.some(({ method, args }) => method === 'lineTo' && args[0] === 100)).toBe(true);
  });

  it('draws a block by the picture on its top, and what has no picture as a shape that says what it is', () => {
    const plain = { width: 1, depth: 1 };
    const drawnFor = (look: Partial<SceneThing['look']>) => {
      const { ctx, drawn } = context();
      renderThings(ctx, [thing(plain, look)], 50, pictures);
      return drawn;
    };
    const images = { ...thing().look.images, floor: 'moss' };

    expect(drawnFor({ model: '', images }).some(({ args }) => args[0] === FACE)).toBe(true);
    expect(drawnFor({ model: 'somebody', name: '像' }).find(({ method }) => method === 'fillText')!.args[0]).toBe('像');
    const block = { model: '', name: '', blocksClimb: true, height: 2 };
    const fills = [block, { ...block, doorStyle: 'swing' }, { ...block, model: 'somebody' }].map(
      (look) => drawnFor(look).find(({ method }) => method === 'fillRect')!.fill
    );
    expect(new Set(fills).size).toBe(3);
  });

  it('draws the crown of a tree over the chest under it, whichever was set down first', () => {
    const chest = thing({ id: 'chest' }, { height: 0.5 });
    const shelf = thing({ id: 'shelf', lift: 6 }, { height: 0.5 });

    expect(drawnOrder([thing(), shelf, chest]).map(({ id }) => id)).toEqual(['chest', 'a', 'shelf']);
  });

  it('throws no shadow of a thing on one as high beside it, whichever is drawn first, and one on a lower one', () => {
    /** What is drawn of two things side by side: shadows and pictures, in the order they are. */
    const drawnOf = (second: Partial<SceneThing['look']>) => {
      const { ctx, drawn } = context();
      const shadow = { outline: true } as unknown as HTMLCanvasElement;
      const made = { width: 0, height: 0, getContext: () => ({ drawImage: () => {}, fillRect: () => {} }) };
      const canvas = vi.spyOn(document, 'createElement').mockReturnValue(Object.assign(shadow, made) as never);
      const look = { model: 'shelf', height: 2 };
      const tops = { ...pictures, modelTop: () => ({ shelf: true }) as unknown as HTMLImageElement };
      renderThings(ctx, [thing({ id: 'a' }, look), thing({ id: 'b', x: 4 }, { ...look, ...second })], 50, tops);
      canvas.mockRestore();
      return drawn.filter(({ method }) => method === 'drawImage').map(({ alpha }) => (alpha < 1 ? 'shadow' : 'top'));
    };
    expect(drawnOf({})).toEqual(['shadow', 'shadow', 'top', 'top']);
    expect(drawnOf({ height: 1 })).toEqual(['shadow', 'top', 'shadow', 'top']);
  });

  it('marks what is picked, what is held and the box being drawn, and leaves the context as it was', () => {
    const { ctx, drawn } = context();
    const band = { from: { x: 1, y: 1 }, to: { x: 4, y: 3 } };

    renderThingMarks(ctx, { picked: [thing()], held: thing({ id: 'b' }), band }, 50, pictures);

    const held = drawn.find(({ method, args }) => method === 'drawImage' && args[0] === TOP)!;
    expect(held.alpha).toBeLessThan(1);
    expect(drawn.filter(({ method }) => method === 'strokeRect').length).toBe(3);
    expect(drawn.find(({ method }) => method === 'fillRect')!.args).toEqual([50, 50, 150, 100]);
    expect(ctx.globalAlpha).toBe(1);
  });

  it('lays the picture of a bridge a copy to a cell, its rails along its two sides alone', () => {
    const { ctx, drawn } = context();
    const bridge: SceneThing = {
      ...bundledThing(placeableModelOf('span_timber')!, '橋'),
      ...{ id: 'a', x: 5, y: 5, width: 4, depth: 3, lift: 1.75 },
    };
    const top = { width: 100, height: 100 } as never;
    renderThings(ctx, [bridge], 50, { modelTop: () => top, wallCap: () => null, picture: () => null });
    const laid = drawn.filter(({ method }) => method === 'drawImage').map(({ args }) => args as number[]);
    expect(laid).toHaveLength(4 * (3 + 2));
    const rails = laid.filter(([, , from]) => from === 0 || from === 78);
    expect(new Set(rails.map(([, , , , , , y]) => Math.round(y)))).toEqual(new Set([-75, 64]));
    expect(laid.every(([, , , , , x, , width]) => x >= -100 && x + width <= 100.01)).toBe(true);
    // It hangs over the ground, and throws its shade so far aside.
    expect(drawn.filter(({ method, fill }) => method === 'fillRect' && fill === '#000')).toHaveLength(1);
  });
});
