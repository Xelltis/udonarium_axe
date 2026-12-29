import { TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { StagePlanService } from '@axe/application/stage-plan/stage-plan.service';
import { Network } from '@axe/core/network/network';
import { localDispatch } from '@axe/core/network/network-messaging';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { recipientsOf } from '@axe/domain/chat/whisper-recipients';
import { SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { StagePlan } from '@axe/domain/stage-plan/stage-plan';
import { newStageStep } from '@axe/domain/stage-plan/stage-step';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const MINUTE = 60_000;
const NOON = Date.UTC(2026, 11, 29, 3);

describe('StagePlanService', () => {
  let service: StagePlanService;
  let seats: PeerCursor[];
  let sent: { eventName: string; data: unknown; to: string | undefined }[];

  beforeEach(() => {
    vi.useFakeTimers({ now: NOON });
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('me');
    PeerCursor.createMyCursor();
    be(PeerRole.GameMaster);
    seats = ['mina', 'noa', 'sora'].map((name) => seatOf(name, PeerRole.Player));
    seats.push(seatOf('gm2', PeerRole.GameMaster));
    vi.spyOn(PeerCursor, 'linkedCursors').mockImplementation(() => [PeerCursor.myCursor, ...seats]);
    vi.spyOn(PeerCursor, 'findByPeerId').mockImplementation(
      (peerId) => seats.find((one) => one.peerId === peerId) ?? null
    );
    vi.spyOn(PeerCursor, 'findByUserId').mockImplementation(
      (userId) => seats.find((one) => one.userId === userId) ?? null
    );
    sent = [];
    vi.spyOn(Network.instance, 'send').mockImplementation((context, to) => {
      const { eventName, data } = context as { eventName: string; data: unknown };
      if (eventName.startsWith('STAGE_')) sent.push({ eventName, data, to });
    });
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null);
    service = TestBed.inject(StagePlanService);
    service.write([
      newStageStep('read', '読み込み', 10),
      newStageStep('talk', '密談', 5, { talks: true }),
      newStageStep('end', '解決編', 0),
    ]);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    for (const plan of ObjectStore.instance.getObjects(StagePlan)) plan.destroy();
    for (const tab of ObjectStore.instance.getObjects(ChatTab)) tab.destroy();
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) cursor.destroy();
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  function be(role: PeerRole): void {
    PeerCursor.myCursor.role = role;
  }

  function seatOf(name: string, role: PeerRole): PeerCursor {
    return {
      identifier: `cursor-${name}`,
      peerId: `${name}-peer`,
      userId: name,
      name,
      role,
      isGameMaster: role === PeerRole.GameMaster,
      isPlayer: role === PeerRole.Player,
    } as unknown as PeerCursor;
  }

  const begin = (at: number) => service.begin(service.steps()[at]);
  const pass = (ms: number) => {
    TestBed.tick();
    vi.advanceTimersByTime(ms);
  };
  const readersOf = () => ObjectStore.instance.getObjects(ChatTab).map((tab) => recipientsOf(tab.readers));

  it('counts the step at hand down, and says how much is left as it begins and every ten seconds', () => {
    begin(0);
    pass(25_000);

    expect(service.secondsLeft()).toBe(10 * 60 - 25);
    expect(sent.map(({ data }) => (data as { left: number }).left)).toEqual([600_000, 590_000, 580_000]);
  });

  it('goes by what the seat that runs it says, not by a clock of its own that is wrong', () => {
    be(PeerRole.Player);
    const plan = service.plan()!;
    plan.begin(plan.list[0], NOON - 3 * MINUTE, 'gm2-peer');
    TestBed.tick();
    expect(service.secondsLeft()).toBe(7 * 60);

    localDispatch('STAGE_LEFT', { step: 'read', left: 9 * MINUTE }, 'gm2-peer');
    localDispatch('STAGE_LEFT', { step: 'read', left: 1 }, 'mina-peer');
    expect(service.secondsLeft()).toBe(9 * 60);
    pass(2000);
    expect(service.secondsLeft()).toBe(9 * 60 - 2);
  });

  it('stands still while stopped, runs on from there, and takes more time', () => {
    begin(0);
    pass(MINUTE);
    service.setPaused(true);
    pass(5 * MINUTE);
    expect(service.secondsLeft()).toBe(9 * 60);

    service.setPaused(false);
    service.lengthen(1);
    pass(MINUTE);
    expect(service.secondsLeft()).toBe(9 * 60);
  });

  it('sounds once as the time is up, and not for a step that does not ring', () => {
    const rung = vi.spyOn(SoundEffect, 'playLocal').mockImplementation(() => {});
    begin(0);
    pass(10 * MINUTE + 2000);
    pass(3000);
    expect(rung).toHaveBeenCalledOnce();
    expect(service.secondsLeft()).toBeLessThan(0);

    service.change('talk', { rings: false });
    begin(1);
    pass(6 * MINUTE);
    expect(rung).toHaveBeenCalledOnce();
  });

  it('has no time to tell of a step without an end', () => {
    begin(2);
    pass(MINUTE);

    expect([service.current()?.id, service.secondsLeft(), service.next()]).toEqual(['end', null, null]);
  });

  it('opens a tab for those who draw apart, for them alone, and closes it as the step ends', () => {
    localDispatch('STAGE_TALK', { users: ['noa'] }, 'mina-peer');
    expect(readersOf()).toEqual([]);

    begin(1);
    localDispatch('STAGE_TALK', { users: ['noa'] }, 'mina-peer');
    localDispatch('STAGE_TALK', { users: ['noa'] }, 'sora-peer');
    expect(readersOf()).toEqual([['mina', 'noa']]);
    const [tab] = ObjectStore.instance.getObjects(ChatTab);
    expect([tab.plCanView, tab.guestCanView]).toEqual([false, false]);

    begin(2);
    expect(readersOf()).toEqual([[]]);
    expect(service.plan()?.talkTabIdentifiers).toEqual([]);
  });

  it('ends a talk for those in it as one of them says so, and leaves them free for another', () => {
    begin(1);
    localDispatch('STAGE_TALK', { users: ['noa'] }, 'mina-peer');
    localDispatch('STAGE_TALK', { users: [] }, 'noa-peer');
    localDispatch('STAGE_TALK', { users: ['mina'] }, 'sora-peer');

    expect(readersOf()).toEqual([[], ['sora', 'mina']]);
  });

  it('leaves writing and running the plan to the game master', () => {
    be(PeerRole.Player);
    const before = service.plan()?.steps;
    service.write([]);

    expect(begin(0)).toBe(false);
    expect(service.plan()?.steps).toBe(before);
    expect(service.isRunning()).toBe(false);
  });

  it('ends where the step at hand is taken out, and loses nothing written one after another', () => {
    begin(0);
    service.remove('read');
    service.change('talk', { minutes: 7 });
    service.change('talk', { name: '密談2' });
    TestBed.tick();

    expect(service.plan()?.current).toBeNull();
    expect(service.plan()?.list.map(({ name, minutes }) => [name, minutes])).toEqual([
      ['密談2', 7],
      ['解決編', 0],
    ]);
  });
});
