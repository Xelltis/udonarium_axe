import { emitEndOldVote, emitFinishVote, emitStartVote, FinishVoteEvent } from '@axe/core/event/domain-events';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject, ObjectContext } from '@axe/core/sync/game-object';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

export interface VoteContext {
  peerId: string;
}

/** The answer of a peer who abstained, dropped out, or is no longer in the room. */
export const VOTE_ABSTAINED = -2;
/** The answer of a peer who has not answered yet. */
export const VOTE_UNANSWERED = -1;

@SyncObject('Vote')
export class Vote extends GameObject {
  @SyncVar() initTimeStamp = 0;
  @SyncVar() voteTitle = '';
  //  @SyncVar() voteAnswer: VoteContext[] = [];

  @SyncVar() targetPeerId: string[] = [];

  //  @SyncVar() lastVotePeerId = '';
  @SyncVar() choices: string[] = [];
  @SyncVar() chairId = '';
  @SyncVar() isRollCall = false;
  /**
   * Whether the answers stay hidden until the vote is over, so that nobody votes with the crowd.
   * Only how many have answered shows meanwhile. A roll call never hides them.
   */
  @SyncVar() isSecret = false;
  @SyncVar() isFinish = false;
  @SyncVar() voteId = 0;
  @SyncVar() chatTabIdentifier = '';
  /**
   * Whether somebody asked who is not here is waited for, as at a table played over days, rather than
   * counted as abstaining. What each answers is then kept with the vote, as the seat that answered goes.
   */
  @SyncVar() isPatient = false;
  /** The answers kept with the vote, by the peer id of who gave each, as JSON; empty while there are none. */
  @SyncVar() keptAnswers = '';

  /**
   * The answer a peer has given in the current vote: the index of their choice, `VOTE_UNANSWERED`
   * while they have not answered, or `VOTE_ABSTAINED` when they abstained, dropped out, or are no
   * longer in the room.
   */
  voteAnswerByPeerId(peerId: string): number {
    const peer = PeerCursor.findByPeerId(peerId);
    if (this.isPatient && peer?.voteId !== this.voteId) return this.kept[peerId] ?? VOTE_UNANSWERED;
    if (peer) {
      if (peer.voteId === this.voteId) {
        return peer.voteAnswer;
      }
      if (peer.isDisConnect) {
        return VOTE_ABSTAINED;
      }
      return VOTE_UNANSWERED;
    } else {
      return VOTE_ABSTAINED;
    }
  }

  private get kept(): Readonly<Record<string, number | undefined>> {
    try {
      const held: unknown = JSON.parse(this.keptAnswers || '{}');
      return typeof held === 'object' && held !== null ? (held as Record<string, number>) : {};
    } catch {
      return {};
    }
  }

  /**
   * Keeps this client's answer with a vote that waits, for when its seat is gone. Written again where it
   * is found missing, as another answering at the same moment may have written over it.
   */
  keepMyAnswer(): void {
    const me = PeerCursor.myCursor;
    if (!me || !this.isPatient || this.isFinish || me.voteId !== this.voteId) return;
    if (!this.targetPeerId.includes(me.peerId) || this.kept[me.peerId] === me.voteAnswer) return;
    this.keptAnswers = JSON.stringify({ ...this.kept, [me.peerId]: me.voteAnswer });
  }

  /**
   * Every asked peer's answer, in the order of `targetPeerId`, as voteAnswerByPeerId gives them.
   */
  get voteAnswer(): number[] {
    const answer: number[] = [];

    for (const peerId of this.targetPeerId) {
      answer.push(this.voteAnswerByPeerId(peerId));
    }
    return answer;
  }

  /**
   * Sets up a new vote: its chair, title, the peers asked, the choices, whether it is a roll call
   * whether its answers stay hidden until it is over, and whether it waits for those who are not here.
   *
   * It bumps the vote id, which leaves every earlier answer behind, and stamps the start time so
   * that peers open the vote when the change reaches them.
   */
  makeVote(
    chairId: string,
    voteTitle: string,
    targetPeerId: string[],
    choices: string[],
    isRollCall: boolean,
    chatTabIdentifier = '',
    isSecret = false,
    isPatient = false
  ) {
    this.isRollCall = isRollCall;
    this.isSecret = isSecret && !isRollCall;
    this.chairId = chairId;
    this.choices = choices;
    this.voteTitle = voteTitle;
    this.isFinish = false;
    this.chatTabIdentifier = chatTabIdentifier;
    this.voteId++;
    this.isPatient = isPatient;
    this.keptAnswers = '';

    this.targetPeerId = targetPeerId;
    this.initTimeStamp = Date.now();
  }

  /**
   * Whether a peer is done with this vote: asked, and either answered or gone from the room. A peer
   * who was not asked is never done.
   */
  isVoteEnd(peerId: string): boolean {
    if (this.isPatient) {
      return this.targetPeerId.includes(peerId) && this.voteAnswerByPeerId(peerId) !== VOTE_UNANSWERED;
    }
    for (const targetPeer of this.targetPeerId) {
      if (targetPeer === peerId) {
        const peer = PeerCursor.findByPeerId(peerId);
        if (!peer) return true;
        if (peer.voteId === this.voteId) return true;
      }
    }
    return false;
  }

