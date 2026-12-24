import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { sceneCastOf, writeSceneCast } from '@axe/domain/scene/scene-cast';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { SceneCastEditorComponent } from '@axe/features/scene/scene-cast-editor/scene-cast-editor.component';
import { CAST_CELL, type CastPlaceRoom, castPlaceRoom } from '@axe/testing/cast-place-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** How many pixels of the screen a cell of the map of the spec is across. */
const MAP_CELL = 10;

describe('SceneCastEditorComponent', () => {
  let fixture: ComponentFixture<SceneCastEditorComponent>;
  let room: CastPlaceRoom;
  let scene: BoardScene;

  function open(canEdit = true): HTMLElement {
    fixture = TestBed.createComponent(SceneCastEditorComponent);
    fixture.componentRef.setInput('scene', scene);
    fixture.componentRef.setInput('canEdit', canEdit);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const map = root.querySelector<HTMLElement>('[data-testid="scene-cast-map"]');
    if (map) map.getBoundingClientRect = () => new DOMRect(0, 0, 20 * MAP_CELL, 20 * MAP_CELL);
    return root;
  }

  async function redraw(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const faces = (root: HTMLElement) =>
    [...root.querySelectorAll<HTMLElement>('[data-testid="scene-cast-face"]')].map(({ title, style }) => [
      title,
      parseFloat(style.left) / 5,
      parseFloat(style.top) / 5,
    ]);
  const faceOf = (root: HTMLElement, name: string) =>
    root.querySelector<HTMLButtonElement>(`[data-testid="scene-cast"] button[title="${name}"]:not([aria-pressed])`)!;
  const person = (root: HTMLElement, name: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('[data-testid="scene-cast-person"]')].find((one) =>
      one.textContent?.includes(name)
    )!;
  const cells = () => sceneCastOf(scene.castMembers)?.map(({ place }) => place && [place.x, place.y]);

  /** Carries a face from the middle of a cell of the map to another point of it, counted in cells. */
  function carry(face: HTMLElement, from: [number, number], to: [number, number], more: PointerEventInit = {}): void {
    const middle = { x: from[0] * MAP_CELL, y: from[1] * MAP_CELL };
    face.getBoundingClientRect = () => new DOMRect(middle.x - 5, middle.y - 5, 10, 10);
    const at = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, bubbles: true, ...more });
    face.dispatchEvent(new PointerEvent('pointerdown', at(middle.x + 2, middle.y)));
    face.dispatchEvent(new PointerEvent('pointermove', at(to[0] * MAP_CELL + 2, to[1] * MAP_CELL)));
  }
  const release = (face: HTMLElement) => face.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SceneCastEditorComponent], providers: [...TEST_PROVIDERS] });
    room = castPlaceRoom();
    scene = new BoardScene();
    scene.initialize();
    scene.castMembers = '[]';
  });

  afterEach(() => {
    fixture?.destroy();
    scene.destroy();
    room.leave();
    vi.restoreAllMocks();
  });

  it('shows everybody of the scene on the map, and those with no place yet beside it', () => {
    const [mira, akira, gone] = [room.piece('ミラ', 0, 0), room.piece('アキラ', 0, 0), room.piece('ゴブリン', 0, 0)];
    [mira.sceneKey, akira.sceneKey, gone.sceneKey] = ['mira', 'akira', ''];
    const at = { x: 3, y: 4, z: 0, altitude: 0, rotate: 0, surface: 'floor' };
    scene.castMembers = writeSceneCast([
      { key: 'mira', place: at },
      { key: 'akira', place: null },
      { key: 'left the room', place: at },
    ]);

    const root = open();

    expect(faces(root)).toEqual([['ミラ', 3.5, 4.5]]);
    expect(root.querySelector('[data-testid="scene-cast-placeless"] button')!.getAttribute('title')).toBe('アキラ');
    expect(person(root, 'ミラ').getAttribute('aria-pressed')).toBe('true');
    expect(person(root, 'ゴブリン').getAttribute('aria-pressed')).toBe('false');
  });

  it('moves where the scene has a character, and not the piece, as its face is carried', async () => {
    const mira = room.piece('ミラ', 3, 4);
    const root = open();
    person(root, 'ミラ').click();
    await redraw();
    expect(cells()).toEqual([[3, 4]]);

    const face = faceOf(root, 'ミラ');
    carry(face, [3.5, 4.5], [8.7, 9.2]);
    await redraw();
    expect(faces(root)).toEqual([['ミラ', 8.5, 9.5]]);
    expect(cells()).toEqual([[3, 4]]);

    release(face);
    await redraw();
    expect(cells()).toEqual([[8, 9]]);
    expect(room.cellOf(mira)).toEqual([3, 4]);
  });

  it('leaves a face where it was when it is only pressed, or the carry is broken off', async () => {
    room.piece('ミラ', 3, 4);
    const root = open();
    person(root, 'ミラ').click();
    await redraw();
    const face = faceOf(root, 'ミラ');

    carry(face, [3.5, 4.5], [3.6, 4.5]);
    release(face);
    carry(face, [3.5, 4.5], [9, 9]);
    face.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }));
    await redraw();

    expect(cells()).toEqual([[3, 4]]);
  });

  it('takes the face nearest the press, where a finger lands only in the room round another', async () => {
    room.piece('ミラ', 3, 4);
    room.piece('アキラ', 6, 4);
    const root = open();
    for (const name of ['ミラ', 'アキラ']) {
      person(root, name).click();
      await redraw();
    }
    const over = faceOf(root, 'アキラ');
    over.getBoundingClientRect = () => new DOMRect(6.5 * MAP_CELL - 12, 4.5 * MAP_CELL - 12, 24, 24);
    const at = (x: number, y: number) => ({
      clientX: x * MAP_CELL,
      clientY: y * MAP_CELL,
      pointerId: 1,
      bubbles: true,
    });

    over.dispatchEvent(new PointerEvent('pointerdown', at(3.5, 4.5)));
    over.dispatchEvent(new PointerEvent('pointermove', at(3.5, 9.5)));
    release(over);
    await redraw();

    expect(cells()).toEqual([
      [3, 9],
      [6, 4],
    ]);
  });

  it('gives one with no place the place it is carried to, and none where it is let go of off the map', async () => {
    const piece = room.piece('ミラ', 0, 0);
    piece.setLocation('common');
    const root = open();
    person(root, 'ミラ').click();
    await redraw();
    expect(cells()).toEqual([null]);

    const face = faceOf(root, 'ミラ');
    carry(face, [5, 30], [6, 28]);
    release(face);
    await redraw();
    expect(cells()).toEqual([null]);

    carry(face, [5, 30], [6.4, 7.4]);
    release(face);
    await redraw();
    expect(cells()).toEqual([[6, 7]]);
    expect(piece.location.name).toBe('common');
  });

  it('moves a face a cell along with the arrow keys', async () => {
    room.piece('ミラ', 3, 4);
    const root = open();
    person(root, 'ミラ').click();
    await redraw();

    faceOf(root, 'ミラ').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await redraw();

    expect(cells()).toEqual([[4, 4]]);
  });

  it('has a character in the scene and out of it again, one on another table with no place', async () => {
    room.piece('ミラ', 3, 4);
    const elsewhere = new GameTable();
    elsewhere.name = '洞窟';
    elsewhere.initialize();
    try {
      scene.tableIdentifier = elsewhere.identifier;
      const root = open();

      person(root, 'ミラ').click();
      await redraw();
      expect(cells()).toEqual([null]);

      person(root, 'ミラ').click();
      await redraw();
      expect(cells()).toEqual([]);
    } finally {
      elsewhere.destroy();
    }
  });

  it('takes in who is on the table and where, and says whether it goes on doing so as the room leaves it', async () => {
    room.piece('ミラ', 3, 4);
    room.piece('アキラ', 5, 4);
    const root = open();

    root.querySelector<HTMLButtonElement>('[data-testid="scene-cast-take"]')!.click();
    const keeps = root.querySelector<HTMLInputElement>('[data-testid="scene-cast-keeps"]')!;
    keeps.checked = true;
    keeps.dispatchEvent(new Event('change'));
    await redraw();

    expect(cells()).toEqual([
      [3, 4],
      [5, 4],
    ]);
    expect(scene.castKeeps).toBe('true');
    expect(faces(root)).toHaveLength(2);
  });

  it('offers to look for a character by name only where there are many', async () => {
    const names = Array.from({ length: 12 }, (_, at) => `キャラ${at + 1}`);
    for (const name of names.slice(0, 11)) room.piece(name, 0, 0);
    const root = open();
    expect(root.querySelector('[data-testid="scene-cast-search"]')).toBeNull();

    room.piece(names[11], 0, 0);
    await redraw();
    const search = root.querySelector<HTMLInputElement>('[data-testid="scene-cast-search"]')!;
    search.value = 'キャラ12';
    search.dispatchEvent(new Event('input'));
    await redraw();

    const left = [...root.querySelectorAll('[data-testid="scene-cast-person"]')].map((one) => one.textContent?.trim());
    expect(left).toHaveLength(1);
    expect(left[0]).toContain('キャラ12');
  });

  it('draws the map as large as the table is, with its stages, and moves nothing for one who may not edit', () => {
    room.place('stage', 5, 5, 10, 5);
    room.table.height = 10;
    const mira = room.piece('ミラ', 3, 4);
    mira.sceneKey = 'mira';
    scene.castMembers = writeSceneCast([
      { key: 'mira', place: { x: 3, y: 4, z: 0, altitude: 0, rotate: 0, surface: 'floor' } },
    ]);

    const root = open(false);

    const map = root.querySelector<HTMLElement>('[data-testid="scene-cast-map"]')!;
    expect(map.style.aspectRatio).toBe('20 / 10');
    const stage = map.querySelector('div')!;
    expect([stage.style.left, stage.style.top, stage.style.width, stage.style.height]).toEqual([
      '25%',
      '50%',
      '50%',
      '50%',
    ]);
    const face = faceOf(root, 'ミラ');
    expect(face.disabled).toBe(true);
    carry(face, [3.5, 4.5], [8, 8]);
    release(face);
    expect(cells()).toEqual([[3, 4]]);
    expect(CAST_CELL).toBe(room.table.gridSize);
  });

  it('draws a stage of another table set on every table on the map', () => {
    room.placeOnEveryTable('stage', 5, 5, 10, 5);

    const map = open().querySelector<HTMLElement>('[data-testid="scene-cast-map"]')!;

    const stage = map.querySelector('div')!;
    expect([stage.style.left, stage.style.width]).toEqual(['25%', '50%']);
  });
});
