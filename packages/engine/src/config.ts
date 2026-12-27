const MB = 1024 * 1024;

export const defaultLimits = {
  maxFileBytes: 15 * MB,
  maxUserBytes: 50 * MB,
  /** Below the 4.5 MB request body limit of serverless hosts. */
  partBytes: 2 * MB,
  maxPages: 200,
  /** New accounts need this code. Null closes sign-ups. */
  inviteCode: null as string | null,
};

export type Limits = typeof defaultLimits;
