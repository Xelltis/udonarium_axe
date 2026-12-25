import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { recipientsOf, sameRecipients, writeRecipients } from '@axe/domain/chat/whisper-recipients';

/** How many groups are kept, more than are offered at once, as some may not be in the room now. */
export const WHISPER_GROUPS_KEPT = 12;

/**
 * The groups this seat whispered to last, the latest first, to be picked again in one press.
 *
 * Kept in this browser by the members' user ids, as `writeRecipients` writes them, and never sent to
 * the room. A whisper to one person is no group and is not kept. What cannot be read back starts as
 * none.
 */
@Injectable({ providedIn: 'root' })
export class RecentWhisperGroupsService {
  private readonly held = signal<readonly string[]>(storedGroups());

  /** The groups whispered to last, the latest first, each written as `writeRecipients` writes it. */
  readonly groups = this.held.asReadonly();

  /** Notes a whisper to the users given, which puts their group first, whatever order they are in. */
  note(userIds: readonly string[]): void {
    const group = writeRecipients(userIds);
    if (recipientsOf(group).length < 2) return;
    const next = [group, ...this.held().filter((held) => !sameRecipients(held, group))].slice(0, WHISPER_GROUPS_KEPT);
    this.held.set(next);
    writeLocal(STORAGE_KEYS.recentWhisperGroups, JSON.stringify(next));
  }
}

function storedGroups(): readonly string[] {
  try {
    const parsed: unknown = JSON.parse(readLocal(STORAGE_KEYS.recentWhisperGroups) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((held): held is string => typeof held === 'string' && recipientsOf(held).length > 1)
      .slice(0, WHISPER_GROUPS_KEPT);
  } catch {
    return [];
  }
}
