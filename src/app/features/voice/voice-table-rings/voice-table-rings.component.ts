import { NgStyle } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { TABLE_SCREEN } from '@axe/application/tabletop/table-screen';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { VoiceRosterService } from '@axe/application/voice/voice-roster.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { quadMatrix } from '@axe/domain/tabletop/world/page-boxes';

/** How much wider than the piece its ring is drawn. */
const RING_REACH = 1.2;
/** How far over the floor the ring lies, in px, clear of the ground it stands on. */
const RING_LIFT = 1;

/** A ring to lay on the floor: under which piece, where its middle is in the room and how wide it is. */
interface VoiceRing {
  readonly identifier: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly size: number;
}

/**
 * The rings at the feet of the pieces the seats in the voice call speak as, each drawn while its seat
 * is heard speaking: the piece the seat chose in the chat, where this reader sees it on the table.
 */
@Component({
  selector: 'voice-table-rings',
  templateUrl: './voice-table-rings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgStyle],
  host: { class: 'contents' },
})
export class VoiceTableRingsComponent {
  private readonly roster = inject(VoiceRosterService);
  private readonly call = inject(VoiceCallService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly place = inject(PiecePlaceService);
  private readonly tabletop = inject(TabletopService);
  private readonly vision = inject(VisionService);
  private readonly screen = inject(TABLE_SCREEN);

  protected readonly rings = computed<VoiceRing[]>(() => {
    const speaking = this.call.speaking();
    if (speaking.size === 0) return [];
    const gridSize = this.tabletop.gridSize();
    const rings: VoiceRing[] = [];
    for (const member of this.roster.members()) {
      if (!member.character || !speaking.has(member.peerId)) continue;
      this.objectChange.versionOf(member.character)();
      const piece = this.objectStore.get(member.character);
      if (!(piece instanceof GameCharacter) || !piece.isVisibleOnTable || !this.vision.isTokenVisible(piece)) continue;
      if (rings.some((ring) => ring.identifier === piece.identifier)) continue;
      const size = Math.max(piece.size, 0.5) * gridSize * RING_REACH;
      rings.push({ identifier: piece.identifier, ...this.place.standingCentreOf(piece), size });
    }
    return rings;
  });

  protected ringStyle(ring: VoiceRing): Record<string, string> {
    const look = {
      position: 'absolute',
      left: '0px',
      top: '0px',
      width: `${ring.size}px`,
      height: `${ring.size}px`,
      'box-sizing': 'border-box',
      'border-radius': '50%',
      border: '4px solid var(--ui-success)',
      'box-shadow': '0 0 14px var(--ui-success), inset 0 0 10px var(--ui-success)',
      'transform-origin': '0 0',
      'pointer-events': 'none',
    };
    const transform = this.flat(ring);
    return transform ? { ...look, transform } : { ...look, display: 'none' };
  }

  /** The transform that lays a ring flat on the floor round its middle, or null before there is a view. */
  private flat(ring: VoiceRing): string | null {
    const onScreen = this.screen.screenOf();
    if (!onScreen) return null;
    const half = ring.size / 2;
    const z = ring.z + RING_LIFT;
    const corners = [
      onScreen(ring.x - half, ring.y - half, z),
      onScreen(ring.x + half, ring.y - half, z),
      onScreen(ring.x + half, ring.y + half, z),
      onScreen(ring.x - half, ring.y + half, z),
    ] as const;
    const matrix = quadMatrix(ring.size, ring.size, corners);
    return matrix ? `matrix3d(${matrix.map((value) => Math.round(value * 1e6) / 1e6).join(', ')})` : null;
  }
}
