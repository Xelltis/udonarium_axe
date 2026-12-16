/** Stops a ticking started by {@link startVoiceTicking}. */
export type StopTicking = () => void;

/**
 * Calls back every so many milliseconds for as long as the call lasts, keeping time in a worker
 * where it can: a page out of sight has its own timers held back to once a second, which would let
 * the first second of a voice go unsent, and a worker's are not held back so. Where no worker can be
 * started it keeps time on the page.
 */
export function startVoiceTicking(intervalMs: number, tick: () => void): StopTicking {
  const worker = workerOrNull();
  if (!worker) {
    const timer = setInterval(tick, intervalMs);
    return () => clearInterval(timer);
  }
  const onMessage = () => tick();
  worker.addEventListener('message', onMessage);
  worker.postMessage(intervalMs);
  return () => {
    worker.removeEventListener('message', onMessage);
    worker.terminate();
  };
}

function workerOrNull(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./voice-ticker.worker', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
}
