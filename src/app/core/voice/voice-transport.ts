/**
 * How the voices travel between the seats of a room: through the room's own SkyWay channel, or
 * through the media relay of a room server. The call hands it its microphone's track and asks it
 * for the voices of the others; it decides nothing of who may speak.
 */
export interface VoiceTransport {
  /**
   * Starts sending a track to the room, in place of any sent before. Resolves with what the others
   * find it by, to write on the seat, or with nothing where they find it by the seat alone.
   */
  send(track: MediaStreamTrack): Promise<string>;
  /** Stops sending. */
  stopSending(): Promise<void>;
  /**
   * Starts taking in another seat's voice, found by its peer id and what it wrote it sends under.
   * Resolves with its sound, or with null where it sends none that can be found.
   */
  receive(peerId: string, trackRef: string): Promise<MediaStream | null>;
  /** Stops taking in a seat's voice. */
  stopReceiving(peerId: string): Promise<void>;
  /** Lets everything go, as the seat leaves the call. */
  close(): Promise<void>;
  /**
   * Called when what was sent and taken in has gone with a link the room made anew, as when the seat
   * had to join its room again: the call sends its track again and takes the others in again.
   */
  onRenewed: (() => void) | null;
}
