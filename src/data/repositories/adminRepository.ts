import type { RpcClient } from '@/data/rpcClient';
import type {
  AdminCatalogEntry,
  AdminProfilePage,
  AdminProfileQuery,
  AdminProfileSummary,
  AdminTestPage,
  AdminTestSummary,
  DeleteExamSectionResult,
  ExamSection,
  UserRole,
} from '@/domain/entities';
import type { TargetPaper } from '@/domain/auth';
import type { Difficulty } from '@/domain/test/schema';
import type { AdminRepository } from './interfaces';
import { toBoolean, toNumber } from './rows';

function mapAdminProfile(row: Record<string, unknown>): AdminProfileSummary {
  const role: UserRole = row.role === 'admin' ? 'admin' : 'student';
  const targetPaper =
    typeof row.targetPaper === 'string' && row.targetPaper.trim().length > 0
      ? (row.targetPaper as TargetPaper)
      : null;
  return {
    id: String(row.id),
    username: String(row.username),
    email: String(row.email),
    role,
    isPrimaryAdmin: toBoolean(row.isPrimaryAdmin),
    isPasswordless: toBoolean(row.isPasswordless),
    hasPin: toBoolean(row.hasPin),
    targetPaper,
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
  };
}

function mapExamSection(row: Record<string, unknown>): ExamSection {
  return {
    id: String(row.id),
    title: String(row.title),
    sortOrder: toNumber(row.sortOrder),
  };
}

function mapAdminTest(row: Record<string, unknown>): AdminTestSummary {
  const difficulty: Difficulty =
    row.difficulty === 'easy' || row.difficulty === 'hard' ? (row.difficulty as Difficulty) : 'medium';
  return {
    id: String(row.id),
    sourceId: String(row.sourceId),
    title: String(row.title),
    description: String(row.description ?? ''),
    subject: String(row.subject),
    category: String(row.category),
    difficulty,
    exam: typeof row.exam === 'string' ? row.exam : null,
    archivedAt: typeof row.archivedAt === 'string' ? row.archivedAt : null,
    latestVersion: toNumber(row.latestVersion, 1),
    latestVersionId: String(row.latestVersionId),
    totalQuestions: toNumber(row.totalQuestions),
    totalMarks: toNumber(row.totalMarks),
    durationSeconds: toNumber(row.durationSeconds),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
  };
}

function mapCatalogEntry(row: Record<string, unknown>): AdminCatalogEntry {
  const status = row.status === 'draft' || row.status === 'archived' ? row.status : 'published';
  return {
    entryId: String(row.entryId),
    testId: String(row.testId),
    sourceId: String(row.sourceId),
    title: String(row.title),
    testVersionId: String(row.testVersionId),
    version: toNumber(row.version, 1),
    examSectionId: String(row.examSectionId),
    examSectionTitle: String(row.examSectionTitle),
    status,
    publishedAt: typeof row.publishedAt === 'string' ? row.publishedAt : null,
    publishedByName: typeof row.publishedByName === 'string' ? row.publishedByName : null,
  };
}

export class SupabaseAdminRepository implements AdminRepository {
  constructor(private readonly rpc: RpcClient) {}

  async listProfiles(actorId: string, query: AdminProfileQuery = {}): Promise<AdminProfilePage> {
    const result = await this.rpc.rpc<Record<string, unknown>>('app_admin_list_profiles', {
      p_actor_id: actorId,
      p_search: query.search?.trim() || null,
      p_role: query.role && query.role !== 'all' ? query.role : null,
      p_limit: query.limit ?? 50,
      p_offset: query.offset ?? 0,
    });
    const rows = Array.isArray(result?.items) ? result.items : [];
    return {
      items: rows.map((row) => mapAdminProfile(row as Record<string, unknown>)),
      total: toNumber(result?.total),
      limit: toNumber(result?.limit, query.limit ?? 50),
      offset: toNumber(result?.offset, query.offset ?? 0),
    };
  }

