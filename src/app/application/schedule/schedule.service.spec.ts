import { TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ScheduleService } from '@axe/application/schedule/schedule.service';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ScheduleAnswer } from '@axe/domain/schedule/schedule-answer';
import { SchedulePoll } from '@axe/domain/schedule/schedule-poll';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const FRIDAY = Date.UTC(2027, 0, 8, 12);
const SATURDAY = Date.UTC(2027, 0, 9, 12);

describe('ScheduleService', () => {
  let service: ScheduleService;
  let said: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.name = 'アキラ';
    PeerCursor.myCursor.role = PeerRole.Player;
    said = vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null);
    service = TestBed.inject(ScheduleService);
  });

  afterEach(() => {
    for (const poll of ObjectStore.instance.getObjects(SchedulePoll)) poll.destroy();
    vi.restoreAllMocks();
  });

  /** Another seat's answer, as it comes in from the room. */
  function answerFrom(userId: string, name: string, marks: object): ScheduleAnswer {
    const answer = new ScheduleAnswer();
    Object.assign(answer, { userId, name, marks: JSON.stringify(marks) });
    answer.initialize();
    service.poll()!.appendChild(answer);
    return answer;
  }

  it('asks about dates and tells the room so', () => {
    service.ask(' 第4回 ', [SATURDAY, FRIDAY]);

    expect(service.poll()?.title).toBe('第4回');
    expect(service.poll()?.offered.map((date) => date.at)).toEqual([FRIDAY, SATURDAY]);
    expect(said).toHaveBeenCalledWith('schedule', expect.stringContaining('feature.schedule.asked'));
  });

  it('puts a session settled elsewhere in the place of what was asked, and tells the room once', () => {
    service.ask('第4回', [FRIDAY]);
    said.mockClear();
    service.decide('S012 霧の館', SATURDAY, '1月9日');

    expect(ObjectStore.instance.getObjects(SchedulePoll)).toHaveLength(1);
    expect(service.poll()).toMatchObject({ title: 'S012 霧の館', settledDate: { at: SATURDAY } });
    expect(said).toHaveBeenCalledExactlyOnceWith('schedule', expect.stringContaining('feature.schedule.settledSaid'));
  });

  it('keeps what each seat says apart, so that nobody writes over another', () => {
    service.ask('第4回', [FRIDAY, SATURDAY]);
    const [friday, saturday] = service.poll()!.offered;
    answerFrom('other', 'ミナ', { [friday.id]: 'no' });
    service.press(friday.id);
    service.press(friday.id);
    service.markRest('yes');

    expect(service.mine()?.held).toEqual({ [friday.id]: 'maybe', [saturday.id]: 'yes' });
    expect(service.poll()!.answers.map((answer) => [answer.name, answer.held[friday.id]])).toEqual([
      ['ミナ', 'no'],
      ['アキラ', 'maybe'],
    ]);
  });

  it('has a seat that comes back as another user go on from what it said before', () => {
    service.ask('第4回', [FRIDAY]);
    const [friday] = service.poll()!.offered;
    const before = answerFrom('gone', 'アキラ', { [friday.id]: 'yes' });
    expect(service.fromBefore()).toBe(before);

    service.goOnFrom(before);
    expect(service.mine()).toBe(before);
    expect(service.fromBefore()).toBeNull();
    expect(service.poll()!.answers).toHaveLength(1);
  });

  it('lets whoever asked or the game master settle it, and nobody say more until it is opened again', () => {
    service.ask('第4回', [FRIDAY, SATURDAY]);
    const poll = service.poll()!;
    const [friday, saturday] = poll.offered;
    service.settle(saturday.id, '1月9日');
    service.press(friday.id);
    expect(poll.settledDate).toEqual(saturday);
    expect(service.mine()).toBeNull();

    poll.starter = 'other';
    service.reopen();
    expect(poll.settledDate).toEqual(saturday);
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    service.reopen();
    expect(poll.settledDate).toBeNull();
  });

  it('lets somebody who watches neither ask nor answer', () => {
    service.ask('第4回', [FRIDAY]);
    const [friday] = service.poll()!.offered;
    PeerCursor.myCursor.role = PeerRole.Guest;
    service.press(friday.id);

    expect(service.mine()).toBeNull();
    expect(service.ask('第5回', [SATURDAY])).toBeNull();
    expect(service.poll()?.title).toBe('第4回');
  });

  it('comes back from a save with every answer and the date settled on', () => {
    service.ask('第4回', [FRIDAY, SATURDAY]);
    const [friday] = service.poll()!.offered;
    service.press(friday.id);
    service.settle(friday.id, '1月8日');
    const xml = service.poll()!.toXml();
    service.poll()!.destroy();
    expect(service.poll()).toBeNull();

    ObjectSerializer.instance.parseXml(xml);
    expect(service.poll()?.settledDate).toEqual(friday);
    expect(service.poll()?.answers.map((answer) => answer.held)).toEqual([{ [friday.id]: 'yes' }]);
  });
});
