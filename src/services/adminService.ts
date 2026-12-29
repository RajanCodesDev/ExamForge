import type { AdminRepository } from '@/data/repositories/interfaces';
import type {
  AdminCatalogEntry,
  AdminProfilePage,
  AdminProfileQuery,
  AdminProfileSummary,
  AdminTestPage,
  DeleteExamSectionResult,
  ExamSection,
  UserRole,
} from '@/domain/entities';

export class AdminService {
  constructor(private readonly admin: AdminRepository) {}

  async listProfiles(actorId: string, query?: AdminProfileQuery): Promise<AdminProfilePage> {
    return this.admin.listProfiles(actorId, query);
  }

  async setRole(actorId: string, profileId: string, role: UserRole): Promise<AdminProfileSummary> {
    return this.admin.setRole(actorId, profileId, role);
  }

  async deleteProfile(actorId: string, profileId: string): Promise<void> {
    return this.admin.deleteProfile(actorId, profileId);
  }

  async promoteToAdmin(actorId: string, profileId: string): Promise<AdminProfileSummary> {
    return this.setRole(actorId, profileId, 'admin');
  }

  async demoteToStudent(actorId: string, profileId: string): Promise<AdminProfileSummary> {
    return this.setRole(actorId, profileId, 'student');
  }

  async createExamSection(
    actorId: string,
    input: { title: string; id?: string | null; sortOrder?: number | null },
  ): Promise<ExamSection> {
    return this.admin.createExamSection(actorId, input);
  }

  async deleteExamSection(actorId: string, examSectionId: string): Promise<DeleteExamSectionResult> {
    return this.admin.deleteExamSection(actorId, examSectionId);
  }

  async listTests(
    actorId: string,
    query?: { search?: string; limit?: number; offset?: number },
  ): Promise<AdminTestPage> {
    return this.admin.listTests(actorId, query);
  }

  async listCatalogEntries(actorId: string, examSectionId?: string): Promise<AdminCatalogEntry[]> {
    return this.admin.listCatalogEntries(actorId, examSectionId);
  }

  async publishCatalogEntry(
    actorId: string,
    input: { testId: string; examSectionId: string; testVersionId?: string | null },
  ): Promise<void> {
    return this.admin.publishCatalogEntry(actorId, input);
  }

  async publishCatalogEntries(
    actorId: string,
    input: { testIds: string[]; examSectionId: string },
  ): Promise<void> {
    return this.admin.publishCatalogEntries(actorId, input);
  }

  async unpublishCatalogEntry(actorId: string, entryId: string): Promise<void> {
    return this.admin.unpublishCatalogEntry(actorId, entryId);
  }
}
