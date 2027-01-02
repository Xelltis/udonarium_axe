import { type FingersMove, MapEditorFingers } from '@axe/features/map-editor/editor/map-editor-fingers';

describe('MapEditorFingers', () => {
  let fingers: MapEditorFingers;
  let presses: PointerEvent[];
  let moves: FingersMove[];
  let elsewhere: string[];

  function finger(type: string, pointerId: number, clientX: number, clientY: number): PointerEvent {
    return new PointerEvent(type, { bubbles: true, pointerId, pointerType: 'touch', clientX, clientY });
  }

  function send(type: string, pointerId: number, x: number, y: number): void {
    document.body.dispatchEvent(finger(type, pointerId, x, y));
  }

  const hears = (event: Event) => elsewhere.push(event.type);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    presses = [];
    moves = [];
    elsewhere = [];
    fingers = new MapEditorFingers(document, {
      press: (down) => presses.push(down),
      view: (move) => moves.push(move),
    });
    for (const type of ['pointermove', 'pointerup']) document.body.addEventListener(type, hears);
  });

  afterEach(() => {
    fingers.destroy();
    for (const type of ['pointermove', 'pointerup']) document.body.removeEventListener(type, hears);
    vi.useRealTimers();
  });

  it('gives a finger to the tool once no other comes down with it, or it is on its way, or lifted', () => {
    fingers.down(finger('pointerdown', 1, 10, 10));
    expect(presses).toHaveLength(0);
    vi.advanceTimersByTime(100);
    expect(presses).toHaveLength(1);
    send('pointerup', 1, 10, 10);

    fingers.down(finger('pointerdown', 2, 10, 10));
    send('pointermove', 2, 13, 10);
    expect(presses).toHaveLength(1);
    send('pointermove', 2, 30, 10);
    expect(presses).toHaveLength(2);
    send('pointerup', 2, 30, 10);

    fingers.down(finger('pointerdown', 3, 10, 10));
    send('pointerup', 3, 10, 10);
    expect(presses).toHaveLength(3);
    expect(elsewhere).toEqual(['pointerup', 'pointermove', 'pointerup', 'pointerup']);
  });

  it('gives two that come down together to the view, and nothing of them to the tool until both are lifted', () => {
    fingers.down(finger('pointerdown', 1, 100, 100));
    fingers.down(finger('pointerdown', 2, 200, 100));
    vi.advanceTimersByTime(200);

    send('pointermove', 2, 300, 100);
    expect(moves.at(-1)).toEqual({ fingers: 2, from: { x: 150, y: 100 }, to: { x: 200, y: 100 }, by: 2, turned: 0 });
    send('pointermove', 2, 100, 300);
    expect(moves.at(-1)).toMatchObject({ by: 1, turned: 90 });
    send('pointerup', 1, 100, 100);
    send('pointermove', 2, 120, 310);
    expect(moves.at(-1)).toMatchObject({ fingers: 1, from: { x: 100, y: 300 }, to: { x: 120, y: 310 } });
    send('pointerup', 2, 120, 310);

    expect(presses).toEqual([]);
    expect(elsewhere).toEqual([]);
    fingers.down(finger('pointerdown', 3, 10, 10));
    vi.advanceTimersByTime(100);
    expect(presses).toHaveLength(1);
  });

  it('leaves a finger at work on the map to it though another comes down later', () => {
    fingers.down(finger('pointerdown', 1, 100, 100));
    vi.advanceTimersByTime(100);
    fingers.down(finger('pointerdown', 2, 200, 100));
    send('pointermove', 1, 140, 100);

    expect(presses).toHaveLength(1);
    expect(moves).toEqual([]);
    expect(elsewhere).toEqual(['pointermove']);
  });
});
