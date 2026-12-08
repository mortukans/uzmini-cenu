/**
 * Score-disc sizing (v0.4.8 C-1a), pure so it is testable: "1000" must never
 * wrap to "100 / 0". Unbounded 900, 30pt for ≤ 3 digits, 24pt for 4 digits,
 * sized by the round's FINAL score so the number doesn't jump while counting.
 */
export const discFontSize = (finalScore: number) => (String(Math.max(0, Math.round(finalScore))).length >= 4 ? 24 : 30);
