import { TestBed } from '@angular/core/testing';
import { ModelPreviews } from '@axe/application/tabletop/model-previews';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ModelPreviews', () => {
  let answer: () => Response;
  let asked: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    answer = () => new Response('glb');
    asked = vi.spyOn(window, 'fetch').mockImplementation(async () => answer());
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:read');
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, ModelPreviews] });
  });

  afterEach(() => vi.restoreAllMocks());

  it('reads a bundled model once, and says where it is once it is here', async () => {
    const previews = TestBed.inject(ModelPreviews);
    expect(previews.urlOf('prop_barrel')).toBe('');
    expect(previews.urlOf('prop_barrel')).toBe('');
    await vi.waitFor(() => expect(previews.urlOf('prop_barrel')).toBe('blob:read'));
    expect(asked).toHaveBeenCalledOnce();
  });

  it('asks again for one that did not come, and for none it does not know', async () => {
    answer = () => new Response(null, { status: 404 });
    const previews = TestBed.inject(ModelPreviews);
    previews.urlOf('prop_barrel');
    await vi.waitFor(() => {
      previews.urlOf('prop_barrel');
      expect(asked.mock.calls.length).toBeGreaterThan(1);
    });
    asked.mockClear();
    expect(previews.urlOf('no such model')).toBe('');
    expect(asked).not.toHaveBeenCalled();
  });

  it('gives the room’s own where it holds the model, reading nothing', () => {
    vi.spyOn(TestBed.inject(ModelStorage), 'get').mockReturnValue({ url: 'blob:room' } as never);
    expect(TestBed.inject(ModelPreviews).urlOf('held')).toBe('blob:room');
    expect(asked).not.toHaveBeenCalled();
  });

  it('lets go of what it read once what showed it is gone', async () => {
    const revoked = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const previews = TestBed.inject(ModelPreviews);
    previews.urlOf('prop_barrel');
    await vi.waitFor(() => expect(previews.urlOf('prop_barrel')).toBe('blob:read'));
    TestBed.resetTestingModule();
    expect(revoked).toHaveBeenCalledWith('blob:read');
  });
});
