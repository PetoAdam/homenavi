// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import MarketplaceSection from './MarketplaceSection';
import MarketplaceIntegrationModal from './MarketplaceIntegrationModal';
import InstalledIntegrationsSection from './InstalledIntegrationsSection';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const entry = { id: 'connector', name: 'Connector', version: '1.0', featured: true };
const onInstall = vi.fn();
const shared = {
  onInstallIntegration: onInstall,
  installing: {},
  installStatus: {},
  installedIds: new Set(),
  resolveFaIcon: () => null,
  getMarketplaceName: (item) => item.name,
  getMarketplacePublisher: () => 'HomeNavi',
  getMarketplaceVersion: (item) => item.version,
};
const section = {
  marketplaceError: '', marketplaceLoading: false, featuredMarketplace: [entry], filteredMarketplace: [entry],
  marketplaceMode: 'discover', marketplaceFilter: 'all', marketplaceSort: 'name', marketplaceQuery: '',
  marketplaceShowInstalled: false, onModeChange: vi.fn(), onFilterChange: vi.fn(), onSortChange: vi.fn(),
  onQueryChange: vi.fn(), onShowInstalledChange: vi.fn(), onSelectIntegration: vi.fn(),
};

afterEach(() => onInstall.mockReset());

it('disables installation in both marketplace cards and the details dialog only when requested', () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const reason = 'Installation is unavailable in the demo.';
  try {
    act(() => root.render(<MarketplaceSection {...shared} {...section} installDisabledReason={reason} />));
    const buttons = Array.from(container.querySelectorAll('button')).filter((button) => button.textContent.includes('Unavailable in demo'));
    expect(buttons).toHaveLength(2);
    expect(buttons.every((button) => button.disabled)).toBe(true);
    expect(container.textContent).toContain(reason);
    act(() => root.render(<MarketplaceSection {...shared} {...section} featuredMarketplace={[]} hideFeatured installDisabledReason={reason} />));
    expect(container.textContent).not.toContain('Spotlight integrations');
    expect(Array.from(container.querySelectorAll('button')).some((button) => button.textContent.trim() === 'Featured')).toBe(false);
    act(() => root.render(<MarketplaceIntegrationModal {...shared} integration={entry} onClose={() => {}} installDisabledReason={reason} />));
    const modalButton = Array.from(document.querySelectorAll('button')).find((button) => button.textContent === 'Unavailable in demo');
    expect(modalButton?.disabled).toBe(true);
    expect(onInstall).not.toHaveBeenCalled();
    act(() => root.render(<MarketplaceSection {...shared} {...section} />));
    const installButton = Array.from(container.querySelectorAll('button')).find((button) => button.textContent.includes('Install'));
    expect(installButton.disabled).toBe(false);
    act(() => installButton.click());
    expect(onInstall).toHaveBeenCalledWith(entry);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

it('opens simulated Spotify instead of exposing unsupported management actions', () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const open = vi.fn();
  const spotify = { id: 'spotify', display_name: 'Spotify', route: '/apps/spotify' };
  try {
    act(() => root.render(<InstalledIntegrationsSection integrations={[spotify]} demoNotice="Demo only" onOpenDemoIntegration={open}
      page={1} totalPages={1} pageSize={10} pageSizeOptions={[10]} query="" restarting={{}} uninstalling={{}}
      updating={{}} installStatus={{}} resolveFaIcon={() => null} />));
    expect(container.textContent).toContain('Demo only');
    expect(container.textContent).not.toContain('Remove');
    act(() => Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Open Spotify').click());
    expect(open).toHaveBeenCalledWith(spotify);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
