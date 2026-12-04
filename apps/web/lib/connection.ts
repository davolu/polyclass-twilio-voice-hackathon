export const MEDIA_UNREACHABLE = "The media server is not reachable.";

/**
 * The browser fires a WebSocket `error` with no status, including while frames
 * are still arriving. A banner is earned only after the socket has closed and
 * a retry has failed as well.
 */
export function unreachableAfter(failedCloses: number): string | null {
  if (failedCloses < 2) return null;
  return MEDIA_UNREACHABLE;
}
