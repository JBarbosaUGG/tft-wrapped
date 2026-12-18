# TFT Wrapped — project brief for Claude

## What this is
A "Spotify Wrapped"-style year-in-review for Teamfight Tactics players, built for the EG Claude Code Hackathon.
A player enters their Riot ID and gets a swipeable story of their TFT year: stats, favourite comps, playstyle
personality, highlight games and a shareable summary card.

Deadline: Friday Dec 18, 5:00 PM ET. Deliverables: working prototype (hosted URL), 3-minute demo video,
one-paragraph summary. A polished narrow demo beats a broad buggy one. Always keep the app in a demoable state.

## Stack
- Next.js (App Router) + TypeScript + Tailwind CSS
- Deployed on Vercel
- Riot Games API for match data; Community Dragon for champion/trait/item names and icons

## Architecture (keep it simple)
1. `scripts/fetch-player.ts <gameName> <tagLine>`: resolves PUUID, pages all 2026 match IDs, downloads each
   match, caches raw JSON to `data/raw/<puuid>/<matchId>.json`. Skip matches already cached. Respect rate limits.
2. `scripts/build-recap.ts <puuid>`: reads cached matches, computes all stats in code, writes `data/recaps/<slug>.json`.
3. The web app reads recap JSON and renders the Wrapped cards. Precomputed demo players must load instantly.
4. Live `/api/generate` route: streams progress via SSE while fetching + caching all 2026 matches, then saves the recap.
5. Personality / roast narrative is derived client-side in `derivePersonality()` from the computed stats via a preset archetype system (no LLM).

## Riot API notes
- Key lives in `.env.local` as `RIOT_API_KEY`. Never expose it client-side. Never commit `.env.local`.
- Dev keys expire every 24 hours. If calls start returning 401/403, the key needs regenerating at developer.riotgames.com.
- Dev key rate limits: 20 requests/second and 100 requests/2 minutes. Throttle and retry on 429 using the `Retry-After` header.
- Account lookup (regional host, e.g. americas): `GET /riot/account/v1/accounts/by-riot-id/{gameName}/{tagLine}` returns `puuid`
- Match IDs (regional host): `GET /tft/match/v1/matches/by-puuid/{puuid}/ids?start=0&count=200&startTime=1767225600`
  (startTime = Jan 1 2026 UTC, in epoch seconds). Page with `start` until an empty list comes back.
- Match detail (regional host): `GET /tft/match/v1/matches/{matchId}`
- Useful match fields: `info.game_datetime`, `info.queue_id`, `info.tft_set_number`, `info.tft_game_type`, and per participant:
  `placement`, `level`, `last_round`, `gold_left`, `total_damage_to_players`, `players_eliminated`, `time_eliminated`,
  `traits[]` (name, num_units, style, tier_current), `units[]` (character_id, tier = star level, rarity, itemNames), `companion`.
- Inspect a real match JSON before writing stats code; don't assume fields exist.
- Community Dragon data: https://raw.communitydragon.org/latest/cdragon/tft/en_us.json (map internal IDs like
  `TFT13_Jinx` / trait API names to display names and icons).

## Stats to compute (in code, never by the LLM)
- Games played, by queue (ranked / normal / Double Up / Hyper Roll) and by set; avg placement; top-4 rate; win count
- Most-played comps (top traits combos), most-played units, most-built items, favourite Little Legend
- Playstyle signals: avg level at death, reroll tendency (3-star low-cost units), fast-8/9 tendency, gold left at death
- Highlights: best streak of top 4s, longest losing streak, best comeback (if detectable), most damage in a game,
  most 3-star units in one game, any 4-cost/5-cost 3-stars
- Month-by-month activity and placement trend; busiest day

## Narrative (preset-based)
- No LLM: personality title + description + roast is computed client-side in `derivePersonality()`
  (in `app/wrapped/[slug]/WrappedClient.tsx`) by scoring stats against a set of archetype presets
  (Fast-9 Rusher, 3-Star Machine, Hyper Roll Addict, One-Trick, Climber, Consistent Contender, etc.).
- Tone: fun, specific, gamer-literate, never mean-spirited. Each preset includes a positive-leaning roast.
- To add a new archetype: add a check (threshold on playstyle/mode/volume/loyalty stats) and return
  `{ title, description, roast }`. Order checks so the most distinctive signal wins.

## UI
- Full-screen, swipeable/tappable story cards (mobile-first), bold colours, big numbers, champion icons.
- Card order: intro → games played → avg placement & top-4 rate → favourite comps → favourite units/items →
  playstyle personality reveal → highlights → month-by-month → roast (optional) → share card.
- Share card: one image summarizing the year (use @vercel/og or html-to-image), downloadable.

## Working rules
- Plan before big changes; keep commits small and frequent.
- Get one real player working end to end before adding features.
- Add a `/demo` route with 2–3 precomputed players for the recorded demo.
- Don't add auth, databases, or accounts unless explicitly asked.
