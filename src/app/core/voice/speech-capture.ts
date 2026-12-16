/** The name the processor that hands on a microphone's sound registers under in the audio worklet. */
export const SPEECH_CAPTURE_PROCESSOR = 'axe-speech-capture';

/** How many samples the processor hands on at a time: about 43 ms at 48 kHz. */
export const SPEECH_CAPTURE_BLOCK = 2048;

/** A microphone's sound being handed on, stretch by stretch, until it is stopped. */
export interface SpeechCapture {
  /** The rate of the samples handed on, in Hz. */
  readonly rate: number;
  stop(): void;
}

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: unknown): void;

/**
 * Registers the processor in the audio worklet's scope, where it runs from its source alone: it
 * reaches nothing but what it is handed and the scope's own names.
 */
function defineProcessor(name: string, block: number): void {
  class SpeechCaptureProcessor extends AudioWorkletProcessor {
    private buffer = new Float32Array(block);
    private filled = 0;
    private running = true;

    constructor() {
      super();
      this.port.onmessage = () => {
        this.running = false;
      };
    }

    process(inputs: Float32Array[][]): boolean {
      const input = inputs[0]?.[0];
      if (!input || !this.running) return this.running;
      for (const sample of input) {
        this.buffer[this.filled++] = sample;
        if (this.filled === block) {
          this.port.postMessage(this.buffer, [this.buffer.buffer]);
          this.buffer = new Float32Array(block);
          this.filled = 0;
        }
      }
      return true;
    }
  }
  registerProcessor(name, SpeechCaptureProcessor);
}

/** The source of the audio worklet's module that registers the processor, to load as it is. */
export function speechCaptureSource(): string {
  const args = [JSON.stringify(SPEECH_CAPTURE_PROCESSOR), SPEECH_CAPTURE_BLOCK].join(', ');
  return `(${defineProcessor.toString()})(${args});\n`;
}

const loadedModules = new WeakMap<AudioContext, Promise<boolean>>();

/**
 * Hands on a microphone's sound, as it comes into the context, a stretch of samples at a time, until
 * stopped; null where the browser has no audio worklet. The sound goes nowhere else: it is let out
 * through a silent gain only so that the browser keeps the processor running.
 */
export async function openSpeechCapture(
  context: AudioContext,
  source: AudioNode,
  onSamples: (samples: Float32Array<ArrayBuffer>) => void
): Promise<SpeechCapture | null> {
  let loaded = loadedModules.get(context);
  if (!loaded) {
    loaded = loadModule(context);
    loadedModules.set(context, loaded);
  }
  if (!(await loaded)) return null;
  const node = new AudioWorkletNode(context, SPEECH_CAPTURE_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    channelCount: 1,
    channelCountMode: 'explicit',
  });
  const silence = context.createGain();
  silence.gain.value = 0;
  node.connect(silence);
  silence.connect(context.destination);
  node.port.onmessage = (event: MessageEvent<Float32Array<ArrayBuffer>>) => onSamples(event.data);
  source.connect(node);
  let stopped = false;
  return {
    rate: context.sampleRate,
    stop: () => {
      if (stopped) return;
      stopped = true;
      node.port.onmessage = null;
      node.port.postMessage('stop');
      takeOff(source, node);
      node.disconnect();
      silence.disconnect();
    },
  };
}

/** Takes a node off a source, which may have let go of everything already, as the microphone closed. */
function takeOff(source: AudioNode, node: AudioNode): void {
  try {
    source.disconnect(node);
  } catch {
    return;
  }
}

async function loadModule(context: AudioContext): Promise<boolean> {
  if (!context.audioWorklet) return false;
  const url = URL.createObjectURL(new Blob([speechCaptureSource()], { type: 'text/javascript' }));
  try {
    await context.audioWorklet.addModule(url);
    return true;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(url);
  }
}
