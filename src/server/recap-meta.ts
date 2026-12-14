// The meta key holding a dismissed season recap. A leaf module, so the seasons store can drop the key
// with its season without depending on the API layer.

/** Meta key for a season's dismissed recap; the value is when it was dismissed. */
export const dismissKey = (seasonId: number): string => `recap_dismissed:${String(seasonId)}`;
