import {
  asFunctionRole,
  DEFAULT_FUNCTION_ROLE,
  DEFAULT_FUNCTION_SPEC,
  MAP_FUNCTION_ROLES,
  sanitizeFunctionLayerLook,
  sanitizeFunctionSpec,
  TERRAIN_FACE_KEYS,
} from '@axe/domain/tabletop/function-paint';

describe('asFunctionRole()', () => {
  it('reads the roles it knows', () => {
    for (const role of MAP_FUNCTION_ROLES) expect(asFunctionRole(role)).toBe(role);
  });

  it('reads anything else as the one a new layer starts on', () => {
    expect(asFunctionRole('damage')).toBe(DEFAULT_FUNCTION_ROLE);
    expect(asFunctionRole(undefined)).toBe(DEFAULT_FUNCTION_ROLE);
  });
});

describe('sanitizeFunctionLayerLook()', () => {
  it('reads a layer saved under the old name for shut ground as ground nothing gets through', () => {
    const look = sanitizeFunctionLayerLook('moveBlock', {});

    expect(look.role).toBe('moveCost');
    expect(look.spec.moveCost.blocks).toBe(true);
  });

  it('leaves a layer that only puts a price on the ground open', () => {
    const look = sanitizeFunctionLayerLook('moveCost', { moveCost: { extraCost: 2 } });

    expect(look.spec.moveCost.blocks).toBe(false);
    expect(look.spec.moveCost.extraCost).toBe(2);
  });

  it('reads a role it does not know as the one a new layer starts on', () => {
    expect(sanitizeFunctionLayerLook('damage', {}).role).toBe(DEFAULT_FUNCTION_ROLE);
  });

  it('keeps the other roles as they were saved', () => {
    expect(sanitizeFunctionLayerLook('terrain', { terrain: { height: 3 } }).role).toBe('terrain');
  });
});

