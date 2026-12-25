import type { ModalService } from '@axe/application/ui/modal.service';
import type { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** What the box that picks several to whisper a line to afterwards is opened with. */
export interface AfterWhisperPick {
  title: string;
  /** The peer ids of the seats to pick from. */
  peerIds: readonly string[];
}

/**
 * Asks the reader which of the seats given a line is whispered to afterwards, several at once, through
 * the dialogs of the window the line is read in. Answers the seats picked, none where the box was
 * closed without picking. The box is fetched the first time it is asked.
 */
export async function pickAfterWhisperSeats(
  modal: ModalService,
  title: string,
  candidates: readonly PeerCursor[]
): Promise<PeerCursor[]> {
  const pick: AfterWhisperPick = { title, peerIds: candidates.map((peer) => peer.peerId) };
  const picked = await modal.openLazy<readonly string[]>(
    () =>
      import('@axe/features/chat/chat-message/after-whisper-dialog.component').then(
        (m) => m.AfterWhisperDialogComponent
      ),
    pick
  );
  return Array.isArray(picked) ? candidates.filter((peer) => picked.includes(peer.peerId)) : [];
}
