import { z } from 'zod';
import { dailyQuizPaperSchema } from '@/domain/dailyQuiz/schema';

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(30, 'Username must be at most 30 characters')
  .regex(/^[A-Za-z0-9._-]+$/, 'Username may contain letters, digits, dot, underscore, and hyphen');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(254, 'Email is too long');

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters');

/**
 * Fallback target papers used only when the Exam Library section list is unavailable.
 * Real choices come from public.exam_sections so every admin-created exam library type
 * (for example "NET English" or "NET") can be selected during onboarding and in Settings.
 */
export const targetPapers = ['ASRB Prelims', 'ASRB Mains'] as const;
export type TargetPaper = string;

/** Any valid Daily Quiz paper name (2–80 characters, normalized whitespace). */
export const targetPaperSchema = dailyQuizPaperSchema;

export function isTargetPaper(value: unknown): value is TargetPaper {
  return typeof value === 'string' && targetPaperSchema.safeParse(value).success;
}

export const registerSchema = z
  .object({
    username: usernameSchema,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .superRefine((value, ctx) => {
    if (value.password !== value.confirmPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'Passwords do not match',
      });
    }
    if (value.password.trim().length === 0) {
      ctx.addIssue({ code: 'custom', path: ['password'], message: 'Password cannot be blank' });
    }
  });

export type RegisterInput = z.infer<typeof registerSchema>;

export const pinSchema = z
  .string()
  .trim()
  .regex(/^\d{4,8}$/, 'PIN must be 4 to 8 digits');

export const createProfileSchema = z.object({
  username: usernameSchema,
  pin: z.union([pinSchema, z.literal('')]).optional(),
});

export type CreateProfileInput = z.infer<typeof createProfileSchema>;

export const unlockProfileSchema = z.object({
  userId: z.string().min(1),
  pin: z.string().max(8).optional(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your username or email').max(254),
  password: z.string().min(1, 'Enter your password').max(128),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(128),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .superRefine((value, ctx) => {
    if (value.newPassword !== value.confirmPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'New passwords do not match',
      });
    }
    if (value.currentPassword === value.newPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPassword'],
        message: 'Choose a password different from your current password',
      });
    }
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export function passwordStrength(password: string): { score: number; label: string } {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  if (score <= 2) return { score, label: 'Weak' };
  if (score === 3) return { score, label: 'Fair' };
  if (score === 4) return { score, label: 'Good' };
  return { score, label: 'Strong' };
}
