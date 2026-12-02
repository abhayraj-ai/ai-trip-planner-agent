import { z } from "zod";
import { type CapabilityDefinition, requireEnv, toolError, toolText } from "./kit";
import { skills } from "./skills.generated";
import { describeTrip, TripApiError, tripApi, tripSummary, type TripPayload } from "./trips";

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const TRIP_ID = z.string().regex(/^trip_[A-Za-z0-9]{4,40}$/, "a trip id such as trip_a52a3010ccae");

/** The FastAPI service. TRIP_API_URL is server-only; the public URL is a fallback. */
function apiBase(): string | null {
  return requireEnv("TRIP_API_URL") ?? requireEnv("NEXT_PUBLIC_API_BASE_URL");
}

async function run(path: string, init: { method: "GET" | "POST"; body?: unknown }, timeoutMs: number) {
  const base = apiBase();
  if (!base) return toolError("Trip planning is not configured on this deployment (TRIP_API_URL is missing).");
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const trip: TripPayload = await tripApi(base, path, init, signal);
    return toolText(describeTrip(trip), tripSummary(trip));
  } catch (error) {
    if (signal.aborted) return toolError("The trip service took too long to answer. Try again with a simpler request.");
    if (error instanceof TripApiError) return toolError(error.message);
    return toolError("Trip planning failed unexpectedly.");
  }
}

/** Identity must match capability.json at the repo root; a test checks it. */
export const capability: CapabilityDefinition = {
  id: "trip-planner",
  name: "Trip Planner Agent",
  version: "1.0.0",
  instructions:
    "Plans and refines trips. Prices come from mock providers and are estimates: tell the user to verify before booking, and never present a plan as booked.",
  skills,
  requiredEnv: ["TRIP_API_URL"],
  registerTools(server) {
    server.registerTool(
      "plan_trip",
      {
        title: "Plan a trip",
        description:
          "Plan a trip from a request and preferences. Returns a trip id, itinerary options with day-by-day activities and estimated totals, " +
          "or follow-up questions when key details are missing. Takes 5–40 seconds.",
        inputSchema: {
          query: z.string().trim().min(4).max(4000).describe("The user's trip request in their own words."),
          destination: z.string().max(120).optional(),
          origin: z.string().max(120).optional(),
          start_date: DATE.optional(),
          end_date: DATE.optional(),
          duration_days: z.number().int().min(1).max(45).optional(),
          traveler_count: z.number().int().min(1).max(12).default(1),
          budget: z.number().min(0).optional().describe("Total budget for the trip."),
          currency: z.string().regex(/^[A-Z]{3}$/).default("CAD"),
          preferences: z.array(z.string().max(80)).max(10).default([]).describe("Interests, for example food, museums, hiking."),
          dietary_preferences: z.array(z.string().max(80)).max(10).default([]),
          travel_style: z.enum(["relaxed", "balanced", "packed"]).optional(),
        },
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      async (args) => run("/api/trips/plan", { method: "POST", body: args }, 50_000),
    );

    server.registerTool(
      "get_trip",
      {
        title: "Get a trip",
        description: "Fetch a planned trip by id, with its status and itinerary options.",
        inputSchema: { trip_id: TRIP_ID },
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      async ({ trip_id }) => run(`/api/trips/${trip_id}`, { method: "GET" }, 12_000),
    );

    server.registerTool(
      "refine_trip",
      {
        title: "Refine a trip",
        description:
          "Change a planned trip from one plain-language instruction, such as 'slower pace' or 'keep it under 1,500 CAD'. Returns the updated plan.",
        inputSchema: {
          trip_id: TRIP_ID,
          instruction: z.string().trim().min(3).max(2000),
          selected_option_id: z.string().max(80).optional().describe("The option the user picked, from plan_trip."),
        },
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      async ({ trip_id, ...body }) => run(`/api/trips/${trip_id}/refine`, { method: "POST", body }, 50_000),
    );
  },
};
