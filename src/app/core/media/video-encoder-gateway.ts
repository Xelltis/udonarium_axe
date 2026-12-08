import type { EncodedVideo, VideoEncodeRequest } from '@axe/core/media/video-encoder';
import { isMediaRecordingSupported, isVideoEncodingSupported } from '@axe/core/media/video-encoding-support';
import { downloadBlob } from '@axe/core/util/download-blob';

/**
 * The app's way out to a video file.
 *
 * Which ways this browser has is known at once; the encoders themselves are fetched with the first
 * video made, as most sessions never make one.
 */
export class VideoEncoderGateway {
  private static _instance: VideoEncoderGateway;
  /** The gateway shared by the whole app, created on first use. */
  static get instance(): VideoEncoderGateway {
    if (!VideoEncoderGateway._instance) VideoEncoderGateway._instance = new VideoEncoderGateway();
    return VideoEncoderGateway._instance;
  }

  /** Whether this browser can export video at all, with WebCodecs or by recording in real time. */
  get isSupported(): boolean {
    return isVideoEncodingSupported() || isMediaRecordingSupported();
  }

  /** A browser without WebCodecs falls back to recording in real time. */
  get isRealtimeOnly(): boolean {
    return !isVideoEncodingSupported() && isMediaRecordingSupported();
  }

  /**
   * Exports a video with WebCodecs when available and by recording in real time otherwise.
   *
   * Null when the export fails or is cancelled. Rejects when the encoder's code cannot be fetched.
   */
  async encode(request: VideoEncodeRequest): Promise<EncodedVideo | null> {
    if (isVideoEncodingSupported()) {
      const { encodeVideo } = await import('@axe/core/media/video-encoder');
      return encodeVideo(request);
    }
    const { recordVideo } = await import('@axe/core/media/media-recorder-encoder');
    return recordVideo(request);
  }

  /** Downloads an exported video, skipping a null blob, which was already written to a file. */
  save(blob: Blob | null, fileName: string): void {
    if (blob) downloadBlob(blob, fileName);
  }
}
