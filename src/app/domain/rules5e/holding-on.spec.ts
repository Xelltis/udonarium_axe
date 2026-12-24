import { dcToHold } from '@axe/domain/rules5e/harm';

describe('what it takes to keep hold of a spell through harm', () => {
  it('is half the harm and ten at the least, and past thirty by the older rules alone', () => {
    const of = (harm: number) => [dcToHold({ edition: '5.1' }, harm), dcToHold({ edition: '5.2.1' }, harm)];
    expect([of(5), of(21), of(45), of(60), of(61), of(90)]).toEqual([
      [10, 10],
      [10, 10],
      [22, 22],
      [30, 30],
      [30, 30],
      [45, 30],
    ]);
  });
});
