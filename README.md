<p align="center">
  <img src="frontend/public/icons/icon-192x192.png" alt="Homenavi" width="72" height="72" />
</p>

<h1 align="center">Homenavi</h1>

<p align="center"><strong>Open source smart-home platform with a microservice core, MQTT/HDP realtime plane, and integration-first extensibility.</strong></p>

<p align="center">
  <a href="#quickstart">Quickstart</a> •
  <a href="doc/architecture_diagram.md">Architecture</a> •
  <a href="doc/gallery.md">Gallery</a> •
  <a href="https://github.com/PetoAdam/homenavi/issues">Issues</a> •
  <a href="https://discord.gg/NhrYCtgNWk">Discord</a>
</p>

<p align="center">
  <img src="doc/resources/dashboard.png" alt="Homenavi dashboard overview" style="width:100%;max-width:1280px;aspect-ratio:16/9;object-fit:cover;border-radius:12px;" />
</p>

<p align="center"><a href="doc/gallery.md">View the full screenshot gallery</a></p>

---

## Table of contents
1. Why Homenavi
2. Project status
3. Current architecture
4. Quickstart
5. Deployments (Docker and Kubernetes)
6. Service map
7. Current capabilities
8. Integrations and extension model
9. Observability and security snapshot
10. Documentation map
11. FAQ
12. Contributing
13. License

---

## 1. Why Homenavi
Homenavi is designed for people who want full control over smart-home behavior without locking themselves into one vendor ecosystem.

What it emphasizes today:
- Service boundaries that are explicit and replaceable.
- Realtime device/event handling over MQTT with a normalized HDP contract.
- Canonical inventory ownership via ERS (names, rooms, tags, map metadata).
- Highly customizable dashboards, widget composition, automation workflows, and integration-driven extension points.
- Role-aware user management, groups, and realtime communication across UI and services.
- Straightforward local operation with Docker Compose and a path to Kubernetes.

## 2. Project status
Homenavi is in active development, but the core platform is already structured as a coherent end-to-end system rather than a loose prototype.

Current repo state at a glance:
- Core microservices, frontend, MQTT backbone, and deployment assets live in this repository.
- The frontend state architecture has been consolidated around React Query for server state, Zustand for durable client preferences, and reducers for complex local workflows.
- Compose remains the fastest way to run the full platform locally, while Helm charts cover the current Kubernetes path.
- Integration-first extension points, marketplace metadata, and separate integration repositories are part of the normal development model.
- An OAuth-protected MCP endpoint gives resident and admin AI clients scoped, audited access to Homenavi devices, inventory, history, workflow reads, and narrowly authorized control actions. Connected applications can be revoked independently, immediately ending that client's MCP and delegated gateway access without signing the user out.

What is still true:
- Some roadmap and design-plan documents remain in `doc/` for larger future work.
- Production suitability depends on your deployment, observability, backup, and operational requirements.

### Privacy and terms

