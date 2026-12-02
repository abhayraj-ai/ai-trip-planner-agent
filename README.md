# AI Trip Planner Agent

[![CI](https://github.com/abhayraj-ai/ai-trip-planner-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/abhayraj-ai/ai-trip-planner-agent/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-PolyForm_Noncommercial-orange.svg)](LICENSE) [![Live demo](https://img.shields.io/badge/demo-live-2ea44f.svg)](https://ai-trip-concierge-agent.vercel.app)

A production-oriented monorepo for a tool-first, source-backed AI travel concierge. The MVP runs locally with mock providers, while the backend architecture is ready for real flight, hotel, places, routing, events, weather, and currency APIs.

## Live Deployment

- Frontend: [https://ai-trip-concierge-agent.vercel.app](https://ai-trip-concierge-agent.vercel.app)
- Backend API: [https://ai-trip-concierge-agent-api.vercel.app](https://ai-trip-concierge-agent-api.vercel.app)
- API health check: [https://ai-trip-concierge-agent-api.vercel.app/api/health](https://ai-trip-concierge-agent-api.vercel.app/api/health)

## What This Builds

- Next.js App Router frontend with a premium map-first planner UI.
- FastAPI backend with LangGraph orchestration, provider interfaces, validation, repair, and source metadata.
- Mock providers for end-to-end trip generation without paid API keys.
- SSE progress streaming endpoint for agent step visibility.
- PostgreSQL, Redis, pgvector-ready persistence model, and deployment-ready Docker config.

## Local Setup

```bash
cp .env.example .env
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.env.example apps/api/.env
```

Install dependencies:

```bash
pnpm install
cd apps/api
uv venv
uv pip install -e ".[dev]"
```

Start infrastructure:

```bash
docker compose up postgres redis
```

Run backend:

```bash
cd apps/api
uv run uvicorn src.main:app --reload --host 0.0.0.0 --port 8000
```

Run frontend:

```bash
pnpm --filter web dev
```

Open:

- Frontend: http://localhost:3000
- Backend health: http://localhost:8000/api/health

## MVP Demo Prompt

```text
Plan a 3-day trip from Toronto to Delhi. I prefer vegetarian food, cultural places, photography spots, and a balanced pace.
```

The backend will use mock providers when `MOCK_MODE=true`, returning 3 itinerary options with flights, hotel options, attractions, vegetarian restaurants, local events, routes, budget estimates, booking links, warnings, and provider source metadata.

## Architecture Principles

This is not a single LLM prompt. The backend follows:

```text
Intent parsing
→ missing info checks
→ research planning
→ provider/tool calls
→ normalization
→ route optimization
→ itinerary building
→ budget estimation
→ validation
→ critique
→ repair loop
→ final structured response
```

LLMs are reserved for reasoning, summarization, critique, and personalization. Deterministic services handle retrieval, calculations, validation, routing, and provider boundaries.

## Useful Commands

```bash
pnpm dev
pnpm build
pnpm lint
pnpm test
cd apps/api && uv run pytest
```

## Use as an agent-hub capability

The web app is also an MCP server, so [agent-hub](https://github.com/abhayraj-ai/agent-hub) and any MCP client can plan trips as a tool. It follows the [capability template](https://github.com/abhayraj-ai/agent-capability-template).

| Tool | What it does |
|---|---|
| `plan_trip` | Plans a trip from a request and preferences; returns a trip id, itinerary options and estimated totals, or follow-up questions |
| `get_trip` | Fetches a planned trip by id |
| `refine_trip` | Changes a plan from one plain-language instruction |

- **Endpoint:** `POST /api/mcp` on the frontend deployment (Streamable HTTP, stateless) with `Authorization: Bearer <token>`. It calls the FastAPI service at `TRIP_API_URL`. The hub is trusted by its Vercel identity: list its `team_id/project` in `CAPABILITY_TRUSTED_CALLERS` (no shared secret). Other clients can use bearer tokens from `CAPABILITY_TOKENS`. With neither set, the endpoint refuses every request.
- **Contract:** [`capability.json`](capability.json) declares the tools; [`skills/trip-planning/SKILL.md`](skills/trip-planning/SKILL.md) tells an agent how to use them, including that prices come from mock providers; [`evals/cases.json`](evals/cases.json) holds the checks the hub runs against a deployment.
- **Health:** `GET /api/health` reports whether the configuration is set, never its values.

```bash
npm test                  # includes the MCP contract, tool and auth tests
npm run capability:check  # validates capability.json and evals against the hub schema
```

## Deployment

- Frontend: Vercel project `ai-trip-planner-agent-frontend`, rooted at `apps/web`
- Backend API: Vercel project `ai-trip-planner-agent-backend`, rooted at `apps/api`, for the current mock MVP
- Database: Supabase Postgres, Neon, Azure PostgreSQL, or RDS
- Redis: Upstash Redis, Azure Cache for Redis, or managed Redis

See `docs/DEPLOYMENT.md` for details.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks and the pull request workflow, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community guidelines.

## Security

Please report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## License

PolyForm Noncommercial 1.0.0. See [LICENSE](LICENSE).
