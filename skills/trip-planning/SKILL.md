---
name: trip-planning
description: When and how to use the Trip Planner Agent to plan and refine itineraries.
---

# Trip Planner Agent

## When to use it
- The user wants a day-by-day plan for a trip, with activities, timing and an estimated budget.
- The user wants to change a plan they already have ("slower pace", "cheaper hotel", "add a food tour").

## How to use it
1. Call `plan_trip` with the user's request in their own words in `query`. Also fill the fields you know: `destination`, `origin`, `start_date` and `end_date` (YYYY-MM-DD) or `duration_days`, `traveler_count`, `budget` with `currency`, `preferences` and `travel_style`.
2. If the status is `needs_input`, ask the user the returned follow-up questions, then call `plan_trip` again with the answers added. Do not guess dates or budgets.
3. Present the options by name with their estimated totals, and let the user choose before refining.
4. To change a plan, call `refine_trip` with the `trip_id` and one plain-language instruction. Pass `selected_option_id` when the user picked an option.
5. Use `get_trip` to show a plan again without re-planning.

## Important limits
- **Prices are estimates.** The service runs on mock travel providers: hotels, flights and activities are illustrative, and every result says so in its assumptions. Tell the user to verify prices and availability before booking. Never present a plan as booked.
- Plans are kept for a limited time. If `get_trip` or `refine_trip` says the trip was not found, call `plan_trip` again with the full request.
- Planning takes 5–40 seconds. Tell the user it is working rather than calling it twice.
