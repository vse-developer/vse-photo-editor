/**
 * MediaPipe Tasks Vision Wasm routes C++ stderr messages (such as
 * "INFO: Created TensorFlow Lite XNNPACK delegate for CPU.") through
 * `console.error`. That triggers false error reports even when everything is
 * working properly.
 *
 * This ref-counted helper intercepts strictly known benign TFLite/MediaPipe
 * informational messages while MediaPipe tasks initialize or run, routing them
 * to `console.debug` and forwarding all genuine errors unchanged.
 */

let activeQuietDepth = 0;
let originalConsoleError: typeof console.error | null = null;

function isBenignTfliteInfoLog(args: unknown[]): boolean {
  if (!args || args.length === 0) return false;
  const first = typeof args[0] === 'string' ? args[0].trim() : '';
  if (!first) return false;
  return (
    /^INFO:\s*Created TensorFlow Lite XNNPACK delegate for CPU\.?$/i.test(first) ||
    /^WARNING:\s*All log messages before absl::InitializeLog\(\)/i.test(first)
  );
}

function retainQuietConsoleError(): void {
  if (typeof console === 'undefined') return;
  if (activeQuietDepth === 0 && !originalConsoleError) {
    originalConsoleError = console.error;
    console.error = (...args: unknown[]) => {
      if (isBenignTfliteInfoLog(args)) {
        if (typeof console.debug === 'function') {
          console.debug(...args);
        }
        return;
      }
      originalConsoleError?.apply(console, args);
    };
  }
  activeQuietDepth += 1;
}

function releaseQuietConsoleError(): void {
  if (activeQuietDepth <= 0) return;
  activeQuietDepth -= 1;
  if (activeQuietDepth === 0 && originalConsoleError) {
    console.error = originalConsoleError;
    originalConsoleError = null;
  }
}

export async function runWithQuietTfliteLogs<T>(fn: () => Promise<T>): Promise<T> {
  retainQuietConsoleError();
  try {
    return await fn();
  } finally {
    releaseQuietConsoleError();
  }
}

export function runSyncWithQuietTfliteLogs<T>(fn: () => T): T {
  retainQuietConsoleError();
  try {
    return fn();
  } finally {
    releaseQuietConsoleError();
  }
}
