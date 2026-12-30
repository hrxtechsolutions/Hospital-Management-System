/**
 * Frozen Shared Module Interface for the niramio Modular Monolith.
 * Every domain module registered in `server/core/route-registry.mjs` must satisfy
 * this descriptor contract so routes, ownership, and events stay explicit.
 */

import type { DomainId, EventType } from "./events.ts";

export interface RouteDescriptor {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  summary: string;
  authRequired?: boolean;
  permission?: {
    resource: string;
    action: string;
  };
}

export interface HmsModuleDescriptor {
  id: string;
  name: string;
  owner: DomainId;
  version: string;
  basePath: string;
  ownedTables: readonly string[];
  emittedEvents: readonly (EventType | string)[];
  dependencies: readonly string[];
  routes?: readonly RouteDescriptor[];
}

export interface ModuleHealthStatus {
  id: string;
  owner: DomainId;
  status: "ready" | "degraded" | "offline";
  details?: string;
}
