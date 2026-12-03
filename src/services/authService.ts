import type { UserRepository } from '@/data/repositories/interfaces';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  type ChangePasswordInput,
  type LoginInput,
  type RegisterInput,
} from '@/domain/auth';
import type { User } from '@/domain/entities';
import {
  AppError,
  DuplicateAccountError,
  InvalidCredentialsError,
} from '@/domain/errors';
import { nowIso, uuid } from '@/lib/id';
import { hashPassword, verifyPassword } from '@/lib/password';

function firstValidationMessage(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? 'Invalid account details';
}

export class AuthService {
  constructor(private readonly users: UserRepository) {}

  async hasUsers(): Promise<boolean> {
    return (await this.users.count()) > 0;
  }

  async userCount(): Promise<number> {
    return this.users.count();
  }

  async register(input: RegisterInput): Promise<User> {
    const parsed = registerSchema.safeParse(input);
    if (!parsed.success) {
      throw new AppError(firstValidationMessage(parsed.error), 'validation');
    }
    const { username, email, password } = parsed.data;

    if (await this.users.usernameExists(username)) {
      throw new DuplicateAccountError('That username is already taken');
    }
    if (await this.users.emailExists(email)) {
      // Do not confirm whether a specific email is registered; registration errors are
      // visible before the account has proven ownership of the address.
      throw new DuplicateAccountError('An account with those details already exists');
    }

    const passwordHash = await hashPassword(password);
    const id = uuid();
    const createdAt = nowIso();
    try {
      await this.users.create({ id, username, email, passwordHash, createdAt });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('users.username')) {
        throw new DuplicateAccountError('That username is already taken');
      }
      if (message.includes('users.email')) {
        throw new DuplicateAccountError('An account with those details already exists');
      }
      throw error;
    }

    const created = await this.users.findById(id);
    if (!created) throw new AppError('Account creation failed', 'account_creation_failed');
    return {
      id: created.id,
      username: created.username,
      email: created.email,
      role: created.role,
      createdAt: created.createdAt,
    };
  }

  async login(input: LoginInput): Promise<User> {
    const parsed = loginSchema.safeParse(input);
    if (!parsed.success) throw new InvalidCredentialsError();

    const stored = await this.users.findByUsernameOrEmail(parsed.data.identifier);
    if (!stored) throw new InvalidCredentialsError();

    const valid = await verifyPassword(parsed.data.password, stored.passwordHash);
    if (!valid) throw new InvalidCredentialsError();

    return {
      id: stored.id,
      username: stored.username,
      email: stored.email,
      role: stored.role,
      createdAt: stored.createdAt,
    };
  }

  async getUser(id: string): Promise<User | null> {
    const stored = await this.users.findById(id);
    if (!stored) return null;
    return {
      id: stored.id,
      username: stored.username,
      email: stored.email,
      role: stored.role,
      createdAt: stored.createdAt,
    };
  }

  async changePassword(userId: string, input: ChangePasswordInput): Promise<void> {
    const parsed = changePasswordSchema.safeParse(input);
    if (!parsed.success) {
      throw new AppError(firstValidationMessage(parsed.error), 'validation');
    }

    const stored = await this.users.findById(userId);
    if (!stored) throw new InvalidCredentialsError('Your account could not be found');

    const valid = await verifyPassword(parsed.data.currentPassword, stored.passwordHash);
    if (!valid) throw new InvalidCredentialsError('Your current password is incorrect');

    const passwordHash = await hashPassword(parsed.data.newPassword);
    await this.users.updatePassword(userId, passwordHash, nowIso());
  }

  async listUsers(): Promise<User[]> {
    return this.users.listPublic();
  }
}

export type { ChangePasswordInput, LoginInput, RegisterInput };