  /**
   * Records this client's answer, or an abstention when the choice is null, then finishes the vote
   * if that was the last answer the chair was waiting for.
   *
   * The answer is kept on this client's peer cursor, which syncs it; the peer id argument is not
   * used.
   */
  voting(choice: string | null, _peerId: string) {
    if (choice) {
      PeerCursor.myCursor.voteAnswer = this.choices.indexOf(choice);
    } else {
      PeerCursor.myCursor.voteAnswer = VOTE_ABSTAINED;
    }
    PeerCursor.myCursor.voteId = this.voteId;
    this.keepMyAnswer();

    this.chkFinishVote();
  }

  /**
   * Finishes the vote and announces the result once everyone asked has answered, when this client
   * is the chair and it has not finished already. A chair made a guest on a room server leaves it
   * open, since the server would take the finish back and the result would be said again each time.
   */
  chkFinishVote() {
    if (this.isFinish || PeerCursor.isMyselfKeptOffTable) return;
    if (this.chairId === PeerCursor.myCursor?.peerId && this.votedTotalNum() === this.targetPeerId.length) {
      this.finish();
    }
  }

  /**
   * Ends the vote early and announces the result. Only the chair can, and only once, and not as a
   * guest on a room server.
   */
  finishByChair() {
    if (this.isFinish || PeerCursor.isMyselfKeptOffTable) return;
    if (this.chairId !== PeerCursor.myCursor?.peerId) return;
    this.finish();
  }

  /** Whether the vote has been started and is still being answered. */
  isOpen(): boolean {
    return this.initTimeStamp > 0 && !this.isFinish;
  }

  /** Whether who answered what can be shown: always, unless the vote is secret and still open. */
  answersShown(): boolean {
    return !this.isSecret || this.isFinish;
  }

  /** Whether this client is the one running the vote. */
  isChair(): boolean {
    return this.chairId === PeerCursor.myCursor?.peerId;
  }

  /** How many of the peers asked have neither answered nor abstained. */
  unansweredNum(): number {
    return this.targetPeerId.length - this.votedTotalNum();
  }

  /**
   * Closes the vote and announces its result on the next turn of the event loop rather than at
   * once: the finish is reached from inside a synced update and from a peer's own answer, and
   * whoever posts the result to chat must not do so in the middle of either.
   */
  private finish() {
    this.isFinish = true;
    const result = this.result();
    setTimeout(() => {
      emitFinishVote(result);
    }, 1);
  }

  private result(): FinishVoteEvent {
    return {
      isRollCall: this.isRollCall,
      voteTitle: this.voteTitle,
      voted: this.votedTotalNum(),
      total: this.targetPeerId.length,
      abstained: this.votedNumByIndex(VOTE_ABSTAINED),
      unanswered: this.unansweredNum(),
      tally: this.isRollCall ? [] : this.choices.map((choice) => ({ choice, count: this.votedNumByChoice(choice) })),
      chatTabIdentifier: this.chatTabIdentifier,
    };
  }

  /** How many of the peers asked have answered, abstentions included. */
  votedTotalNum(): number {
    const answer: number[] = this.voteAnswer;
    let count = 0;
    for (const ans of answer) {
      if (ans >= 0 || ans === VOTE_ABSTAINED) {
        count++;
      }
    }
    return count;
  }

  /** How many peers gave this answer index, where `VOTE_ABSTAINED` counts abstentions. */
  votedNumByIndex(index: number): number {
    const answer: number[] = this.voteAnswer;
    let count = 0;
    for (const ans of answer) {
      if (ans === index) {
        count++;
      }
    }
    return count;
  }

  /**
   * How many peers picked this choice.
   *
   * A choice that is not on the list is looked up as the index -1, which is `VOTE_UNANSWERED` and
   * counts the peers who have not answered yet.
   */
  votedNumByChoice(choice: string): number {
    const index = this.choices.indexOf(choice);
    return this.votedNumByIndex(index);
  }

  /** The choice text for an answer index, or empty for an unanswered or abstained one or any index off the list. */
  indexToChoice(index: number): string {
    if (index < 0) return '';
    if (index >= this.choices.length) return '';
    return this.choices[index];
  }

  /** Whether this client is one of the peers asked. */
  chkToMe(): boolean {
    for (const target of this.targetPeerId) {
      if (PeerCursor.myCursor.peerId === target) return true;
    }
    return false;
  }

  /**
   * Announces on this client that any earlier vote is over and this one has begun, so the vote
   * panels open.
   */
  startVote() {
    emitEndOldVote();
    emitStartVote();
  }

  /**
   * Applies a synced update, starting the vote on this client when the update carries a new start
   * time, then checks whether the vote can now finish.
   */
  override apply(context: ObjectContext) {
    const initTimeStamp = this.initTimeStamp;
    super.apply(context);

    if (initTimeStamp !== this.initTimeStamp) {
      this.startVote();
    }

    this.chkFinishVote();
  }
}
