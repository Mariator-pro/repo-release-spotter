// Every error the API answers with: its code, HTTP status and an English text for other programs. The page shows its
// own text for the code.
export const ERRORS = {
  notLoggedIn: [401, 'Log in or send a valid API key.'],
  notAllowed: [403, 'This API key does not allow that.'],
  loginNeeded: [403, 'Only possible after logging in, not with an API key.'],
  foreignSite: [403, 'Request from another site.'],
  wrongLogin: [401, 'Wrong username or password.'],
  locked: [429, 'Too many wrong attempts.'],
  wrongPassword: [403, 'The current password is wrong.'],
  passwordLength: [400, 'The password needs 15 to 1000 characters.'],
  invalidRequest: [400, 'Invalid request.'],
  tooLarge: [413, 'Request too large.'],
  notFound: [404, 'Not found.'],
  groupName: [400, 'Invalid group name.'],
  groupExists: [409, 'This group already exists.'],
  noKind: [400, 'Choose at least one kind.'],
  keyName: [400, 'The API key needs a name of up to 50 characters.'],
  ntfyAddress: [400, 'Not an address of ntfy.'],
  ntfyTopic: [400, 'The address has no topic at its end.'],
  ntfyFailed: [502, 'ntfy did not take the message.'],
  internal: [500, 'Internal error.'],
} as const satisfies Record<string, readonly [number, string]>;

export type ErrorCode = keyof typeof ERRORS;

export class AppError extends Error {
  code: ErrorCode;
  detail?: Record<string, unknown>; // sent along, e.g. until when the login is locked
  constructor(code: ErrorCode, detail?: Record<string, unknown>) {
    super(ERRORS[code][1]);
    this.code = code;
    if (detail) this.detail = detail;
  }
}
