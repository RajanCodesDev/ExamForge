import type { UserRepository } from '@/data/repositories/interfaces';
import {
  changePasswordSchema,
  createProfileSchema,
  loginSchema,
  registerSchema,
  targetPaperSchema,
  type ChangePasswordInput,
  type CreateProfileInput,
  type LoginInput,
  type RegisterInput,
  type TargetPaper,
} from '@/domain/auth';
import type { StoredUser, User } from '@/domain/entities';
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

function toUser(stored: StoredUser): User {
  return {
    id: stored.id,
    username: stored.username,
    email: stored.email,
    role: stored.role,
    createdAt: stored.createdAt,
    initials: stored.initials,
    profileCode: stored.profileCode,
    passwordless: stored.passwordless,
    hasPin: stored.hasPin,
    targetPaper: stored.targetPaper,
  };
}

function deriveInitials(username: string): string {
  const cleaned = username.replace(/[^A-Za-z0-9]/g, '');
  return (cleaned.slice(0, 2) || 'EF').toUpperCase();
}

export class AuthService {
  constructor(private readonly users: UserRepository) {}

  async hasUsers(): Promise<boolean> {
    return (await this.users.count()) > 0;
  }

  async userCount(): Promise<number> {
    return this.users.count();
  }

  async listProfiles(): Promise<User[]> {
    return this.users.listPublic();
  }

  async createProfile(input: CreateProfileInput): Promise<User> {
    const parsed = createProfileSchema.safeParse(input);
    if (!parsed.success) {
      throw new AppError(firstValidationMessage(parsed.error), 'validation');
    }
    const { username, pin } = parsed.data;
    if (await this.users.usernameExists(username)) {
      throw new DuplicateAccountError('That profile name is already in use');
    }

    const id = uuid();
    const createdAt = nowIso();
    const pinHash = pin ? await hashPassword(pin) : null;
    try {
      return await this.users.createPasswordless({
        id,
        username,
        email: `profile-${id}@local.examforge`,
        initials: deriveInitials(username),
        createdAt,
        pinHash,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('users.username')) {
        throw new DuplicateAccountError('That profile name is already in use');
      }
      throw error;
    }
  }

  /**
   * Switches to a profile. A PIN is required only when the profile has one; the
   * PIN hash is verified with the same PBKDF2 parameters as a password and is never
   * returned to the renderer.
   */
  async unlock(userId: string, pin?: string): Promise<User> {
    const stored = await this.users.findById(userId);
    if (!stored) throw new InvalidCredentialsError('That profile could not be found');
    if (!stored.passwordless) {
      throw new AppError('This profile uses a password. Sign in with its password.', 'password_required');
    }
    if (stored.pinHash) {
      if (!pin) throw new AppError('Enter this profile’s PIN to continue', 'pin_required');
      const valid = await verifyPassword(pin, stored.pinHash);
      if (!valid) throw new AppError('That PIN is incorrect', 'invalid_pin');
    }
    return toUser(stored);
  }

  /**
   * Unlocks a quick profile by username/email. Used when the last-profile shortcut is not
   * available on this device, without exposing the full profile list.
   */
  async unlockByUsername(identifier: string, pin?: string): Promise<User> {
    const stored = await this.users.findByUsernameOrEmail(identifier.trim());
    if (!stored) throw new InvalidCredentialsError('Invalid profile name or PIN');
    if (!stored.passwordless) {
      throw new AppError(
        'This profile uses a password. Sign in with its password.',
        'password_required',
      );
    }
    if (stored.pinHash) {
      if (!pin) throw new AppError("Enter this profile's PIN to continue", 'pin_required');
      const valid = await verifyPassword(pin, stored.pinHash);
      if (!valid) throw new AppError('That PIN is incorrect', 'invalid_pin');
    }
    return toUser(stored);
  }

  async setPin(userId: string, pin: string | null): Promise<void> {
    const stored = await this.users.findById(userId);
    if (!stored) throw new InvalidCredentialsError('Your account could not be found');
    if (!stored.passwordless) {
      throw new AppError('PINs are available for profiles only', 'pin_not_supported');
    }
    if (pin !== null && !/^\d{4,8}$/.test(pin)) {
      throw new AppError('PIN must be 4 to 8 digits', 'validation');
    }
    await this.users.updatePin(userId, pin ? await hashPassword(pin) : null, nowIso());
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
    return toUser(created);
  }

  async login(input: LoginInput): Promise<User> {
    const parsed = loginSchema.safeParse(input);
    if (!parsed.success) throw new InvalidCredentialsError();

    const stored = await this.users.findByUsernameOrEmail(parsed.data.identifier);
    if (!stored || stored.passwordless) throw new InvalidCredentialsError();

    const valid = await verifyPassword(parsed.data.password, stored.passwordHash);
    if (!valid) throw new InvalidCredentialsError();

    return toUser(stored);
  }

  async getUser(id: string): Promise<User | null> {
    const stored = await this.users.findById(id);
    return stored ? toUser(stored) : null;
  }

  /** Saves the onboarding/Settings paper preference for an active profile. */
  async setTargetPaper(userId: string, paper: TargetPaper): Promise<User> {
    const parsed = targetPaperSchema.safeParse(paper);
    if (!parsed.success) {
      throw new AppError('Choose ASRB Prelims or ASRB Mains', 'validation');
    }
    const stored = await this.users.findById(userId);
    if (!stored) throw new InvalidCredentialsError('Your account could not be found');
    await this.users.updateTargetPaper(userId, parsed.data, nowIso());
    return { ...toUser(stored), targetPaper: parsed.data };
  }

  async changePassword(userId: string, input: ChangePasswordInput): Promise<void> {
    const parsed = changePasswordSchema.safeParse(input);
    if (!parsed.success) {
      throw new AppError(firstValidationMessage(parsed.error), 'validation');
    }

    const stored = await this.users.findById(userId);
    if (!stored) throw new InvalidCredentialsError('Your account could not be found');
    if (stored.passwordless) {
      throw new AppError('Profiles use quick sign-in and an optional PIN', 'password_not_supported');
    }

    const valid = await verifyPassword(parsed.data.currentPassword, stored.passwordHash);
    if (!valid) throw new InvalidCredentialsError('Your current password is incorrect');

    const passwordHash = await hashPassword(parsed.data.newPassword);
    await this.users.updatePassword(userId, passwordHash, nowIso());
  }

  async listUsers(): Promise<User[]> {
    return this.users.listPublic();
  }

  /**
   * Deletes a profile from this device. Personal rows stay in the immutable history tables
   * for referential integrity, but the profile is hidden from every lookup, its credentials
   * are cleared, and its username is freed for reuse.
   */
  async deleteProfile(userId: string): Promise<User> {
    const stored = await this.users.findById(userId);
    if (!stored) throw new InvalidCredentialsError('That profile could not be found');
    const user = toUser(stored);
    await this.users.softDelete(userId, nowIso());
    return user;
  }
}

export type { ChangePasswordInput, LoginInput, RegisterInput };
