export function getSessionId(): string {
  let id = localStorage.getItem('grant-portal-session');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('grant-portal-session', id);
  }
  return id;
}

export function sessionHeaders(): Record<string, string> {
  return { 'X-Session-ID': getSessionId() };
}
