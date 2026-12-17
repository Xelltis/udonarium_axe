import { TestBed } from '@angular/core/testing';
import { AdventureLeavingsService } from '@axe/application/adventure/adventure-leavings.service';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('AdventureLeavingsService', () => {
  const identifierOf = vi.fn<BundledModelIntakeService['identifierOf']>();
  let leavings: AdventureLeavingsService;
  let store: ObjectStore;

  beforeEach(() => {
    identifierOf.mockReset().mockImplementation((name) => Promise.resolve(`held ${name}`));
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: BundledModelIntakeService, useValue: { identifierOf } }],
    });
    store = TestBed.inject(ObjectStore);
    leavings = TestBed.inject(AdventureLeavingsService);
  });

  afterEach(() => {
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function blockAs(model: string): Terrain {
    const block = Terrain.create('物', 1, 1, 1, '', '');
    block.modelIdentifier = model;
    return block;
  }
  const looksOf = ({ modelIdentifier, height, mode }: Terrain) => [modelIdentifier, height, mode];

  it('has a chest stand open, and a keg lie there in pieces for anybody to walk over', async () => {
    const [chest, keg] = [blockAs('chest'), blockAs('keg')];
    const { mode } = chest;
    await Promise.all([leavings.leave('treasureChest', chest), leavings.leave('powderKeg', keg)]);
    expect(looksOf(chest)).toEqual(['held aged_treasureChest_open', 0.65, mode]);
    expect(looksOf(keg)).toEqual(['held aged_powderKeg_open', 0.29, TerrainViewState.FLOOR]);
  });

  it('sees to a block once, whoever asks, and to none that lies in pieces already', async () => {
    const keg = blockAs('keg');
    await Promise.all([leavings.leave('powderKeg', keg), leavings.leave('powderKeg', keg)]);
    await leavings.leave('powderKeg', keg);
    const broken = blockAs('wreck');
    broken.mode = TerrainViewState.FLOOR;
    await leavings.leave('powderKeg', broken);
    expect([identifierOf.mock.calls.length, broken.modelIdentifier]).toEqual([1, 'wreck']);
  });

  it('leaves as it was what has no such look, what is drawn as no model, and one whose look cannot be read', async () => {
    const [shrine, plain, keg, gone] = [blockAs('shrine'), blockAs(''), blockAs('keg'), blockAs('keg')];
    await leavings.leave('shrine', shrine);
    await leavings.leave('powderKeg', plain);
    const leaving = leavings.leave('powderKeg', gone);
    gone.destroy();
    await leaving;
    identifierOf.mockResolvedValue('');
    await leavings.leave('powderKeg', keg);
    expect([shrine, plain, keg, gone].map(({ modelIdentifier }) => modelIdentifier)).toEqual([
      'shrine',
      '',
      'keg',
      'keg',
    ]);
  });
});
