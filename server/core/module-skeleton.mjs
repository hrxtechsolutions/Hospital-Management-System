import { sendSuccess } from "./http.mjs";
import { enqueueOutboxEvent, recordInboxEvent, recordAuditLog, buildAuditFields } from "./outbox.mjs";

/**
 * Shared Module Skeleton for D1–D5 domain modules in the modular monolith.
 * Produces a descriptor + route-installer pair compatible with `route-registry.mjs`,
 * with standard `/health`, API v1 envelopes, outbox/inbox, and audit helpers pre-wired.
 */
export function createDomainModule({
  id,
  name,
  owner,
  version = "1.0.0",
  basePath,
  ownedTables = [],
  emittedEvents = [],
  dependencies = [],
  routes = [],
  registerRoutes = null,
}) {
  const healthRoute = {
    method: "GET",
    path: "/health",
    summary: `${name || id} module readiness check`,
  };

  const descriptor = {
    id,
    name: name || id,
    owner,
    version,
    basePath,
    ownedTables: [...ownedTables],
    emittedEvents: [...emittedEvents],
    dependencies: [...dependencies],
    routes: [healthRoute, ...routes],
  };

  const helpers = {
    enqueueOutboxEvent,
    recordInboxEvent,
    recordAuditLog,
    buildAuditFields,
  };

  function install(router) {
    router.get("/health", (_req, res) => {
      return sendSuccess(res, {
        moduleId: id,
        owner,
        version,
        status: "ready",
        ownedTables: descriptor.ownedTables,
      });
    });

    if (typeof registerRoutes === "function") {
      registerRoutes(router, helpers);
    }
  }

  return { descriptor, install, helpers };
}
