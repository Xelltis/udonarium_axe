import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { Vote, VOTE_ABSTAINED, VOTE_UNANSWERED } from '@axe/domain/vote/vote';

describe('a vote that waits for those who are not here', () => {
  let vote: Vote;

  beforeEach(() => {
    PeerCursor.createMyCursor();
    Object.assign(PeerCursor.myCursor, { peerId: 'gm', userId: 'gm', voteId: -1 });
    vote = new Vote('Vote');
    vote.initialize();
  });
  const call = (isPatient: boolean) =>
    vote.makeVote('gm', 'どこへ行く', ['gm', 'mina'], ['森', '町'], false, '', false, isPatient);

  it('has whoever is gone abstain at any other table, and waits for them here', () => {
    call(false);
    expect(vote.voteAnswerByPeerId('mina')).toBe(VOTE_ABSTAINED);
    call(true);
    expect(vote.voteAnswerByPeerId('mina')).toBe(VOTE_UNANSWERED);
    expect([vote.isVoteEnd('mina'), vote.isVoteEnd('stranger')]).toEqual([false, false]);
    vote.voting('森', 'gm');
    expect([vote.isFinish, vote.votedTotalNum()]).toEqual([false, 1]);
  });

  it('keeps an answer once the seat that gave it is gone, and is over with the last of them', () => {
    call(true);
    vote.keptAnswers = '{"mina":1}';
    expect(vote.voteAnswer).toEqual([VOTE_UNANSWERED, 1]);
    expect(vote.isVoteEnd('mina')).toBe(true);
    vote.voting('森', 'gm');
    expect(JSON.parse(vote.keptAnswers)).toEqual({ mina: 1, gm: 0 });
    expect(vote.isFinish).toBe(true);
    call(true);
    expect(vote.keptAnswers).toBe('');
  });

  it('writes an answer again that another wrote over, and none of a vote it was not asked or has not answered', () => {
    call(true);
    vote.keepMyAnswer();
    expect(vote.keptAnswers).toBe('');
    vote.voting('町', 'gm');
    vote.keptAnswers = '{"mina":0}';
    vote.isFinish = false;
    vote.keepMyAnswer();
    expect(JSON.parse(vote.keptAnswers)).toEqual({ mina: 0, gm: 1 });
    vote.keptAnswers = 'torn';
    expect(vote.voteAnswerByPeerId('mina')).toBe(VOTE_UNANSWERED);
  });
});
