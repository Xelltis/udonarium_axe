import { choosePack, EMPTY_PACK_SELECTION, pickForPack } from '@axe/domain/scenario-pack/pack-selection';

describe('what goes into a pack', () => {
  const uses: Record<string, string[]> = {
    entrance: ['waterway', 'boss', 'cut-in'],
    waterway: ['throne'],
    throne: ['waterway', 'entrance'],
  };
  const usedIn = (identifier: string) => uses[identifier] ?? [];
  const nothing = choosePack(EMPTY_PACK_SELECTION, usedIn);

  it('is what was ticked and all it uses, and those in turn, round and round once', () => {
    const picked = pickForPack(EMPTY_PACK_SELECTION, ['entrance'], true, nothing);

    const { included, usedBy } = choosePack(picked, usedIn);

    expect([...included].sort()).toEqual(['boss', 'cut-in', 'entrance', 'throne', 'waterway']);
    expect(usedBy.get('boss')).toEqual(['entrance']);
    expect(usedBy.get('waterway')).toEqual(['entrance', 'throne']);
  });

  it('leaves out what was taken out though it is used, with what it alone would bring, and says who uses it', () => {
    let picked = pickForPack(EMPTY_PACK_SELECTION, ['entrance'], true, nothing);
    picked = pickForPack(picked, ['waterway'], false, choosePack(picked, usedIn));

    const choice = choosePack(picked, usedIn);
    expect([...choice.included].sort()).toEqual(['boss', 'cut-in', 'entrance']);
    expect(choice.usedBy.get('waterway')).toEqual(['entrance']);

    picked = pickForPack(picked, ['waterway'], true, choice);
    expect(choosePack(picked, usedIn).included.has('throne')).toBe(true);
  });

  it('forgets one taken off that nothing uses', () => {
    let picked = pickForPack(EMPTY_PACK_SELECTION, ['boss'], true, nothing);
    picked = pickForPack(picked, ['boss'], false, choosePack(picked, usedIn));

    expect(picked.leftOut.size).toBe(0);
    expect(choosePack(picked, usedIn).included.size).toBe(0);
  });
});
