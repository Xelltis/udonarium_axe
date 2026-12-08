/** Whether this browser has the WebCodecs video encoder and OffscreenCanvas for a fast export. */
export function isVideoEncodingSupported(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
  );
}

/** Whether MediaRecorder can export here in real time, the fallback when WebCodecs is missing. */
export function isMediaRecordingSupported(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined';
}
