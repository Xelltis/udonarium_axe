import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { shineBy, skinOfLamp } from '@axe/application/adventure/lamp-light';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keepCamp } from '@axe/domain/adventure/run-board';
import { readRunCamp } from '@axe/domain/adventure/run-camp';
import { LIGHT_SKIN_ASSET_URLS } from '@axe/domain/media/light-skins';
import { gearName } from '@axe/domain/rules5e/gear-names';
import type { LyingLamp } from '@axe/domain/rules5e/lamps';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { blockOrigin } from '@axe/domain/tabletop/map-grid';

/**
 * The lights a party leaves burning on the floor, as lights of the table: one stands where each was left for as long
 * as it burns there, and goes with it.
 *
 * Asked of the seat that runs the adventure alone, before what the party carries is written down.
 */
@Injectable({ providedIn: 'root' })
export class AdventureLampsService {
  private readonly builds = inject(DungeonBuildService);
  private readonly store = inject(ObjectStore);

  /** Has the lights of a board on the table be those it has burning on the floor now. */
  settle(board: AdventureBoard): void {
    const { run, battle } = board;
    const { lights } = battle;
    if (!lights) return;
    const lying = lights.lying.map((one) => {
      const light = this.lightOf(one) ?? this.stand(board, one);
      shineBy(light, one);
      return { ...one, seat: light.identifier };
    });
    battle.lights = { ...lights, lying };
    this.takeAway(run, new Set(lying.map(({ seat }) => seat)));
  }

  /** Has the lights left on a floor go with it, as the party goes on to another. */
  leave(run: DungeonRun): void {
    const { lights, ...camp } = readRunCamp(run.camp);
    if (!lights || lights.lying.length < 1) return;
    this.takeAway(run, new Set());
    keepCamp(run, { ...camp, lights: { ...lights, lying: [] } });
  }

  /** Takes the lights of an adventure that burnt on the floor as it was last written down off it, but for some. */
  private takeAway(run: DungeonRun, stays: ReadonlySet<string>): void {
    for (const one of readRunCamp(run.camp).lights?.lying ?? [])
      if (one.seat !== undefined && !stays.has(one.seat)) this.lightOf(one)?.destroy();
  }

  private lightOf({ seat }: LyingLamp): LightSource | null {
    const found = seat === undefined ? null : this.store.get(seat);
    return found instanceof LightSource ? found : null;
  }

  private stand({ table, grid, words }: AdventureBoard, { id, at }: LyingLamp): LightSource {
    const light = LightSource.create(words.doing(gearName(id)));
    light.isLock = true;
    const picture = light.imageDataElement?.getFirstElementByName('imageIdentifier');
    if (picture) picture.value = this.builds.registerAsset(LIGHT_SKIN_ASSET_URLS[skinOfLamp(id)]);
    const corner = blockOrigin({ x: at % grid.cols, y: Math.floor(at / grid.cols), w: 1, h: 1 }, grid);
    light.location = { name: 'table', ...corner };
    light.posZ = 0;
    table.appendChild(light);
    return light;
  }
}
