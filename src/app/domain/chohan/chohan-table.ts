import { SyncObject } from '@axe/core/sync/decorator';
import { CHOHAN_DIE_COUNT, type ChohanDice } from '@axe/domain/chohan/chohan-rules';
import { MinigameTable } from '@axe/domain/minigame/minigame-table';

/** The identifier of the room's one chō-han table. */
export const CHOHAN_TABLE_IDENTIFIER = 'ChohanTable';

/**
 * The room's chō-han table, where two dice are thrown under the cup (see `MinigameTable`).
 */
@SyncObject('chohan-table')
export class ChohanTable extends MinigameTable<ChohanDice> {
  protected readonly dieCount = CHOHAN_DIE_COUNT;
}
