interface WorkerScope {
  addEventListener(type: 'message', listener: (event: MessageEvent<number>) => void): void;
  postMessage(message: number): void;
}

const scope = self as unknown as WorkerScope;
let timer: ReturnType<typeof setInterval> | null = null;

scope.addEventListener('message', (event) => {
  if (timer !== null) clearInterval(timer);
  timer = event.data > 0 ? setInterval(() => scope.postMessage(0), event.data) : null;
});