  async setRole(actorId: string, profileId: string, role: UserRole): Promise<AdminProfileSummary> {
    const row = await this.rpc.rpc<Record<string, unknown>>('app_admin_set_role', {
      p_actor_id: actorId,
      p_profile_id: profileId,
      p_role: role,
    });
    return mapAdminProfile(row);
  }

  async deleteProfile(actorId: string, profileId: string): Promise<void> {
    await this.rpc.rpc('app_admin_delete_profile', {
      p_actor_id: actorId,
      p_profile_id: profileId,
    });
  }

  async createExamSection(
    actorId: string,
    input: { title: string; id?: string | null; sortOrder?: number | null },
  ): Promise<ExamSection> {
    const row = await this.rpc.rpc<Record<string, unknown>>('app_admin_create_exam_section', {
      p_actor_id: actorId,
      p_title: input.title,
      p_id: input.id?.trim() || null,
      p_sort_order: input.sortOrder ?? null,
    });
    return mapExamSection(row);
  }

  async deleteExamSection(
    actorId: string,
    examSectionId: string,
  ): Promise<DeleteExamSectionResult> {
    const row = await this.rpc.rpc<Record<string, unknown>>('app_admin_delete_exam_section', {
      p_actor_id: actorId,
      p_exam_section_id: examSectionId,
    });
    return {
      deleted: toBoolean(row.deleted),
      examSectionId: String(row.examSectionId ?? examSectionId),
      title: String(row.title ?? ''),
      removedCatalogEntries: toNumber(row.removedCatalogEntries),
      clearedTargets: toNumber(row.clearedTargets),
      clearedTests: toNumber(row.clearedTests),
    };
  }

  async listTests(
    actorId: string,
    query: { search?: string; limit?: number; offset?: number } = {},
  ): Promise<AdminTestPage> {
    const result = await this.rpc.rpc<Record<string, unknown>>('app_admin_list_tests', {
      p_actor_id: actorId,
      p_search: query.search?.trim() || null,
      p_limit: query.limit ?? 50,
      p_offset: query.offset ?? 0,
    });
    const rows = Array.isArray(result?.items) ? result.items : [];
    return {
      items: rows.map((row) => mapAdminTest(row as Record<string, unknown>)),
      total: toNumber(result?.total),
      limit: toNumber(result?.limit, query.limit ?? 50),
      offset: toNumber(result?.offset, query.offset ?? 0),
    };
  }

  async listCatalogEntries(actorId: string, examSectionId?: string): Promise<AdminCatalogEntry[]> {
    const rows = await this.rpc.rpc<unknown[]>('app_admin_list_catalog_entries', {
      p_actor_id: actorId,
      p_exam_section_id: examSectionId || null,
    });
    return (Array.isArray(rows) ? rows : []).map((row) =>
      mapCatalogEntry(row as Record<string, unknown>),
    );
  }

  async publishCatalogEntry(
    actorId: string,
    input: { testId: string; examSectionId: string; testVersionId?: string | null },
  ): Promise<void> {
    await this.rpc.rpc('app_admin_publish_catalog_entry', {
      p_actor_id: actorId,
      p_test_id: input.testId,
      p_exam_section_id: input.examSectionId,
      p_test_version_id: input.testVersionId ?? null,
    });
  }

  async publishCatalogEntries(
    actorId: string,
    input: { testIds: string[]; examSectionId: string },
  ): Promise<void> {
    await this.rpc.rpc('app_admin_publish_catalog_entries', {
      p_actor_id: actorId,
      p_test_ids: input.testIds,
      p_exam_section_id: input.examSectionId,
    });
  }

  async unpublishCatalogEntry(actorId: string, entryId: string): Promise<void> {
    await this.rpc.rpc('app_admin_unpublish_catalog_entry', {
      p_actor_id: actorId,
      p_entry_id: entryId,
    });
  }
}
