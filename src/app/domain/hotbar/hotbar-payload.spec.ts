import {
  defaultHotbarPayload,
  encodeHotbarPayload,
  KEEP_INDEX,
  KEEP_SIZE,
  MAX_STEP_DELAY_MS,
  parseHotbarPayload,
  type PictureEffectAction,
  pictureEffectChangeOf,
} from '@axe/domain/hotbar/hotbar-payload';
import { HOTBAR_SLOT_KINDS } from '@axe/domain/hotbar/hotbar-slot-kind';

describe('hotbar slot payloads', () => {
  it('gives every kind something to start from', () => {
    for (const kind of HOTBAR_SLOT_KINDS) {
      expect(defaultHotbarPayload(kind)).toBeTruthy();
    }
  });

  it('reads back what it wrote', () => {
    const payload = parseHotbarPayload('turn', encodeHotbarPayload({ kind: 'turn', action: 'prev' }));

    expect(payload).toEqual({ kind: 'turn', action: 'prev' });
  });

  it('keeps the fields it understands and fills the rest in', () => {
    const payload = parseHotbarPayload('chat', '{"tab":"main","colorIndex":2}');

    expect(payload).toEqual({ kind: 'chat', tab: 'main', gameType: '', colorIndex: 2 });
  });

  it('reads the name and the size a range slot carries', () => {
    expect(parseHotbarPayload('range', '{"dock":false,"name":"火線","length":6,"width":2}')).toEqual({
      kind: 'range',
      dock: false,
      takesInCaster: false,
      name: '火線',
      length: 6,
      width: 2,
      borderColor: '',
      fillColor: '',
      opacity: 100,
      fillOutline: false,
      rotateSnap: true,
      shiftX: false,
      shiftY: false,
      solid: '',
      solidHeight: 3,
      solidReach: 6,
      pitch: 0,
    });
  });

  it('reads whether a range takes in the piece it follows, off where a slot kept before says nothing', () => {
    const read = (text: string) => parseHotbarPayload('range', text);

    expect(read('{"dock":true,"takesInCaster":true}')).toMatchObject({ takesInCaster: true });
    expect(read('{"dock":true,"takesInCaster":false}')).toMatchObject({ takesInCaster: false });
    expect(read('{"dock":true}')).toMatchObject({ takesInCaster: false });
    expect(read('{"dock":true,"takesInCaster":"true"}')).toMatchObject({ takesInCaster: false });
  });

  it('leaves a range at no size of its own where none is written down', () => {
    expect(parseHotbarPayload('range', '{"dock":true}')).toEqual({
      kind: 'range',
      dock: true,
      takesInCaster: false,
      name: '',
      length: 0,
      width: 0,
      borderColor: '',
      fillColor: '',
      opacity: 100,
      fillOutline: false,
      rotateSnap: true,
      shiftX: false,
      shiftY: false,
      solid: '',
      solidHeight: 3,
      solidReach: 6,
      pitch: 0,
    });
  });

  it('reads what a range slot stands its range up as, and falls back where a value is missing or not one', () => {
    expect(parseHotbarPayload('range', '{"solid":"cone","solidHeight":2.5,"solidReach":0,"pitch":30}')).toMatchObject({
      solid: 'cone',
      solidHeight: 2.5,
      solidReach: 0,
      pitch: 30,
    });
    expect(parseHotbarPayload('range', '{"solid":"dome","solidHeight":"","solidReach":-4,"pitch":200}')).toMatchObject({
      solid: '',
      solidHeight: 3,
      solidReach: 0,
      pitch: 90,
    });
  });

  it('reads the colours and the painting a range slot carries', () => {
    const raw = '{"borderColor":"#112233","fillColor":"#445566","opacity":250,"fillOutline":true,"rotateSnap":false}';
    const payload = parseHotbarPayload('range', raw);

    expect(payload).toMatchObject({
      borderColor: '#112233',
      fillColor: '#445566',
      opacity: 100,
      fillOutline: true,
      rotateSnap: false,
    });
  });

  it('falls back on a value outside what the kind offers', () => {
    expect(parseHotbarPayload('effect', '{"mode":"explode"}')).toEqual({
      kind: 'effect',
      mode: 'cast',
      onSelf: false,
    });
    expect(parseHotbarPayload('turn', '{"action":42}')).toEqual({ kind: 'turn', action: 'next' });
    expect(parseHotbarPayload('chat', '{"colorIndex":-3}')).toEqual({
      kind: 'chat',
      tab: '',
      gameType: '',
      colorIndex: 0,
    });
  });

  it('shrugs off what it cannot read at all', () => {
    expect(parseHotbarPayload('sound', 'not json')).toEqual({ kind: 'sound', local: false });
    expect(parseHotbarPayload('sound', '')).toEqual({ kind: 'sound', local: false });
    expect(parseHotbarPayload('sound', null)).toEqual({ kind: 'sound', local: false });
    expect(parseHotbarPayload('sound', '"just a string"')).toEqual({ kind: 'sound', local: false });
  });

  it('writes nothing for a kind that takes no options', () => {
    expect(encodeHotbarPayload({ kind: 'plain' })).toBe('');
    expect(parseHotbarPayload('diceDeploy', '')).toEqual({ kind: 'plain' });
  });

  describe('what a multi-action waits between its steps', () => {
    it('gives each step a wait of its own', () => {
      const payload = parseHotbarPayload(
        'group',
        JSON.stringify({
          steps: [
            { page: 0, slotIndex: 0, slotIdentifier: 'a' },
            { page: 0, slotIndex: 1, slotIdentifier: 'b', delayMs: 250 },
            { page: 0, slotIndex: 2, slotIdentifier: 'c', delayMs: 1000 },
          ],
        })
      );

      expect(payload.kind === 'group' ? payload.steps.map((step) => step.delayMs) : []).toEqual([0, 250, 1000]);
    });

    it('reads a group written with one wait for the lot as that wait before each step but the first', () => {
      const payload = parseHotbarPayload(
        'group',
        JSON.stringify({
          delayMs: 400,
          steps: [
            { page: 0, slotIndex: 0, slotIdentifier: 'a' },
            { page: 0, slotIndex: 1, slotIdentifier: 'b' },
            { page: 0, slotIndex: 2, slotIdentifier: 'c' },
          ],
        })
      );

      expect(payload.kind === 'group' ? payload.steps.map((step) => step.delayMs) : []).toEqual([0, 400, 400]);
    });

    it('waits no longer than a reader will wait', () => {
      const payload = parseHotbarPayload(
        'group',
        JSON.stringify({ steps: [{ page: 0, slotIndex: 0, slotIdentifier: 'a', delayMs: 99_000 }] })
      );

      expect(payload.kind === 'group' ? payload.steps[0].delayMs : -1).toBe(MAX_STEP_DELAY_MS);
    });
  });

  describe('a look', () => {
    const LEAVES_EFFECTS = { pictureEffect: 'keep', pictureEffectCode: '' } as const;
    const BY_NUMBER_ALONE = { imagePicture: '', portraitPicture: '', folder: null } as const;

    it('starts with every part left alone, the effects on the picture too', () => {
      expect(defaultHotbarPayload('appearance')).toEqual({
        kind: 'appearance',
        image: KEEP_INDEX,
        portrait: KEEP_INDEX,
        size: KEEP_SIZE,
        ...BY_NUMBER_ALONE,
        ...LEAVES_EFFECTS,
      });
    });

    it('reads back what it was told, and takes anything below zero as leaving it', () => {
      expect(parseHotbarPayload('appearance', JSON.stringify({ image: 2, portrait: 0, size: 3 }))).toEqual({
        kind: 'appearance',
        image: 2,
        portrait: 0,
        size: 3,
        ...BY_NUMBER_ALONE,
        ...LEAVES_EFFECTS,
      });
      expect(parseHotbarPayload('appearance', JSON.stringify({ image: -5, portrait: 'x', size: -2 }))).toEqual({
        kind: 'appearance',
        image: KEEP_INDEX,
        portrait: KEEP_INDEX,
        size: KEEP_SIZE,
        ...BY_NUMBER_ALONE,
        ...LEAVES_EFFECTS,
      });
    });

    it('reads back the images its pictures were chosen as, and the folder of portraits it takes into use', () => {
      const look = { image: 2, imagePicture: 'picture-2', portrait: 4, portraitPicture: 'picture-4', folder: '' };
      const payload = parseHotbarPayload('appearance', JSON.stringify(look));

      expect(payload).toMatchObject(look);
      expect(parseHotbarPayload('appearance', encodeHotbarPayload(payload))).toEqual(payload);
      expect(parseHotbarPayload('appearance', JSON.stringify({ folder: 3 }))).toMatchObject({ folder: null });
    });

    it('reads back the effects it lays or takes off, and leaves them alone where it was told nothing it reads', () => {
      const laying = parseHotbarPayload(
        'appearance',
        JSON.stringify({ pictureEffect: 'lay', pictureEffectCode: 'blink:flash/green' })
      );
      expect(laying).toMatchObject({ pictureEffect: 'lay', pictureEffectCode: 'blink:flash/green' });
      expect(parseHotbarPayload('appearance', encodeHotbarPayload(laying))).toEqual(laying);

      expect(parseHotbarPayload('appearance', JSON.stringify({ pictureEffect: 'clear' }))).toMatchObject({
        pictureEffect: 'clear',
      });
      expect(
        parseHotbarPayload('appearance', JSON.stringify({ pictureEffect: 'sparkle', pictureEffectCode: 3 }))
      ).toMatchObject(LEAVES_EFFECTS);
    });
  });

  describe('what a slot does to the effects on its piece’s picture', () => {
    const appearance = (pictureEffect: PictureEffectAction, pictureEffectCode = '') =>
      parseHotbarPayload('appearance', JSON.stringify({ pictureEffect, pictureEffectCode }));

    it('lays the effects of the code, each family once and in their order, or takes them all off', () => {
      expect(pictureEffectChangeOf(appearance('lay', 'motion:sway color:mono motion:hop'))).toEqual({
        kind: 'lay',
        code: 'color:mono motion:sway',
      });
      expect(pictureEffectChangeOf(appearance('clear', 'color:mono'))).toEqual({ kind: 'clear' });
    });

    it('leaves them alone where told to, where the code names nothing this version knows, and in any other kind of slot', () => {
      expect(pictureEffectChangeOf(appearance('keep', 'color:mono'))).toBeNull();
      expect(pictureEffectChangeOf(appearance('lay', 'aura:spin'))).toBeNull();
      expect(pictureEffectChangeOf(appearance('lay'))).toBeNull();
      expect(pictureEffectChangeOf(defaultHotbarPayload('effect'))).toBeNull();
    });
  });

  describe('an entry of the menu', () => {
    it('starts with no entry chosen', () => {
      expect(defaultHotbarPayload('menu')).toEqual({ kind: 'menu', command: '' });
    });

    it('reads back the key it was written with, even one this version does not know', () => {
      const written = encodeHotbarPayload({ kind: 'menu', command: 'fromTheFuture' });

      expect(written).toBe('{"command":"fromTheFuture"}');
      expect(parseHotbarPayload('menu', written)).toEqual({ kind: 'menu', command: 'fromTheFuture' });
    });

    it('falls back to no entry for options it cannot read', () => {
      expect(parseHotbarPayload('menu', '')).toEqual({ kind: 'menu', command: '' });
      expect(parseHotbarPayload('menu', '{"command":3}')).toEqual({ kind: 'menu', command: '' });
    });
  });
});

describe('the options of a scene slot', () => {
  it('reads a scene slot written by nobody as pointing at no scene, putting its music on', () => {
    expect(parseHotbarPayload('scene', '')).toEqual({
      kind: 'scene',
      scene: '',
      sceneName: '',
      keepBgm: false,
      keepCast: false,
    });
  });

  it('reads back the scene and the music left alone', () => {
    expect(
      parseHotbarPayload('scene', '{"kind":"scene","scene":"s-1","sceneName":"夜","keepBgm":true,"keepCast":true}')
    ).toEqual({
      kind: 'scene',
      scene: 's-1',
      sceneName: '夜',
      keepBgm: true,
      keepCast: true,
    });
  });
});
