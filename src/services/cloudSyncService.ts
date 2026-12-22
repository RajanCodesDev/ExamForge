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
}