describe('sanitizeFunctionSpec()', () => {
  it('reads a brush saved before it held a depth or a charge as knee-deep and leaving the charge to the kind', () => {
    const spec = sanitizeFunctionSpec({ hazard: { kind: 'water', element: 'HP' } });

    expect(spec.hazard.depth).toBe(0.5);
    expect(spec.hazard.turbidity).toBe(0.15);
    expect(spec.hazard.dirt).toBe(0);
    expect(spec.hazard.color).toBe('');
    expect(spec.hazard.leaves).toBe(0);
    expect(spec.hazard.flowSpeed).toBe(0);
    expect(spec.hazard.flowDirection).toBe(0);
    expect(spec.hazard.ice).toBe(0);
    expect(spec.hazard.extraCost).toBeNull();
  });

  it('keeps how much of the water was painted frozen over, reading empty or unreadable as open water', () => {
    expect(sanitizeFunctionSpec({ hazard: { kind: 'water', ice: '0.456' } }).hazard.ice).toBe(0.46);
    expect(sanitizeFunctionSpec({ hazard: { kind: 'water', ice: 4 } }).hazard.ice).toBe(1);
    expect(sanitizeFunctionSpec({ hazard: { kind: 'water', ice: '' } }).hazard.ice).toBe(0);
    expect(sanitizeFunctionSpec({ hazard: { kind: 'water', ice: 'thick' } }).hazard.ice).toBe(0);
  });

  it('keeps the way water was painted to flow, turned back within one round', () => {
    const spec = sanitizeFunctionSpec({ hazard: { kind: 'water', flowSpeed: '0.456', flowDirection: '-45' } });

    expect(spec.hazard.flowSpeed).toBe(0.46);
    expect(spec.hazard.flowDirection).toBe(315);
  });

  it('keeps a brush set to charge nothing, and holds the depth to tenths of a cell', () => {
    const spec = sanitizeFunctionSpec({ hazard: { kind: 'water', depth: '1.26', turbidity: '0.456', extraCost: 0 } });

    expect(spec.hazard.depth).toBe(1.3);
    expect(spec.hazard.turbidity).toBe(0.46);
    expect(spec.hazard.extraCost).toBe(0);
  });

  it('keeps how many cells one tile of a wall covers, kept in range, and reads a brush saved before as one cell', () => {
    const asked = sanitizeFunctionSpec({
      terrain: { tiledTexture: true, tileCellsWide: 2, tileCellsHigh: 30 },
    }).terrain;
    const older = sanitizeFunctionSpec({ terrain: { tiledTexture: true, tileCellsWide: '' } }).terrain;

    expect([asked.tileCellsWide, asked.tileCellsHigh]).toEqual([2, 8]);
    expect([older.tileCellsWide, older.tileCellsHigh]).toEqual([1, 1]);
  });

  it('keeps how a wall takes a piece walking at it, and whether an object is walked through, reading a brush saved before as neither', () => {
    const asked = sanitizeFunctionSpec({ terrain: { passage: 'shut' }, object: { passesThrough: true } });
    const older = sanitizeFunctionSpec({ terrain: { passage: 'ajar' }, object: {} });

    expect([asked.terrain.passage, asked.object.passesThrough]).toEqual(['shut', true]);
    expect([older.terrain.passage, older.object.passesThrough]).toEqual(['auto', false]);
  });

  it('hands back the defaults for a layer that carries nothing', () => {
    expect(sanitizeFunctionSpec(undefined)).toEqual(DEFAULT_FUNCTION_SPEC);
    expect(sanitizeFunctionSpec({})).toEqual(DEFAULT_FUNCTION_SPEC);
  });

  it('keeps what it is given', () => {
    const spec = sanitizeFunctionSpec({
      terrain: { height: 3, blocksSight: false },
      mask: { color: '#112233' },
    });

    expect(spec.terrain.height).toBe(3);
    expect(spec.terrain.blocksSight).toBe(false);
    expect(spec.mask.color).toBe('#112233');
  });

  it('keeps the lock of a door laid by a brush, reading one saved before doors had locks, or unreadable, as none', () => {
    expect(sanitizeFunctionSpec({ terrain: { doorStyle: 'swing', doorLocked: true } }).terrain.doorLocked).toBe(true);
    expect(sanitizeFunctionSpec({ terrain: { doorStyle: 'swing' } }).terrain.doorLocked).toBe(false);
    expect(sanitizeFunctionSpec({ terrain: { doorStyle: 'swing', doorLocked: '1' } }).terrain.doorLocked).toBe(false);
  });

  it('keeps the height ground sets whoever it carries off down at, reading none or nonsense as on top of what stands there', () => {
    const height = (warpHeight: unknown) => sanitizeFunctionSpec({ trigger: { warpHeight } }).trigger.warpHeight;

    expect(height('2.5')).toBe('2.5');
    expect(height('0')).toBe('0');
    expect(height('')).toBe('');
    expect(height('high')).toBe('');
    expect(height('500')).toBe('99');
    expect(sanitizeFunctionSpec({}).trigger.warpHeight).toBe('');
  });

  it('keeps the line ground says for what it takes, and what it weighs written the one way it is written', () => {
    const trigger = sanitizeFunctionSpec({
      trigger: { tookSay: '{コマ}は{量}失った', rules: '{ "results": [ { "subject": "left" } ] }' },
    }).trigger;

    expect(trigger.tookSay).toBe('{コマ}は{量}失った');
    expect(JSON.parse(trigger.rules).results[0]).toMatchObject({ subject: 'left', compare: 'ge', value: 0 });
    expect(sanitizeFunctionSpec({ trigger: { rules: 'broken' } }).trigger.rules).toBe('');
    expect(sanitizeFunctionSpec({}).trigger).toMatchObject({ tookSay: '', rules: '' });
  });

  it('keeps whether a stretch of ground lets anything through', () => {
    expect(sanitizeFunctionSpec({ moveCost: { blocks: true } }).moveCost.blocks).toBe(true);
    expect(sanitizeFunctionSpec({}).moveCost.blocks).toBe(false);
  });

  it('keeps what a stretch of dear ground was painted with', () => {
    const spec = sanitizeFunctionSpec({ moveCost: { extraCost: 3, color: '#445566' } });

    expect(spec.moveCost.extraCost).toBe(3);
    expect(spec.moveCost.color).toBe('#445566');
  });

  it('holds what dear ground charges to a whole step worth charging', () => {
    expect(sanitizeFunctionSpec({ moveCost: { extraCost: 0 } }).moveCost.extraCost).toBe(1);
    expect(sanitizeFunctionSpec({ moveCost: { extraCost: -2 } }).moveCost.extraCost).toBe(1);
    expect(sanitizeFunctionSpec({ moveCost: { extraCost: 40 } }).moveCost.extraCost).toBe(9);
    expect(sanitizeFunctionSpec({ moveCost: { extraCost: 'deep' } }).moveCost.extraCost).toBe(1);
  });

  it('holds a wall to a height a table can draw', () => {
    expect(sanitizeFunctionSpec({ terrain: { height: -4 } }).terrain.height).toBe(0);
    expect(sanitizeFunctionSpec({ terrain: { height: 1000 } }).terrain.height).toBe(99);
    expect(sanitizeFunctionSpec({ terrain: { height: 'tall' } }).terrain.height).toBe(
      DEFAULT_FUNCTION_SPEC.terrain.height
    );
  });

  it('keeps a mask between see-through and solid', () => {
    expect(sanitizeFunctionSpec({ mask: { opacity: 2 } }).mask.opacity).toBe(1);
    expect(sanitizeFunctionSpec({ mask: { opacity: -1 } }).mask.opacity).toBe(0);
  });

  it('keeps the picture on every face it is told about', () => {
    const spec = sanitizeFunctionSpec({ terrain: { images: { wall: 'stone', north: 'mural', nonsense: 'x' } } });

    expect(spec.terrain.images.wall).toBe('stone');
    expect(spec.terrain.images.north).toBe('mural');
    expect(spec.terrain.images.south).toBe('');
    expect(Object.keys(spec.terrain.images).sort()).toEqual(TERRAIN_FACE_KEYS.slice().sort());
  });

  it('reads a spec written before it had a shape as the defaults', () => {
    expect(sanitizeFunctionSpec({ terrainHeight: 3, maskColor: '#112233' })).toEqual(DEFAULT_FUNCTION_SPEC);
  });
});
