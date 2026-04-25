/**
 * Returns the base URL for API calls.
 * Uses the Vite proxy in development (empty string = same origin),
 * which forwards /api/* to the API server.
 */
export function apiBase(): string {
  return "";
}
