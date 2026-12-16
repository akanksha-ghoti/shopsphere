const cancellableStatuses = new Set(["placed", "confirmed"]);

export function isCancellableOrder(status: string): boolean {
  return cancellableStatuses.has(status.toLowerCase());
}
