import type { StoredUser } from '@/domain/entities';
import { AppError } from '@/domain/errors';

/**
 * Authorization is enforced in services, not only in route guards. A caller holding only
 * a user id must never be able to invoke an administrative write through a service method.
 */
export function assertAdmin(user: StoredUser | null): asserts user is StoredUser {
  if (!user || user.role !== 'admin') {
    throw new AppError('Administrator access is required for this operation', 'forbidden');
  }
}
