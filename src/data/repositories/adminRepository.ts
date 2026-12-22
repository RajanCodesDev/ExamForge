import type { RpcClient } from '@/data/rpcClient';
import type { AdminProfilePage, AdminProfileQuery, AdminProfileSummary, UserRole } from '@/domain/entities';
import type { TargetPaper } from '@/domain/auth';
import type { AdminRepository } from './interfaces';
import { toBoolean, toNumber } from './rows';

function mapAdminProfile(row: Record<string, unknown>): AdminProfileSummary {
  const role: UserRole = row.role === 'admin' ? 'admin' : 'student';
  const targetPaper =
    row.targetPaper === 'ASRB Prelims' || row.targetPaper === 'ASRB Mains'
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
}
