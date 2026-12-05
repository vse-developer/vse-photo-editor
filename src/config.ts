/**
 * Application configuration for optional Google Sign-In & Google Drive backup.
 *
 * Uses Google Identity Services (GIS) client-side Token Client.
 * No client secret is required or used in browser OAuth.
 */
export const GOOGLE_CLIENT_ID =
  '143704667470-bhsougs2kf3oe20559rhiff8af0rjhdd.apps.googleusercontent.com';

export const GOOGLE_OAUTH_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive.appdata',
] as const;
