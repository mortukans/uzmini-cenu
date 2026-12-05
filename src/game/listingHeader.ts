/**
 * Listing header line shared by the round screen, the session review and the
 * daily result: `Dzīvokļi · Purvciems`, or `Volkswagen Golf · Rīga` for cars.
 * Pure (no React Native) so the review-item builders can be unit-tested;
 * re-exported from src/ui/components/AttributeChips.
 */
import type { StrippedListing } from '../api/types';

export function headerFor(listing: Pick<StrippedListing, 'category' | 'attributes' | 'location'>, t: (k: string) => string): { title: string; subtitle: string | null } {
  const a = listing.attributes ?? {};
  if (listing.category === 'cars' && (a.make || a.model)) {
    return { title: [a.make, a.model].filter(Boolean).join(' '), subtitle: listing.location };
  }
  return { title: t(`category.${listing.category}`), subtitle: listing.location };
}
