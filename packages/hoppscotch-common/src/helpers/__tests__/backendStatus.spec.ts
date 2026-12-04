import { describe, expect, test } from "vitest"
import {
  classifyHealthResponse,
  getBackendHealthURL,
} from "../backendStatus"

describe("getBackendHealthURL", () => {
  test("strips the /v1 API version", () => {
    expect(getBackendHealthURL("https://h.onrender.com/backend/v1")).toBe(
      "https://h.onrender.com/backend/health"
    )
  })

  test("tolerates a trailing slash and no version", () => {
    expect(getBackendHealthURL("http://localhost:3170/v1/")).toBe(
      "http://localhost:3170/health"
    )
    expect(getBackendHealthURL("http://localhost:3170")).toBe(
      "http://localhost:3170/health"
    )
  })

  test("returns null without a backend", () => {
    expect(getBackendHealthURL(undefined)).toBeNull()
    expect(getBackendHealthURL("")).toBeNull()
  })
})

describe("classifyHealthResponse", () => {
  test("2xx is online", () => {
    expect(classifyHealthResponse(200, { status: "ok" })).toBe("online")
  })

  test("503 from Terminus is degraded (database down)", () => {
    const body = {
      status: "error",
      info: {},
      error: { database: { status: "down" } },
      details: { database: { status: "down" } },
    }
    expect(classifyHealthResponse(503, body)).toBe("degraded")
  })

  test("proxy errors and non-JSON bodies are offline", () => {
    expect(classifyHealthResponse(503, null)).toBe("offline")
    expect(classifyHealthResponse(502, "<html>")).toBe("offline")
    expect(classifyHealthResponse(404, { status: "error" })).toBe("offline")
    expect(classifyHealthResponse(0, null)).toBe("offline")
  })
})
