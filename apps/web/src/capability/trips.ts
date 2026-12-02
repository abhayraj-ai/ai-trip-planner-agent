/**
 * Server-side client for the FastAPI trip service, used by the MCP tools.
 * Results are condensed to text an agent can relay, plus a small structured
 * summary; the full itinerary stays available through the web app.
 */

export class TripApiError extends Error {
  constructor(
    readonly kind: "not_found" | "invalid" | "unavailable",
    message: string,
  ) {
    super(message);
  }
}

interface Activity {
  start_time?: string;
  end_time?: string;
  title?: string;
  estimated_cost?: number;
}

interface Day {
  day_number?: number;
  title?: string;
  activities?: Activity[];
}

interface Option {
  id?: string;
  name?: string;
  best_for?: string;
  pace?: string;
  estimated_total?: number;
  currency?: string;
  confidence?: string;
  highlights?: string[];
  days?: Day[];
  warnings?: string[];
}

export interface TripPayload {
  trip_id: string;
  status: string;
  follow_up_questions?: string[];
  result?: {
    summary?: { title?: string; destination?: string | null; duration_days?: number | null; traveler_count?: number; currency?: string; assumptions?: string[] };
    options?: Option[];
    warnings?: string[];
    error?: string;
  } | null;
}

export async function tripApi(
  baseUrl: string,
  path: string,
  init: { method: "GET" | "POST"; body?: unknown },
  signal: AbortSignal,
): Promise<TripPayload> {
  let response: Response;
  try {
    response = await fetch(new URL(path, baseUrl), {
      method: init.method,
      headers: init.body ? { "Content-Type": "application/json" } : undefined,
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new TripApiError("unavailable", "The trip service could not be reached.");
  }
  if (response.status === 404) throw new TripApiError("not_found", "Trip not found. It may have expired; plan it again.");
  if (response.status === 422) {
    const body = (await response.json().catch(() => ({}))) as { detail?: Array<{ loc?: unknown[]; msg?: string }> };
    const detail = (body.detail ?? [])
      .slice(0, 3)
      .map((item) => `${(item.loc ?? []).slice(1).join(".")}: ${item.msg ?? "invalid"}`)
      .join("; ");
    throw new TripApiError("invalid", `The trip request was rejected${detail ? ` (${detail})` : ""}.`);
  }
  if (!response.ok) throw new TripApiError("unavailable", `The trip service returned ${response.status}.`);
  return (await response.json()) as TripPayload;
}

function money(value: number | undefined, currency: string | undefined): string {
  if (typeof value !== "number") return "unknown";
  return `${Math.round(value).toLocaleString("en-US")} ${currency ?? ""}`.trim();
}

/** Text an agent can relay, kept to a few thousand characters. */
export function describeTrip(trip: TripPayload): string {
  const lines = [`Trip ${trip.trip_id}: ${trip.status}`];
  if (trip.follow_up_questions?.length) {
    lines.push("", "Questions to ask the user before planning:", ...trip.follow_up_questions.map((q) => `- ${q}`));
  }
  const result = trip.result;
  if (result?.error) lines.push("", `Planning failed: ${result.error}`);
  const summary = result?.summary;
  if (summary) {
    lines.push(
      "",
      `${summary.title ?? "Trip plan"}${summary.destination ? ` to ${summary.destination}` : ""}` +
        `${summary.duration_days ? `, ${summary.duration_days} days` : ""}` +
        `${summary.traveler_count ? `, ${summary.traveler_count} traveller(s)` : ""}`,
    );
    if (summary.assumptions?.length) lines.push("Assumptions:", ...summary.assumptions.map((a) => `- ${a}`));
  }
  for (const option of result?.options ?? []) {
    lines.push(
      "",
      `Option "${option.name ?? option.id}" (id ${option.id}): estimated total ${money(option.estimated_total, option.currency)}, ` +
        `${option.pace ?? "balanced"} pace, ${option.confidence ?? "medium"} confidence${option.best_for ? `. Best for: ${option.best_for}` : ""}`,
    );
    if (option.highlights?.length) lines.push(`Highlights: ${option.highlights.slice(0, 4).join("; ")}`);
    for (const day of option.days ?? []) {
      const activities = (day.activities ?? [])
        .slice(0, 5)
        .map((activity) => `${activity.start_time ?? ""} ${activity.title ?? ""}`.trim())
        .join(", ");
      lines.push(`Day ${day.day_number}: ${day.title ?? ""}${activities ? ` (${activities})` : ""}`);
    }
    for (const warning of option.warnings ?? []) lines.push(`Warning: ${warning}`);
  }
  for (const warning of result?.warnings ?? []) lines.push(`Warning: ${warning}`);
  const text = lines.join("\n");
  return text.length > 8_000 ? `${text.slice(0, 8_000)}\n[shortened; open the trip in the web app for the full plan]` : text;
}

/** Small structured summary for agents that read structuredContent. */
export function tripSummary(trip: TripPayload) {
  return {
    trip_id: trip.trip_id,
    status: trip.status,
    follow_up_questions: trip.follow_up_questions ?? [],
    options: (trip.result?.options ?? []).map((option) => ({
      id: option.id,
      name: option.name,
      estimated_total: option.estimated_total,
      currency: option.currency,
      days: option.days?.length ?? 0,
    })),
  };
}
