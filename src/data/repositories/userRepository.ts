import type { SqlDriver, SqlValue } from '@/data/driver';
import { isTargetPaper } from '@/domain/auth';
import type { StoredUser, User, UserRole } from '@/domain/entities';
import type { UserRepository } from './interfaces';

interface UserRow {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  role: string;
  createdAt: string;
  initials: string | null;
  profileCode: string | null;
  pinHash: string | null;
  isPasswordless: number | boolean;
  targetPaper: string | null;
}

function toBoolean(value: number | boolean | null | undefined): boolean {
  return value === true || value === 1;
}

function defaultInitials(username: string): string {
  const cleaned = username.replace(/[^A-Za-z0-9]/g, '');
  return (cleaned.slice(0, 2) || 'EF').toUpperCase();
}

export function publicProfileCode(id: string): string {
  return `P-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

function mapUser(row: UserRow): StoredUser {
  const role: UserRole = row.role === 'admin' ? 'admin' : 'student';
  const passwordless = toBoolean(row.isPasswordless);
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    passwordHash: row.passwordHash,
    role,
    createdAt: row.createdAt,
    initials: row.initials?.trim() || defaultInitials(row.username),
    profileCode: row.profileCode?.trim() || publicProfileCode(row.id),
    passwordless,
    hasPin: Boolean(row.pinHash),
    pinHash: row.pinHash,
    targetPaper: isTargetPaper(row.targetPaper) ? row.targetPaper : null,
  };
}

function toPublicUser(user: StoredUser): User {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    initials: user.initials,
    profileCode: user.profileCode,
    passwordless: user.passwordless,
    hasPin: user.hasPin,
    targetPaper: user.targetPaper,
  };
}

const SELECT_USER = `
  SELECT id, username, email, password_hash AS passwordHash, role, created_at AS createdAt,
         initials, profile_code AS profileCode, pin_hash AS pinHash,
         is_passwordless AS isPasswordless, target_paper AS targetPaper
  FROM users
`;

export class SqliteUserRepository implements UserRepository {
  constructor(private readonly db: SqlDriver) {}

  async count(): Promise<number> {
    const rows = await this.db.select<{ count: number }>(
      'SELECT COUNT(*) AS count FROM users WHERE is_deleted = 0',
    );
    return rows[0]?.count ?? 0;
  }

  async create(input: {
    id: string;
    username: string;
    email: string;
    passwordHash: string;
    createdAt: string;
  }): Promise<UserRole> {
    await this.db.execute(
      `INSERT INTO users
         (id, username, email, password_hash, role, created_at, updated_at,
          initials, profile_code, pin_hash, is_passwordless)
       VALUES (
         ?, ?, ?, ?,
         'student',
         ?, ?, ?, ?, NULL, 0
       )`,
      [
        input.id,
        input.username,
        input.email,
        input.passwordHash,
        input.createdAt,
        input.createdAt,
        defaultInitials(input.username),
        publicProfileCode(input.id),
      ],
    );
    const rows = await this.db.select<{ role: string }>('SELECT role FROM users WHERE id = ?', [
      input.id,
    ]);
    return rows[0]?.role === 'admin' ? 'admin' : 'student';
  }

  async createPasswordless(input: {
    id: string;
    username: string;
    email: string;
    initials: string;
    createdAt: string;
    pinHash: string | null;
  }): Promise<User> {
    await this.db.execute(
      `INSERT INTO users
         (id, username, email, password_hash, role, created_at, updated_at,
          initials, profile_code, pin_hash, is_passwordless)
       VALUES (?, ?, ?, '!passwordless', 'student', ?, ?, ?, ?, ?, 1)`,
      [
        input.id,
        input.username,
        input.email,
        input.createdAt,
        input.createdAt,
        input.initials,
        publicProfileCode(input.id),
        input.pinHash,
      ],
    );
    const created = await this.findById(input.id);
    if (!created) throw new Error('Profile creation failed');
    return toPublicUser(created);
  }

  async findById(id: string): Promise<StoredUser | null> {
    const rows = await this.db.select<UserRow>(`${SELECT_USER} WHERE id = ? AND is_deleted = 0`, [id]);
    const row = rows[0];
    return row ? mapUser(row) : null;
  }

  async findByUsernameOrEmail(identifier: string): Promise<StoredUser | null> {
    const rows = await this.db.select<UserRow>(
      `${SELECT_USER} WHERE (username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE) AND is_deleted = 0 LIMIT 1`,
      [identifier, identifier],
    );
    const row = rows[0];
    return row ? mapUser(row) : null;
  }

  async listPublic(): Promise<User[]> {
    const rows = await this.db.select<UserRow>(`${SELECT_USER} WHERE is_deleted = 0 ORDER BY created_at ASC`);
    return rows.map((row) => toPublicUser(mapUser(row)));
  }

  async usernameExists(username: string): Promise<boolean> {
    const rows = await this.db.select<{ found: number }>(
      'SELECT 1 AS found FROM users WHERE username = ? COLLATE NOCASE AND is_deleted = 0 LIMIT 1',
      [username],
    );
    return rows.length > 0;
  }

  async emailExists(email: string): Promise<boolean> {
    const rows = await this.db.select<{ found: number }>(
      'SELECT 1 AS found FROM users WHERE email = ? COLLATE NOCASE AND is_deleted = 0 LIMIT 1',
      [email],
    );
    return rows.length > 0;
  }

  async updatePassword(userId: string, passwordHash: string, updatedAt: string): Promise<void> {
    const result = await this.db.execute(
      'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ? AND is_deleted = 0',
      [passwordHash, updatedAt, userId],
    );
    if (result.changes === 0) {
      throw new Error('The account no longer exists');
    }
  }

  async updatePin(userId: string, pinHash: string | null, updatedAt: string): Promise<void> {
    const result = await this.db.execute(
      'UPDATE users SET pin_hash = ?, updated_at = ? WHERE id = ? AND is_deleted = 0',
      [pinHash, updatedAt, userId],
    );
    if (result.changes === 0) {
      throw new Error('The account no longer exists');
    }
  }

  async updateTargetPaper(
    userId: string,
    targetPaper: string | null,
    updatedAt: string,
  ): Promise<void> {
    const result = await this.db.execute(
      'UPDATE users SET target_paper = ?, updated_at = ? WHERE id = ? AND is_deleted = 0',
      [targetPaper, updatedAt, userId],
    );
    if (result.changes === 0) {
      throw new Error('The account no longer exists');
    }
  }

  async softDelete(userId: string, updatedAt: string): Promise<void> {
    const result = await this.db.execute(
      `UPDATE users
          SET username = 'deleted-' || id,
              email = 'deleted-' || id || '@local.examforge',
              password_hash = '!deleted',
              pin_hash = NULL,
              is_passwordless = 0,
              is_deleted = 1,
              updated_at = ?
        WHERE id = ? AND is_deleted = 0`,
      [updatedAt, userId],
    );
    if (result.changes === 0) {
      throw new Error('The profile no longer exists');
    }
  }
}

export function userParams(user: StoredUser): SqlValue[] {
  return [
    user.id,
    user.username,
    user.email,
    user.passwordHash,
    user.role,
    user.createdAt,
    user.initials,
    user.profileCode,
    user.pinHash,
    user.passwordless ? 1 : 0,
  ];
}
