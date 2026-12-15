import { expect, test } from '@jest/globals';

import { parseGoogleCallback } from './pkce';

test('accepts only a single code or error on the HomeNavi callback', () => {
  expect(parseGoogleCallback('homenavi://auth/callback?code=abc')).toEqual({ code: 'abc', error: '' });
  expect(parseGoogleCallback('homenavi://auth/callback?error=account_locked&reason=admin_lock')).toEqual({ code: '', error: 'account_locked' });
  for (const url of [
    'https://auth/callback?code=abc',
    'homenavi://other/callback?code=abc',
    'homenavi://auth/other?code=abc',
    'homenavi://auth/callback?code=a&code=b',
    'homenavi://auth/callback?code=a&error=cancelled',
    'homenavi://auth/callback?code=a#fragment',
    'homenavi://auth/callback',
  ]) expect(parseGoogleCallback(url)).toBeNull();
});
