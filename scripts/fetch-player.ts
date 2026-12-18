import dotenv from "dotenv";
import path from "path";
import fs from "fs";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

// ── Constants ──────────────────────────────────────────────────────────────
const REGION = "https://americas.api.riotgames.com";
const PLATFORM = "https://na1.api.riotgames.com"; // platform routing for summoner/league
const START_TIME = 1767225600; // 2026-01-01T00:00:00Z
const PAGE_SIZE = 200;
const DELAY_MS = 1300; // ~92 req/2min; dev limit is 100/2min

// ── Types ──────────────────────────────────────────────────────────────────
interface AccountDto {
  puuid: string;
  gameName: string;
  tagLine: string;
}

// ── Utilities ──────────────────────────────────────────────────────────────
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function riotFetch(url: string): Promise<unknown> {
  const apiKey = process.env.RIOT_API_KEY;
  if (!apiKey) {
    throw new Error(
      "RIOT_API_KEY is not set. Add it to .env.local (see .env.example)."
    );
  }

  while (true) {
    const response = await fetch(url, {
      headers: { "X-Riot-Token": apiKey },
    });

    if (response.status === 429) {
      const retryAfter = response.headers.get("Retry-After");
      const waitMs = retryAfter ? (parseInt(retryAfter, 10) + 1) * 1000 : 60_000;
      console.log(`\n  Rate limited. Waiting ${waitMs / 1000}s…`);
      await sleep(waitMs);
      continue;
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error(
        `API key rejected (${response.status}). Regenerate at https://developer.riotgames.com`
      );
    }

    if (!response.ok) {
      throw new Error(`Riot API ${response.status} ${response.statusText}: ${url}`);
    }

    const data = await response.json();
    await sleep(DELAY_MS);
    return data;
  }
}

function matchDir(puuid: string): string {
  return path.resolve(process.cwd(), "data", "raw", puuid);
}

// ── Step 2: Resolve PUUID ──────────────────────────────────────────────────
async function fetchPuuid(gameName: string, tagLine: string): Promise<string> {
  const url = `${REGION}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`;
  console.log(`Looking up ${gameName}#${tagLine}…`);
  const data = (await riotFetch(url)) as AccountDto;
  if (!data.puuid) throw new Error("No puuid in account response");
  return data.puuid;
}

// ── Step 3: Page all 2026 match IDs ───────────────────────────────────────
async function fetchAllMatchIds(puuid: string): Promise<string[]> {
  const allIds: string[] = [];
  let start = 0;
  process.stdout.write("Paging match IDs");

  while (true) {
    const url =
      `${REGION}/tft/match/v1/matches/by-puuid/${puuid}/ids` +
      `?start=${start}&count=${PAGE_SIZE}&startTime=${START_TIME}`;

    const page = (await riotFetch(url)) as string[];
    process.stdout.write(".");

    if (page.length === 0) break;
    allIds.push(...page);
    start += page.length;
    if (page.length < PAGE_SIZE) break;
  }

  process.stdout.write("\n");
  return allIds;
}

// ── Step 3b: Fetch and cache rank ─────────────────────────────────────────
async function fetchAndCacheRank(puuid: string): Promise<void> {
  const dir = matchDir(puuid);
  const rankFile = path.join(dir, "rank.json");

  if (fs.existsSync(rankFile)) {
    console.log("  Rank already cached.");
    return;
  }

  console.log("Fetching rank…");
  const summoner = (await riotFetch(
    `${PLATFORM}/tft/summoner/v1/summoners/by-puuid/${puuid}`
  )) as { id: string };

  const entries = await riotFetch(
    `${PLATFORM}/tft/league/v1/entries/by-summoner/${summoner.id}`
  );

  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(rankFile, JSON.stringify({ summonerId: summoner.id, entries }, null, 2), "utf-8");

  const ranked = (entries as Array<{ queueType: string; tier: string; rank: string; leaguePoints: number }>)
    .find(e => e.queueType === "RANKED_TFT");
  if (ranked) {
    console.log(`  Rank: ${ranked.tier} ${ranked.rank} ${ranked.leaguePoints} LP`);
  } else {
    console.log("  No RANKED_TFT entry found (player may be unranked).");
  }
}

// ── Step 4: Fetch and cache one match ─────────────────────────────────────
async function fetchAndCacheMatch(puuid: string, matchId: string): Promise<{ path: string; cached: boolean }> {
  const dir = matchDir(puuid);
  const file = path.join(dir, `${matchId}.json`);

  if (fs.existsSync(file)) {
    return { path: file, cached: true };
  }

  const url = `${REGION}/tft/match/v1/matches/${matchId}`;
  const data = await riotFetch(url);

  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf-8");

  return { path: file, cached: false };
}

// ── Main ───────────────────────────────────────────────────────────────────
async function main(): Promise<void> {
  const [, , gameName, tagLine] = process.argv;

  if (!gameName || !tagLine) {
    console.error("Usage: npx tsx scripts/fetch-player.ts <gameName> <tagLine>");
    console.error("Example: npx tsx scripts/fetch-player.ts Magolich 3607");
    process.exit(1);
  }

  const puuid = await fetchPuuid(gameName, tagLine);
  console.log(`PUUID: ${puuid}`);

  const matchIds = await fetchAllMatchIds(puuid);
  console.log(`Found ${matchIds.length} matches in 2026.`);

  if (matchIds.length === 0) {
    console.log("No matches to download. Done.");
    return;
  }

  const alreadyCached = matchIds.filter((id) =>
    fs.existsSync(path.join(matchDir(puuid), `${id}.json`))
  ).length;
  const toFetch = matchIds.length - alreadyCached;
  console.log(`${alreadyCached} already cached, downloading ${toFetch} new…`);
  if (toFetch > 0) {
    const etaMin = Math.round((toFetch * DELAY_MS) / 60_000);
    console.log(`ETA: ~${etaMin} minute${etaMin !== 1 ? "s" : ""}`);
  }

  let done = 0;
  let lastFile = "";

  for (const matchId of matchIds) {
    const result = await fetchAndCacheMatch(puuid, matchId);
    done++;
    lastFile = result.path;
    const label = result.cached ? "skip" : "save";
    process.stdout.write(`  [${label}] ${done}/${matchIds.length} ${matchId}\r`);
  }

  process.stdout.write("\n");
  console.log(`\nDone. Example file:\n  ${lastFile}`);

  await fetchAndCacheRank(puuid);
}

main().catch((err: Error) => {
  console.error(`\nError: ${err.message}`);
  process.exit(1);
});
