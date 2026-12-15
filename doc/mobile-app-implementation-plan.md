# HomeNavi mobile app: vision and implementation plan

**Status:** Design exploration; no production mobile app has been implemented.  
**Review first:** [Open the interactive mobile wireframe](mobile-wireframe/index.html) in a browser. It works as a standalone file, requires no installation or backend, and uses only in-memory mock data.  
**Build from:** [Detailed mobile implementation plan](mobile-app-detailed-implementation-plan.md).

## Vision

Make HomeNavi feel like a calm, personal home companion rather than a desktop dashboard squeezed onto a phone. Preserve the power and flexibility of the existing product, but make everyday tasks immediate: see what is happening, control a favorite device, find a group, or run a routine with one hand.

Keep HomeNavi's recognizable logo typography, web palette and familiar dashboard widgets while giving the mobile app its own contemporary, space-efficient identity. Start with the existing slate background (`#242e3a` / `#32404d`), green primary (`#39aa79`), and dark card surfaces, with only subtle mobile-specific refinements. Restrained frost and highlights add depth without making the interface feel overly glassy.

### Product principles

- **At a glance, then in depth:** show meaningful state first; reveal advanced controls on demand.
- **Fast and reachable:** keep primary destinations and common controls in the thumb zone. Respect safe areas, keyboard, text scaling, and notches.
- **Honest state:** distinguish online, updating, offline, unavailable, stale, and failed; never imply a command succeeded before confirmation.
- **Existing homes stay intact:** keep desktop navigation, dashboard configuration, permissions, device capabilities, integration routes, and existing URLs working.
- **A native app, not a rewrite:** reuse the React frontend and business logic while adapting presentation and adding a native host and platform integrations where justified.

## What exists today

- `frontend/src/App.jsx` owns React Router routes, a breakpoint-dependent sidebar/hamburger, and a fixed profile button. Main routes include Home, Devices and device detail, Groups, Map, Automation, Profile, Users, About, and hosted integrations.
- `frontend/src/components/Sidebar/Sidebar.jsx` builds role-aware navigation and dynamically lists installed integrations. The proposed More destination must preserve this discoverability and authorization; it is not a replacement for server-side permissions.
- `frontend/src/components/Home/Dashboard/` has configurable dashboard layouts, a widget registry, and widgets for weather, devices, graphs, maps, groups, and automations. These should be adapted rather than replaced with a hard-coded home screen.
- `frontend/src/components/Devices/DeviceTile.jsx` and `components/common/DeviceControlRenderer/` already render capability-driven controls; device presentation and state are not always simple on/off.
- The frontend is React 19/Vite with React Router, React Query, Zustand, Axios, shared realtime services, and an existing PWA configuration. `services/httpClient.js` uses relative API paths and supports cookie-session refresh; native origin and cookie behavior need explicit validation.
- `components/Integrations/IntegrationHost.jsx` hosts integration UIs through `/integrations/` paths. The current Vite/PWA setup deliberately excludes API, integration, and websocket paths from SPA fallback; a mobile shell must preserve equivalent routing behavior.

These are reuse opportunities, not a guarantee that desktop components will fit a phone unchanged. The wireframe is an independent design artifact and does **not** reuse production code.

## Wireframe delivered in this iteration

The [clickable prototype](mobile-wireframe/index.html) is intentionally separate from production and cannot send commands. On desktop it shows a phone preview; on a phone it fills the viewport.

| Area | What to try | Design question |
| --- | --- | --- |
| Home | Sample widgets; drag or use arrows to reorder, browse the widget catalog, remove, add back or reset; controls pause during editing | Is editing safe and comfortable on a phone? |
| Devices | Compact full-width cards, favorite fields, search and filters; light sheets expose sample brightness and color-temperature controls | Is the denser layout readable and easy to scan? |
| Devices → Groups | Search and filter groups, inspect members, and toggle an individual device or the group; mixed power shows an on count | Are mixed states and group actions clear? |
| Map | Select a room on the sample floor plan and open or control its devices | Is the map a useful primary destination? |
| Automations | Filter, open sample actions, enable/disable and simulate an eligible run | Are routine details and controls understandable? |
| More | Open map and integrations, people, profile and about placeholders | Are secondary destinations easy to discover without a profile icon or hamburger? |

