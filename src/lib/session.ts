const SESSION_KEY = 'examforge.session.v1';
const LAST_PROFILE_KEY = 'examforge.lastProfile.v1';

export interface StoredSession {
  userId: string;
}

export function readSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'userId' in parsed &&
      typeof (parsed as { userId: unknown }).userId === 'string'
    ) {
      return { userId: (parsed as { userId: string }).userId };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeSession(session: StoredSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

/** Remembers the last profile that signed in so the login screen shows only that one. */
export function readLastProfileId(): string | null {
  try {
    const value = localStorage.getItem(LAST_PROFILE_KEY);
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

export function writeLastProfileId(userId: string): void {
  try {
    localStorage.setItem(LAST_PROFILE_KEY, userId);
  } catch {
    // Storage may be unavailable; the login screen still works without it.
  }
}

export function clearLastProfileId(): void {
  try {
    localStorage.removeItem(LAST_PROFILE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}
