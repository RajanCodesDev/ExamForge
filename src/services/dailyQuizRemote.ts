import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { resolveCloudConfig } from '@/config/cloud';

export interface RemoteDailyQuizRecord {
  date: string;
  paper: string;
  payload: unknown;
  revision: number;
  uploadedAt: string | null;
}

export interface RemoteDailyQuizListItem {
  date: string;
  paper: string;
  title: string;
  revision: number;
  uploadedAt: string | null;
  testId: string | null;
}

export interface DailyQuizRemote {
  isConfigured(): boolean;
  fetchDailyQuiz(date: string, paper: string): Promise<RemoteDailyQuizRecord | null>;
  listDailyQuizzes(options?: {
    paper?: string;
    limit?: number;
  }): Promise<RemoteDailyQuizListItem[]>;
}

export class SupabaseDailyQuizRemote implements DailyQuizRemote {
  private readonly client: SupabaseClient | null;

  constructor() {
    const config = resolveCloudConfig();
    this.client = config ? createClient(config.url, config.anonKey) : null;
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  async fetchDailyQuiz(date: string, paper: string): Promise<RemoteDailyQuizRecord | null> {
    if (!this.client) throw new Error('Daily Quiz service is not configured');
    const { data, error } = await this.client
      .from('daily_quizzes')
      .select('quiz_date, paper, payload, revision, uploaded_at')
      .eq('quiz_date', date)
      .eq('paper', paper)
      .eq('published', true)
      .maybeSingle();
    if (error) throw new Error(error.message || 'Could not load the Daily Quiz');
    if (!data) return null;
    const row = data as Record<string, unknown>;
    const revision = typeof row.revision === 'number' ? row.revision : Number(row.revision);
    if (!Number.isFinite(revision) || revision < 1) {
      throw new Error('The published Daily Quiz has an invalid revision');
    }
    return {
      date: typeof row.quiz_date === 'string' ? row.quiz_date : date,
      paper: typeof row.paper === 'string' ? row.paper : paper,
      payload: row.payload,
      revision: Math.floor(revision),
      uploadedAt: typeof row.uploaded_at === 'string' ? row.uploaded_at : null,
    };
  }

  async listDailyQuizzes(options: {
    paper?: string;
    limit?: number;
  } = {}): Promise<RemoteDailyQuizListItem[]> {
    if (!this.client) throw new Error('Daily Quiz service is not configured');
    const limit = Math.max(1, Math.min(Math.floor(options.limit ?? 120), 500));
    const { data, error } = await this.client.rpc('app_daily_quiz_list', {
      p_paper: options.paper?.trim() || null,
      p_limit: limit,
    });
    if (error) throw new Error(error.message || 'Could not list Daily Quizzes');
    const rows = Array.isArray(data) ? data : [];
    const items: RemoteDailyQuizListItem[] = [];
    for (const raw of rows) {
      if (typeof raw !== 'object' || raw === null) continue;
      const row = raw as Record<string, unknown>;
      if (typeof row.date !== 'string' || typeof row.paper !== 'string') continue;
      const revision = typeof row.revision === 'number' ? row.revision : Number(row.revision);
      if (!Number.isFinite(revision) || revision < 1) continue;
      items.push({
        date: row.date,
        paper: row.paper,
        title:
          typeof row.title === 'string' && row.title.trim().length > 0
            ? row.title.trim()
            : `${row.paper} Daily Quiz - ${row.date}`,
        revision: Math.floor(revision),
        uploadedAt: typeof row.uploadedAt === 'string' ? row.uploadedAt : null,
        testId: typeof row.testId === 'string' && row.testId.length > 0 ? row.testId : null,
      });
    }
    return items;
  }
}

export function createCloudDailyQuizRemote(): DailyQuizRemote | null {
  return resolveCloudConfig() ? new SupabaseDailyQuizRemote() : null;
}