Under **More → Preview app states**, switch between normal, loading, offline, permission denied and simulated command failure. Loading uses dashboard- or list-shaped skeletons with a screen-reader status and reduced-motion support. Devices include an unavailable example; other device toggles briefly show pending and either succeed or fail. Offline data is illustrative and controls are disabled. A failed device command can be retried, but continues to fail while the failure scenario is selected.

Use **Preview connection & sign in** to explore standalone server setup and sign-in screens. The local-network option presents an explicitly labeled sample result, not a scan; a manual address can also be entered. Permission denied opens a standalone access screen with account and server alternatives. Preview sign-in accepts sample input without sending or storing credentials; password recovery is explanatory and passkey/biometric sign-in is unavailable in the preview. The preview does not connect to a server, discover devices, or model real authentication or authorization.

The mock state resets on reload. Dashboard editing is a simplified layout demonstration, not the existing editor; it does not persist or represent real saved layouts. Filter options, group membership, automation tags, steps, history, offline age and trigger types are illustrative; each group member filter independently matches any member, so combined filters can match different members. Other More pages are clearly marked placeholders; no real login, API, native runtime, persistence, real notifications, or automation execution is included. The fixed status bar is part of the preview, not a native system bar.

### Backend contract check

The wireframe's flattened JavaScript objects are **view-model mocks, not API payloads**. A production adapter must preserve the existing contracts rather than post these objects to the backend:

| Wireframe | Existing source and integration implications |
| --- | --- |
| Devices, rooms and tags | Device Hub [returns](../device-hub/internal/http/handlers.go) `device_id`, `online`, `state`, `capabilities` and `inputs`; ERS [devices](../entity-registry-service/internal/infra/db/devices.go) have UUIDs, `room_id`, tag objects and `hdp_external_ids`. The frontend [merges these sources](../frontend/src/hooks/useErsInventory.js). The mock's single `id`, room name, string tags, `on` and `unavailable` do not represent that full identity/state model. |
| Controls and favorites | Favorite keys come from `meta.map.favorite_fields` and values from device state/capabilities ([map metadata](../frontend/src/components/Map/mapErsMeta.js), [device tile](../frontend/src/components/Devices/DeviceTile.jsx)). Controls must use each capability's actual access, property, range, step and unit; the mock's 0–100 brightness and Kelvin slider are illustrative, not universal raw values. Device Hub tests include a [0–254 brightness range](../device-hub/internal/http/server_test.go). |
| Commands and freshness | Device commands accept a `state` patch and return `queued` with a correlation ID, not confirmed success ([handler](../device-hub/internal/http/devices.go)); use real command results and state updates. Batch state can be `state_unavailable` and has an optional `state_updated_at` ([batch response](../device-hub/internal/http/device_states_batch.go)). The five-minute offline age is a fixed sample; real freshness must use a known timestamp and show unknown when absent. |
| Groups | ERS [group views](../entity-registry-service/internal/infra/db/groups.go) contain `devices`, UUID `device_ids` and `hdp_external_ids`, not mock `members`. Resolve bindings and compatible writable capabilities before offering shared controls. A mixed count must distinguish unknown/unavailable from off; do not assume every group member has binary power. |
| Map | Room geometry lives in `room.meta.map.points`, and device placement in `device.meta.map.x/y` ([metadata readers](../frontend/src/components/Map/mapErsMeta.js)). The rectangular layout and temperatures here are samples, not room fields. A real room temperature or lights-on count needs an explicit rule using available associated device state; omit or mark unknown when unavailable. |
| Automations | A [workflow](../automation-service/internal/infra/db/models.go) stores a graph definition, not the mock's single trigger, tag list, string steps or last-run text. Graphs support multiple triggers ([definition](../automation-service/internal/engine/definition.go)); runs and timestamps come from the separate [runs endpoint](../automation-service/internal/http/runs.go). Manual execution requires an enabled workflow **and** a `trigger.manual` node ([engine](../automation-service/internal/engine/execution.go)); the preview reflects this. The checked schedule contract uses cron, not a built-in sunset trigger. |
| Dashboard | The [dashboard document](../dashboard-service/internal/dashboard/types.go) contains `items` and `layouts_by_cols` with a `layout_version`; items use instance IDs and widget types ([layout model](../frontend/src/components/Home/Dashboard/dashboardLayoutModel.js)). The mock's unique widget-name array, one-dimensional order and catalog cannot be saved as-is. Preserve widget instances, settings, responsive layouts and version/conflict handling. |

