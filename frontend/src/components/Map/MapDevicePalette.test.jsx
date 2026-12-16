// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MapDevicePalette from './MapDevicePalette';
import MapEditorPanel from './MapEditorPanel';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('MapDevicePalette', () => {
  let root;
  let container;

  afterEach(() => {
    if (root) act(() => root.unmount());
    container?.remove();
    root = null;
    container = null;
  });

  it('allows full device names to wrap on touch devices', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync('src/components/Map/Map.css', 'utf8');
    document.head.appendChild(style);
    try {
      const touchRules = Array.from(style.sheet.cssRules).find(
        (rule) => rule.conditionText === '(hover: none), (any-pointer: coarse)',
      );
      const labelRule = Array.from(touchRules?.cssRules || []).find(
        (rule) => rule.selectorText === '.map-palette-item .label span',
      );
      expect(labelRule?.style.getPropertyValue('white-space')).toBe('normal');
      expect(labelRule?.style.getPropertyValue('overflow-wrap')).toBe('anywhere');
    } finally {
      style.remove();
    }
  });

  it('retains the full device name and supports selecting and dragging it', () => {
    const setSelectedDeviceId = vi.fn();
    const name = 'A very long device name that needs to be truncated';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(
      <MapDevicePalette
        devices={[{ id: 'device-1', displayName: name }]}
        busy={false}
        selectedDeviceId=""
        setSelectedDeviceId={setSelectedDeviceId}
      />,
    ));

    const item = container.querySelector('.map-palette-item');
    expect(item.tagName).toBe('BUTTON');
    expect(item.getAttribute('aria-pressed')).toBe('false');
    expect(item.textContent).toBe(name);
    expect(item.title).toContain(name);
    act(() => item.click());
    expect(setSelectedDeviceId.mock.calls[0][0]('')).toBe('device-1');
    expect(setSelectedDeviceId.mock.calls[0][0]('device-1')).toBe('');
    act(() => root.render(
      <MapDevicePalette
        devices={[{ id: 'device-1', displayName: name }]}
        busy={false}
        selectedDeviceId="device-1"
        setSelectedDeviceId={setSelectedDeviceId}
      />,
    ));
    expect(item.getAttribute('aria-pressed')).toBe('true');

    const setData = vi.fn();
    const event = new Event('dragstart', { bubbles: true });
    Object.defineProperty(event, 'dataTransfer', { value: { setData, effectAllowed: '' } });
    act(() => item.dispatchEvent(event));
    expect(setData).toHaveBeenCalledWith('text/homenavi-device-key', 'device-1');
    expect(event.dataTransfer.effectAllowed).toBe('move');
  });

  it('exposes and changes the snapping toggle state', () => {
    const setSnapSettings = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(
      <MapEditorPanel
        editEnabled
        mode="select"
        snapSettings={{ vertex: true, edge: true, align: true, ortho: true, grid: false }}
        setSnapSettings={setSnapSettings}
      />,
    ));
    const grid = Array.from(container.querySelectorAll('button')).find((button) => button.textContent.includes('Grid'));
    expect(grid.getAttribute('aria-pressed')).toBe('false');
    act(() => grid.click());
    expect(setSnapSettings.mock.calls[0][0]({ grid: false }).grid).toBe(true);
  });
});