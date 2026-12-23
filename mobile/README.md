# HomeNavi Mobile

Expo (SDK 58) + Expo Router app for HomeNavi. It implements
[the mobile implementation plan](../doc/mobile-app-detailed-implementation-plan.md)
and follows [the interactive wireframe](../doc/mobile-wireframe/index.html).

## Code sharing with the web frontend

The app does not copy web logic. Platform-neutral code lives in
[`frontend/src/core`](../frontend/src/core) and is imported through the single
bridge [`src/shared/core.ts`](src/shared/core.ts):

| Shared module | Used for |
| --- | --- |
| `api/apiPaths.js`, `api/createHomenaviClient.js` | Endpoint paths and fetch client (timeout, one refresh on 401) |
| `deviceHubModel.js`, `inventoryModel.js` | Device Hub/ERS normalization and merge (same code as web hooks) |
| `deviceViewModel.js`, `collectionViewModels.js` | Device, group, room and automation view models |
| `dashboardMobileModel.js`, `widgetCatalog.js` | Dashboard layout editing and widget catalog |
| `serverConnection.js`, `commandLifecycle.js` | Server URL/bootstrap validation, command state machine |

Only UI components, navigation and native integrations live in `mobile/src`.
`metro.config.js` watches `../frontend/src` so changes there hot-reload.

The compact, icon-only floating navigation bar can be tapped or dragged across
tabs; its icons retain accessible labels. On the Devices screen, swipe left
or right to switch between Devices and Groups. The lists and segmented
indicator follow the swipe and settle into place; Reduce Motion is respected.
The segmented control remains available. The navigation bar and header hide
while scrolling down and reappear when scrolling up. Sheets can be
dragged down to dismiss; their scrollable content and controls remain usable.
Gestures use React Native Gesture Handler and Reanimated, with Reduce Motion
respected. The floor plan redraws at the current zoom rather than enlarging a
bitmap, and supports pinch-to-zoom and panning when zoomed, with
zoom buttons, a focus-selected-room control and selectable room labels.
Devices with saved map placements appear as tappable compact location icons;
overlapping markers are grouped into a selectable list. At closer zoom,
separated cards display up to two configured favorite fields. Both open device
controls, and the map keeps its zoom when the sheet opens or the view resizes.
When no room temperature sensor is explicitly configured, the freshest
available sensor is shown; the selected room identifies its source.
Devices without a placement remain available in the room list. Rooms without
geometry are listed separately. Automation details include a workflow editor
using the web canvas's descriptions and saved node coordinates. Tap a node to
edit its supported configuration or remove connections; drag an output dot to
another node's input, or use the node sheet to connect steps. Save persists
the graph without moving nodes. Branch connections are ordered: removing the
first shifts the second to Then/Body. Some settings are retained read-only;
complex commands and adding nodes require the web editor.
Demo changes last only for the current app session. The editor checks for
remote changes before saving, but simultaneous saves can still overwrite each
other because the server does not provide an atomic revision check. The server
refreshes email recipients on workflow save. Landscape is enabled.
Screen headers and sheets use the device's safe-area insets in either
orientation; sheets keep the current orientation and avoid the iOS keyboard.
The map editor can draw or redraw rooms, move, add and remove corners, rename
rooms, and place registered devices by tapping inside a room. The room editor
reuses the web map's vertex, edge, alignment, orthogonal and grid snapping
rules; these can be toggled while editing. Changes use the
same ERS room and device metadata as the web map. The editor checks the current
record before saving, although simultaneous edits can still race. Demo map
edits remain in memory. Device placement keeps the device's favorite fields.
Device sheets link to a full-screen native history view with preset and custom
local date ranges, point limits, ordering and metric charts. Advanced settings
can edit the device name, room, tags, favorite fields, icon and presentation,
and run supported adapter maintenance actions. Device and global tag deletion
require confirmation. The editor checks for conflicting changes before saving. Concurrent
edits can still race, and a partial save is reported if a later request fails.
The same screen opens the complete web device page for additional chart controls;
a separate web sign-in may be required.
Group sheets also show writable controls shared by every member, using the web
frontend's compatible option and range intersection. Commands are sent to
available members, with mixed values and partial or unconfirmed results shown.
Automation configuration offers schedule presets, target choices, condition
operators, compatible capability choices and typed values from the web
capability model, with advanced settings available when needed. Some complex
capability commands still require the web editor.