This comparison is based on repository contracts and frontend adapters, not a live-server or native-device integration test. The preview retains simplified sample data and never sends it to the backend.

## Proposed information architecture

| Bottom tab | First screen | Deeper routes / behavior |
| --- | --- | --- |
| **Home** | Personalized dashboard, favorite devices, relevant summary and widgets | Device details, weather, group controls, automation and dashboard customization |
| **Devices** | Search, useful filters and capability-aware cards; Devices/Groups segment | Device detail, pairing, history, metadata, group details and editor |
| **Map** | Room-oriented floor plan and room devices | Existing map and editing experience |
| **Automations** | Routine list, enable state and manual run where supported | Run history and workflow detail; consider a dedicated mobile editing experience |
| **More** | Map shortcut, installed integrations, people, profile, settings, About and permitted admin tools | Existing routes, role-aware entries, and any integration-specific navigation |

The five-tab navigation and Devices/Groups segment are a proposal to validate, not a final decision. Preserve direct/deep links and back navigation for nested screens. Keep profile and settings reachable through More rather than a separate always-present profile icon. Don't silently hide functionality that currently lives in the sidebar: inventory every entry, including dynamically registered integrations, and provide a role-aware destination. The sample map is illustrative; the existing map and its editing experience need their own mobile design.

### Card-width rationale and references

