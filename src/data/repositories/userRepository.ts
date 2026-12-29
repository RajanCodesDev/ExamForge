import type { RpcClient } from '@/data/rpcClient';
import type { StoredUser, User, UserRole } from '@/domain/entities';
import type { TargetPaper } from '@/domain/auth';
import type { UserRepository } from './interfaces';

function mapUser(row: Record<string, unknown>): User {
  return {
    id: String(row.id),
    username: String(row.username),
    email: String(row.email),
    role: (row.role === 'admin' ? 'admin' : 'student') as UserRole,
    createdAt: String(row.createdAt),
    profileCode: String(row.profileCode),
    initials: String(row.initials),
    passwordless: Boolean(row.passwordless),
    hasPin: Boolean(row.hasPin),
    targetPaper:
      typeof row.targetPaper === 'string' && row.targetPaper.trim().length > 0
        ? (row.targetPaper as TargetPaper)
        : null,
  };
}

function mapStoredUser(row: Record<string, unknown>): StoredUser {
  return {
    ...mapUser(row),
    passwordHash: String(row.passwordHash ?? ''),
    pinHash: (row.pinHash as string | null) ?? null,
  };
}

export class SupabaseUserRepository implements UserRepository {
  constructor(private readonly rpc: RpcClient) {}

  async count(): Promise<number> {
    const res = await this.rpc.rpc<number>('app_user_count', {});
    return Number(res ?? 0);
  }

  async create(input: {
    id: string;
    username: string;
    email: string;
    passwordHash: string;
    createdAt: string;
  }): Promise<UserRole> {
    const res = await this.rpc.rpc<string>('app_user_create_password', {
      p_id: input.id,
      p_username: input.username,
      p_email: input.email,
      p_password_hash: input.passwordHash,
      p_created_at: input.createdAt,
    });
    return (res === 'admin' ? 'admin' : 'student');
  }

  async createPasswordless(input: {
    id: string;
    username: string;
    email: string;
    initials: string;
    createdAt: string;
    pinHash: string | null;
  }): Promise<User> {
    const row = await this.rpc.rpc<Record<string, unknown>>('app_user_create_passwordless', {
      p_id: input.id,
      p_username: input.username,
      p_email: input.email,
      p_initials: input.initials,
      p_created_at: input.createdAt,
      p_pin_hash: input.pinHash,
    });
    return mapUser(row);
  }

  async findById(id: string): Promise<StoredUser | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_user_find_by_id', { p_id: id });
    if (!row) return null;
    return mapStoredUser(row);
  }

  async findByUsernameOrEmail(identifier: string): Promise<StoredUser | null> {
    const row = await this.rpc.rpc<Record<string, unknown> | null>('app_user_find_by_username_or_email', {
      p_identifier: identifier,
    });
    if (!row) return null;
    return mapStoredUser(row);
  }

  async listPublic(): Promise<User[]> {
    const rows = await this.rpc.rpc<unknown[]>('app_user_list_public', {});
    return (Array.isArray(rows) ? rows : []).map((row) => mapUser(row as Record<string, unknown>));
  }

  async usernameExists(username: string): Promise<boolean> {
    return Boolean(await this.rpc.rpc<boolean>('app_user_username_exists', { p_username: username }));
  }

  async emailExists(email: string): Promise<boolean> {
    return Boolean(await this.rpc.rpc<boolean>('app_user_email_exists', { p_email: email }));
  }

  async updatePassword(userId: string, passwordHash: string, updatedAt: string): Promise<void> {
    await this.rpc.rpc('app_user_update_password', {
      p_user_id: userId,
      p_password_hash: passwordHash,
      p_updated_at: updatedAt,
    });
  }

  async updatePin(userId: string, pinHash: string | null, updatedAt: string): Promise<void> {
    await this.rpc.rpc('app_user_update_pin', {
      p_user_id: userId,
      p_pin_hash: pinHash,
      p_updated_at: updatedAt,
    });
  }

  async updateTargetPaper(userId: string, targetPaper: TargetPaper | null, updatedAt: string): Promise<void> {
    await this.rpc.rpc('app_user_update_target_paper', {
      p_user_id: userId,
      p_target_paper: targetPaper,
      p_updated_at: updatedAt,
    });
  }

  async softDelete(userId: string, updatedAt: string): Promise<void> {
    await this.rpc.rpc('app_user_soft_delete', {
      p_user_id: userId,
      p_updated_at: updatedAt,
    });
  }
}

export { SupabaseUserRepository as SqliteUserRepository };
export { SupabaseUserRepository as PostgresUserRepository };