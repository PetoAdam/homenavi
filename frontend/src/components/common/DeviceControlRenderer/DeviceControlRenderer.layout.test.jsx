// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import DeviceControlList from './DeviceControlRenderer';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

it('draws a divider between list controls but not before the first', () => {
  const container = document.createElement('div');
  const style = document.createElement('style');
  style.textContent = readFileSync('src/components/common/DeviceControlRenderer/DeviceControlRenderer.css', 'utf8');
  document.head.appendChild(style);
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    const inputs = [
      { id: 'one', property: 'one', label: 'One', type: 'toggle' },
      { id: 'two', property: 'two', label: 'Two', type: 'toggle' },
    ];
    act(() => root.render(<DeviceControlList layout="list" inputs={inputs} values={{ one: true, two: false }} />));
    const rows = container.querySelectorAll('.dcr-control');
    expect(rows).toHaveLength(2);
    expect(getComputedStyle(rows[0]).borderTopStyle).toBe('none');
    expect(getComputedStyle(rows[1]).borderTopStyle).toBe('solid');
    expect(getComputedStyle(rows[1]).borderTopWidth).toBe('1px');
  } finally {
    act(() => root.unmount());
    container.remove();
    style.remove();
  }
});
