import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { NOTHING_KEPT, readKept } from '@axe/domain/handout/handout-kept';
import { HandoutRole } from '@axe/domain/handout/handout-role';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

const BACK = '被害者は "兄" だった。\n<鍵>は庭にある。';

describe('HandoutRole', () => {
  let role: HandoutRole;

  beforeEach(() => {
    role = new HandoutRole();
    role.name = '探偵';
    role.front = '依頼を受けて島に来た。';
    role.hasBack = true;
    role.initialize();
    role.hold({ ...NOTHING_KEPT, back: BACK, image: 'letter', things: [{ identifier: 'k', name: '鍵' }] });
  });

  afterEach(() => {
    for (const one of HandoutRole.all()) one.destroy();
    vi.restoreAllMocks();
  });

  const written = (isMaster: boolean) => {
    vi.spyOn(PeerCursor, 'isMyselfGameMaster', 'get').mockReturnValue(isMaster);
    return ObjectSerializer.instance.toXml(role);
  };

  it('puts nothing kept in what is synced', () => {
    expect(JSON.stringify(role.toContext())).not.toContain('兄');
    expect(JSON.stringify(role.toContext())).not.toContain('letter');
  });

  it('writes its back into a save at the game master’s seat and at no other', () => {
    expect(written(false)).not.toContain('兄');
    expect(written(true)).toContain('兄');
  });

  it('comes back from the game master’s save with all that was kept, and still syncs none of it', () => {
    const xml = written(true);
    role.destroy();
    vi.spyOn(ObjectStore.instance, 'isDeleted').mockReturnValue(false);

    const back = ObjectSerializer.instance.parseXml(xml) as HandoutRole;

    expect(back.front).toBe('依頼を受けて島に来た。');
    expect(back.kept).toEqual({ back: BACK, image: 'letter', things: [{ identifier: 'k', name: '鍵' }], planned: '' });
    expect(JSON.stringify(back.toContext())).not.toContain('兄');
  });

  it('reads what a stranger sends as no more than words and names', () => {
    expect(readKept('back')).toBeNull();
    expect(readKept({ back: 5, image: 'i', things: [{ name: '鍵' }, 3, {}], planned: ['x'] })).toEqual({
      back: '',
      image: 'i',
      things: [{ identifier: '', name: '鍵' }],
      planned: '',
    });
  });
});
