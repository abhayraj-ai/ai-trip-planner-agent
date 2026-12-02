// @vitest-environment node
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildCapabilityServer, createMcpRoute } from "./kit";
import { capability } from "./server";

const manifest = JSON.parse(readFileSync(new URL("../../../../capability.json", import.meta.url), "utf8"));

async function connect() {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await buildCapabilityServer(capability).connect(serverTransport);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientTransport);
  return client;
}

function text(result: Awaited<ReturnType<Client["callTool"]>>) {
  return (result.content as Array<{ text?: string }>).map((block) => block.text ?? "").join("\n");
}

const plannedTrip = {
  trip_id: "trip_a52a3010ccae",
  status: "completed",
  follow_up_questions: [],
  result: {
    summary: { title: "3-Day Delhi Food Trip", destination: "Delhi", duration_days: 3, traveler_count: 2, currency: "CAD", assumptions: ["Mock provider data is used."] },
    options: [
      {
        id: "option_budget",
        name: "Budget Saver",
        pace: "relaxed",
        estimated_total: 2171.4,
        currency: "CAD",
        confidence: "medium",
        highlights: ["Street food walk"],
        days: [{ day_number: 1, title: "Old Delhi", activities: [{ start_time: "09:00", title: "Chandni Chowk food walk" }] }],
      },
    ],
    warnings: [],
  },
};

function mockApi(status = 200, body: unknown = plannedTrip) {
  const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: String(input), method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return Response.json(body, { status });
    }),
  );
  return calls;
}

beforeEach(() => vi.stubEnv("TRIP_API_URL", "https://trip-api.example.com"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("capability contract", () => {
  it("matches capability.json, serves every declared tool and skill", async () => {
    expect([capability.id, capability.name, capability.version]).toEqual([manifest.id, manifest.name, manifest.version]);
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(manifest.tools.map((tool: { name: string }) => tool.name).sort());
    for (const skill of manifest.skills) {
      const resource = await client.readResource({ uri: `skill://${manifest.id}/${skill.name}` });
      expect(String((resource.contents[0] as { text?: string }).text)).toContain("# Trip Planner Agent");
    }
  });
});

describe("trip tools", () => {
  it("plans a trip and summarises the options", async () => {
    const calls = mockApi();
    const client = await connect();
    const result = await client.callTool({
      name: "plan_trip",
      arguments: { query: "3 relaxed days in Delhi for two food lovers", duration_days: 3, traveler_count: 2 },
    });
    expect(result.isError).toBeFalsy();
    expect(text(result)).toContain("Trip trip_a52a3010ccae: completed");
    expect(text(result)).toContain('Option "Budget Saver" (id option_budget): estimated total 2,171 CAD');
    expect(text(result)).toContain("Day 1: Old Delhi (09:00 Chandni Chowk food walk)");
    expect(result.structuredContent).toMatchObject({ trip_id: "trip_a52a3010ccae", options: [{ id: "option_budget", days: 1 }] });
    expect(calls[0]).toMatchObject({ url: "https://trip-api.example.com/api/trips/plan", method: "POST" });
    expect(calls[0].body).toMatchObject({ currency: "CAD", traveler_count: 2 });
  });

  it("refines a trip without sending the id in the body", async () => {
    const calls = mockApi();
    const client = await connect();
    await client.callTool({ name: "refine_trip", arguments: { trip_id: "trip_a52a3010ccae", instruction: "Make it cheaper" } });
    expect(calls[0].url).toBe("https://trip-api.example.com/api/trips/trip_a52a3010ccae/refine");
    expect(calls[0].body).toEqual({ instruction: "Make it cheaper" });
  });

  it("reports an unknown trip clearly", async () => {
    mockApi(404, { detail: "Trip trip_missing0 was not found." });
    const client = await connect();
    const result = await client.callTool({ name: "get_trip", arguments: { trip_id: "trip_missing0" } });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/not found/);
  });

  it("rejects ids that could change the API path", async () => {
    const calls = mockApi();
    const client = await connect();
    const result = await client.callTool({ name: "get_trip", arguments: { trip_id: "../users/preferences" } });
    expect(result.isError).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("explains missing configuration", async () => {
    vi.stubEnv("TRIP_API_URL", "");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    const client = await connect();
    const result = await client.callTool({ name: "get_trip", arguments: { trip_id: "trip_a52a3010ccae" } });
    expect(text(result)).toMatch(/TRIP_API_URL is missing/);
  });
});

describe("/api/mcp auth", () => {
  const request = (authorization?: string) =>
    new Request("https://capability.example.com/api/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(authorization ? { authorization } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });

  it("fails closed without CAPABILITY_TOKENS and rejects bad tokens", async () => {
    vi.stubEnv("CAPABILITY_TOKENS", "");
    vi.stubEnv("CAPABILITY_TRUSTED_CALLERS", "");
    expect((await createMcpRoute(capability).POST(request("Bearer x"))).status).toBe(503);
    vi.stubEnv("CAPABILITY_TOKENS", "good");
    expect((await createMcpRoute(capability).POST(request("Bearer bad"))).status).toBe(401);
    expect((await createMcpRoute(capability).POST(request("Bearer good"))).status).toBe(200);
  });
});