- **Recommendation:** use full available width for device cards on compact phones, with 16 CSS-pixel side insets in this prototype. It gives favorite-field labels, values, names and the primary control more room than two narrow cards. The tradeoff is a longer list; test it against a denser two-column option with real homes.
- The dashboard is different: keep the user's existing widgets and responsive layout behavior rather than forcing every widget into this device-list layout. On larger available widths, consider multiple columns only when labels, values and controls fit at the user's text size.
- [Apple's layout guidance](https://developer.apple.com/design/human-interface-guidelines/layout) emphasizes adaptive layouts, system safe areas and margins, and stacking adjacent views when larger text needs more room. [Android's adaptive-layout guidance](https://developer.android.com/design/ui/mobile/guides/layout-and-content/adapt-layout) recommends one pane for compact layouts and adapting to available size. Neither mandates full-width cards: this is a design choice for HomeNavi's content.
- [Material's responsive-grid guidance](https://m2.material.io/guidelines/layout/responsive-ui.html) uses 16 dp as a phone margin baseline; this is inspiration, not a direct CSS-pixel equivalence or an iOS requirement. [Android accessibility guidance](https://developer.android.com/guide/topics/ui/accessibility/apps) recommends touch targets of at least 48 × 48 dp. Validate actual platform target sizes and spacing; the prototype is not a native accessibility audit.

## Visual and interaction system

1. Retain the logo typography and existing web palette while adapting the dashboard to a mobile experience with subtle frosted surfaces. Establish mobile tokens for spacing, radius, elevation, blur, focus, motion, and safe-area insets; extend existing primitives where appropriate rather than creating a parallel, incompatible component library.
2. Design a floating liquid-glass bottom bar with icon **and** text labels, a clear selected state, platform-appropriate touch targets, safe-area padding and an unobscured scrollable content area. Hide or reposition it appropriately when the keyboard or modal is visible; test small phones, landscape, large text and Android gesture navigation.
3. Use restrained frosted surfaces, subtle dividers and readable contrast. Do not rely on color or blur alone for state; offer opaque fallbacks and respect reduced motion and transparency preferences.
4. Show configured favorite fields by default on device cards, using the existing favorite-field metadata and capability/state presentation where available. Define a useful fallback when no favorites or values exist; do not invent values. Separate the primary device action from opening details; use accessible switches only for binary controls. Map sliders, selections, color, numeric inputs, read-only metrics, unavailable capabilities and pending/error feedback to the existing capability model.
5. Use native-feeling sheets for quick controls with a visible close action, correct focus management, escape/back dismissal, scroll containment and a non-gesture alternative. Use full screens for complex, scroll-heavy or destructive workflows.
6. Preserve personalized dashboard widgets and layouts. Design mobile reflow and sizing deliberately; editing a phone layout must not accidentally destroy the desktop layout. Define persistence/migration only after inspecting the current dashboard layout contract.
7. Design empty, loading, first-run, disconnected, unauthorized, stale, command-pending and command-failure states alongside happy paths. Never queue potentially unsafe controls without an explicit product decision.
8. Test light/dark appearance, localization and long labels, screen readers, dynamic type, contrast and focus order on actual devices.
9. Keep the top bar compact and matched to the opaque status-area background, hide it completely while scrolling down, and reveal it when scrolling up or returning to the top, without obstructing controls; preserve safe areas and reduced-motion behavior. Confine the secondary background accent to the top of the scrollable content.
10. Provide search and combined filters with visible active counts, clear-all and empty states. Devices already support protocol, room and tag filtering in the web frontend. For group member and automation filters, verify what real data exposes before implementation; derive supported values from existing data or explicitly plan API changes rather than assuming mock tags or triggers exist in production.
11. Preserve the backend's enabled-plus-manual-trigger requirement for manual runs; handle permission, queued and eventual execution outcomes. Treat passkeys, biometric unlock and account recovery as separate capability and security decisions, not supported features implied by the wireframe.

## Technical direction and decisions to validate

**Recommended starting hypothesis:** package the existing React/Vite app in an iOS/Android native WebView container such as Capacitor, then add narrow native bridges only for justified needs. This maximizes frontend reuse and permits a mobile-specific shell without rewriting every screen. It is not equivalent to rendering all controls with native platform widgets; validate feel, performance, accessibility and store requirements on real devices before committing. A React Native rewrite is an alternative if native-rendered UI or WebView limitations prove decisive, but it would reuse substantially less of the existing component tree. An installable PWA already exists and remains a separate supported surface, not a substitute for the requested native distribution.

No dependency or native project has been added in this iteration. Before selecting or installing a host:

- Prototype iOS and Android builds with supported SDK/toolchain versions, licensing, app-store review constraints and CI signing requirements.
- Build first-run server setup with manual URL entry, validation and an optional, explicitly initiated local-network discovery flow, followed by sign-in. Treat discovery as an optional convenience: verify whether HomeNavi advertises a discoverable service and choose a supported native mechanism (such as mDNS/DNS-SD) only after confirming the server and platform behavior. Request local-network permission in context; handle denial, no results, multiple servers, timeouts, guest Wi-Fi and manual entry. Do not scan arbitrary networks or assume Wi-Fi implies trust.
- Treat discovery results as untrusted: let the user select and confirm the server, validate its identity before sending credentials, use normal TLS/certificate verification and give clear errors. Define a safe policy for local HTTP, private certificates and remote access; do not silently downgrade transport security. Do not hard-code a development server. Test actual discovery and permissions on both platforms.
- Provide separate sign-in, session-expired and no-access screens with paths to change server/account; distinguish authentication failure from authorization denial and avoid exposing protected data. Keep saved connection configuration and credentials appropriately protected, and provide recovery without implying a mock success is a real connection.
- Verify relative `/api`, `/integrations`, `/uploads`, and websocket paths against the actual native origin. Choose and test a trusted origin/routing strategy that preserves integration iframe behavior, authentication and service-worker exclusions. Check CORS, CSRF, cookies, same-origin assumptions, OAuth redirect/deep links, external links and host allowlists; do not assume the PWA proxy works in a bundled WebView.
- Validate cookie refresh, session restore, logout, expiration, app background/resume, realtime reconnect and multiple accounts. Use platform-protected storage only where needed and avoid embedding or logging credentials. Review the chosen scheme for both iOS and Android.
- Keep the existing backend API and data contracts, dashboard documents, widget types/settings, device capability and favorite-field metadata, permissions, and live state semantics. Reuse the existing services, hooks and renderers where feasible; map any platform-specific transport changes at the boundary, not by changing backend payloads to match mock data. Test loading, stale/offline states, failed commands and reconnect with real data before shipping.
- Define navigation for hardware back, deep links, nested routes and external authentication. Existing web URLs must continue to resolve, and untrusted links must not gain native privileges.
- Review integrations and embedded UIs for origin, iframe, scrolling, keyboard, sizing and permission compatibility; document unsupported cases rather than silently breaking them.
- Decide which native capabilities actually ship (for example notifications, haptics, biometric unlock or widgets), with permissions requested in context and explicit failure paths. None is assumed necessary for the first release.

### Splash screen and startup

- Use native iOS launch screen and Android splash APIs, following each platform's asset and sizing rules. Present the existing HomeNavi wordmark or approved mark centered on the matching slate background, with light/dark assets where appropriate; avoid tiny text, simulated system UI and visually distinct handoff flashes.
- Keep the native splash visible only until the shell is ready to render, not until remote services respond. Transition directly to a branded in-app loading, sign-in or server-connection state; expose retry and offline recovery without indefinite spinners or artificial delays.
- Support safe areas, orientation, accessibility and reduced motion; provide static fallbacks and avoid user-specific data on launch. Validate cold/warm starts, slow connections, session expiry and startup failures on real devices, including app-store and platform constraints.

## Delivery phases

### 0. Review and validate the concept

- Walk through the prototype on a small phone and desktop. Collect feedback on five tabs, More discoverability, cards, density, quick-control sheets and visual direction.
- Resolve key product decisions below; map real dashboard widgets and device types against the proposed layouts.
- Produce revised flows for pairing, device detail, offline/error, authentication, integration access, and accessibility before production implementation.
- **Exit:** agreed navigation and core screen states; known gaps recorded.

### 1. Prove the native host

- Build a minimal isolated iOS/Android shell around the existing frontend after dependency and platform approval.
- Prove server selection, secure transport, authentication/refresh, API requests, realtime events, app resume, hosted integration content, OAuth and deep linking end to end against a representative deployment.
- Establish local development, device builds, signing, environment configuration and CI; preserve existing web/PWA builds.
- **Exit:** reproducible proof on both platforms with security, performance and integration limitations documented; no mocked production network paths.

### 2. Shared mobile shell and design foundations

- Extract a responsive shell from `App.jsx`, retaining desktop sidebar/profile behavior while using a bottom bar only for the chosen mobile surface/breakpoints. Use route-derived selection, role-aware More navigation and safe-area-aware content.
- Adapt shared primitives/tokens for restrained frosted mobile surfaces and build accessible mobile navigation, cards and sheet primitives. Keep existing routes, authentication and authorization intact.
- Test browser resize, narrow/wide layouts, keyboard, safe areas, nested routes, role visibility and regressions in the desktop shell.
- **Exit:** all current destinations are reachable and mobile/desktop navigation works without content being obscured.

### 3. Everyday control

- Adapt the configurable dashboard and device list/detail using existing widgets, state hooks, services and capability renderers. Implement search/filter, quick actions and sheets against real data, respecting pending/error/permission states.
- Adapt groups and automation list/run controls; retain existing behavior and confirmation requirements. Keep complex editing reachable even if initially optimized for larger screens.
- Verify live updates, reconnect, concurrent device changes, safe repeat actions and command errors against actual services.
- **Exit:** representative real devices, groups and manual workflows can be discovered and controlled correctly on both platforms.

### 4. Complete secondary flows and polish

- Adapt map, integrations, user/profile settings, pairing and administration for mobile; explicitly identify any feature that needs a staged follow-up. Make automation/map editing usable or provide a clear supported alternative without concealing it.
- Finish accessibility, localization, touch feedback, safe areas, offline/error recovery, startup performance and reduced-motion/transparency variants.
- Run usability sessions with realistic homes, devices and permissions. Refine from observed issues, not mock state alone.
- **Exit:** feature inventory signed off, critical flows usable on real hardware and no unexplained loss of web functionality.

### 5. Release readiness

- Add platform-specific icons, splash screens, app metadata, privacy disclosures, signing, update and distribution workflows.
- Run production builds, automated regression suites, security/privacy review, device and OS matrix, interrupted-network tests, and store submission checks. Include upgrade and rollback plans.
- Release to a small beta, monitor crashes and command failures without collecting sensitive data unnecessarily, then expand after feedback.
- **Exit:** signed, installable iOS and Android builds with validated production connectivity and a documented support path.

## Verification strategy

- **Automated:** existing frontend unit and integration tests plus focused tests for mobile route selection, role-aware navigation, safe control states, dashboard reflow/persistence, sheets, deep-link mapping and reconnect behavior. Keep the existing desktop tests and web/PWA build in CI.
- **End-to-end:** on iOS and Android, sign in, restore a session, open a real device, issue and confirm a command, change a group, run an allowed workflow, open an integration, background/resume and recover from network loss. Include unauthorized and command-failure scenarios.
- **Accessibility & layout:** screen readers, keyboard/focus, target size, contrast, text scaling, reduced motion/transparency, safe areas, landscape, smaller screens and long translations. Ensure bottom navigation and sheets never hide actionable content.
- **Performance:** measure startup, scrolling, card rendering and memory on representative lower-end hardware; establish budgets from baseline measurements rather than inventing thresholds.
- **Prototype review:** verify each visible tab, sample filter, toggle, sheet, range, dashboard editing control and placeholder works without network access; mock changes must remain internally consistent and reset on reload.
- **Prototype regression:** with frontend dependencies installed, run `node --test doc/mobile-wireframe/app.test.cjs` from the repository root.

## Decisions for review

1. Are Home / Devices / Groups / Automations / More the right five primary destinations, or should Map replace one?
2. Should mobile dashboard arrangement be independent of desktop, a responsive projection of one layout, or user-selectable?
3. Which controls deserve one-tap access, and which actions require confirmation?
4. What is the minimum viable mobile scope for workflow/map editing and integration administration?
5. How should users connect to their self-hosted instance, and which authentication and remote-access scenarios must the first release support?
6. Are both iOS and Android required for the initial launch, and which OS versions/devices are in scope?
7. Is a WebView-hosted React experience acceptable if it meets the quality bar, or are native-rendered controls required?

## Done in this iteration

- Inspected the existing frontend shell, navigation, widgets, shared glass and device-control components, integration host, HTTP client, and PWA configuration.
- Created the standalone interactive mock-data wireframe and this implementation plan.
- Revised the prototype to use HomeNavi-inspired dark glass styling and a sample configurable widget dashboard, while retaining the prototype's logo treatment. Added in-memory widget reorder, removal, restoration and reset for layout exploration.
- Refined the cards and bottom bar with a frosted glass treatment, removed the dashboard eyebrow and subtitle, and made example favorite fields visible on device cards. These remain illustrative mock values.
- Replaced the frosted treatment with opaque charcoal surfaces and soft blue accents for this latest design direction.
- Refined the direction again with a warmer dark palette, green accents and understated frosted cards and navigation.
- Returned to the web UI's slate-and-green palette and prototyped wider device cards; documented the width tradeoff and platform guidance. Dashboard and backend contracts remain unchanged.
- Added a scroll-responsive top bar, removed decorative page copy, and prototyped combined filters for devices, groups and automations.
- Simplified the header, confined the secondary background accent to the top, and refined the bottom navigation toward an iOS-style full-width tab bar with the web app's primary green.
- Extended the scrolling background behind the transparent mock status area and explored a floating, frosted iOS-inspired tab bar.
- Improved filter and switch touch targets, form text sizing and short-screen sheet scrolling; exercised the mock controls and layouts at phone and landscape sizes.
- Matched the opaque status and logo bars to the base background, improved text hierarchy and keyboard focus retention, and isolated the background while device controls are open.
- Unified prototype surfaces, text and control colors around shared slate and HomeNavi green tokens, retaining a warm weather accent.
- Improved navigation contrast, type hierarchy and device detail affordances; added mock loading, offline, permission, unavailable, pending and command-failure states for review, plus native splash and startup guidance.
- No production frontend, backend, dependencies, native project, or existing user changes were modified for this concept.