The project website contains draft [privacy information](https://www.homenavi.org/privacy) and [terms information](https://www.homenavi.org/terms); these links require the corresponding website changes to be deployed. They are not finalized legal documents. Each server operator must provide the appropriate notices and contact details for their own deployment, assess third-party integrations, and obtain legal review before release. Account deletion and app-store disclosures require end-to-end verification; the existing user deletion endpoint alone does not establish that all associated data is removed.

## 3. Current architecture
Homenavi runs as a layered system:
- Browser app (PWA frontend).
- Nginx ingress for HTTPS/WSS.
- API Gateway for auth checks, routing, and websocket upgrades.
- MCP service for OAuth-discovered Streamable HTTP tools, scoped access, rate limits, audited AI-client requests, and delegated gateway operations.
- Domain services (auth, user, dashboard, device-hub, ERS, history, automation, weather).
- Integration runtime via integration-proxy and installed integrations.
- Shared messaging via MQTT 5 core clients, Mosquitto by default, EMQX single-node compatibility, and VerneMQ HA profiles (HDP topics).

Primary references:
- Architecture + flow diagrams: [doc/architecture_diagram.md](doc/architecture_diagram.md)
- ERS/HDP/device-hub interaction: [doc/ers_hdp_devicehub_overview.md](doc/ers_hdp_devicehub_overview.md)
- HDP contract and topic model: [doc/hdp.md](doc/hdp.md)
- Database ownership and schema overview: [doc/database_schema.md](doc/database_schema.md)
- API surface: [doc/external_api_surface.md](doc/external_api_surface.md)
- HTTP API contract (OpenAPI 3.1): [doc/openapi.yaml](doc/openapi.yaml)
- Event API contract (AsyncAPI 3.1): [doc/asyncapi.yaml](doc/asyncapi.yaml)
- Connect an OAuth-enabled MCP client: [doc/mcp_connection.md](doc/mcp_connection.md)
- MCP usage, scopes, OAuth behavior, and operations: [doc/mcp.md](doc/mcp.md)

<a id="quickstart"></a>
## 4. Quickstart

### Local (Docker Compose)
```sh
git clone https://github.com/PetoAdam/homenavi.git
cd homenavi
cp .env.example .env
docker compose pull
docker compose up -d
```

Notes:
- This starts the prebuilt Homenavi release images from GitHub Container Registry (GHCR). Set `HN_VERSION=vX.Y.Z` in `.env` to pin a release; use `docker compose up --build` only when developing from source.
- Open `http://localhost` after `docker compose ps` reports the edge services running.
- The stack defaults to Mosquitto for MQTT and Valkey for Redis-protocol cache/session storage.
- Configure Mosquitto and Zigbee2MQTT through `.env`; the default Compose path does not require broker or Zigbee2MQTT configuration files. Zigbee2MQTT data persists in a named volume; set `MOSQUITTO_PERSISTENCE=true` to retain Mosquitto broker state across restarts.
- Mock adapter is opt-in via profile.
- Zigbee2MQTT is opt-in through the `hardware` profile so a local evaluation never attempts to claim a USB coordinator.

## 5. Deployments (Docker and Kubernetes)

### Docker deployment
Use Compose as the canonical local and small-instance deployment path:
- Production deployment: [doc/deployment_guide.md](doc/deployment_guide.md)
- Build/run details: [doc/local_build.md](doc/local_build.md)
- Nginx behavior and TLS/dev modes: [doc/nginx_guide.md](doc/nginx_guide.md)
- MQTT bridging patterns: [doc/mqtt_broker_topologies.md](doc/mqtt_broker_topologies.md)

### Kubernetes deployment
Use Helm for cluster deployment:
```sh
helm upgrade --install homenavi ./helm/homenavi -n homenavi --create-namespace
```

Operational runbooks:
- Production deployment: [doc/deployment_guide.md](doc/deployment_guide.md)
- Minikube MVP path: [doc/minikube_helm_mvp_runbook.md](doc/minikube_helm_mvp_runbook.md)
- HA/operations notes: [doc/helm_ha_operations.md](doc/helm_ha_operations.md)
- Deployment model guidance: [doc/deployment_modes_compose_helm_implementation_plan.md](doc/deployment_modes_compose_helm_implementation_plan.md)

## 6. Service map

| Domain | Services | Responsibility |
|---|---|---|
| Ingress and edge API | nginx, api-gateway | Public HTTPS/WSS ingress, auth checks, route and websocket dispatch |
| Identity and access | auth-service, user-service | Login/session/JWT, lockouts/2FA, RBAC-aware user profiles, roles and admin operations |
| AI and MCP access | mcp-service | OAuth-protected, scope-gated Streamable HTTP tools. Domain operations use short-lived delegated tokens through API Gateway; OAuth consent, not per-action browser prompts, authorizes exposed commands, workflow runs, and group creation. |
| Home model and state | entity-registry-service, device-hub, history-service | Canonical inventory, rooms/tags/groups/map metadata, HDP command/state plane, historical state persistence |
| Automation and UI model | automation-service, dashboard-service | Workflow engine, run stream, widget and dashboard persistence |
| Integrations runtime | integration-proxy, installed integrations | Registry, UI/API proxying, install/update orchestration, integration action execution |
| Supporting services | weather-service, email-service, profile-picture-service, echo-service | Weather facade, outbound email, avatar storage, websocket diagnostics |
| Messaging and data infra | Mosquitto, Valkey, PostgreSQL, SeaweedFS | MQTT backbone, Redis-protocol cache/rate-limit state, relational storage, object storage |

## 7. Current capabilities

### Devices and realtime
- HDP-based command and state model across adapters and integrations.
- Zigbee path through zigbee2mqtt and zigbee-adapter.
- MQTT-over-WebSocket for live device updates in UI.
- Realtime communication for device state, command lifecycle, automation runs, and inventory change notifications.
- ERS auto-import/binding of HDP identities to canonical inventory.

### Inventory and map
- Rooms/tags/device metadata owned in ERS.
- Interactive drag-and-drop map editing with persisted room geometry, device placement, and favorites.
- Device and inventory grouping through room/tag/group selector semantics.
- Selector resolution for automation targeting (room/tag/group semantics).

### Automation engine
- Manual, device-state, and schedule triggers.
- Drag-and-drop workflow authoring in the UI backed by branching, loop, sleep, and device command actions.
- Integration actions via integration runtime metadata and execute endpoint.
- Live run stream websocket endpoint, with persisted run status available when live events are missed.

### Dashboards and widgets
- User-scoped dashboards with persisted layout/state and edit-mode customization with simple drag-and-drop placement and resizing.
- Custom widget composition, placement, and integration widget discovery through integration-proxy registry.

### Identity, users, and access
- User-service backed profile and administrative user management.
- Role-aware and admin-oriented flows across gateway-protected APIs.
- Auth-service and user-service split keeps credentials/session logic separate from user domain data.

### Marketplace-backed integrations
- Runtime install/update model through integration-proxy.
- Artifact-driven deployment metadata (Compose/Helm).
- OIDC-based publishing and verify/release gate expectations.

## 8. Integrations and extension model

Existing integration repositories you can use as references:
- Official template: https://github.com/PetoAdam/homenavi-integration-template
- Spotify integration: https://github.com/PetoAdam/homenavi-spotify
- Connector integration: https://github.com/PetoAdam/homenavi-connector

How to extend:
- Start from template + manifest + marketplace metadata.
- Implement sidebar/widget UI and optional automation/device extensions.
- Publish through verify/release pipelines and marketplace metadata contract.

Read the dedicated docs:
- Integration extension contract: [doc/integration_device_and_automation_extensions.md](doc/integration_device_and_automation_extensions.md)
- Marketplace/integration roadmap: [doc/dashboard_widgets_integrations_marketplace_roadmap.md](doc/dashboard_widgets_integrations_marketplace_roadmap.md)
- LG ThinQ implementation POC: [doc/poc_lg_thinq_integration_v2.md](doc/poc_lg_thinq_integration_v2.md)

## 9. Observability and security snapshot

### Observability
- Metrics via Prometheus scrape endpoints.
- Core service traces export over OTLP/HTTP by default. Compose uses its bundled Jaeger; Helm expects an external collector at `http://otel-collector:4318/v1/traces` unless `global.otelExporterOtlpTracesEndpoint` is changed. Helm's bundled Jaeger and Grafana are disabled by default. Export is best effort: collector failures can drop traces without preventing normal requests.
- In Compose, set `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` to an empty value to disable export and browser tracing at runtime. MQTT trace propagation defaults to `auto`, following the endpoint, and can be overridden with `HOMENAVI_MQTT_TRACE_ENABLED=true` or `false`. Browser tracing can also be disabled with `HOMENAVI_BROWSER_OTEL_ENABLED=false` at runtime or `VITE_OTEL_BROWSER_ENABLED=false` when building the frontend image. Browser root spans default to 10% sampling.
- Public gateway requests are independently sampled and linked to both the original incoming context and the namespaced browser context by default. Both links are untrusted metadata, not authentication. Set `HOMENAVI_TRACE_INGRESS_NEW_ROOT=false` only at a trusted ingress when same-trace parentage is required; callers can then choose trace IDs and sampling.
- Compose passes `OTEL_EXPORTER_OTLP_HEADERS` and `OTEL_EXPORTER_OTLP_TRACES_HEADERS` to every tracing service. Use secret management for collector credentials and HTTPS for transport. Gateway browser exports also honor the standard OTLP CA and client certificate settings; mount certificate files into the gateway and configure other services' TLS settings and mounts as needed. Trace-specific settings take precedence. Invalid gateway TLS configuration fails closed.
- Correlation IDs propagated through gateway/service hops.
- Shared OpenTelemetry bootstrap and request middleware are used across the core service set.
- HDP MQTT producer and consumer spans identify the message type, topic, retained flag, and available device, correlation, command, event, protocol, pairing, and result fields. Message bodies, state, arguments, pairing inputs, and error text are not recorded. Topics and identifiers can still reveal device information; restrict collector access and retention accordingly.

Validated OTEL-enabled core services:
- api-gateway
- auth-service
- user-service
- dashboard-service
- device-hub
- email-service
- profile-picture-service
- automation-service
- entity-registry-service
- history-service
- integration-proxy
- mcp-service
- weather-service
- mock-adapter
- zigbee-adapter

Go services use the shared observability package; the Python profile-picture service configures its own tracing provider. See the [deployment guide](doc/deployment_guide.md) for collector configuration and automation delivery limitations.

### Security
- RS256 JWT signing/verification split.
- Email-based 2FA flow and lockout policy.
- Redis-backed rate limiting and lockout state.
- Integration runtime privilege boundaries depend on deployment mode; treat docker-socket access as high trust.

## 10. Documentation map
- Architecture diagrams and message flows: [doc/architecture_diagram.md](doc/architecture_diagram.md)
- API endpoint map: [doc/external_api_surface.md](doc/external_api_surface.md)
- HTTP API contract (OpenAPI 3.1): [doc/openapi.yaml](doc/openapi.yaml)
- Event API contract (AsyncAPI 3.1): [doc/asyncapi.yaml](doc/asyncapi.yaml)
- MCP and authentication security roadmap: [doc/mcp_and_auth_security_roadmap.md](doc/mcp_and_auth_security_roadmap.md)
- Connect an OAuth-enabled MCP client: [doc/mcp_connection.md](doc/mcp_connection.md)
- MQTT/HDP contract and interoperability: [doc/hdp.md](doc/hdp.md), [doc/mqtt_broker_topologies.md](doc/mqtt_broker_topologies.md)
- MQTT clients, broker topology, shared consumers, and Mosquitto compatibility: [doc/mqtt_architecture.md](doc/mqtt_architecture.md)
- Local developer setup: [doc/local_build.md](doc/local_build.md)
- Frontend state conventions: [doc/frontend-state-architecture-guide.md](doc/frontend-state-architecture-guide.md)
- Frontend design-system extraction plan: [doc/frontend_ui_primitives_package_plan.md](doc/frontend_ui_primitives_package_plan.md)
- Kubernetes runbook: [doc/minikube_helm_mvp_runbook.md](doc/minikube_helm_mvp_runbook.md)
- Screenshot gallery: [doc/gallery.md](doc/gallery.md)

## 11. FAQ

**Can I run it on a Raspberry Pi?** Yes. All the services are written in Go, so you can run Homenavi on a single-board computer without any issues. The platform is intended to work in homelab environments as well as larger deployments, but validate the exact images, storage, and attached hardware path you need.

**Is it production ready?** The platform has a real service layout, deployment assets, and implemented core domains, but it is still an actively evolving project. Treat it as self-hostable software that needs environment-specific validation rather than a finished turnkey product.

**Does it support realtime updates?** Yes. Homenavi uses websocket and MQTT-backed flows for device state, command lifecycle, automation run updates, and inventory refresh notifications.

**Can I add my own device protocol or cloud integration?** Yes. The preferred path is an integration or adapter that speaks HDP and, when needed, exposes UI and automation extensions through the integration runtime.

**Can I build custom widgets or dashboards?** Yes. The dashboard model is intentionally customizable and supports first-party plus integration-provided widgets.

**How do integrations get published?** Integration repositories should use the template plus the shared verify/release actions and publish marketplace metadata through the OIDC-backed release flow.

**Where should I look for Kubernetes deployment guidance?** Start with [doc/minikube_helm_mvp_runbook.md](doc/minikube_helm_mvp_runbook.md) and [doc/helm_ha_operations.md](doc/helm_ha_operations.md).

## 12. Contributing
Contributions are welcome:
1. Fork and create a focused branch.
2. Keep changes scoped and include tests/docs where relevant.
3. Open a pull request with rationale and validation notes.

Issues: https://github.com/PetoAdam/homenavi/issues

## 13. License
MIT License. See [LICENSE](LICENSE).

### Icon attribution
Font Awesome Free icons are used in the UI and are licensed under CC BY 4.0:
https://fontawesome.com/license/free
