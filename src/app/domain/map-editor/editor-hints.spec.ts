import { editorHints, type HintSituation } from '@axe/domain/map-editor/editor-hints';

const BARE: HintSituation = {
  tool: 'select',
  lineKind: 'straight',
  holding: false,
  laying: 'one',
  picked: false,
  in3d: false,
  byTouch: false,
};

const told = (over: Partial<HintSituation>) =>
  editorHints({ ...BARE, ...over }).map(({ move, deed }) => `${move} ${deed}`);

describe('editorHints()', () => {
  it('tells what the hand does with what it holds, and what it does with what is picked', () => {
    expect(told({ holding: true })).toEqual([
      'press putDown',
      'wheel turn',
      'shiftWheel size',
      'alt free',
      'esc putAway',
      'rightDrag slide',
    ]);
    expect(told({ picked: true, in3d: true })).toEqual([
      'drag move',
      'altDrag copy',
      'shiftPress pickMore',
      'rightDrag look',
      'shiftRightDrag goOver',
      'wheel nearer',
    ]);
  });

  it('tells how things are laid along the way of the hand, and how they are cleared again', () => {
    expect(told({ holding: true, laying: 'row' })).toEqual([
      'drag lay',
      'wheel turn',
      'shiftWheel size',
      'esc putAway',
      'rightDrag slide',
    ]);
    expect(told({ holding: true, laying: 'strew' })).toContain('altDrag clear');
  });

  it('tells how a room is built, picked and moved, and how a wall is drawn and taken away', () => {
    expect(told({ tool: 'room' }).slice(0, 3)).toEqual(['drag room', 'press pickRoom', 'shiftDrag roomInside']);
    expect(told({ tool: 'room', picked: true })[0]).toBe('drag moveRoom');
    expect(told({ tool: 'wall' }).slice(0, 3)).toEqual(['drag wall', 'shiftDrag straight', 'altDrag clear']);
    expect(told({ tool: 'wall', byTouch: true })).toEqual(['drag wall', 'twoFingers slide']);
  });

  it('gives the wheel one meaning at a time', () => {
    for (const holding of [true, false]) {
      expect(editorHints({ ...BARE, holding }).filter(({ move }) => move === 'wheel')).toHaveLength(1);
    }
  });

  it('says nothing of keys, wheels or second buttons to fingers', () => {
    expect(told({ byTouch: true, picked: true })).toEqual(['drag move', 'twoFingers slide']);
    expect(told({ byTouch: true, holding: true, in3d: true })).toEqual(['press putDown', 'twoFingers look']);
  });

  it('tells apart a line drawn at one stroke from one set corner by corner', () => {
    expect(told({ tool: 'line' })[0]).toBe('drag draw');
    expect(told({ tool: 'line', lineKind: 'polyline' }).slice(0, 2)).toEqual(['press corner', 'doublePress finish']);
  });
});
