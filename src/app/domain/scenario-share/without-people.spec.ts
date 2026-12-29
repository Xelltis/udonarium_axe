import { chatWithoutPeople, roomWithoutPeople, settingsWithoutPeople } from '@axe/domain/scenario-share/without-people';

const AKIRA = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

describe('settingsWithoutPeople', () => {
  it('leaves out the session the room was laid out for, and keeps how it is played', () => {
    const xml = settingsWithoutPeople(
      '<config _yokiLink="{&quot;url&quot;:&quot;https://yoki.example/g/1&quot;}" _safetySignal="on"></config>'
    );
    expect(xml).toBe('<config _safetySignal="on"></config>');
  });
});

describe('roomWithoutPeople', () => {
  it('leaves out who a thing belongs to and whom it is shown to, however deep it lies', () => {
    const xml = roomWithoutPeople(
      `<room><card-stack owner="${AKIRA}" location.name="table"><card owner="${AKIRA}" disclosureMode="users" ` +
        `disclosureUserIds.0="${AKIRA}" name="鍵"></card></card-stack></room>`
    );

    expect(xml).not.toContain(AKIRA);
    expect(xml).not.toContain('disclosureUserIds');
    expect(xml).toContain('name="鍵"');
    expect(xml).toContain('disclosureMode="users"');
  });

  it('lays what somebody held in hand on the table, and what they kept to themselves in the room’s store', () => {
    const xml = roomWithoutPeople(
      `<room><card location.name="hand:${AKIRA}"></card><character location.name="${AKIRA}"></character>` +
        `<character location.name="graveyard"></character></room>`
    );

    expect([...xml.matchAll(/location\.name="([^"]*)"/g)].map((found) => found[1])).toEqual([
      'table',
      'common',
      'graveyard',
    ]);
  });

  it('leaves out what was put on lines of chat and a party on its way, and keeps the rest', () => {
    const xml = roomWithoutPeople(
      `<room><chat-reaction userId="${AKIRA}"></chat-reaction><dungeon-run></dungeon-run><safety-line words="虫"></safety-line><board-scene name="夜"></board-scene></room>`
    );

    expect(xml).toBe('<room><board-scene name="夜"></board-scene></room>');
  });

  it('keeps the back of a role for whoever runs it next, and nothing of who had it', () => {
    const xml = roomWithoutPeople(
      `<room><handout-role name="探偵" seat="${AKIRA}" seatName="アキラ" dealtAt="17" isTold="true" told="兄だった" isOpen="false" hasBack="true" keptWords="兄だった"></handout-role></room>`
    );

    expect(xml).toBe('<room><handout-role name="探偵" hasBack="true" keptWords="兄だった"></handout-role></room>');
  });

  it('keeps words that only look like an owner', () => {
    expect(roomWithoutPeople('<room><data name="owner">宿の主人</data></room>')).toContain('name="owner">宿の主人');
  });
});

describe('chatWithoutPeople', () => {
  it('takes no word of a line for the end of it, and no tab for a line', () => {
    const xml = chatWithoutPeople(
      '<chat-tab-list><chat-tab name="a"><chat from="x">&lt;/chat&gt; owner=&quot;y&quot;</chat>\n<chat from="z"/></chat-tab>' +
        '<chat-tab name="b"></chat-tab></chat-tab-list>'
    );

    expect(xml.replace(/\s+</g, '<')).toBe(
      '<chat-tab-list><chat-tab name="a"></chat-tab><chat-tab name="b"></chat-tab></chat-tab-list>'
    );
  });

  it('keeps the tabs as they were set up, with nothing said in them and nobody named', () => {
    const xml = chatWithoutPeople(
      `<chat-tab-list><chat-tab name="密談" plCanView="false" readers="${AKIRA}" readerNames="アキラ" count="12" ` +
        `imageCharactorName.0="アキラの馬"><chat from="${AKIRA}" name="アキラ">鍵は兄が持っている</chat></chat-tab></chat-tab-list>`
    );

    expect(xml).toBe('<chat-tab-list><chat-tab name="密談" plCanView="false"></chat-tab></chat-tab-list>');
  });
});
