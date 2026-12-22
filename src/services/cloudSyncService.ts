import type { SqlDriver } from '@/data/driver';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

export interface CloudSyncConfig {
  url: string;
  anonKey: string;
}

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
export interface CloudSyncStatus {
  configured: boolean;
  signedIn: boolean;
  email: string | null;
  lastSyncAt: string | null;
  message: string | null;
}

const CONFIG_KEY = 'examforge.cloud.url';
const KEY_KEY = 'examforge.cloud.key';
const LAST_SYNC_KEY_PREFIX = 'examforge.cloud.lastSync.';

export class CloudSyncService {
  private client: SupabaseClient | null = null;
  private config: CloudSyncConfig | null = null;

  constructor() {
    const url =
      (import.meta.env.VITE_SUPABASE_URL as string | undefined) ??
      (typeof localStorage !== 'undefined' ? localStorage.getItem(CONFIG_KEY) : null) ??
      '';
    const anonKey =
      (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ??
      (typeof localStorage !== 'undefined' ? localStorage.getItem(KEY_KEY) : null) ??
      '';
    if (url && anonKey) {
      this.config = { url, anonKey };
      this.client = createClient(url, anonKey);
    }
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  setConfig(url: string, anonKey: string): void {
    const trimmedUrl = url.trim();
    const trimmedKey = anonKey.trim();
    if (!trimmedUrl || !trimmedKey) {
      this.config = null;
      this.client = null;
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(CONFIG_KEY);
        localStorage.removeItem(KEY_KEY);
      }
      return;
    }
    this.config = { url: trimmedUrl, anonKey: trimmedKey };
    this.client = createClient(trimmedUrl, trimmedKey);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CONFIG_KEY, trimmedUrl);
      localStorage.setItem(KEY_KEY, trimmedKey);
    }
  }

  getConfig(): CloudSyncConfig | null {
    return this.config;
  }

  async getSession(): Promise<User | null> {
    if (!this.client) return null;
    const { data } = await this.client.auth.getSession();
    return data.session?.user ?? null;
  }

  async signIn(email: string, password: string): Promise<User> {
    if (!this.client) throw new Error('Cloud sync is not configured');
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error || !data.user) throw error ?? new Error('Sign-in failed');
    return data.user;
  }

  async signUp(email: string, password: string): Promise<User> {
    if (!this.client) throw new Error('Cloud sync is not configured');
    const { data, error } = await this.client.auth.signUp({ email, password });
    if (error || !data.user) throw error ?? new Error('Sign-up failed');
    return data.user;
  }

  async signOut(): Promise<void> {
    if (!this.client) return;
    await this.client.auth.signOut();
  }

  async publishTest(ownerUsername: string, definitionJson: string): Promise<void> {
    if (!this.client) throw new Error('Cloud sync is not configured');
    const { data: sessionData } = await this.client.auth.getSession();
    const user = sessionData.session?.user;
    if (!user) throw new Error('Sign in to cloud sync first');
    let definition: any;
    try {
      definition = JSON.parse(definitionJson);
    } catch {
      throw new Error('Invalid test definition');
    }
    const { error } = await this.client.from('shared_tests').insert({
      owner_id: user.id,
      owner_username: ownerUsername,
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
    if (!this.client) throw new Error('Cloud sync is not configured');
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

  private lastSyncKey(userId: string): string {
    return `${LAST_SYNC_KEY_PREFIX}${userId}`;
  }

  async syncNow(driver: SqlDriver, userId: string): Promise<{ direction: 'upload' | 'download' | 'none' }> {
    if (!this.client) throw new Error('Cloud sync is not configured');
    const { data: remote, error: fetchError } = await this.client
      .from('examforge_snapshots')
      .select('snapshot, updated_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (fetchError) throw fetchError;

    const localLastSync = typeof localStorage !== 'undefined' ? localStorage.getItem(this.lastSyncKey(userId)) : null;
    const remoteUpdatedAt = remote?.updated_at ? Date.parse(remote.updated_at) : 0;
    const localLastSyncMs = localLastSync ? Date.parse(localLastSync) : 0;

    let direction: 'upload' | 'download' | 'none' = 'none';

    if (remote && remoteUpdatedAt > localLastSyncMs && typeof remote.snapshot === 'string') {
      const bytes = base64ToBytes(remote.snapshot);
      await driver.restoreDatabase?.(bytes);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.lastSyncKey(userId), remote.updated_at);
      }
      direction = 'download';
    }

    const localBytes = await driver.exportDatabase();
    const now = new Date().toISOString();
    const { error: upsertError } = await this.client
      .from('examforge_snapshots')
      .upsert({ user_id: userId, snapshot: bytesToBase64(localBytes), updated_at: now });
    if (upsertError) throw upsertError;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(this.lastSyncKey(userId), now);
    }
    if (direction === 'none') direction = 'upload';

    return { direction };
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