// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('App scrollbar styles', () => {
  it('provides thin, muted scrollbars with a WebKit fallback', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync('src/App.css', 'utf8');
    document.head.appendChild(style);
    try {
      const rules = Array.from(style.sheet.cssRules);
      const findRule = (selector) => rules.find((rule) => rule.selectorText === selector);
      expect(findRule('*')?.style.getPropertyValue('scrollbar-width')).toBe('thin');
      expect(findRule('*')?.style.getPropertyValue('scrollbar-color')).toBe('rgba(255, 255, 255, 0.2) transparent');
      expect(findRule('*::-webkit-scrollbar')?.style.getPropertyValue('width')).toBe('0.4rem');
      expect(findRule('*::-webkit-scrollbar')?.style.getPropertyValue('height')).toBe('0.4rem');
      expect(findRule('*::-webkit-scrollbar-thumb')?.style.getPropertyValue('background')).toBe('rgba(255, 255, 255, 0.2)');
      expect(findRule('*::-webkit-scrollbar-track')?.style.getPropertyValue('background')).toBe('transparent');
    } finally {
      style.remove();
    }
  });
});

describe('App sizing', () => {
  it('scales rem-based UI relative to the browser font preference', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync('src/App.css', 'utf8');
    document.head.appendChild(style);
    try {
      const rule = Array.from(style.sheet.cssRules).find((entry) => entry.selectorText === 'html');
      expect(rule?.style.getPropertyValue('--homenavi-ui-scale')).toBe('90%');
      expect(rule?.style.fontSize).toBe('var(--homenavi-ui-scale)');
      expect(rule?.style.getPropertyValue('--sidebar-width').replace(/\s+/g, '')).toBe('clamp(18rem,calc(18rem+10vw-160px),30rem)');
      expect(rule?.style.getPropertyValue('--sidebar-left')).toBe('1.5rem');
      const iframeRule = Array.from(style.sheet.cssRules).find((entry) => entry.selectorText === '.hn-integration-frame');
      expect(iframeRule?.style.getPropertyValue('zoom')).toBe('var(--homenavi-ui-scale)');
    } finally {
      style.remove();
    }
  });

  it('allows the dashboard grid to fill available width on large displays', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync('src/components/Home/Dashboard/Dashboard.css', 'utf8');
    document.head.appendChild(style);
    try {
      const rule = Array.from(style.sheet.cssRules).find((entry) => entry.selectorText === '.dashboard__grid-container');
      expect(rule?.style.width).toBe('100%');
      expect(rule?.style.maxWidth).toBe('');
    } finally {
      style.remove();
    }
  });

  it('uses the actual iframe viewport width on single-column screens', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync('src/App.css', 'utf8');
    document.head.appendChild(style);
    try {
      const mobileRule = Array.from(style.sheet.cssRules)
        .find((entry) => entry.media?.mediaText === '(max-width: 759px)');
      const iframeRule = Array.from(mobileRule?.cssRules || [])
        .find((entry) => entry.selectorText === '.hn-integration-frame');
      expect(iframeRule?.style.getPropertyValue('zoom')).toBe('1');
    } finally {
      style.remove();
    }
  });
});