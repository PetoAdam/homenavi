# HomeNavi Mobile App: Detailed Implementation Plan

**Status:** Implementation started. The Expo app lives in [`mobile/`](../mobile/README.md); see [Implementation status](#implementation-status) for what exists and what remains.

**Design reference:** [Interactive mobile wireframe](mobile-wireframe/index.html)

**Supporting docs:**

- [Mobile vision and wireframe summary](mobile-app-implementation-plan.md)
- [Wireframe source](mobile-wireframe/app.js)
- [Wireframe styles](mobile-wireframe/dark.css)
- [Wireframe regression tests](mobile-wireframe/app.test.cjs)
- [CI, Open WebUI, and mobile OAuth roadmap](ci_openwebui_mobile_oauth_roadmap.md)
- [Frontend state architecture guide](frontend-state-architecture-guide.md)
- [Dashboard UI functional spec](dashboard_ui_functional_spec.md)
- [ERS, HDP, and Device Hub overview](ers_hdp_devicehub_overview.md)

## 1. Purpose and Outcome

Build iOS and Android HomeNavi apps that feel native on a phone while reusing the existing React frontend, services, data contracts and permissions as much as practical.

The finished app must let a user:

1. Launch to a native splash screen and then a branded startup state.
2. Connect to a self-hosted HomeNavi server by entering its address or, if implemented and permitted, by discovering it on the local network.
3. Sign in, recover an expired session, switch server or account, and sign out.
4. Use a mobile Home dashboard backed by the existing dashboard document and widgets.
5. Find, filter and control devices using their actual capabilities and favorite fields.
6. View and control groups, including mixed and unavailable states.
7. Explore rooms on a mobile Map screen backed by existing room geometry and device placement.
8. View, enable, disable and manually run eligible automations.
9. Reach integrations, people, profile, settings, administration and About through More.
10. Understand loading, offline, stale, unauthorized, pending and failed states without guessing.

The wireframe defines layout, hierarchy and interaction intent. Production code must use backend data and contracts, not the prototype's mock objects.

## 2. Scope

### In scope for the first production release

- Native iOS and Android projects in a WebView container, provisionally Capacitor.
- Native launch screen and splash handoff.
- Server setup, server validation, sign-in, session restore and sign-out.
- Mobile shell with floating bottom navigation and a scroll-aware top bar.
- Home, Devices, Groups, Map, Automations and More flows shown in the wireframe.
- Capability-driven device and group controls.
- Realtime updates and recovery after reconnect, foreground resume and network changes.
- Loading skeletons, offline/stale states, command failures and unauthorized states.
- Accessibility, reduced-motion and reduced-transparency support.
- iOS and Android CI builds, signing and store distribution preparation.

### Not in scope unless separately approved

- A React Native rewrite.
- Replacing the desktop web UI.
- New backend payload shapes created only to match the wireframe.
- Native widgets, watch apps, Siri/Assistant shortcuts, push notifications, Live Activities or geofencing.
- Offline queuing of device commands.
- Full parity for every complex editor, such as the automation graph editor and map editor, in the first release.
- Passkeys, biometric unlock or a new password-recovery mechanism without security review and backend support.

## 3. Ground Rules for Implementers

1. **Do not break the web app.** Desktop and mobile-browser routes must keep working.
2. **Keep backend contracts.** Map existing payloads to view models at the client boundary.
3. **Reuse before rewriting.** Use the existing services, hooks, utilities and renderers, then extract shared logic where mobile and desktop need different presentation.
4. **Never claim success early.** A command request returning `queued` is not proof that the device changed.
5. **Respect permissions.** Hide or disable unavailable actions, but rely on server-side authorization.
6. **No unsafe offline writes.** Disable controls while offline unless a future product decision defines a safe queue.
7. **No credentials in plain storage.** Never put passwords, refresh tokens or long-lived tokens in local storage, logs, analytics or crash reports.
8. **Accessibility is part of done.** Every interactive item must have a role, name, state, visible focus, adequate target size and non-gesture alternative.
9. **Use the wireframe as a visual reference, not a data model.**
10. **Add tests with each workstream.** Unit, component, integration and device testing are part of the implementation tasks.

## 4. Wireframe Traceability

Open the [wireframe](mobile-wireframe/index.html) beside this plan while implementing. Use **More → Preview app states** to view loading, offline, permission denied and command failure states. Use **Preview connection & sign in** to view onboarding.

| Wireframe area | How to open it | Production destination | Required production behavior |
| --- | --- | --- | --- |
| Native-feeling shell | Any tab | `MobileShell` | Safe areas, floating bottom navigation, top bar that hides while scrolling down and reappears while scrolling up. |
| Home | Home tab | Mobile dashboard | Existing dashboard widgets and layout data; mobile reflow; edit mode that pauses controls. |
| Home summary | Home title area | Dashboard summary | Concise counts such as `3 on · 1 unavailable`, computed from real states. |
| Dashboard editing | **Edit dashboard** | Mobile dashboard editor | Drag handles plus accessible move up/down alternatives; add, remove and reset actions; save through dashboard versioning. |
| Devices list | Devices tab | `/devices` mobile view | Search, quick filters, full filters, compact cards, favorite fields and separate power and details actions. |
| Device sheet | Device card or **View controls** | Device control sheet | Capability-specific controls, unavailable/pending/error states and recent history where available. |
| Groups | Devices → Groups segment | Group list and sheet | Mixed state, member status, shared controls only when compatible. |
| Map | Map tab | Mobile Map viewer | Real room geometry, room selection, room device list and optional room summaries. |
| Automations | Automations tab | Automation list and detail sheet | Enable/disable, run only when enabled and manually triggerable, show actual run state. |
| More | More tab | Secondary navigation | Integrations, people, profile, settings, About and role-aware admin items. |
| Loading | Preview states → Loading | Route skeletons | Layout-shaped skeletons with screen-reader status and reduced-motion support. |
| Offline | Preview states → Offline | Connectivity and freshness state | Banner, last-known data, real last-updated time and disabled controls. |
| Permission denied | Preview states → Permission denied | Access screen | No protected content; paths to switch account or server. |
| Command failure | Preview states → Command failure | Command error state | Preserve last confirmed state and show a retry action. |
| Server setup | Preview connection & sign in | Onboarding | Manual URL, optional discovery, validation and clear errors. |
| Sign in | Continue from server setup | Authentication | Existing auth flows including 2FA, lockout and supported recovery paths. |

### 4.1 Wireframe behaviors that are intentionally simulated

The following prototype behaviors must not be copied as production logic:

- Fixed sample devices, rooms, groups and automations in [app.js](mobile-wireframe/app.js).
- Fixed temperature values on map tiles.
- `Updated 5 min ago` in offline mode.
- A 900 ms timer that decides command success or failure.
- Local array-based widget ordering.
- A sample discovered server.
- Sign-in that accepts any input.
- Password recovery and passkey messages that do not perform real actions.

## 5. Current System Facts

### 5.1 Frontend

- The frontend uses React 19, Vite, React Router, TanStack Query, Zustand, Axios and a PWA plugin; see [package.json](../frontend/package.json).
- Main routes live in [App.jsx](../frontend/src/App.jsx): Home, devices, device detail, groups, profile, map, integrations, users, About and automation.
- The desktop and narrow-web navigation uses [Sidebar.jsx](../frontend/src/components/Sidebar/Sidebar.jsx), plus a fixed profile button.
- Integration navigation is dynamic and role-aware in the sidebar.
- REST calls are relative paths through [httpClient.js](../frontend/src/services/httpClient.js).
- Realtime WebSocket URLs are created from `window.location` in [sharedWebSocket.js](../frontend/src/services/realtime/sharedWebSocket.js).
- MQTT-over-WebSocket can use `VITE_GATEWAY_ORIGIN`, otherwise `window.location.origin`, in [sharedMqtt.js](../frontend/src/services/realtime/sharedMqtt.js).
- The PWA service worker excludes `/api/`, `/integrations/`, `/ws/` and `/uploads/` from SPA fallback in [vite.config.js](../frontend/vite.config.js).

### 5.2 Authentication

- [AuthContext.jsx](../frontend/src/context/AuthContext.jsx) restores sessions with cookie refresh and uses the `cookie-session` sentinel.
- [authService.js](../frontend/src/services/authService.js) calls `/api/auth/login/start`, `/api/auth/login/finish`, `/api/auth/refresh`, `/api/auth/logout` and `/api/auth/me`.
- Session cookies are HttpOnly, `SameSite=Strict`, path `/`, and secure when TLS or forwarded HTTPS is detected; see [cookies.go](../auth-service/internal/http/auth/cookies.go).
- Google sign-in currently navigates to `/api/auth/oauth/google/login`.
- The OAuth authorization server supports public clients, PKCE S256 and native redirects, but its current scopes and delegated tokens are designed for MCP access. Do not assume those tokens work with normal resident API routes.

### 5.3 API gateway

- The gateway accepts `Authorization: Bearer` and the `auth_token` cookie in [auth.go](../api-gateway/internal/middleware/auth.go).
- Normal app routes use `auth`, `resident` or `admin` access policies; MCP routes use delegated access.
- CORS origins are configured with `CORS_ALLOW_ORIGINS`; see [middleware.go](../api-gateway/internal/http/middleware.go).
- Device realtime uses `/ws/hdp`; ERS realtime uses `/ws/ers`; automation run streams use `/ws/automation/runs/{run_id}`.

### 5.4 Data sources

| Domain | Main API or source | Important fields |
| --- | --- | --- |
| Device Hub devices | `/api/hdp/devices` | `device_id`, `protocol`, `external_id`, `online`, `last_seen`, `state`, `capabilities`, `inputs`, `configuration` |
| Device state batch | Device Hub state batch endpoint | `status`, `online`, `last_seen`, `state`, `state_updated_at` |
| Device commands | `/api/hdp/devices/{id}/commands` | Request `state`, optional `transition_ms`, optional `correlation_id`; response is queued with a correlation ID |
| ERS devices | `/api/ers/devices` | UUID `id`, `name`, `room_id`, `meta`, tags, `hdp_external_ids` |
| ERS groups | `/api/ers/groups` | Group fields, `devices`, UUID `device_ids`, `hdp_external_ids` |
| ERS rooms | `/api/ers/rooms` | Room fields and `meta.map.points` |
| Dashboard | `/api/dashboard/me` | `layout_version`, `doc.items`, `doc.layouts_by_cols` |
| Widget catalog | `/api/widgets/catalog` plus local registry | Widget type IDs, display names, default sizes and settings schemas |
| Automations | `/api/automation/workflows` | `id`, `name`, `enabled`, graph `definition`, source metadata |
| Automation runs | `/api/automation/workflows/{id}/runs`, `/api/automation/runs/{run_id}` | Status, trigger event, errors, start/finish timestamps, step records |

## 6. Architecture Decisions

### 6.1 Decision record: native container

**Recommendation:** use Capacitor as the first technical spike because it can host the existing React application, supports native iOS and Android projects and allows small native plugins.

Before adopting it, confirm:

- Supported Capacitor, iOS, Android and Node versions.
- Licensing and maintenance status.
- App-store requirements for apps that load server-provided web content.
- Required plugins and their maintenance status.
- CI build, signing and release support.

Do not install Capacitor until this decision is approved. The likely change is a new `mobile/` workspace or a Capacitor configuration inside `frontend/`; choose one in Phase 0.

### 6.2 Decision record: app origin and authentication

This is the highest-risk decision. The current web app relies on same-origin relative URLs and HttpOnly `SameSite=Strict` cookies. A WebView running a locally bundled app from an app-specific origin cannot assume those cookies, relative APIs, WebSockets or integration iframes behave the same way when the selected server is on another origin.

Evaluate these options in a spike:

| Option | Description | Benefits | Risks and required work |
| --- | --- | --- | --- |
| A. Server-origin web UI | A native onboarding screen stores the selected server, then the WebView opens the HomeNavi frontend served by that server. | Keeps same-origin cookies, relative APIs, WebSockets, integrations and frontend-server version alignment. | Requires a native navigation/security policy, a native startup/onboarding layer, app-store review, offline startup handling and server-version compatibility. |
| B. Bundled UI with first-party mobile tokens | The app bundles the frontend and sends bearer tokens to the selected server. | App UI can start offline and ship independently. | Requires a first-party mobile token flow, secure refresh, CORS, WebSocket auth, absolute URL support, integration handling and backend changes. |
| C. Bundled UI with native HTTP/cookie bridge | Native code manages requests and cookies for bundled UI. | Can avoid some CORS limits. | More native code, WebSocket and iframe complexity, harder debugging and parity risks. |

**Recommended spike order:** A first, then B if A is unacceptable for store, offline or security reasons. Do not start building authenticated feature screens until one option passes all mandatory spike checks.

Mandatory checks for the selected option:

1. Password sign-in, 2FA, lockout, refresh, `/api/auth/me` and logout work.
2. A session survives app restart only if the product requires it, and is cleared on logout.
3. Requests reach `/api/*` with correct authorization and CSRF behavior.
4. `/ws/hdp`, `/ws/ers` and `/ws/automation/runs/{run_id}` connect and reconnect.
5. Integrations under `/integrations/` load in their host without unsafe navigation or privilege escalation.
6. HTTPS certificate validation works; local HTTP behavior is explicitly allowed or rejected by policy.
7. External links open outside the trusted WebView.
8. No credential appears in logs, URLs, analytics, crash reports or local storage.

### 6.3 Mobile token flow if Option B is selected

The current OAuth support is useful, but its MCP-delegated audience and scopes are not automatically a replacement for normal app sessions. A first-party mobile flow requires a security design covering:

- Public native client registration with an app-owned redirect, preferably an HTTPS app link or reverse-domain custom scheme.
- PKCE S256 with a high-entropy verifier.
- System browser or secure native authentication session, not an embedded password page.
- Token audience, type and scopes accepted by normal resident/admin routes.
- Access-token lifetime, refresh-token rotation and reuse detection.
- Keychain/Keystore storage for refresh tokens only.
- Bearer tokens in memory only.
- WebSocket authorization without putting long-lived tokens in URLs.
- Logout and server-side revocation.
- Account and server isolation.

Do not reuse an MCP token for app routes unless the backend explicitly supports it and the security review approves it.

### 6.4 Server identity

Store a normalized server profile, not just a URL string:

```ts
type ServerProfile = {
  id: string;
  displayName: string;
  baseUrl: string;
  discoveredAt?: string;
  lastConnectedAt?: string;
  certificatePolicy: 'system';
  authMode: 'server-origin-cookie' | 'mobile-token';
};
```

Rules:

- Accept only `https:` by default.
- If local `http:` is allowed, require an explicit local-network warning and never use it for remote access.
- Reject usernames, passwords, query strings and fragments in the server URL.
- Normalize trailing slashes and default ports.
- Verify the server with a health or metadata endpoint before showing sign-in.
- Never trust a discovery result until the user confirms it and the app verifies it.
- Separate cached data and credentials by server profile and user.

### 6.5 Target server bootstrap and validation

The selected HomeNavi server should tell the app how to connect and which sign-in methods are available. Do not hard-code Google availability, feature flags, server name or API compatibility into the mobile app.

#### Startup sources

Resolve the target server in this order:

1. A server profile already saved on the device.
2. A managed or preconfigured server URL supplied by the mobile build configuration, if the product supports managed builds.
3. A server selected from local discovery.
4. A server URL entered manually.

A build-time server is only a default. It must not bypass validation, TLS checks or sign-in.

#### Public bootstrap endpoint

Add a public, cacheable, read-only endpoint:

```http
GET /api/mobile/bootstrap
Accept: application/json
```

Route it through the API gateway with `access: public`. It must not require a session and must not return user, home, device or secret data.

Example response:

```json
{
  "schema": "homenavi.mobile.bootstrap.v1",
  "server": {
    "id": "stable-public-installation-id",
    "name": "Home",
    "version": "1.2.3",
    "api_version": "1",
    "min_mobile_app_version": "1.0.0"
  },
  "origin": {
    "canonical_url": "https://home.example.com",
    "allowed_ports": [443],
    "local_http_allowed": false
  },
  "auth": {
    "password": {
      "enabled": true,
      "signup_enabled": false,
      "password_reset_enabled": true
    },
    "google": {
      "enabled": true,
      "start_path": "/api/auth/oauth/google/login"
    },
    "two_factor": {
      "methods": ["email", "totp"]
    },
    "mobile_session_mode": "server-origin-cookie"
  },
  "features": {
    "local_discovery": true,
    "dashboard_mobile_layout": true,
    "automation_manual_run": true
  },
  "links": {
    "privacy_policy": "https://home.example.com/privacy",
    "support": "https://home.example.com/support"
  }
}
```

Implementation notes:

- Generate `server.id` once per installation and keep it stable. It is used to separate cached data and to detect when a familiar URL now points to a different installation.
- Set `canonical_url` from configured public host settings or trusted forwarded headers, consistent with the existing OAuth/MCP public-URL handling.
- Mark Google `enabled` only when the server has a complete Google configuration.
- Expose only feature flags required by the app. Do not expose environment variable names, secrets, internal service URLs or client secrets.
- Add response caching for a short time, such as one minute, and include `Cache-Control`.
- Rate-limit the endpoint like other public metadata routes.
- Version the schema so older apps can fail clearly when the server is incompatible.

#### Server validation endpoint

The bootstrap response is enough for basic validation, but add a dedicated endpoint if the app must show readiness beyond public metadata:

```http
GET /api/mobile/validate
Accept: application/json
```

It should return only public, non-sensitive readiness information:

```json
{
  "schema": "homenavi.mobile.validation.v1",
  "ok": true,
  "server_id": "stable-public-installation-id",
  "checks": {
    "gateway": "ok",
    "auth": "ok",
    "mobile_bootstrap": "ok"
  },
  "compatible": true
}
```

Rules:

- Do not expose database, broker, internal host or dependency-level errors to unauthenticated callers.
- Use `503` if required public services are unavailable.
- Do not call this endpoint repeatedly in the background; use it during setup, server switch and explicit retry.
- After sign-in, use authenticated health and capability checks for deeper diagnostics.

Client validation flow:

1. Normalize and validate the URL locally.
2. Request `/api/mobile/bootstrap` with a short timeout.
3. Confirm the schema, server ID, version and compatibility.
4. Check that the final origin matches the normalized URL or approved canonical URL.
5. Optionally request `/api/mobile/validate`.
6. Save the server profile only after validation succeeds.
7. Show only sign-in options returned by bootstrap.

Map errors to user-facing messages:

| Condition | Message direction |
| --- | --- |
| Invalid URL | Explain the required URL format inline. |
| DNS failure | The server name could not be found. |
| TLS failure | The secure connection could not be verified. |
| Timeout | The server did not respond. |
| Non-HomeNavi response | This address is not a HomeNavi server. |
| Unsupported schema/version | Update the app or server. |
| Server unavailable | HomeNavi is reachable but not ready. Try again later. |

### 6.6 Sign-in methods from the target server

The app must support the server's configured methods instead of assuming every server supports all of them.

#### Password sign-in

Password sign-in is straightforward if the selected origin/auth approach can receive and preserve the server session:

1. Show password fields only when `auth.password.enabled` is true.
2. Call the existing `/api/auth/login/start` endpoint.
3. If 2FA is required, call `/api/auth/login/finish`.
4. Handle lockout and administrator lock responses.
5. Fetch `/api/auth/me`.
6. Save only approved session/credential material.

The difficulty is not the form or API call. It is ensuring that the app-hosted WebView, REST requests, WebSockets and integrations all share a valid session for the selected server. The current web app uses HttpOnly `SameSite=Strict` cookies and relative same-origin URLs.

#### Google sign-in

Google sign-in is configured per HomeNavi server through that server's Google OAuth client ID, secret and redirect URL. The current flow starts at `/api/auth/oauth/google/login` and Google returns to `/api/auth/oauth/google/callback`; the backend then redirects to the frontend.

Google is feasible, but it needs explicit mobile handling:

1. Show **Continue with Google** only when bootstrap says Google is enabled.
2. Start the flow through the selected server, not directly from a hard-coded Google client in the app.
3. Use a supported system browser or native authentication session. Do not ask the user to enter Google credentials in an embedded WebView.
4. Return to the app through an approved app link or custom redirect.
5. Ensure the session is created for the same server profile that started the flow.
6. Validate `state`, handle cancellation, account lock, email conflict and token failures.
7. Close the external browser and restore the app to the signed-in state.

Backend changes likely needed for a mobile-safe Google flow:

- A mobile-specific start endpoint, for example:

  ```http
  GET /api/auth/oauth/google/mobile/start?return_to=<approved-app-redirect>
  ```

- Server-side allowlisting of the mobile return URI. Never redirect to an arbitrary `return_to` value.
- A short-lived, one-time mobile login result or authorization code after the Google callback.
- A mobile exchange endpoint that converts that one-time result into the approved app session or token.
- PKCE or equivalent binding between the app's start request and exchange request.
- Expiry, replay protection and audit logging.

If Option A, the server-origin web UI, is selected and the WebView can safely share the server session after the Google redirect, some of these backend changes may be unnecessary. This must be proven on both iOS and Android.

#### Session approach

The selected approach must work identically after password and Google sign-in:

- Option A: the WebView loads the selected HomeNavi origin and keeps existing cookie behavior if the security spike proves it.
- Option B: the server issues approved first-party mobile credentials; access tokens stay in memory and refresh credentials are stored securely.

The bootstrap response should state the server's supported mobile session mode. The app must not choose a mode the server does not support.

### 6.7 Local-network discovery

Discovery is optional. Manual URL entry must always work.

Yes, auto LAN discovery needs backend or deployment work. A mobile app cannot reliably discover HomeNavi unless the server or its local edge advertises a discoverable service.

#### Discovery protocol

Use DNS-SD over mDNS unless the spike finds a better supported option.

Recommended service:

```text
_homenavi._tcp.local
```

Recommended TXT records:

```text
v=1
id=<stable-public-installation-id>
name=<url-safe-home-name>
scheme=https
port=443
path=/
```

Rules:

- TXT data must be non-sensitive and short.
- Do not include tokens, user names, email addresses, device data, internal service URLs or secrets.
- The app treats TXT data as a hint, then validates through `/api/mobile/bootstrap`.
- If the advertised server ID does not match bootstrap, reject or warn.
- Do not trust a discovered server because it is on the same Wi-Fi.

#### Backend and deployment work

1. Choose which component advertises the service:
   - Edge/Nginx host for Docker Compose installs.
   - A small dedicated discovery sidecar.
   - The API gateway, if host-network multicast is available.
   - A Kubernetes-aware mechanism for Helm installs, if supported.
2. Add configuration:
   - Enable or disable discovery.
   - Advertised display name.
   - Advertised HTTPS port.
   - Optional advertised path.
3. Generate a stable public installation ID shared with bootstrap.
4. Document networking requirements:
   - mDNS uses UDP port 5353 and multicast.
   - Docker bridge networks and Kubernetes pod networks may not forward multicast.
   - Host networking or an LAN-attached advertiser may be required.
5. Add health and logging for the advertiser without logging client information unnecessarily.
6. Document how to disable discovery.

#### Mobile implementation

1. On iOS, add the local-network usage text and declare `_homenavi._tcp` in `NSBonjourServices`.
2. On Android, use the platform network-service discovery API or a vetted plugin and request only required permissions.
3. Start discovery only after the user taps **Find on local network**.
4. Limit discovery to a short timeout, show results incrementally and allow cancellation.
5. Handle permission denied, no results, multiple servers, duplicate names, guest Wi-Fi and network changes.
6. Validate the selected result with bootstrap and validation endpoints.
7. Save the server profile only after the user confirms the server.

### 6.8 Navigation and routing

Keep existing web routes:

| Mobile tab | Initial route | Existing routes to support |
| --- | --- | --- |
| Home | `/` | Dashboard widget routes and weather details where applicable |
| Devices | `/devices` | `/devices/:deviceId`, `/groups`, `/groups/:groupId` |
| Map | `/map` | Map device links and room selection state |
| Automations | `/automation` | `/automation/:workflowId` |
| More | Recommended new `/more` | `/apps/:integrationId/*`, `/admin/integrations`, `/users`, `/profile`, `/about` |

Devices and Groups should be presented as a segmented control under Devices. `/groups` must open Devices with the Groups segment selected. Tapping the Devices tab from another tab opens the Devices segment, matching the latest wireframe behavior.

Use URLs for selected state that users may share or return to. Sheets for item details may be modal UI but should also have route equivalents for deep links where needed.

### 6.9 Mobile detection

Do not show the mobile shell based only on viewport width. Use:

1. A trusted native-platform flag from the selected container, and
2. An optional explicit web preview flag for development.

Narrow desktop-browser windows should continue using the existing web behavior unless the product deliberately expands mobile-web support.

## 7. Proposed Code Structure

Use the existing frontend source as the base and add a mobile presentation layer:

```text
frontend/src/mobile/
  MobileApp.jsx
  MobileShell.jsx
  MobileRoutes.jsx
  platform/
    mobilePlatform.js
    safeArea.js
    nativeBridge.js
    secureStorage.js
    network.js
  theme/
    mobileTokens.css
    mobileBase.css
  navigation/
    BottomTabs.jsx
    ScrollAwareTopBar.jsx
    useScrollDirection.js
    mobileRouteMap.js
  onboarding/
    ServerSetupScreen.jsx
    ServerDiscoveryList.jsx
    SignInScreen.jsx
    AccessUnavailableScreen.jsx
    SessionExpiredScreen.jsx
    serverProfileStore.js
    serverUrl.js
  states/
    ConnectivityBanner.jsx
    ScreenSkeletons.jsx
    CommandErrorNotice.jsx
    MobileToast.jsx
    EmptyState.jsx
  home/
    MobileDashboard.jsx
    MobileDashboardEditor.jsx
    MobileWidgetFrame.jsx
    mobileDashboardModel.js
  devices/
    MobileDevicesScreen.jsx
    MobileDeviceCard.jsx
    MobileDeviceSheet.jsx
    MobileDeviceFilters.jsx
    deviceViewModel.js
  groups/
    MobileGroupsList.jsx
    MobileGroupCard.jsx
    MobileGroupSheet.jsx
    groupViewModel.js
  map/
    MobileMapScreen.jsx
    MobileFloorplan.jsx
    roomSummaryModel.js
  automations/
    MobileAutomationsScreen.jsx
    MobileAutomationCard.jsx
    MobileAutomationSheet.jsx
    automationViewModel.js
  more/
    MobileMoreScreen.jsx
    mobileMoreItems.js
```

Equivalent `.test.js` or `.test.jsx` files should sit beside the modules they test, following existing frontend conventions.

### 7.1 Shared logic to extract

Before building duplicate logic, extract stable shared helpers from existing desktop components:

- Device capability, input and favorite-field resolution from [DeviceTile.jsx](../frontend/src/components/Devices/DeviceTile.jsx).
- Group compatible-control logic from [Groups.jsx](../frontend/src/components/Groups/Groups.jsx) and `utils/groupControls`.
- Map metadata readers from [mapErsMeta.js](../frontend/src/components/Map/mapErsMeta.js).
- Dashboard document parsing and serialization from [dashboardLayoutModel.js](../frontend/src/components/Home/Dashboard/dashboardLayoutModel.js).
- Widget registry lookup from [widgetRegistry.js](../frontend/src/components/Home/Dashboard/widgetRegistry.js).

Refactors must keep existing web tests green.

## 8. View Models

View models adapt backend data for mobile components. They must preserve original IDs and raw source objects for commands and navigation.

### 8.1 Device view model

```ts
type MobileDevice = {
  key: string;
  ersId?: string;
  hdpId?: string;
  commandDeviceId: string;
  name: string;
  roomId?: string;
  roomName?: string;
  tags: Array<{ id: string; name: string; slug?: string }>;
  protocol?: string;
  online: boolean | null;
  lastSeenAt?: string;
  stateUpdatedAt?: string;
  availability: 'available' | 'offline' | 'unavailable' | 'unknown' | 'configuration-incomplete';
  power: 'on' | 'off' | 'unknown' | 'not-supported';
  favoriteFields: Array<{
    key: string;
    label: string;
    displayValue: string;
    unit?: string;
    source: 'state' | 'capability';
  }>;
  primaryControl?: MobileControl;
  detailControls: MobileControl[];
  pendingCommand?: PendingCommand;
  lastCommandError?: CommandError;
  raw: unknown;
};
```

Mapping rules:

1. Merge ERS and Device Hub data using the existing inventory merge logic in [useErsInventory.js](../frontend/src/hooks/useErsInventory.js).
2. Resolve the command target with the existing device identity utility.
3. Determine favorite keys from `meta.map.favorite_fields`, then the existing default metric priority.
4. Format values with existing state-format helpers and capability units.
5. Use `—` only when a value is unavailable; do not invent values.
6. Expose a card power switch only for a writable binary power capability.
7. Expose details for every device, even when no controls are available.

### 8.2 Control model

```ts
type MobileControl = {
  id: string;
  label: string;
  property: string;
  kind: 'toggle' | 'slider' | 'number' | 'select' | 'color' | 'readonly';
  value: unknown;
  min?: number;
  max?: number;
  step?: number;
  exceptions?: number[];
  options?: Array<{ value: string; label: string }>;
  unit?: string;
  disabledReason?: 'offline' | 'unavailable' | 'pending' | 'readonly' | 'permission' | 'requires-power';
  raw: unknown;
};
```

Rules:

- Use [DeviceControlRenderer.jsx](../frontend/src/components/common/DeviceControlRenderer/DeviceControlRenderer.jsx) and its utilities as the source of truth for control type, ranges and exclusions.
- Brightness may be 0–254 or another range. Do not assume percentages unless a presentation layer explicitly maps it.
- Color temperature may use mireds, Kelvin or adapter-specific units. Display with the capability unit or a tested conversion.
- Slider commits should be throttled or committed on release to avoid command flooding.

### 8.3 Group view model

```ts
type MobileGroup = {
  id: string;
  name: string;
  description?: string;
  memberDevices: MobileDevice[];
  memberCount: number;
  powerSummary: {
    on: number;
    off: number;
    unavailable: number;
    unknown: number;
    controllable: number;
  };
  aggregatePower: 'on' | 'off' | 'mixed' | 'unknown' | 'not-supported';
  sharedControls: MobileControl[];
  rooms: string[];
  raw: unknown;
};
```

Rules:

- Do not count unavailable or unknown members as off.
- Use a mixed state when controllable members differ.
- Show group power only if at least one member supports compatible power control.
- If some members are unavailable, explain the scope before sending a group command.
- Show individual member controls in the group sheet.

### 8.4 Room view model

```ts
type MobileRoom = {
  id: string;
  name: string;
  geometry?: Array<{ x: number; y: number }>;
  devices: MobileDevice[];
  temperature?: { value: number; unit: string; sourceDeviceId: string; updatedAt?: string };
  lightsOn?: number;
  raw: unknown;
};
```

Rules:

- Use `room.meta.map.points` for room geometry.
- Use `device.meta.map.x/y` for placements.
- Use temperature only when a defined source exists, such as a room-level setting or a selected temperature sensor.
- If multiple temperature sensors exist, define a rule before showing one value.
- Count lights only from devices that can be reliably classified as lights and have known power state.

### 8.5 Automation view model

```ts
type MobileAutomation = {
  id: string;
  name: string;
  enabled: boolean;
  triggerSummaries: string[];
  canRunManually: boolean;
  actionSummaries: string[];
  latestRun?: {
    id: string;
    status: string;
    startedAt: string;
    finishedAt?: string;
    error?: string;
  };
  raw: unknown;
};
```

Rules:

- Parse triggers and actions from the graph definition.
- Treat an automation as manually runnable only if it is enabled and contains `trigger.manual`.
- Get last-run information from runs, not from a static workflow field.
- Use cron-derived schedule text only when the expression can be explained correctly; otherwise show `Scheduled`.
- A successful run request means the run was queued, not completed.

### 8.6 Dashboard view model

```ts
type MobileDashboard = {
  dashboardId: string;
  layoutVersion: number;
  items: Array<{
    instanceId: string;
    widgetType: string;
    settings: Record<string, unknown>;
    order: number;
  }>;
  catalog: unknown[];
  rawDoc: unknown;
};
```

Rules:

- Preserve widget instances and their settings.
- Derive mobile order from the one-column layout if present, otherwise from existing layout priority.
- Edit only the mobile layout unless product explicitly chooses to change desktop layouts.
- Save through existing version conflict handling.
- Do not lose unknown widget types or settings.

## 9. Design System Implementation

### 9.1 Tokens

Create mobile CSS variables using the existing HomeNavi palette in [colors.css](../frontend/src/colors.css), with the wireframe's slight refinements from [dark.css](mobile-wireframe/dark.css):

| Token | Initial value | Use |
| --- | --- | --- |
| `--hn-mobile-bg` | `#242e3a` | App background and status area |
| `--hn-mobile-surface` | `#2f3c49` | Standard card surface |
| `--hn-mobile-surface-deep` | `#283540` | Inputs and recessed panels |
| `--hn-mobile-border` | `rgba(165, 185, 196, .25)` | Borders |
| `--hn-mobile-text` | `#f0f3f4` | Primary text |
| `--hn-mobile-muted` | `#bdcbd0` | Secondary text |
| `--hn-mobile-primary` | `#39aa79` | Primary action and selected state |
| `--hn-mobile-primary-light` | `#b6f7c1` | Links and accents on dark surfaces |
| `--hn-mobile-primary-surface` | `#315a4d` | Selected and primary-tinted surfaces |
| `--hn-mobile-warm` | `#f2d89e` | Light/weather accents |

Additional tokens:

- Spacing: 4, 8, 12, 16, 20, 24 and 32 px.
- Radius: 10, 12, 14, 18, 20 and 27 px.
- Minimum target: 44 × 44 CSS px on iOS-style controls; test Android targets at 48 dp equivalent.
- Motion durations: 120 ms, 200 ms and 300 ms.
- Blur levels for top bar, cards and bottom navigation, with opaque fallbacks.

### 9.2 Typography

- Keep the existing HomeNavi logo typography and wordmark treatment.
- Use system UI fonts for app text unless the product chooses a bundled font.
- Support Dynamic Type/large text by avoiding fixed-height text containers.
- Test long names, German/Hungarian labels and large text before finalizing layouts.

### 9.3 Surfaces

- Use the restrained frosted style shown in the wireframe.
- Keep text on sufficiently opaque surfaces.
- Disable or reduce blur for `prefers-reduced-transparency` and unsupported platforms.
- Avoid color as the only state signal.

## 10. Implementation Phases

Each phase has deliverables, tasks and exit criteria. Do not start feature work in Phase 3 until Phase 1 has selected the origin/authentication approach.

## Phase 0: Alignment and Technical Baseline

### Deliverables

- Approved wireframe direction.
- Decision issues for container, origin/auth, discovery and first-release scope.
- Device test matrix.
- Baseline web test results.

### Tasks

1. Review the [wireframe](mobile-wireframe/index.html) with product, design and engineering.
2. Confirm five-tab navigation: Home, Devices, Map, Automations and More.
3. Confirm Groups as a Devices segment.
4. Confirm which More destinations ship in release 1.
5. Inventory every sidebar destination, including dynamic integrations and admin-only items.
6. Choose minimum supported iOS and Android versions.
7. Choose test devices: small iPhone, large iPhone, small Android, large Android and one tablet if supported.
8. Run existing frontend tests and lint to establish a baseline.
9. Create a dependency-review checklist for any proposed mobile packages.

### Exit criteria

- Release scope is written and approved.
- Every current sidebar destination has a mobile destination or explicit non-support decision.
- Baseline test failures, if any, are recorded before mobile work starts.

## Phase 1: Container, Origin and Security Spikes

### Deliverables

- Minimal iOS and Android shells.
- Spike report comparing origin/auth options.
- Security review sign-off for the chosen approach.

### Tasks

1. Create disposable spike branches for Option A and, if needed, Option B.
2. Build a WebView shell on iOS and Android.
3. Add a native launch screen using the slate background and HomeNavi mark.
4. Implement minimal server URL entry and bootstrap validation, including Google availability.
5. Test password sign-in and Google sign-in on both platforms.
6. Test the full sign-in path, including 2FA and lockout responses.
7. Test refresh after background/resume and app relaunch.
8. Test logout and verify that credentials are cleared.
9. Test REST, ERS WebSocket, MQTT-over-WebSocket and automation run streams.
10. Test integration hosting through `/apps/:integrationId/*` and `/integrations/`.
11. Test external links, deep links and file uploads.
12. Test HTTPS, invalid certificates and optional local HTTP.
13. Measure startup time and memory on low-end devices.
14. Write a decision record with evidence and unresolved risks.

### Exit criteria

- All mandatory checks in [Section 6.2](#62-decision-record-app-origin-and-authentication) pass for the selected option.
- Required backend changes are listed and approved.
- No feature UI is built on an unproven auth/origin approach.

## Phase 2: Platform Foundation

### Deliverables

- Production-ready mobile project structure.
- Mobile runtime/platform abstraction.
- CI builds for debug iOS and Android artifacts.

### Tasks

1. Add the approved native container and pin compatible versions.
2. Add scripts such as `mobile:sync`, `mobile:ios`, `mobile:android`, `mobile:build` and `mobile:test`; exact names depend on the selected tool.
3. Configure app IDs, display name, icons, launch assets and splash assets.
4. Configure allowed navigation hosts and external-link handling.
5. Add `mobilePlatform.js` with:
   - `isNativeMobile()`
   - `getPlatform()`
   - `getSafeAreaInsets()`
   - `openExternalUrl(url)`
   - `getNetworkStatus()`
   - lifecycle subscriptions for foreground/background
6. Add secure storage abstraction. Store only data approved by the security design.
7. Add environment-specific configuration without hard-coding a development server into production builds.
8. Add CI jobs that build unsigned or development-signed artifacts.
9. Add crash/error reporting only after privacy review; scrub URLs and credentials.

### Exit criteria

- Clean checkout can build iOS and Android debug apps.
- Web build remains unchanged.
- App launches to a native splash and then a placeholder branded state.

## Phase 3: Onboarding and Authentication

Use the wireframe's **Preview connection & sign in** screens as the layout reference.

### Deliverables

- Target-server bootstrap and validation endpoints.
- Server setup screen.
- Optional discovery results.
- Password and Google sign-in according to server bootstrap.
- Sign-in, 2FA, lockout, session-expired and access-unavailable screens.
- Server profile storage.

### Tasks

1. Implement backend bootstrap and validation endpoints from [Section 6.5](#65-target-server-bootstrap-and-validation):
   - Add response types and schema version.
   - Add the stable public installation ID.
   - Derive the canonical public URL safely.
   - Report password, Google, 2FA and mobile session capabilities.
   - Add gateway routes with `access: public`.
   - Add rate limiting and short cache headers.
   - Add tests proving secrets and private data are absent.
2. Implement `serverUrl.js`:
   - Trim input.
   - Parse with URL APIs.
   - Accept `https:`; optionally accept `http:` only under the approved local policy.
   - Reject credentials, query strings and fragments.
   - Normalize trailing slash.
3. Implement server validation:
   - Fetch `/api/mobile/bootstrap`.
   - Optionally fetch `/api/mobile/validate`.
   - Apply a timeout.
   - Check schema, server ID, canonical origin and compatibility.
   - Show actionable errors for DNS, TLS, timeout, wrong server and unsupported version.
4. Implement server profile storage, keyed by stable server ID.
5. Implement optional local discovery from [Section 6.7](#67-local-network-discovery).
6. Render sign-in methods from bootstrap:
   - Password form only when enabled.
   - Google button only when enabled.
   - Signup or reset links only when enabled and supported on mobile.
7. Reuse existing password login logic where possible:
   - Login start.
   - 2FA finish.
   - Lockout and admin-lock messages.
   - Get current user.
8. Implement Google sign-in from [Section 6.6](#66-sign-in-methods-from-the-target-server):
   - System browser or native authentication session.
   - Approved app return URI.
   - Server-bound state and one-time completion.
   - Cancellation and error mapping.
9. Add a mobile 2FA screen or sheet using existing API behavior.
10. Add show/hide password with a correctly labeled control.
11. Add forgot-password only if it uses the existing reset API correctly and has an approved mobile flow.
12. Add session-expired and access-unavailable screens.
13. Add sign-out with confirmation.
14. Clear account-specific caches on sign-out, account switch and server switch.
15. Do not show the bottom navigation on onboarding or blocking auth screens.

### Acceptance criteria

- Invalid URLs show inline errors, not browser-native popups.
- A non-HomeNavi or incompatible server is rejected before sign-in.
- The app shows only sign-in methods enabled by the selected server.
- Password and Google sign-in produce the same signed-in state for the selected server.
- Discovery can be cancelled and manual entry remains available.
- A user can sign in, close the app, reopen it and land in the correct state according to the approved session policy.
- Signing out prevents data from the previous account or server being shown.
- Unauthorized responses show the access screen without protected content.

### Tests

- URL parser unit tests.
- Backend tests for bootstrap and validation schema, auth-method flags, public access and absence of secrets.
- Validation timeout and error mapping tests.
- Auth flow component tests for success, 2FA, lockout, invalid credentials and network failure.
- Google flow tests for success, cancellation, invalid state, replay, account lock and email conflict.
- Discovery tests for no result, multiple results, mismatched server ID and permission denial.
- Cache isolation tests across server and account changes.
- Native tests for secure storage and lifecycle restore.

## Phase 4: Mobile Shell and Navigation

Use the persistent shell in every non-onboarding wireframe screen.

### Deliverables

- `MobileShell`.
- Bottom tab bar.
- Scroll-aware top bar.
- Route mapping and active tab state.
- Toast, banner and modal sheet primitives.

### Tasks

1. Render the mobile shell only when the native mobile flag is active.
2. Keep the status area opaque and matched to the background.
3. Implement a compact `homenavi.` top bar that:
   - Is visible at top.
   - Hides fully while scrolling down.
   - Reappears while scrolling up.
   - Does not cover focused content.
   - Has no animation with reduced motion.
4. Implement the floating bottom tab bar:
   - Icons and text labels.
   - `aria-current="page"` on selected tab.
   - Safe-area bottom padding.
   - Content padding so no item is hidden.
5. Implement route mapping from [Section 6.8](#68-navigation-and-routing).
6. Implement the Devices/Groups segmented control and `/groups` compatibility.
7. Implement More:
   - Map shortcut.
   - Integrations from the existing registry.
   - People/users when permitted.
   - Profile and settings.
   - Admin integrations when admin.
   - About.
8. Handle Android hardware back:
   - Close sheet first.
   - Then close filters or edit mode if applicable.
   - Then navigate back.
   - Exit only from the root of the stack.
9. Add a toast system:
   - Top position below status area.
   - High contrast.
   - Success, info and error variants.
   - Screen-reader live region.
   - No essential information only in toast.

### Acceptance criteria

- All tabs navigate correctly with touch, keyboard and screen reader.
- Existing deep links open the correct mobile tab.
- Bottom navigation never overlaps the last interactive item.
- Top bar does not leave a visible gap or partial bar when hidden.

## Phase 5: Data Adapters and State Infrastructure

### Deliverables

- Mobile view-model adapters.
- Shared query and realtime hooks.
- Connectivity and freshness model.
- Command lifecycle model.

### Tasks

1. Create adapters from existing hooks/services:
   - `toMobileDevice`
   - `toMobileGroup`
   - `toMobileRoom`
   - `toMobileAutomation`
   - `toMobileDashboard`
2. Add fixture tests using realistic backend payloads, not the prototype mock objects.
3. Create a connectivity model:
   - Browser/native network state.
   - Server reachability.
   - Realtime socket status.
   - Last successful refresh time per resource.
4. Create a freshness formatter:
   - `Updated just now`
   - `Updated 5 min ago`
   - `Last update unknown`
5. Create a command lifecycle state:
   - `idle`
   - `sending`
   - `queued`
   - `confirmed`
   - `failed`
   - `timed-out`
6. Correlate command responses with command results and state updates.
7. Roll back optimistic UI only if optimistic UI is used; preferred behavior is pending until confirmed.
8. Add retry semantics:
   - Retry the same intended state.
   - Generate a new correlation ID per attempt.
   - Do not repeat stale commands automatically after reconnect.
9. Add resume behavior:
   - Refresh session if needed.
   - Reconnect sockets.
   - Refetch inventory/state when stale.
10. Add cache keys that include server ID and user scope.

### Acceptance criteria

- Adapters preserve IDs needed for commands and navigation.
- Device state from realtime and REST is merged without flicker or regression to older data.
- Offline and stale states use real timestamps.
- A command is never displayed as successful solely because the request was accepted.

## Phase 6: Loading, Empty, Offline and Error States

Use the wireframe state previews as the visual reference.

### Deliverables

- Route-specific skeletons.
- Offline/stale banner.
- Empty states.
- Command error notices.
- Unauthorized and server-unreachable screens.

### Tasks

1. Implement skeletons:
   - Home: heading, weather-sized card and widget cards.
   - Devices: search, filter chips and device cards.
   - Map: floor plan and room cards.
   - Automations: search, filters and automation cards.
2. Include a visually hidden `role="status"` loading message.
3. Use static skeletons with reduced motion.
4. Implement offline banner:
   - `Offline`
   - Explanation that last-known data is shown.
   - Real `Updated ...` text or `Last update unknown`.
   - Retry/reconnect action when appropriate.
5. Disable device, group and automation writes while offline.
6. Mark weather as last known or unavailable when its data is stale.
7. Implement command error:
   - Explain that the command failed or timed out.
   - State whether the last confirmed state is unchanged.
   - Provide **Try again**.
   - Keep focus stable.
8. Implement empty states:
   - No devices.
   - No groups.
   - No rooms/map.
   - No automations.
   - No filter results with **Clear filters**.
9. Implement unauthorized behavior:
   - Do not render cached protected data after a permission failure.
   - Offer switch account or server.

### Acceptance criteria

- Every async screen has loading, success, empty and failure states.
- Reduced-motion users see no pulsing.
- Offline controls cannot send commands.
- Error messages are readable by screen readers and do not rely on color.

## Phase 7: Home Dashboard

Reference the wireframe Home tab and **Edit dashboard** mode.

### Deliverables

- Mobile dashboard viewer.
- Mobile widget wrappers.
- Mobile dashboard editor.
- Dashboard save and conflict behavior.

### Tasks

1. Load dashboard and catalog with the existing dashboard hooks.
2. Render widget instances in mobile order.
3. Wrap each existing widget in a mobile frame:
   - Consistent padding.
   - Header.
   - Loading/error boundary.
   - Unknown widget fallback.
4. Review each existing widget on phone widths:
   - Weather.
   - Device.
   - Device graph.
   - Quick controls.
   - Group controls.
   - Map.
   - Automation.
   - Integration iframe.
5. Implement Home summary:
   - Count only devices with known on state as on.
   - Show unavailable separately.
   - Avoid long phrases.
6. Implement edit mode:
   - **Edit dashboard** / **Done**.
   - Pause widget controls using `inert` or equivalent.
   - Show drag handle on each widget.
   - Show move up/down buttons as accessible alternatives.
   - Show remove action with undo or confirmation.
   - Show add-widget catalog, including already-added state where duplicates are not allowed.
   - Reset only after confirmation.
7. Implement drag:
   - Pointer capture.
   - Lifted ghost card that follows the finger.
   - Clamp ghost within the screen.
   - Auto-scroll near edges.
   - Drop indicator.
   - Cancel restores order.
   - Respect reduced motion.
8. Save changes:
   - Debounce writes.
   - Use `layout_version`.
   - Handle version conflicts with reload/merge prompt.
   - Preserve instances, settings and non-mobile layouts.
9. Add mobile layout migration rules if the one-column layout is missing.

### Acceptance criteria

- Existing dashboard data renders on mobile without losing widgets.
- Controls cannot be toggled accidentally during editing.
- Drag and arrow-button reordering produce the same saved order.
- Desktop layouts are unchanged unless the product explicitly chooses synchronization.

### Tests

- Dashboard adapter fixtures.
- Reordering reducer tests.
- Conflict handling tests.
- Component tests for edit mode, add, remove, reset and inert controls.
- Device tests for drag and scrolling.

## Phase 8: Devices

Reference the wireframe Devices tab, filters and device sheet.

### Deliverables

- Device list.
- Search and filters.
- Compact device cards.
- Device control sheet.
- Device detail route integration.

### Tasks

1. Build `MobileDevicesScreen`:
   - Page title.
   - Devices/Groups segment.
   - Search.
   - Room quick chips.
   - Filter button with active count.
   - Results count.
2. Build filters:
   - Room.
   - Protocol.
   - Tag.
   - Power state.
   - Availability.
   - Clear all.
3. Build `MobileDeviceCard`:
   - Icon.
   - Name.
   - Status and room.
   - Up to two favorite fields by default.
   - Separate power switch when available.
   - Separate details target.
4. Make cards compact enough for long lists while keeping readable values.
5. Build `MobileDeviceSheet`:
   - Name, room and device type.
   - Power control.
   - Capability controls from existing renderer.
   - Read-only metrics.
   - Recent history if supported by history APIs.
   - Pending and error states.
   - Link to full device detail page.
6. Disable controls when the device is offline, unavailable, permission-limited or pending.
7. Explain disabled controls, such as `Turn on this light to adjust brightness`, only when the capability actually requires power on.
8. Debounce or commit-on-release for sliders.
9. Preserve search focus and cursor during realtime updates.
10. Virtualize the list if performance testing shows it is needed.

### Acceptance criteria

- A home with at least 100 devices remains responsive.
- Favorite fields match configured metadata.
- Controls use actual capability ranges and units.
- Opening and closing a sheet returns focus to the originating card.

### Tests

- Search and combined filters.
- Card rendering for unavailable, offline, pending and error states.
- Capability range mapping.
- Slider commit behavior.
- Sheet keyboard, Escape and Android back behavior.

## Phase 9: Groups

Reference the wireframe Devices → Groups segment and group sheet.

### Deliverables

- Group list.
- Group cards.
- Group sheet.
- Compatible group controls.

### Tasks

1. Load groups from ERS.
2. Resolve members to merged device view models.
3. Compute power summaries:
   - On.
   - Off.
   - Unavailable.
   - Unknown.
   - Controllable.
4. Render aggregate state:
   - On.
   - Off.
   - Mixed.
   - Unknown.
   - Not supported.
5. Implement group card:
   - Separate group power control.
   - Separate details target.
   - Summary like `2 of 3 on`.
   - Member names or icons when space permits.
6. Implement group sheet:
   - Group power.
   - Compatible shared controls.
   - Individual member controls.
   - Member availability.
7. Before group commands, decide behavior for unavailable members:
   - Disable command, or
   - Send to available members with clear disclosure.
8. Track each member command result separately.

### Acceptance criteria

- Mixed groups never appear as off.
- Unavailable members are not counted as off.
- Group commands report partial success and failure accurately.

## Phase 10: Map

Reference the wireframe Map tab.

### Deliverables

- Mobile map viewer.
- Room selection.
- Room summaries.
- Room device list.

### Tasks

1. Reuse map hydration and geometry utilities.
2. Render actual room polygons in a responsive SVG.
3. Support pinch-zoom and pan, with buttons for zoom in, zoom out and reset.
4. Make rooms selectable by tap and keyboard.
5. Give each room an accessible name and selected state.
6. Show device markers when placement exists.
7. Show room summary only when data is available:
   - Temperature.
   - Lights on.
   - Device count.
8. Render selected room devices using `MobileDeviceCard`.
9. Handle no map geometry with a room list fallback.
10. Keep map editing on the existing web/editor experience until a mobile editor is designed.

### Acceptance criteria

- Room geometry matches the web map.
- Room temperature and lights-on counts are derived from real state using documented rules.
- Users can access rooms without pinch gestures.

## Phase 11: Automations

Reference the wireframe Automations tab and automation detail sheet.

### Deliverables

- Automation list.
- Filters.
- Automation sheet.
- Run status display.

### Tasks

1. Load workflows.
2. Parse graph definitions into triggers and actions.
3. Load recent runs for visible items or on demand.
4. Build list filters:
   - Enabled/disabled.
   - Trigger type.
   - Search.
   - Tags only if a real backend tag source exists.
5. Build automation card:
   - Name.
   - Trigger summary.
   - Enabled switch.
   - Last run or no manual trigger.
   - Run button only enabled when manually runnable.
6. Build automation sheet:
   - Enabled state.
   - Trigger summaries.
   - Action summaries.
   - Recent runs.
   - Run now when allowed.
   - Link to full editor.
7. Implement manual run:
   - Use idempotency key if supported by the client.
   - Show `Queued`.
   - Subscribe to run stream.
   - Update to running, success or failure.
   - Show error details safely.
8. Keep graph editing in the existing editor for release 1 unless a mobile editor is approved.

### Acceptance criteria

- Disabled workflows cannot be run.
- Workflows without `trigger.manual` cannot be run.
- Last-run information comes from the runs API.
- Run status updates without manual refresh when the stream is available.

## Phase 12: More, Integrations, Profile and Administration

Reference the wireframe More tab.

### Deliverables

- More screen.
- Integration list and host.
- Profile/settings mobile layout.
- Admin entry points.

### Tasks

1. Load integrations using the same registry as the sidebar.
2. Show integration icons with the existing safe icon rules.
3. Open integrations through `/apps/:integrationId/*`.
4. Test integration iframe sizing, scrolling, keyboard and safe areas.
5. Show admin destinations only to admins.
6. Adapt profile and settings for phone width.
7. Add server/account section:
   - Current server.
   - Current user.
   - Switch server.
   - Sign out.
8. Add About details including app version, server version and build information.

### Acceptance criteria

- No sidebar destination disappears without a decision.
- Role-based visibility matches the web app.
- Integrations cannot navigate the trusted WebView to unapproved origins.

## Phase 13: Native Polish

### Deliverables

- Final splash screen.
- Icons.
- Platform behavior polish.
- Optional haptics.

### Tasks

1. Create iOS launch screen and Android splash assets.
2. Use a centered HomeNavi mark or wordmark on `#242e3a`.
3. Avoid placeholder UI, fake status bars or a visible color flash during handoff.
4. Hide native splash when the shell is ready, not after network requests.
5. Show the branded loading/onboarding state after splash.
6. Configure app icons and adaptive Android icons.
7. Add haptics only for confirmed meaningful actions and respect system settings.
8. Test notches, Dynamic Island, Android gesture navigation and landscape behavior.

### Acceptance criteria

- Cold start has no blank white or black flash.
- Startup does not wait indefinitely for the server.
- Splash and app background colors match.

## Phase 14: Accessibility, Performance and Security Hardening

### Accessibility tasks

1. Test VoiceOver and TalkBack on every primary flow.
2. Test large text and display zoom.
3. Test keyboard navigation where supported.
4. Test contrast for all text, controls and states.
5. Test reduced motion and reduced transparency.
6. Ensure drag/swipe/pinch actions have button alternatives.
7. Ensure sheets trap focus and restore focus.

### Performance tasks

1. Measure cold start, warm start and resume.
2. Measure dashboard and devices rendering with large data sets.
3. Profile realtime update frequency and avoid full-screen re-renders.
4. Lazy-load complex screens such as map and automation editor.
5. Check memory use with multiple integration iframes.

### Security tasks

1. Threat model server selection, discovery, auth, WebView navigation and integrations.
2. Validate TLS behavior and certificate errors.
3. Verify secure storage.
4. Verify logs and crash reports are scrubbed.
5. Verify cache isolation by server and account.
6. Verify external links and integration navigation restrictions.
7. Verify sign-out and token revocation.

## Phase 15: Release Readiness

### Tasks

1. Prepare privacy disclosures.
2. Prepare local-network permission text if discovery ships.
3. Prepare app-store screenshots from real or approved demo data.
4. Configure signing and provisioning without committing secrets.
5. Create internal beta builds.
6. Run beta with realistic homes.
7. Track crashes, failed commands, startup failures and support issues without collecting sensitive data.
8. Write support documentation for server setup, discovery and sign-in.
9. Define version compatibility between app and server.
10. Prepare rollback and hotfix process.

### Exit criteria

- All release-blocking bugs are fixed.
- End-to-end tests pass on supported devices.
- Security and privacy review is complete.
- Store metadata and signing are ready.

## 11. Backend Work Checklist

Only implement items required by the selected architecture.

| Item | Needed when | Notes |
| --- | --- | --- |
| Mobile bootstrap endpoint | Always | Public `GET /api/mobile/bootstrap` with server ID, version, compatibility, canonical URL, auth methods and app-relevant feature flags. |
| Mobile validation endpoint | Recommended | Public `GET /api/mobile/validate` with non-sensitive readiness and compatibility checks. |
| Stable installation ID | Bootstrap or discovery ships | Persist once per installation and share between bootstrap and discovery. |
| Google mobile flow | Google sign-in ships | Allowlisted mobile return URI, state binding, one-time completion result and exchange if WebView cookie sharing is not sufficient. |
| Discovery advertisement | Local discovery ships | Advertise `_homenavi._tcp` with non-sensitive TXT data; choose a Compose/Helm-compatible advertiser. |
| Mobile auth flow | Option B or C | Define audience, scopes, refresh rotation and revocation. |
| CORS origins | Bundled UI makes cross-origin requests | Add exact app origins only; avoid wildcard credentials. |
| WebSocket auth | Bearer-token client | Use a short-lived ticket or approved protocol; do not put long-lived tokens in URLs. |
| Room summary rule | Map temperatures/light counts ship | Define source device selection and freshness. |
| Mobile dashboard layout semantics | Mobile editing ships | Decide whether mobile changes affect only one-column layout. |
| Automation run idempotency | Manual run ships | Use existing `Idempotency-Key` support where applicable. |
| Versioned server compatibility | App ships independently | Expose API/server version and minimum supported app version. |

## 12. Testing Strategy

### 12.1 Unit tests

- Server URL parsing and validation.
- Server profile storage.
- Device, group, room, automation and dashboard adapters.
- Freshness formatting.
- Command lifecycle reducer.
- Group aggregate state.
- Automation manual-run eligibility.
- Dashboard reorder and save serialization.

### 12.2 Component tests

- Onboarding screens.
- Bottom navigation.
- Scroll-aware top bar.
- Device card and sheet.
- Group card and sheet.
- Map room selection.
- Automation card and sheet.
- Loading, offline, empty and error states.
- Dashboard edit mode.

### 12.3 Integration tests

Run against a disposable or seeded HomeNavi environment:

1. Validate server.
2. Sign in.
3. Load dashboard.
4. Load devices and groups.
5. Toggle a safe test device.
6. Observe pending and confirmed states.
7. Trigger a failed command using a test adapter.
8. Toggle a safe test group.
9. Open map room.
10. Run a safe manual automation.
11. Open an integration.
12. Sign out.

### 12.4 Device tests

Test on real iOS and Android devices:

- Cold start, warm start and resume.
- Airplane mode and network changes.
- Server restart.
- Session expiry.
- Long background interval.
- Small and large phones.
- Large text.
- Screen readers.
- Dark mode and reduced transparency.
- Android back.

### 12.5 Wireframe regression

Keep [app.test.cjs](mobile-wireframe/app.test.cjs) passing while the wireframe remains the design reference:

```bash
node --test doc/mobile-wireframe/app.test.cjs
node --check doc/mobile-wireframe/app.js
```

These tests verify prototype behavior only. They do not verify production code or backend integration.

## 13. Suggested Work Breakdown

| ID | Work item | Depends on | Estimate |
| --- | --- | --- | --- |
| M0.1 | Scope and navigation sign-off | — | 1–2 days |
| M0.2 | Sidebar destination inventory | M0.1 | 0.5 day |
| M1.1 | Container spike | M0.1 | 2–4 days |
| M1.2 | Origin/auth spike and security review | M1.1 | 3–7 days |
| M2.1 | Native project and CI foundation | M1.2 | 3–5 days |
| M3.0 | Mobile bootstrap and validation endpoints | M1.2 | 3–5 days |
| M3.1 | Server setup and validation | M2.1, M3.0 | 3–5 days |
| M3.2 | Password sign-in, 2FA and session states | M1.2, M3.1 | 4–7 days |
| M3.2a | Google mobile sign-in | M1.2, M3.0, M3.2 | 4–8 days |
| M3.3a | Server discovery advertiser | M3.0 | 4–8 days |
| M3.3b | Mobile local discovery | M3.1, M3.3a | 4–8 days |
| M4.1 | Mobile shell and navigation | M2.1 | 4–6 days |
| M5.1 | Mobile adapters and state infrastructure | M4.1 | 5–8 days |
| M6.1 | Loading, offline and error states | M5.1 | 3–5 days |
| M7.1 | Mobile dashboard viewer | M5.1 | 4–7 days |
| M7.2 | Mobile dashboard editor | M7.1 | 5–8 days |
| M8.1 | Devices list and filters | M5.1 | 4–6 days |
| M8.2 | Device sheet and capability controls | M8.1 | 5–8 days |
| M9.1 | Groups | M8.2 | 4–6 days |
| M10.1 | Map viewer | M5.1 | 5–8 days |
| M11.1 | Automations | M5.1 | 4–7 days |
| M12.1 | More, integrations and profile | M4.1 | 4–7 days |
| M13.1 | Splash, icons and native polish | M2.1 | 2–4 days |
| M14.1 | Accessibility/performance/security hardening | Feature complete | 1–2 weeks |
| M15.1 | Beta and release readiness | M14.1 | 1–3 weeks |

Estimates assume one engineer familiar with the codebase and exclude major backend auth changes, app-review delays and unresolved product decisions.

## 14. Definition of Done

A mobile feature is complete only when:

- It matches the relevant wireframe behavior or has an approved design change.
- It uses real backend contracts and documented adapters.
- It handles loading, empty, offline, stale, unauthorized and failure states.
- It supports VoiceOver, TalkBack, large text and reduced motion.
- It works on supported small and large iOS and Android devices.
- It does not regress the desktop web app.
- It has focused unit/component tests and passes the relevant integration/device test.
- It does not log or persist sensitive data improperly.
- Documentation is updated for user-facing or developer-facing behavior.

## 15. Open Decisions

Track these as issues before implementation:

1. Which origin/authentication option is selected?
2. Is local HTTP allowed for LAN servers?
3. Does local discovery ship in release 1, and which component advertises it for Compose and Helm?
4. Should mobile dashboard edits affect only the one-column layout?
5. Which room temperature source rule should the map use?
6. Should group commands skip unavailable members or be blocked?
7. Which automation features ship on mobile in release 1?
8. Which More destinations ship in release 1?
9. Are passkeys or biometric unlock planned?
10. What is the minimum supported server version?
11. What app and server compatibility policy will be enforced?
12. Which crash/analytics provider, if any, is acceptable?

## 16. First Implementation Sprint

Start with this sequence:

1. Review the [wireframe](mobile-wireframe/index.html) and approve navigation and scope.
2. Create decision issues for Sections 6.1, 6.2, 6.5, 6.6, 6.7 and 15.
3. Build the container spike.
4. Prove sign-in, refresh, REST, all three WebSocket routes and integration loading on real devices.
5. Write the origin/auth decision record.
6. Build the server URL parser, mobile bootstrap endpoint and their tests, because they are needed by every architecture option.
7. Scaffold the mobile shell behind a native-only flag.
8. Implement the bottom navigation and route mapping.
9. Add route-specific skeletons.
10. Stop and review before building feature screens if the origin/auth spike has unresolved blockers.

## Implementation Status

Stack: Expo SDK 58, Expo Router, React Native 0.88, TypeScript. Shared logic stays in `frontend/src/core` and is used by both the web hooks/services and the app.

| Area | Status |
| --- | --- |
| Backend: `/api/mobile/bootstrap`, `/api/mobile/validate` (6.5) | Done in `auth-service`, routed through the gateway, env/Helm/compose wired |
| Backend: Google mobile PKCE start/callback/exchange (6.6) | Done; exact redirect allowlist, single-use 2-minute codes |
| Shared core extraction | Done: API paths/client, Device Hub + ERS models, view models, dashboard mobile model, command lifecycle, widget catalog |
| Onboarding, server validation, password + 2FA + Google sign-in, blocking states | Done |
| Shell: floating tab bar, hiding top bar, splash, skeletons, offline banner, toasts | Done |
| Home dashboard (widgets, edit mode, drag + arrow reorder, catalog, version conflict) | Done |
| Devices / Groups segment, filters, device sheet with capability controls, mixed group state | Done |
| Map, Automations (filters, enable, run with status), More | Available: map supports room selection, zoom, pan and placed-device favorites; automation graph viewing is read-only and supports landscape |
| Demo mode with contract-shaped in-memory backend | Done |
| LAN discovery (6.7: advertiser + native DNS-SD) | Not started; UI reports it as unavailable |
| Realtime WebSocket/MQTT | Not started; polling (5 s devices, 30 s snapshot) |
| Embedded integrations, automation/map editors | Not started; integrations open in the browser |
| Real-device QA, EAS profiles, signing, store release (Phases 13–15) | Not started |

Verification: `go test ./...` (auth-service, api-gateway), frontend Vitest for core/services/hooks, and in `mobile/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run doctor`, Android and web exports.
