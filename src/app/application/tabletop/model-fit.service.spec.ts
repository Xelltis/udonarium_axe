import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ModelFitService } from '@axe/application/tabletop/model-fit.service';
import { binaryGltf } from '@axe/testing/binary-gltf';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** A binary glTF file of a JSON chunk alone, its scene's extras as given. */
function glb(extras: unknown): ArrayBuffer {
  return binaryGltf({ scenes: [{ nodes: [], extras }], scene: 0 });
}

describe('ModelFitService', () => {
  let service: ModelFitService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(ModelFitService);
  });

  afterEach(() => vi.restoreAllMocks());

  it('reads once whether a model held here is made as a joined wall, and says so once it is read', async () => {
    const fetching = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      return new Response(glb(url.endsWith('wall') ? { fit: 'joined' } : { fit: 'tile' }));
    });
    const read = vi.fn();
    service.onRead(read);

    expect(service.isJoined('blob:wall')).toBe(false);
    expect(service.isJoined('blob:crop')).toBe(false);
    expect(service.isReading).toBe(true);
    await vi.waitFor(() => expect(service.isJoined('blob:wall')).toBe(true));
    await vi.waitFor(() => expect(service.isReading).toBe(false));
    expect(service.isJoined('blob:crop')).toBe(false);
    service.isJoined('blob:wall');
    expect(fetching).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('asks again whoever asked while it read only once a model turns out to be a joined wall', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async (input) => new Response(glb(String(input).endsWith('wall') ? { fit: 'joined' } : {}))
    );
    let asked = 0;
    const crop = computed(() => {
      asked++;
      return service.isJoined('blob:crop');
    });
    const wall = computed(() => service.isJoined('blob:wall'));

    expect(crop()).toBe(false);
    expect(wall()).toBe(false);
    await vi.waitFor(() => expect(wall()).toBe(true));
    expect(crop()).toBe(false);
    expect(asked).toBe(2);
  });

  it('tells the leaves of the door a joined wall has among its parts, once it is read', async () => {
    const nodes = [{ extras: { look: 'door', hinge: [-0.43, 0, 0.18], swing: -112 } }];
    const file = binaryGltf({ scenes: [{ nodes: [0], extras: { fit: 'joined' } }], scene: 0, nodes });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(file));
    const leaves = computed(() => service.doorLeavesOf('blob:wall'));

    expect(leaves()).toEqual([]);
    await vi.waitFor(() => expect(leaves()).toEqual([{ x: -0.43, z: 0.18, deg: -112 }]));
  });

  it('reads nothing that is not held here, and takes what cannot be read for no joined wall, writing nothing as it is asked', async () => {
    const fetching = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('gone');
    });
    const asked = computed(() => service.isJoined('blob:lost'));

    expect(service.isJoined('https://example.com/wall.glb')).toBe(false);
    expect(() => asked()).not.toThrow();
    await vi.waitFor(() => expect(service.isReading).toBe(false));
    expect(service.isJoined('blob:lost')).toBe(false);
    expect(fetching).toHaveBeenCalledTimes(1);
  });
});
