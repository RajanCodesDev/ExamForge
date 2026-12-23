import { describe, expect, it, vi } from 'vitest';

const sonner = vi.hoisted(() => ({
  success: vi.fn(() => 'toast-id'),
  error: vi.fn(() => 'toast-id'),
  info: vi.fn(() => 'toast-id'),
  warning: vi.fn(() => 'toast-id'),
  message: vi.fn(() => 'toast-id'),
  loading: vi.fn(() => 'toast-id'),
  dismiss: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: sonner }));

import { TOAST_DURATION_MS, toast } from '@/lib/toast';

describe('toast wrapper', () => {
  it('uses one shared id and a 1.2 second duration so the latest replaces the current toast', () => {
    expect(TOAST_DURATION_MS).toBe(1_200);
    toast.success('Saved');
    toast.error('Failed');
    expect(sonner.success).toHaveBeenCalledWith('Saved', {
      id: 'examforge-notification',
      duration: 1_200,
    });
    expect(sonner.error).toHaveBeenCalledWith('Failed', {
      id: 'examforge-notification',
      duration: 1_200,
    });
  });

  it('lets a persistent notification keep its own id and duration', () => {
    toast.info('New version ready', { id: 'examforge-update', duration: Number.POSITIVE_INFINITY });
    expect(sonner.info).toHaveBeenCalledWith('New version ready', {
      id: 'examforge-update',
      duration: Number.POSITIVE_INFINITY,
    });
  });
});
