import { TestBed } from '@angular/core/testing';
import { RecentWhisperGroupsService, WHISPER_GROUPS_KEPT } from '@axe/application/chat/recent-whisper-groups.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

describe('RecentWhisperGroupsService', () => {
  const start = (): RecentWhisperGroupsService => {
    TestBed.resetTestingModule();
    return TestBed.inject(RecentWhisperGroupsService);
  };

  beforeEach(() => localStorage.removeItem(STORAGE_KEYS.recentWhisperGroups));
  afterEach(() => localStorage.removeItem(STORAGE_KEYS.recentWhisperGroups));

  it('keeps the group whispered to last first, once however its members are ordered, and over a reload', () => {
    const groups = start();
    groups.note(['alice', 'bob']);
    groups.note(['bob', 'carol']);
    groups.note(['bob', 'alice']);

    expect(groups.groups()).toEqual(['bob alice', 'bob carol']);
    expect(start().groups()).toEqual(['bob alice', 'bob carol']);
  });

  it('keeps no whisper to one person, and no more groups than it may', () => {
    const groups = start();
    groups.note(['alice']);
    groups.note([]);
    expect(groups.groups()).toEqual([]);

    for (let i = 0; i < WHISPER_GROUPS_KEPT + 3; i++) groups.note(['alice', `user-${i}`]);
    expect(groups.groups()).toHaveLength(WHISPER_GROUPS_KEPT);
  });

  it('starts with none where what is stored cannot be read', () => {
    localStorage.setItem(STORAGE_KEYS.recentWhisperGroups, '{broken');
    expect(start().groups()).toEqual([]);
    localStorage.setItem(STORAGE_KEYS.recentWhisperGroups, '["alice", 3, "alice bob"]');
    expect(start().groups()).toEqual(['alice bob']);
  });
});
