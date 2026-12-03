import type { SqlDriver, SqlValue } from '@/data/driver';
import type { StoredUser, User, UserRole } from '@/domain/entities';
import type { UserRepository } from './interfaces';

interface UserRow {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  role: string;
  createdAt: string;
}

function mapUser(row: UserRow): StoredUser {
  const role: UserRole = row.role === 'admin' ? 'admin' : 'student';
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    passwordHash: row.passwordHash,
    role,
    createdAt: row.createdAt,
  };
}

function toPublicUser(user: StoredUser): User {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

const SELECT_USER = `
  SELECT id, username, email, password_hash AS passwordHash, role, created_at AS createdAt
  FROM users
`;

export class SqliteUserRepository implements UserRepository {
  constructor(private readonly db: SqlDriver) {}

  async count(): Promise<number> {
    const rows = await this.db.select<{ count: number }>('SELECT COUNT(*) AS count FROM users');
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
      `INSERT INTO users (id, username, email, password_hash, role, created_at, updated_at)
       VALUES (
         ?, ?, ?, ?,
         (SELECT CASE WHEN COUNT(*) = 0 THEN 'admin' ELSE 'student' END FROM users),
         ?, ?
       )`,
      [input.id, input.username, input.email, input.passwordHash, input.createdAt, input.createdAt],
    );
    const rows = await this.db.select<{ role: string }>('SELECT role FROM users WHERE id = ?', [
      input.id,
    ]);
    return rows[0]?.role === 'admin' ? 'admin' : 'student';
  }

  async findById(id: string): Promise<StoredUser | null> {
    const rows = await this.db.select<UserRow>(`${SELECT_USER} WHERE id = ?`, [id]);
    const row = rows[0];
    return row ? mapUser(row) : null;
  }

  async findByUsernameOrEmail(identifier: string): Promise<StoredUser | null> {
    const rows = await this.db.select<UserRow>(
      `${SELECT_USER} WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE LIMIT 1`,
      [identifier, identifier],
    );
    const row = rows[0];
    return row ? mapUser(row) : null;
  }

  async listPublic(): Promise<User[]> {
    const rows = await this.db.select<UserRow>(`${SELECT_USER} ORDER BY created_at ASC`);
    return rows.map((row) => toPublicUser(mapUser(row)));
  }

  async usernameExists(username: string): Promise<boolean> {
    const rows = await this.db.select<{ found: number }>(
      'SELECT 1 AS found FROM users WHERE username = ? COLLATE NOCASE LIMIT 1',
      [username],
    );
    return rows.length > 0;
  }

  async emailExists(email: string): Promise<boolean> {
    const rows = await this.db.select<{ found: number }>(
      'SELECT 1 AS found FROM users WHERE email = ? COLLATE NOCASE LIMIT 1',
      [email],
    );
    return rows.length > 0;
  }

  async updatePassword(userId: string, passwordHash: string, updatedAt: string): Promise<void> {
    const result = await this.db.execute(
      'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
      [passwordHash, updatedAt, userId],
    );
    if (result.changes === 0) {
      throw new Error('The account no longer exists');
    }
  }
}

export function userParams(user: StoredUser): SqlValue[] {
  return [user.id, user.username, user.email, user.passwordHash, user.role, user.createdAt];
}
