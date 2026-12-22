import type { AdminRepository } from '@/data/repositories/interfaces';
import type { AdminProfilePage, AdminProfileQuery, AdminProfileSummary, UserRole } from '@/domain/entities';

export class AdminService {
  constructor(private readonly admin: AdminRepository) {}

  async listProfiles(actorId: string, query?: AdminProfileQuery): Promise<AdminProfilePage> {
    return this.admin.listProfiles(actorId, query);
  }

  async setRole(actorId: string, profileId: string, role: UserRole): Promise<AdminProfileSummary> {
    return this.admin.setRole(actorId, profileId, role);
  }

  async promoteToAdmin(actorId: string, profileId: string): Promise<AdminProfileSummary> {
    return this.setRole(actorId, profileId, 'admin');
  }

  async demoteToStudent(actorId: string, profileId: string): Promise<AdminProfileSummary> {
    return this.setRole(actorId, profileId, 'student');
  }
}