**More → Profile** opens native account details, email verification, password
and 2FA controls, generated avatars, photo selection and connected-app
permissions. Profile pictures accept JPEG, PNG, GIF or WebP up to 5 MB; demo
photos are previews only. Security changes require a connection; demo security
actions are disabled. Recovery codes are displayed once and must be saved
before leaving. Security and connected-app sections expand in place with
reduced-motion support; wider screens use a two-column profile layout.

**More → People** shows a paginated account directory with profile pictures
and debounced search for residents and administrators. Selecting a person opens
their access controls. Administrators can change roles and lock or
unlock accounts; residents can promote ordinary users to residents. Each
change requires confirmation and checks the current account first, although
simultaneous edits can still race. The directory is unavailable offline.

**More → Settings** groups the current home, offline storage and privacy
notices. Native detail screens use horizontal stack transitions and support
swipe back: iOS uses its native gesture, and Android also accepts a rightward
drag from the left edge. The home map remains available from its dedicated
bottom-bar tab. Reduced-motion preferences are respected.

The plus buttons on Devices, Groups and Automations open creation sheets.
New hardware pairing opens the web device setup; the native device sheet can
also register an existing discovered device. New automations start disabled;
without a selected on/off device they contain only a manual trigger and need
actions added in the web editor.

Offline access is read-only and enabled automatically after signing in to a real
server. Use the switch under **More → Settings → Offline storage** to disable it for the
current server and user on this device. Turning it off deletes the saved cache
and prevents it being recreated; the preference persists across sign-out and
app restarts. Re-enabling it while online starts saving again. Sanitized
dashboard, device, registry, room and automation summaries
are saved in an ordinary SQLite cache scoped to the server installation and
user. The cache has no app-level encryption or biometric prompt; it relies on
the device's normal app sandbox and storage protection. A cold offline start
opens recent saved data automatically when the server cannot be reached;
there is no seven-day authorization deadline. Individual snapshots older than
30 days are not displayed and are pruned after reconnection.
Device-state writes are coalesced to at most one every 30 seconds, with a flush
on backgrounding or disconnection. Cache limits are 2 MiB per snapshot and
20 MiB total. Cached data is a rebuildable view, not a backup.
Weather forecasts, history, integrations, full workflow definitions, commands,
and arbitrary device metadata are not cached. Available saved sections show
their age; all server mutations are disabled offline and are never queued.

Offline storage works in **Expo Go** and native builds. Expo Go may still need
the Metro development server to load the app's JavaScript on launch; an
installed native build does not depend on Metro. The web preview and demo do
not persist home data. Automatic offline startup requires a timeout or a
network failure when the device reports no connection or no internet; ambiguous
secure-connection failures and authorization denials do not open cached data.
Remote permission changes cannot be detected until the app reconnects. Sign-out,
account/server switching, authorization denial, and **Clear offline data**
remove the local scope; while signed in, cleared data is saved again
automatically. Failed cleanup is reported. A cache from the older encrypted
implementation is removed and rebuilt after the next successful sign-in; it
cannot be opened offline before then. A stable, unique
`HOMENAVI_INSTALLATION_ID` is recommended because changes to the default
signing-key-derived ID invalidate the cache. The server profile is stored in
SecureStore on native devices (local storage on web), while session cookies use
the platform cookie store.

