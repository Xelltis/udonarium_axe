import { DEFAULT_PUSH_MANNER, parsePushManner, pushKindsOf } from '@axe/domain/push/push-wishes';

describe('how somebody is told of things with the page closed', () => {
  it('is quiet at night and says nothing of what was said, until chosen otherwise', () => {
    expect([null, 'torn', 'null', '[]'].map(parsePushManner)).toEqual(Array(4).fill(DEFAULT_PUSH_MANNER));
    const chosen = { quietFrom: 0, quietTo: 0, showsWords: true };
    expect(parsePushManner(JSON.stringify(chosen))).toEqual(chosen);
    expect(parsePushManner('{"quietFrom":24,"quietTo":-1,"showsWords":"yes"}')).toEqual(DEFAULT_PUSH_MANNER);
  });

  it('is never of a line like any other', () => {
    expect(pushKindsOf({ turn: true, whisper: false, called: true, asked: true, lines: true })).toEqual([
      'turn',
      'called',
      'asked',
    ]);
  });
});
