import { toast as sonnerToast, type ExternalToast } from 'sonner';

/** How long every non-persistent notification stays on screen. */
export const TOAST_DURATION_MS = 1_200;

/**
 * All regular notifications share one id so a newer message replaces the current one
 * instead of stacking up. Callers that need a separate persistent notification (for
 * example the service-worker reload prompt) can pass their own `id` and `duration`.
 */
const SINGLE_TOAST_ID = 'examforge-notification';

function withDefaults(options?: ExternalToast): ExternalToast {
  return {
    id: SINGLE_TOAST_ID,
    duration: TOAST_DURATION_MS,
    ...options,
  };
}

type ToastMessage = Parameters<typeof sonnerToast.success>[0];

export const toast = {
  success: (message: ToastMessage, options?: ExternalToast) =>
    sonnerToast.success(message, withDefaults(options)),
  error: (message: ToastMessage, options?: ExternalToast) =>
    sonnerToast.error(message, withDefaults(options)),
  info: (message: ToastMessage, options?: ExternalToast) =>
    sonnerToast.info(message, withDefaults(options)),
  warning: (message: ToastMessage, options?: ExternalToast) =>
    sonnerToast.warning(message, withDefaults(options)),
  message: (message: ToastMessage, options?: ExternalToast) =>
    sonnerToast.message(message, withDefaults(options)),
  loading: (message: ToastMessage, options?: ExternalToast) =>
    sonnerToast.loading(message, withDefaults(options)),
  dismiss: sonnerToast.dismiss,
};
