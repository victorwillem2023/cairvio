import { SIGN_IN } from '../shared/account';

/** Why Claude stopped, in words for the person. */
export const WHY: Record<string, string> = {
  authentication_failed: SIGN_IN,
  oauth_org_not_allowed: SIGN_IN,
  rate_limit: 'Your Claude plan is used up for now. Try again when it opens.',
  billing_error: 'Your Claude account has a billing problem.',
};
