import express from "express";
import { API_V1_PREFIX, API_VERSION } from "./http.mjs";

const VALID_OWNERS = new Set(["D1", "D2", "D3", "D4", "D5"]);

/**
 * Central Modular Route Registry for the niramio modular monolith.
 * Validates module ownership, enforces unique module IDs and basePaths,
 * and exposes a machine-readable route manifest.
 */
export function createRouteRegistry() {
  const modules = new Map();
  const basePaths = new Set();

  function register(descriptor, registerRoutes = null) {
    if (!descriptor || typeof descriptor !== "object") {
      throw new Error("Module descriptor is required.");
    }
    const { id, name, owner, version = "1.0.0", basePath, ownedTables = [], emittedEvents = [], dependencies = [], routes = [] } = descriptor;

    if (!id || typeof id !== "string") {
      throw new Error("Module descriptor must have a non-empty string `id`.");
    }
    if (!VALID_OWNERS.has(owner)) {
      throw new Error(`Module "${id}" has invalid owner "${owner}". Expected D1-D5.`);
    }
    if (!basePath || typeof basePath !== "string" || !basePath.startsWith(API_V1_PREFIX)) {
      throw new Error(`Module "${id}" basePath "${basePath}" must start with "${API_V1_PREFIX}".`);
    }
    if (modules.has(id)) {
      throw new Error(`Duplicate module id "${id}" in route registry.`);
    }
    if (basePaths.has(basePath)) {
      throw new Error(`Duplicate basePath "${basePath}" in route registry.`);
    }

    const router = express.Router();
    if (typeof registerRoutes === "function") {
      registerRoutes(router);
    }

    modules.set(id, {
      id,
      name: name || id,
      owner,
      version,
      basePath,
      ownedTables: [...ownedTables],
      emittedEvents: [...emittedEvents],
      dependencies: [...dependencies],
      routes: [...routes],
      router,
    });
    basePaths.add(basePath);
  }

  function mount(app) {
    for (const mod of modules.values()) {
      app.use(mod.basePath, mod.router);
    }
  }

  function getManifest() {
    return {
      apiVersion: API_VERSION,
      prefix: API_V1_PREFIX,
      moduleCount: modules.size,
      modules: [...modules.values()].map(({ router: _router, ...meta }) => meta),
    };
  }

  return { register, mount, getManifest };
}
