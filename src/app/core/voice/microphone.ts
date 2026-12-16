/** What the browser is asked to do to the microphone's sound before anything else hears it. */
export interface MicrophoneOptions {
  /** The device id of the microphone, or empty for the one the browser picks. */
  readonly deviceId: string;
  readonly echoCancellation: boolean;
  readonly noiseSuppression: boolean;
  readonly autoGainControl: boolean;
}

/** A microphone the browser offers, with the name it shows once the page may use one. */
export interface MicrophoneDevice {
  readonly id: string;
  readonly label: string;
}

/**
 * Why the microphone could not be had: the reader or the browser said no, there is none, another
 * program holds it, the browser has no way to ask, or something else went wrong.
 */
export type MicrophoneTrouble = 'denied' | 'missing' | 'busy' | 'unsupported' | 'failed';

/** A microphone that could not be had, and why. */
export class MicrophoneError extends Error {
  constructor(
    readonly trouble: MicrophoneTrouble,
    cause?: unknown
  ) {
    super(`microphone ${trouble}`, { cause });
    this.name = 'MicrophoneError';
  }
}

/**
 * The microphone's sound, one channel, asked of the browser with the cleaning chosen. A device that
 * has gone away since it was chosen is not insisted on: the browser picks another.
 */
export async function openMicrophone(options: MicrophoneOptions): Promise<MediaStream> {
  const devices = navigator.mediaDevices;
  if (!devices?.getUserMedia) throw new MicrophoneError('unsupported');
  try {
    return await devices.getUserMedia({
      audio: {
        ...(options.deviceId ? { deviceId: { ideal: options.deviceId } } : {}),
        channelCount: { ideal: 1 },
        echoCancellation: options.echoCancellation,
        noiseSuppression: options.noiseSuppression,
        autoGainControl: options.autoGainControl,
      },
      video: false,
    });
  } catch (error) {
    throw new MicrophoneError(troubleOf(error), error);
  }
}

/** The microphones the browser offers, nameless until the page has been let use one; none where it cannot say. */
export async function listMicrophones(): Promise<MicrophoneDevice[]> {
  const devices = navigator.mediaDevices;
  if (!devices?.enumerateDevices) return [];
  try {
    const all = await devices.enumerateDevices();
    return all
      .filter((device) => device.kind === 'audioinput' && device.deviceId !== '')
      .map((device) => ({ id: device.deviceId, label: device.label }));
  } catch {
    return [];
  }
}

/** Stops every track of a stream, letting the microphone go. */
export function stopStream(stream: MediaStream | null | undefined): void {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

function troubleOf(error: unknown): MicrophoneTrouble {
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'missing';
    case 'NotReadableError':
    case 'AbortError':
      return 'busy';
    default:
      return 'failed';
  }
}
