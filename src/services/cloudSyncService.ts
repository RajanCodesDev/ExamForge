import type { SqlDriver } from '@/data/driver';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { resolveCloudConfig, type CloudBackendConfig } from '@/config/cloud';

export interface SharedTest {
  id: string;
  ownerUsername: string;
  title: string;
  subject: string;
  category: string;
  difficulty: string;
  durationSeconds: number;
  definition: unknown;
  createdAt: string;
}

export type ProfilePullResult = 'restored' | 'up_to_date' | 'missing';

const PROFILE_SYNC_STATE_PREFIX = 'examforge.profileSync.';

interface ProfileSyncState {
  updatedAt: string;
  hash: string;
}

function profileKey(username: string): string {
  return username.trim().toLowerCase();
}

function readProfileSyncState(key: string): ProfileSyncState | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PROFILE_SYNC_STATE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ProfileSyncState>;
    if (typeof parsed.updatedAt !== 'string' || typeof parsed.hash !== 'string') return null;
    return { updatedAt: parsed.updatedAt, hash: parsed.hash };
  } catch {
    return null;
  }
}

function writeProfileSyncState(key: string, state: ProfileSyncState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PROFILE_SYNC_STATE_PREFIX + key, JSON.stringify(state));
  } catch {
    // Storage may be full or unavailable; sync still works, only change detection is lost.
  }
}

function clearProfileSyncState(key: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(PROFILE_SYNC_STATE_PREFIX + key);
  } catch {
    // Ignore unavailable storage.
  }
}

function hashBytes(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < bytes.length; index += 1) {
    hash ^= bytes[index]!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Public "global tests" backend: shares and searches test definitions by username
 * through the embedded Supabase project. No sign-in is required.
 */
export class CloudSyncService {
  private client: SupabaseClient | null = null;
  private config: CloudBackendConfig | null = null;

  constructor() {
    const embedded = resolveCloudConfig();
    if (embedded) {
      this.config = embedded;
      this.client = createClient(embedded.url, embedded.anonKey);
    }
  }

  isConfigured(): boolean {
    return this.client !== null && this.config !== null;
  }

  async publishTest(ownerUsername: string, definitionJson: string): Promise<void> {
    if (!this.client) throw new Error('Global tests are not configured');
    const username = ownerUsername.trim();
    if (!username) throw new Error('A username is required to share a test');
    let definition: any;
    try {
      definition = JSON.parse(definitionJson);
    } catch {
      throw new Error('Invalid test definition');
    }
    const { error } = await this.client.from('shared_tests').insert({
      owner_username: username,
      title: String(definition.title ?? 'Untitled test'),
      subject: String(definition.subject ?? ''),
      category: String(definition.category ?? ''),
      difficulty: String(definition.difficulty ?? ''),
      duration_seconds: Number(definition.durationSeconds ?? definition.duration ?? 0),
      definition,
    });
    if (error) throw error;
  }

  async searchTestsByUsername(username: string): Promise<SharedTest[]> {
    if (!this.client) throw new Error('Global tests are not configured');
    const trimmed = username.trim();
    if (!trimmed) return [];
    const { data, error } = await this.client
      .from('shared_tests')
      .select('id, owner_username, title, subject, category, difficulty, duration_seconds, definition, created_at')
      .ilike('owner_username', trimmed)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return (data ?? []).map((row: any) => ({
      id: row.id,
      ownerUsername: row.owner_username,
      title: row.title,
      subject: row.subject ?? '',
      category: row.category ?? '',
      difficulty: row.difficulty ?? '',
      durationSeconds: Number(row.duration_seconds ?? 0),
      definition: row.definition,
      createdAt: row.created_at,
    }));
  }

  /**
   * Downloads the latest cloud copy of a profile's database and restores it locally.
   * Returns `up_to_date` when this device already holds the newest snapshot.
   */
  async pullProfileSnapshot(username: string, driver: SqlDriver): Promise<ProfilePullResult> {
    if (!this.client) throw new Error('Cloud profile sync is not configured');
    if (!driver.restoreDatabase) throw new Error('This platform cannot restore cloud profiles');
    const key = profileKey(username);
    if (!key) throw new Error('Enter a username');
    const { data, error } = await this.client
      .from('profile_backups')
      .select('snapshot, updated_at')
      .eq('username', key)
      .maybeSingle();
    if (error) throw error;
    const snapshot = data && typeof (data as { snapshot?: unknown }).snapshot === 'string'
      ? (data as { snapshot: string }).snapshot
      : null;
    if (!snapshot) return 'missing';
    const updatedAt = String((data as { updated_at: unknown }).updated_at);
    const local = readProfileSyncState(key);
    if (local && Date.parse(updatedAt) <= Date.parse(local.updatedAt)) return 'up_to_date';
    const bytes = base64ToBytes(snapshot);
    await driver.restoreDatabase(bytes);
    writeProfileSyncState(key, { updatedAt, hash: hashBytes(bytes) });
    return 'restored';
  }

  /**
   * Uploads the local database image for a profile when it changed since the last sync.
   * Returns true when bytes were uploaded.
   */
  async pushProfileSnapshot(username: string, driver: SqlDriver): Promise<boolean> {
    if (!this.client) return false;
    const key = profileKey(username);
    if (!key) return false;
    const bytes = await driver.exportDatabase();
    const digest = hashBytes(bytes);
    const local = readProfileSyncState(key);
    if (local?.hash === digest) return false;
    const now = new Date().toISOString();
    const { error } = await this.client
      .from('profile_backups')
      .upsert({ username: key, snapshot: bytesToBase64(bytes), updated_at: now }, { onConflict: 'username' });
    if (error) throw error;
    writeProfileSyncState(key, { updatedAt: now, hash: digest });
    return true;
  }

  async deleteProfileSnapshot(username: string): Promise<void> {
    if (!this.client) return;
    const key = profileKey(username);
    if (!key) return;
    const { error } = await this.client.from('profile_backups').delete().eq('username', key);
    if (error) throw error;
    clearProfileSyncState(key);
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
