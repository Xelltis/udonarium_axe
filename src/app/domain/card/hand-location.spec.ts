import {
  characterHolderOf,
  characterOfHolder,
  handHolderOf,
  handLocationOf,
  isCharacterHolder,
  isHandLocation,
  isHandOf,
  isHeldBy,
} from '@axe/domain/card/hand-location';
import { describe, expect, it } from 'vitest';

describe('hand-location', () => {
  it('builds the place of a hand from the user', () => {
    expect(handLocationOf('u1')).toBe('hand:u1');
  });

  it('recognises such a place', () => {
    expect(isHandLocation('hand:u1')).toBe(true);
    expect(isHandLocation('table')).toBe(false);
    expect(isHandLocation('graveyard')).toBe(false);
    expect(isHandLocation('common')).toBe(false);
  });

  it('counts a place with no owner as no hand', () => {
    expect(isHandLocation('hand:')).toBe(false);
    expect(handHolderOf('hand:')).toBeNull();
  });

  it('takes the owner out of the place', () => {
    expect(handHolderOf('hand:u1')).toBe('u1');
    expect(handHolderOf('table')).toBeNull();
  });

  it('tells whose hand it is', () => {
    expect(isHandOf('hand:u1', 'u1')).toBe(true);
    expect(isHandOf('hand:u1', 'u2')).toBe(false);
    expect(isHandOf('table', 'u1')).toBe(false);
  });

  it('is nobodys without a user', () => {
    expect(isHandOf('hand:', '')).toBe(false);
    expect(isHandOf('hand:u1', '')).toBe(false);
  });
});

describe('the hand of a character', () => {
  it('is named by the mark and the character’s identifier', () => {
    expect(characterHolderOf('piece-1')).toBe('@piece-1');
    expect(handLocationOf(characterHolderOf('piece-1'))).toBe('hand:@piece-1');
    expect(handHolderOf('hand:@piece-1')).toBe('@piece-1');
  });

  it('is told from a seat’s, and gives back the character, never the mark alone', () => {
    expect([
      isCharacterHolder('@piece-1'),
      isCharacterHolder('u1'),
      isCharacterHolder('@'),
      isCharacterHolder(''),
    ]).toEqual([true, false, false, false]);
    expect([characterOfHolder('@piece-1'), characterOfHolder('u1'), characterOfHolder('@')]).toEqual([
      'piece-1',
      null,
      null,
    ]);
  });

  it('is held by its holder, and is no seat’s own hand, a seat going by the mark included', () => {
    expect(isHeldBy('hand:@piece-1', '@piece-1')).toBe(true);
    expect(isHeldBy('hand:u1', 'u1')).toBe(true);
    expect(isHeldBy('hand:u1', '')).toBe(false);
    expect(isHandOf('hand:@piece-1', '@piece-1')).toBe(false);
  });
});

describe('being asked before a room is joined', () => {
  it("says a card is nobody's hand rather than throwing", () => {
    expect(isHandOf('hand:someone', undefined as unknown as string)).toBe(false);
    expect(isHandOf('hand:someone', null as unknown as string)).toBe(false);
    expect(isHandOf('hand:someone', '')).toBe(false);
  });
});
