import { stageTime } from '@axe/features/stage-plan/stage-time';

describe('stageTime', () => {
  it('tells minutes and seconds, hours where there are any, and how long it is past', () => {
    expect([0, 9, 75, 3725, -8].map(stageTime)).toEqual(['0:00', '0:09', '1:15', '1:02:05', '+0:08']);
  });
});
