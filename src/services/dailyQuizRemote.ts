import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { resolveCloudConfig } from '@/config/cloud';
import type { TargetPaper } from '@/domain/auth';

export interface RemoteDailyQuizRecord {
  date: string;
  paper: string;
  payload: unknown;
  revision: number;
  uploadedAt: string | null;
}

export interface DailyQuizRemote {
  isConfigured(): boolean;
  fetchDailyQuiz(date: string, paper: TargetPaper): Promise<RemoteDailyQuizRecord | null>;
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

  async fetchDailyQuiz(date: string, paper: TargetPaper): Promise<RemoteDailyQuizRecord | null> {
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
}

export function createCloudDailyQuizRemote(): DailyQuizRemote | null {
  return resolveCloudConfig() ? new SupabaseDailyQuizRemote() : null;
}
