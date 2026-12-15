// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import AuthModal from './AuthModal';
import { requiresTwoFactor } from './authModalState';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('requiresTwoFactor', () => {
  it('prioritizes a two-factor challenge even when credentials were accepted', () => {
    expect(requiresTwoFactor({ success: true, twoFA: true, type: 'email' })).toBe(true);
  });

  it('offers the draft project notices before login and signup', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(React.createElement(AuthModal, { open: true })));
      const notices = () => Array.from(document.querySelectorAll('.auth-modal-legal a')).map((link) => [link.textContent, link.href]);
      expect(notices()).toEqual([
        ['Privacy (draft)', 'https://www.homenavi.org/privacy'],
        ['Terms (draft)', 'https://www.homenavi.org/terms'],
      ]);
      const signup = Array.from(document.querySelectorAll('button')).find((button) => button.textContent === 'Sign Up');
      await act(async () => signup.click());
      expect(notices()).toHaveLength(2);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it('does not treat a completed sign-in as a two-factor challenge', () => {
    expect(requiresTwoFactor({ success: true })).toBe(false);
  });
});