Draft project [privacy information](https://www.homenavi.org/privacy) and
[terms information](https://www.homenavi.org/terms) are linked before sign-in
and under **More → Settings**. The website changes must be deployed for these links to
work. The notices are not final: the app publisher and each server operator
must complete applicable disclosures and contact details, verify account
deletion and store requirements, and obtain legal review before release.

The cache follows the app's provider/data-layer design: screens use session and
home-data providers, while the native SQLite adapter owns the scoped connection,
schema migration and serialized transactions. It uses asynchronous SQLite,
WAL and bound parameters as recommended by [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/).

On wider screens, the dashboard, devices, groups and automations use multiple
columns. Dashboard editing retains the current widget dimensions and column
layout. Drag a widget's handle directly or hold it first; the drop preview
shows the resulting arrangement. A long hold triggers system vibration on
native devices (iOS uses its fixed system vibration duration). Screen readers
can use the handle's increment and decrement actions. Resize controls and
widget settings remain available in edit mode. Smart layout uses the web algorithm,
with optional width and height expansion or reduction. Edits affect the active
column layout without rewriting the other layouts.
Built-in widgets provide settings and weather provides a detailed forecast.
Single-device widgets use the same selected controls and state fields as the web
dashboard. Their settings let you choose writable controls and state fields; an
unset controls list shows all available controls, while an empty list shows none.
Numeric control arrows update immediately and send the final value after a
short pause; queued adjustments for the same device are sent in order.
Settings are saved to the server dashboard and conflicts must be resolved by
reopening the refreshed settings.
Widget cards fit their content locally in either direction without nested
scrolling; this display-only adjustment does not change the stored dashboard
layout. An
explicit height adjustment made in mobile editing is saved for that column
layout and remains a minimum when content requires more room.

The app uses the shared web MQTT client over `/ws/hdp` for device metadata,
state, removal and command results. It listens to `/ws/ers` for inventory
changes and refreshes after reconnecting, foregrounding or manual refresh;
there is no periodic device or inventory polling. The current server broadcasts
inventory events only within one registry replica, so clients connected to
other replicas may miss inventory changes until a refresh or reconnect.

Integration UIs and widgets use the server's web integration contract rather
than native components. The app lists installed integrations and integration
widgets, and opens their web experience in the system browser; a separate web
sign-in may be necessary. They are not embedded native widgets.

## Run

```bash
cd mobile
npm install
npx expo start          # press i / a, or open in a development build
npm run web             # browser preview
```

Choose **Explore demo home** on the first screen to use the in-memory,
contract-shaped backend in [`src/demo/demoClient.ts`](src/demo/demoClient.ts).

To use a real server, enter its URL (HTTPS; plain HTTP is accepted only for
local addresses in development builds, with a warning). The app validates
`GET /api/mobile/bootstrap` and `GET /api/mobile/validate`, including their
schema and matching installation IDs, before showing sign-in. Both endpoints
must be present in the deployed gateway and auth-service; older images need
updating. A redirect to a different origin is rejected. Two-factor sign-in
accepts either a six-digit verification code or a 16-character recovery code.

## Server configuration

Set on `auth-service` (see `.env.example`, `docker-compose.yml`, Helm values):

| Variable | Purpose |
| --- | --- |
| `HOMENAVI_PUBLIC_URL` | Public URL returned by bootstrap |
| `HOMENAVI_SERVER_NAME` | Name shown in the app |
| `HOMENAVI_INSTALLATION_ID` | Stable ID (required when discovery is advertised; otherwise defaults to a JWT key ID derivative) |
| `HOMENAVI_APP_VERSION`, `HOMENAVI_MIN_MOBILE_APP_VERSION` | Version gate |
| `MOBILE_SIGNUP_ENABLED`, `MOBILE_PASSWORD_RESET_ENABLED` | Account options advertised to the app |
| `MOBILE_LOCAL_HTTP_ALLOWED`, `MOBILE_LOCAL_DISCOVERY_ENABLED` | LAN options advertised to the app |
| `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` (existing) | Google sign-in is offered only when configured |
| `MOBILE_AUTH_REDIRECT_URIS` | Exact allowlist for Google mobile redirects (default `homenavi://auth/callback`) |

Google sign-in uses PKCE: `/api/auth/oauth/google/mobile/start` → system
browser → `homenavi://auth/callback?code=…` →
`/api/auth/oauth/google/mobile/exchange`. The custom scheme only works in a
development or release build, not in Expo Go or the web preview. Configure the
server's Google OAuth client and callback URL, and register that callback URL
with Google. The mobile app redirect must also be in `MOBILE_AUTH_REDIRECT_URIS`.

The iOS build declares `_homenavi._tcp` for future Bonjour discovery. This does
not add a discovery browser to Expo Go or advertise a service on the server:
manual URL entry remains required. Do not set `MOBILE_LOCAL_DISCOVERY_ENABLED`
unless an independently configured LAN advertiser is actually running; the
advertiser and native discovery browser are not implemented yet.

The intended discovery flow is event-driven DNS-SD: a server-side advertiser
announces `_homenavi._tcp` with a stable installation ID and connection details,
and the app browses only while the setup screen is active. Results should expire
with their DNS-SD records and be deduplicated by installation ID. Discovery is
untrusted: validate the advertised endpoint through bootstrap, check its server
ID and TLS, and require the user to confirm the server before sending any
credentials. Local-network permission denial, isolated networks, multicast
filtering and empty results must leave manual address entry available; do not
scan the subnet or put credentials in the announcement.

## Testing on iPhone

Install the Expo Go version that supports SDK 58 on the iPhone. On the computer,
from the repository root, run:

```sh
cd mobile
npm install
npx expo start --go --lan --clear
```

Connect both devices to the same network and scan the QR code with the iPhone
camera to open the project in Expo Go. Enter a reachable HomeNavi server URL
(HTTPS is recommended) or use the demo home. Photo selection is supported in
Expo Go; Google sign-in and automatic local discovery are not. Keep Metro
running while testing. A physical-device test is still needed.

If WSL or a firewall prevents the phone from reaching Metro over LAN, use
`npx expo start --go --tunnel --clear` instead. Log in with `npx expo login`
first for the Expo tunnel. The tunnel exposes the development server through a public
third-party URL; stop it when finished and use it only with trusted test data.
It tunnels Metro, not the HomeNavi backend: the server address entered in the
app must still be reachable from the iPhone. `localhost` on the phone refers
to the phone itself, not WSL.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run doctor
npm run export:android   # bundle smoke test
```

For a non-destructive public endpoint check against a deployed HTTPS server,
run `HOMENAVI_PUBLIC_TEST_URL=https://your-server.example npm test -- src/core/mobileBackend.integration.test.js`
from `frontend/`. It validates the
bootstrap, readiness and unauthenticated session using the shared mobile
client. If Google is enabled, it checks the start redirect and rejection of an
invalid exchange; the start creates a short-lived sign-in state. It does not
sign in or change home data.
The session provider can also be exercised from `mobile/` with
`HOMENAVI_PUBLIC_TEST_URL=https://your-server.example npm test -- --runInBand src/state/backend.integration.test.tsx`.

For authenticated, read-only UI testing, set `HOMENAVI_PUBLIC_TEST_URL`,
`HOMENAVI_TEST_EMAIL`, and `HOMENAVI_TEST_PASSWORD`, then run
`npm test -- --runInBand src/state/liveUi.integration.test.tsx` from `mobile/`.
This signs in, loads home screens and signs out. By default it blocks home
mutations, but it creates a real login session and reads real home data. Set
`HOMENAVI_TEST_ALLOW_SYNTHETIC=mock-device-only` to additionally create and
remove a uniquely named mock device, verify MQTT events and check that a
rejected mock command is surfaced. This option writes test data to the selected
backend and requires its mock adapter.

The opt-in integration tests exercise real local gateway, auth, user,
dashboard, Device Hub, registry and automation services. They create test
rooms, devices and groups, so use **only an isolated, disposable backend**.
Set `HOMENAVI_TEST_URL` to a loopback gateway URL,
`HOMENAVI_TEST_EMAIL` and `HOMENAVI_TEST_PASSWORD` to a test account, and
`HOMENAVI_TEST_ALLOW_MUTATIONS=isolated`. Run the frontend
`src/core/mobileBackend.integration.test.js` test first to seed the data,
then run the mobile `src/state/backend.integration.test.tsx` test. Both are
skipped without those settings. For the fake-Google start test, configure the
isolated auth service with a fake Google client and
`https://example.test/api/auth/oauth/google/callback`, and set
`HOMENAVI_TEST_GOOGLE_ENABLED=true`; no Google request is made.

## Not implemented yet

- LAN discovery (`_homenavi._tcp` advertiser and native DNS-SD browsing);
  setup currently requires entering a server address.
- Embedded integration UIs (they open in the browser) and workflow node creation.
- Real-device QA, EAS build profiles, signing and store submission.
