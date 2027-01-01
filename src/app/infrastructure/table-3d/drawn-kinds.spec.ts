import { DrawnKinds } from '@axe/infrastructure/table-3d/drawn-kinds';
import { materialColor, vec4 } from 'three/tsl';
import { BoxGeometry, Group, InstancedMesh, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Scene } from 'three/webgpu';
import { describe, expect, it } from 'vitest';

describe('the kinds of thing a scene draws', () => {
  function scene(...things: Mesh[]): Scene {
    const made = new Scene();
    for (const thing of things) made.add(thing);
    return made;
  }

  it('hands back each kind of thing drawn until it is marked readied, and not again', () => {
    const kinds = new DrawnKinds();
    const board = new Mesh(new PlaneGeometry(1, 1), new MeshBasicNodeMaterial());
    const drawn = scene(board);

    const fresh = kinds.unreadied(drawn);
    expect(fresh.kinds).toHaveLength(1);
    expect(fresh.things).toEqual([board]);

    kinds.markReadied(fresh.kinds);

    expect(kinds.unreadied(drawn).kinds).toEqual([]);
  });

  it('gives a material with no node of its own the one it is drawn by all the same, for its pictures to be looked at every time', () => {
    const [bare, own] = [new MeshBasicNodeMaterial({ colorWrite: false }), new MeshBasicNodeMaterial()];
    const given = vec4(1, 0, 0, 1);
    own.outputNode = given;
    new DrawnKinds().unreadied(scene(...[bare, own].map((look) => new Mesh(new PlaneGeometry(1, 1), look))));

    expect(bare.colorNode).toBe(materialColor);
    expect([own.colorNode, own.outputNode]).toEqual([null, given]);
  });

  it('takes a new thing drawn as one already readied for as nothing new', () => {
    const kinds = new DrawnKinds();
    const look = new MeshBasicNodeMaterial();
    const drawn = scene(new Mesh(new PlaneGeometry(1, 1), look));
    kinds.markReadied(kinds.unreadied(drawn).kinds);

    drawn.add(new Mesh(new PlaneGeometry(2, 2), look));

    expect(kinds.unreadied(drawn)).toEqual({ kinds: [], things: [] });
  });

  it('tells a thing drawn many times at once from one of the same look drawn alone, which the card builds apart', () => {
    const kinds = new DrawnKinds();
    const [shape, look] = [new PlaneGeometry(1, 1), new MeshBasicNodeMaterial()];
    const drawn = scene(new InstancedMesh(shape, look, 4));
    kinds.markReadied(kinds.unreadied(drawn).kinds);

    const alone = new Mesh(shape, look);
    drawn.add(alone);

    expect(kinds.unreadied(drawn).things).toEqual([alone]);
  });

  it('hands a kind back again once every thing drawn as it has been let go of, which the card forgets it with', () => {
    const kinds = new DrawnKinds();
    const look = new MeshBasicNodeMaterial();
    const piece = new Mesh(new PlaneGeometry(1, 1), look);
    const drawn = scene(piece);
    kinds.markReadied(kinds.unreadied(drawn).kinds);

    drawn.remove(piece);
    piece.dispatchEvent({ type: 'dispose' });
    const copy = new Mesh(new PlaneGeometry(1, 1), look);
    drawn.add(copy);

    expect(kinds.unreadied(drawn)).toEqual({ kinds: [expect.any(String)], things: [copy] });
  });

  it('keeps a kind readied while something drawn as it is still about', () => {
    const kinds = new DrawnKinds();
    const look = new MeshBasicNodeMaterial();
    const piece = new Mesh(new PlaneGeometry(1, 1), look);
    const drawn = scene(piece, new Mesh(new PlaneGeometry(1, 1), look));
    kinds.markReadied(kinds.unreadied(drawn).kinds);

    drawn.remove(piece);
    piece.dispatchEvent({ type: 'dispose' });
    drawn.add(new Mesh(new PlaneGeometry(1, 1), look));

    expect(kinds.unreadied(drawn).kinds).toEqual([]);
  });

  it('hands a kind back again once its material has been let go of', () => {
    const kinds = new DrawnKinds();
    const look = new MeshBasicNodeMaterial();
    const drawn = scene(new Mesh(new PlaneGeometry(1, 1), look));
    kinds.markReadied(kinds.unreadied(drawn).kinds);

    look.dispose();

    expect(kinds.unreadied(drawn).kinds).toHaveLength(1);
  });

  it('marks nothing readied that nothing is drawn as any more', () => {
    const kinds = new DrawnKinds();
    const look = new MeshBasicNodeMaterial();
    const piece = new Mesh(new PlaneGeometry(1, 1), look);
    const drawn = scene(piece);
    const fresh = kinds.unreadied(drawn).kinds;

    drawn.remove(piece);
    piece.dispatchEvent({ type: 'dispose' });
    kinds.markReadied(fresh);
    drawn.add(new Mesh(new PlaneGeometry(1, 1), look));

    expect(kinds.unreadied(drawn).kinds).toEqual(fresh);
  });

  it('hands back a thing again once its material has changed, or once it throws a shadow', () => {
    const kinds = new DrawnKinds();
    const look = new MeshBasicNodeMaterial();
    const piece = new Mesh(new PlaneGeometry(1, 1), look);
    const drawn = scene(piece);
    kinds.markReadied(kinds.unreadied(drawn).kinds);

    look.needsUpdate = true;
    expect(kinds.unreadied(drawn).kinds).toHaveLength(1);
    kinds.markReadied(kinds.unreadied(drawn).kinds);

    piece.castShadow = true;
    expect(kinds.unreadied(drawn).kinds).toHaveLength(1);
  });

  it('hands back a thing given a geometry that carries something else', () => {
    const kinds = new DrawnKinds();
    const piece = new Mesh(new PlaneGeometry(1, 1), new MeshBasicNodeMaterial());
    const drawn = scene(piece);
    kinds.markReadied(kinds.unreadied(drawn).kinds);
    const box = new BoxGeometry(1, 1, 1);
    box.setAttribute('color', box.getAttribute('normal').clone());

    piece.geometry = box;

    expect(kinds.unreadied(drawn).kinds).toHaveLength(1);
  });

  it('leaves out what is not drawn, hidden or holding nothing to draw', () => {
    const kinds = new DrawnKinds();
    const hidden = new Mesh(new PlaneGeometry(1, 1), new MeshBasicNodeMaterial());
    hidden.visible = false;
    const drawn = scene(hidden);
    drawn.add(new Group());

    expect(kinds.unreadied(drawn).kinds).toEqual([]);
  });
});
