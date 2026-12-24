import type { HandUse } from '@axe/domain/rules5e/hand';
import { isKeptWay, keptChipsOf } from '@axe/features/dungeon-run/turn-hand-band/kept-ways';

describe('the ways of a spell that may keep another', () => {
  const use = (way?: string): HandUse => ({ key: `action/${way}`, way }) as HandUse;
  const [acid, fire, web, ball] = ['acid', 'fire', 'keep-web', 'keep-fireball'].map(use);

  it('are told from the others by what they keep', () => {
    expect([acid, web, ball, use()].map(isKeptWay)).toEqual([false, true, true, false]);
  });

  it('go as one chip for all of them, the one taken up where that keeps one', () => {
    const ways = [acid, web, fire, ball];
    expect(keptChipsOf(ways, fire)).toEqual([acid, fire, web]);
    expect(keptChipsOf(ways, ball)).toEqual([acid, fire, ball]);
    expect(keptChipsOf([acid, fire], fire)).toEqual([acid, fire]);
    expect(keptChipsOf([web, ball], ball)).toEqual([ball]);
  });
});
