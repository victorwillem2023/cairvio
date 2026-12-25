/** Why Claude stopped, in words for the person. */
export const WHY: Record<string, string> = {
  authentication_failed: 'Claude doesn’t know you anymore. Sign in first, then try again.',
  oauth_org_not_allowed: 'Claude doesn’t know you anymore. Sign in first, then try again.',
  rate_limit: 'Your Claude plan is used up for now. Try again when it opens.',
  billing_error: 'Your Claude account has a billing problem.',
};
