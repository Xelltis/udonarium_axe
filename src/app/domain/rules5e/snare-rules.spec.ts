import { cluesOf, forceOf, goesOf, SNARE_DANGERS, stopsOf } from '@axe/domain/rules5e/snare-rules';
import { describe, expect, it } from 'vitest';

describe('what the sample traps of the books are', () => {
  const given = (edition: '5.1' | '5.2.1', kind: Parameters<typeof cluesOf>[1]['kind'], cover?: 'cloth' | 'sprung') =>
    cluesOf(edition, { kind, cover }).map(({ id, by, dc }) => [id, by, dc]);
  const ways = (edition: '5.1' | '5.2.1', kind: Parameters<typeof cluesOf>[1]['kind'], cover?: 'cloth') =>
    stopsOf(edition, { kind, cover }).map(({ id, check, dc }) => [id, check, dc]);

  it('has each of the older found by the checks it is printed with', () => {
    expect(given('5.1', 'roof')).toEqual([
      ['ceiling', 'sight', 0],
      ['wire', 'perception', 10],
    ]);
    expect(given('5.1', 'net')).toEqual([['wire', 'perception', 10]]);
    expect(given('5.1', 'statue')).toEqual([
      ['plate', 'perception', 15],
      ['weave', 'arcana', 15],
    ]);
    expect(given('5.1', 'pit')).toEqual([
      ['worn', 'perception', 15],
      ['lid', 'investigation', 15],
    ]);
    expect(given('5.1', 'spikes', 'cloth')).toEqual([['cloth', 'perception', 10]]);
    expect(given('5.1', 'needle')).toEqual([['needle', 'investigation', 20]]);
    expect(given('5.1', 'maw')).toEqual([
      ['face', 'sight', 0],
      ['sphere', 'arcana', 20],
    ]);
  });

  it('has each of the newer found by the checks it is printed with', () => {
    expect(given('5.2.1', 'roof')).toEqual([['wire', 'perception', 11]]);
    expect(given('5.2.1', 'statue')).toEqual([
      ['glyph', 'perception', 10],
      ['meaning', 'arcana', 15],
      ['plate', 'perception', 15],
    ]);
    expect(given('5.2.1', 'pit')).toEqual([['lid', 'investigation', 15]]);
    expect(given('5.2.1', 'needle')).toEqual([['needle', 'perception', 15]]);
    expect(given('5.2.1', 'stone')).toEqual([['plate', 'investigation', 15]]);
  });

  it('has a wire cut by a check of the older alone, which has the ceiling brought down on purpose too', () => {
    expect(ways('5.1', 'roof')).toEqual([
      ['cut', 'tools', 15],
      ['knock-over', undefined, undefined],
    ]);
    expect(ways('5.2.1', 'roof')).toEqual([['cut', undefined, undefined]]);
    expect([ways('5.1', 'pit'), ways('5.1', 'pit', 'cloth')]).toEqual([[['wedge', undefined, undefined]], []]);
  });

  it('has a statue that breathes fire undone by whoever knows magic, by the older, and its glyph defaced by the newer', () => {
    expect(ways('5.1', 'statue')).toEqual([
      ['wedge', undefined, undefined],
      ['unweave', 'arcana', 15],
    ]);
    expect(ways('5.2.1', 'statue')).toEqual([
      ['wedge', undefined, undefined],
      ['deface', undefined, undefined],
    ]);
  });

  it('has a trap of the older strike as it is printed, or as the danger it is set to be of does', () => {
    expect(forceOf('5.1', { kind: 'roof' }, 3)).toEqual({ dc: 15, dice: '4d10' });
    const roofs = SNARE_DANGERS.map((danger) =>
      [0, 1, 2, 3].map((tier) => forceOf('5.1', { kind: 'roof', danger }, tier))
    );
    expect(roofs.map((tiers) => tiers.map(({ dice }) => dice))).toEqual([
      ['1d10', '2d10', '4d10', '10d10'],
      ['2d10', '4d10', '10d10', '18d10'],
      ['4d10', '10d10', '18d10', '24d10'],
    ]);
    expect(roofs.map(([{ dc }]) => dc)).toEqual([11, 15, 16]);
    const darts = SNARE_DANGERS.map((danger) => forceOf('5.1', { kind: 'darts', danger }, 0));
    expect(darts.map(({ toHit }) => toHit)).toEqual([5, 8, 9]);
  });

  it('has a trap of the newer strike by the levels it is scaled to', () => {
    expect([0, 1, 2, 3].map((tier) => forceOf('5.2.1', { kind: 'needle' }, tier))).toEqual([
      { dc: 11, dice: '1d10' },
      { dc: 13, dice: '2d10' },
      { dc: 15, dice: '4d10' },
      { dc: 17, dice: '10d10' },
    ]);
    expect(forceOf('5.2.1', { kind: 'spikes', danger: 'deadly' }, 0).dice).toBe('2d8');
  });

  it('goes off for ever where it is a statue, a mouth or a lid that shuts again, and most of them once', () => {
    expect([goesOf('5.1', { kind: 'statue' }), goesOf('5.1', { kind: 'maw' })]).toEqual([Infinity, Infinity]);
    expect([goesOf('5.1', { kind: 'pit', cover: 'sprung' }), goesOf('5.1', { kind: 'pit' })]).toEqual([Infinity, 1]);
    expect([goesOf('5.1', { kind: 'darts' }), goesOf('5.2.1', { kind: 'darts' })]).toEqual([1, 3]);
  });
});
