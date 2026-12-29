import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { LinkDropHistoryService } from '@axe/application/lobby/link-drop-history.service';
import { LinkWatchService } from '@axe/application/lobby/link-watch.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { WIDGET_CONNECTION_QUALITY } from '@axe/application/ui/widget-place';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { Network } from '@axe/core/network/network';
import { linkDropLengthWords } from '@axe/domain/peer/link-drop';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import {
  isRelayedLink,
  linkQualityColorClass,
  linkQualityIcon,
  linkQualityLabelKey,
  linkQualityOf,
  PeerLinkQuality,
  roundTripQualityOf,
  silenceQualityOf,
  worstLinkQuality,
} from '@axe/domain/peer/peer-link-quality';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { type DockToolHead, ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { topRightFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { TranslocoModule } from '@jsverse/transloco';

export interface PeerLinkView {
  peerId: string;
  name: string;
  quality: PeerLinkQuality;
  ping: number;
  isRelayed: boolean;
  /** Whether this is the link to the room server, which is named by the page rather than a peer. */
  isRoomServer?: boolean;
  /**
   * When the room server last heard from this member, by this clock, for a member of a room on one;
   * null before the server has said.
   */
  heardAt?: number | null;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'connection-quality',
  templateUrl: './connection-quality.component.html',
  imports: [
    DatePipe,
    DraggableDirective,
    WidgetPlaceDirective,
    ToolDockDirective,
    TranslocoModule,
    UiEmptyStateComponent,
  ],
})
export class ConnectionQualityComponent {
  protected readonly widgets = inject(WidgetVisibilityService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly linkWatch = inject(LinkWatchService);
  private readonly linkDrops = inject(LinkDropHistoryService);

  protected readonly widgetName = WIDGET_CONNECTION_QUALITY;
  protected readonly fallback = topRightFallback(96);
  /** The head it is drawn with docked, in place of its own row naming it, which hides it as that row's close button does. */
  protected readonly dockHead: DockToolHead = {
    icon: 'network_check',
    label: 'app.fab.connectionQuality',
    hide: () => this.close(),
  };

  constructor() {
    effect((onCleanup) => {
      if (this.widgets.connectionQuality()) onCleanup(this.linkWatch.watch());
    });
  }

  /**
   * Each link this seat holds and how it is doing. On a room server the seat holds one, to the
   * server, graded by how long its answers take; each of the others is graded by how long the server
   * has gone without hearing from them, or, while nobody looks and nothing is asked, had gone when it
   * last said.
   */
  protected readonly links = computed<PeerLinkView[]>(() => {
    this.objectChange.peerStatsVersion();
    this.objectChange.networkVersion();
    this.linkWatch.asked();
    const authority = Network.instance.authorityPeerId;
    if (authority !== null) {
      const roundTripMs = Network.instance.roundTripMs;
      const weighedAt = this.linkWatch.weighedAt();
      return [
        {
          peerId: authority,
          name: '',
          quality: roundTripQualityOf(roundTripMs, Network.instance.isAuthorityOpen),
          ping: Math.round(roundTripMs),
          isRelayed: false,
          isRoomServer: true,
        },
        ...Network.instance.peerContexts.map((peer) => {
          const heardAt = Network.instance.heardAt(peer.peerId);
          return {
            peerId: peer.peerId,
            name: this.nameOf(peer.peerId),
            quality: silenceQualityOf(heardAt === null || weighedAt === null ? null : Math.max(0, weighedAt - heardAt)),
            ping: 0,
            isRelayed: false,
            heardAt,
          };
        }),
      ];
    }
    return Network.instance.peerContexts.map((peer) => ({
      peerId: peer.peerId,
      name: this.nameOf(peer.peerId),
      quality: linkQualityOf(peer.session, peer.isOpen),
      ping: Math.round(peer.session.ping),
      isRelayed: isRelayedLink(peer.session),
    }));
  });

  protected readonly worst = computed(() => worstLinkQuality(this.links().map((link) => link.quality)));

  protected readonly hasRelayedLink = computed(() => this.links().some((link) => link.isRelayed));

  /** This seat's recorded drops of its link to the room server, the newest first, with the words for how long each lasted. */
  protected readonly drops = computed(() =>
    this.linkDrops.drops().map((drop) => ({ at: drop.at, length: linkDropLengthWords(drop.ms) }))
  );

  protected readonly icon = computed(() => linkQualityIcon(this.worst()));
  protected readonly colorClass = computed(() => linkQualityColorClass(this.worst()));
  protected readonly labelKey = computed(() => linkQualityLabelKey(this.worst()));

  protected readonly qualityIcon = linkQualityIcon;
  protected readonly qualityColorClass = linkQualityColorClass;

  protected close(): void {
    this.widgets.connectionQuality.set(false);
  }

  /** What a peer is called: whoever sits there, or whoever holds it where it is a phone. */
  private nameOf(peerId: string): string {
    const holder = PeerCursor.findByPeerId(peerId) ? null : PeerCursor.holderOf(peerId);
    if (holder) return `${holder.name}（${this.t('feature.handheld.mark')}）`;
    return PeerCursor.findByPeerId(peerId)?.name || peerId.slice(0, 6);
  }
}
