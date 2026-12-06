/**
 * Guard against the "+{n} photos" class of bug (designer review N-1): a string
 * that uses i18next interpolation must spell the placeholder with DOUBLE braces
 * (`{{n}}`). A single-brace `{n}` is copied through verbatim and the user sees
 * the literal braces. Handoff copy files use single braces, so every merge is a
 * chance to reintroduce one.
 *
 * This scans every leaf string in every namespace of every locale and fails if
 * one still carries a lone `{` or `}` once the valid `{{...}}` tokens are
 * removed. Runs in `npm test`, so a bad placeholder can never ship again.
 */
import { describe, expect, it } from 'vitest';

import lvCommon from './lv/common.json';
import ruCommon from './ru/common.json';
import enCommon from './en/common.json';
import lvSocial from './lv/social.json';
import ruSocial from './ru/social.json';
import enSocial from './en/social.json';
import lvReview from './lv/review.json';
import ruReview from './ru/review.json';
import enReview from './en/review.json';

const BUNDLES: Record<string, unknown> = {
  'lv/common': lvCommon, 'ru/common': ruCommon, 'en/common': enCommon,
  'lv/social': lvSocial, 'ru/social': ruSocial, 'en/social': enSocial,
  'lv/review': lvReview, 'ru/review': ruReview, 'en/review': enReview,
};

/** Flatten to [dottedKey, value] pairs for every leaf string. */
function leaves(obj: unknown, prefix = ''): [string, string][] {
  if (typeof obj === 'string') return [[prefix, obj]];
  if (obj && typeof obj === 'object') {
    return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
      leaves(v, prefix ? `${prefix}.${k}` : k));
  }
  return [];
}

// Strip valid i18next tokens: {{var}}, {{var, format}}, and nesting $t(...).
const stripValid = (s: string) => s.replace(/\{\{[^{}]*\}\}/g, '').replace(/\$t\([^()]*\)/g, '');

describe('i18n placeholders are double-braced', () => {
  for (const [name, bundle] of Object.entries(BUNDLES)) {
    it(name, () => {
      const offenders = leaves(bundle)
        .filter(([, v]) => /[{}]/.test(stripValid(v)))
        .map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
      expect(offenders, `single-brace placeholder(s) in ${name}:\n${offenders.join('\n')}`).toEqual([]);
    });
  }
});
