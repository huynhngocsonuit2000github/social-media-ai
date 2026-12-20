export interface AuthErrorBody {
  code?: string;
  message?: string;
  detail?: string;
  title?: string;
  errors?: Record<string, string[] | string>;
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function extractAuthErrorCode(err: unknown): string | null {
  const body = (err as { error?: AuthErrorBody | null } | null)?.error;
  if (!body || typeof body !== 'object') {
    return null;
  }
  return asNonEmptyString(body.code);
}

export function extractAuthErrorMessage(err: unknown, fallback: string): string {
  const status = (err as { status?: number } | null)?.status;
  if (status === 0) {
    return 'Unable to reach the server. Please check your connection and try again.';
  }

  const rawError = (err as { error?: unknown } | null)?.error;
  if (typeof rawError === 'string') {
    const trimmed = rawError.trim();
    if (trimmed.length > 0 && trimmed.length <= 240 && !trimmed.startsWith('<')) {
      return trimmed;
    }
    return fallback;
  }

  const body = rawError as AuthErrorBody | null | undefined;
  if (body && typeof body === 'object') {
    const direct =
      asNonEmptyString(body.message) ??
      asNonEmptyString(body.detail);
    if (direct) {
      return direct;
    }

    if (body.errors && typeof body.errors === 'object') {
      for (const value of Object.values(body.errors)) {
        if (Array.isArray(value)) {
          const first = value.map(asNonEmptyString).find((item): item is string => item !== null);
          if (first) {
            return first;
          }
        } else {
          const single = asNonEmptyString(value);
          if (single) {
            return single;
          }
        }
      }
    }

    const title = asNonEmptyString(body.title);
    if (title) {
      return title;
    }
  }

  return fallback;
}
