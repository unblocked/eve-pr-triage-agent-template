const LOG_PREFIX = "[unblocked:pr-triage]";

export function logLifecycle(event: string, details: Record<string, unknown> = {}): void {
  console.info(`${LOG_PREFIX} ${event}`, details);
}

export function logLifecycleError(
  event: string,
  error: unknown,
  details: Record<string, unknown> = {},
): void {
  console.error(`${LOG_PREFIX} ${event}`, {
    ...details,
    error:
      error instanceof Error
        ? { name: error.name, message: error.message, stack: error.stack }
        : error,
  });
}
