// Soft hourly limit for routes that cost money. Counted per server instance, so also set a limit at the provider.
export function hourlyLimit(max: number) {
  const used = new Map<string, number[]>();
  /** Counts one use. True when this account has none left this hour. */
  return (systemId: string) => {
    const recent = (used.get(systemId) ?? []).filter((t) => Date.now() - t < 3600_000);
    if (recent.length >= max) return true;
    used.set(systemId, [...recent, Date.now()]);
    return false;
  };
}
