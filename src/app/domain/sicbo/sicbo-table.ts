import { SyncObject } from '@axe/core/sync/decorator';
import { MinigameTable } from '@axe/domain/minigame/minigame-table';
import type { SicboDice } from '@axe/domain/sicbo/sicbo-rules';

/** The identifier of the room's one sic bo table. */
export const SICBO_TABLE_IDENTIFIER = 'SicboTable';

/** How many dice a throw of sic bo is. */
export const SICBO_DIE_COUNT = 3;

/**
 * The room's sic bo table: whose cup is down over the three dice, the throw once it is shown, and the
 * throws before it (see `MinigameTable`).
 */
@SyncObject('sicbo-table')
export class SicboTable extends MinigameTable<SicboDice> {
  protected readonly dieCount = SICBO_DIE_COUNT;
}
