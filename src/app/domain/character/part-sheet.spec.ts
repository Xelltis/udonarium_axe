import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { createPartPiece, giveLife, lifeElementOf, lifeNameFor } from '@axe/domain/character/part-sheet';

describe('the sheet of a part', () => {
  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('holds its name, its size, its picture and what it lives by, and none of the sample of a new piece', () => {
    const head = createPartPiece('頭', 3, 'dragon.webp', { name: 'HP', now: 15, max: 30 });

    expect([head.name, head.size, head.shownImageIdentifier]).toEqual(['頭', 3, 'dragon.webp']);
    const life = lifeElementOf(head)!;
    expect([life.name, Number(life.currentValue), Number(life.value)]).toEqual(['HP', 15, 30]);
    expect(head.detailDataElement!.getElementsByName('MP')).toEqual([]);
    expect(head.detailDataElement!.getElementsByName('スキル')).toEqual([]);
    expect(`${head.chatPalette?.value ?? ''}`).toBe('');
  });

  it('marks nothing to live by for a part made with none, until it is given one', () => {
    const tail = createPartPiece('尾', 1, '', null);
    expect(lifeElementOf(tail)).toBeNull();

    giveLife(tail, { name: '耐久', now: 5, max: 10 });

    expect(lifeElementOf(tail)?.name).toBe('耐久');
  });

  it('names what the parts live by after what the body does, and HP where it marks nothing', () => {
    expect(lifeNameFor(createPartPiece('機体', 1, '', { name: '装甲', now: 9, max: 9 }))).toBe('装甲');
    expect(lifeNameFor(createPartPiece('影', 1, '', null))).toBe('HP');
    expect(lifeNameFor(GameCharacter.create('竜', 1, ''))).toBe('HP');
  });
});
