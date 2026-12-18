import dotenv from "dotenv";
import path from "path";
import fs from "fs";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

// ── Queue IDs ──────────────────────────────────────────────────────────────
const Q_RANKED = 1100;
const Q_NORMAL = 1090;
const Q_HYPER = 1130;
const Q_DOUBLE = 1160;

// ── Types ──────────────────────────────────────────────────────────────────
interface Unit {
  character_id: string;
  itemNames: string[];
  rarity: number; // 0=1-cost, 1=2-cost, 2=3-cost, 4=4-cost, 6=5-cost (non-contiguous)
  tier: number;   // star level 1/2/3
}

interface Trait {
  name: string;
  num_units: number;
  style: number;       // 0=inactive, 1=bronze, 2=silver, 3=gold, 4=prismatic
  tier_current: number;
  tier_total: number;
}

interface Participant {
  puuid: string;
  riotIdGameName: string;
  riotIdTagline: string;
  placement: number;
  level: number;
  last_round: number;
  gold_left: number;
  time_eliminated: number;
  win: boolean;
  companion: { item_ID: number; content_ID: string };
  units: Unit[];
  traits: Trait[];
}

interface MatchFile {
  metadata: { match_id: string };
  info: {
    game_datetime: number;
    queue_id: number;
    tft_set_number: number;
    tft_game_type: string;
    participants: Participant[];
  };
}

interface PlayerGame {
  matchId: string;
  datetime: number;
  queueId: number;
  setNumber: number;
  placement: number;
  level: number;
  goldLeft: number;
  win: boolean;
  units: Unit[];
  traits: Trait[];
  companionId: number;
  companionContentId: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function cleanId(raw: string): string {
  // Strip prefix first, then suffix, then trailing set number
  // Handles both DA_ (Set 19+) and TFT16_ (older sets)
  return raw
    .replace(/^DA_\d+_/, "")          // "DA_19_Ahri" → "Ahri"
    .replace(/^TFT\d+[a-z]?_/, "")    // "TFT16_Annie" → "Annie"
    .replace(/^DA_/, "")               // "DA_Qiyana19" → "Qiyana19"
    .replace(/_.+$/, "")               // "Seraphine19_Indie" → "Seraphine19"
    .replace(/\d+$/, "");              // "Seraphine19" → "Seraphine"
}

function avg(nums: number[]): number {
  if (!nums.length) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function dateKey(ms: number, format: "month" | "day"): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  if (format === "month") return `${y}-${m}`;
  return `${y}-${m}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function activeTraits(traits: Trait[]): string[] {
  return traits
    .filter((t) => t.style > 0)
    .sort((a, b) => b.num_units - a.num_units || b.style - a.style)
    .map((t) => cleanId(t.name));
}

// ── Stats ──────────────────────────────────────────────────────────────────

function computeStats(games: PlayerGame[]) {
  const ranked = games
    .filter((g) => g.queueId === Q_RANKED)
    .sort((a, b) => a.datetime - b.datetime); // chronological for streaks

  const byQueue = {
    ranked: games.filter((g) => g.queueId === Q_RANKED).length,
    normal: games.filter((g) => g.queueId === Q_NORMAL).length,
    hyperRoll: games.filter((g) => g.queueId === Q_HYPER).length,
    doubleUp: games.filter((g) => g.queueId === Q_DOUBLE).length,
    other: games.filter(
      (g) => ![Q_RANKED, Q_NORMAL, Q_HYPER, Q_DOUBLE].includes(g.queueId)
    ).length,
  };

  const setMap = new Map<number, number>();
  for (const g of games) setMap.set(g.setNumber, (setMap.get(g.setNumber) ?? 0) + 1);

  // ── Placement ──
  const placements = ranked.map((g) => g.placement);
  const placementDist: Record<string, number> = {};
  for (let i = 1; i <= 8; i++) placementDist[i] = 0;
  for (const p of placements) placementDist[p] = (placementDist[p] ?? 0) + 1;

  // ── Units ──
  const unitMap = new Map<string, { games: number; threeStarGames: number; characterId: string }>();
  for (const g of ranked) {
    const seen = new Set<string>();
    for (const u of g.units) {
      const id = cleanId(u.character_id);
      if (seen.has(id)) continue;
      seen.add(id);
      const r = unitMap.get(id) ?? { games: 0, threeStarGames: 0, characterId: u.character_id };
      r.games++;
      if (u.tier === 3) r.threeStarGames++;
      unitMap.set(id, r);
    }
  }
  const topUnits = [...unitMap.entries()]
    .sort((a, b) => b[1].games - a[1].games)
    .slice(0, 10)
    .map(([name, v]) => ({ name, characterId: v.characterId, games: v.games, threeStarGames: v.threeStarGames }));

  // ── Traits ──
  const traitMap = new Map<string, { games: number; placements: number[] }>();
  for (const g of ranked) {
    for (const t of activeTraits(g.traits)) {
      const r = traitMap.get(t) ?? { games: 0, placements: [] };
      r.games++;
      r.placements.push(g.placement);
      traitMap.set(t, r);
    }
  }
  const topTraits = [...traitMap.entries()]
    .sort((a, b) => b[1].games - a[1].games)
    .slice(0, 8)
    .map(([name, v]) => ({
      name,
      games: v.games,
      avgPlacement: round2(avg(v.placements)),
    }));

  // ── Comp signatures (top 3 active traits per game, sorted α) ──
  const compMap = new Map<string, { games: number; placements: number[] }>();
  for (const g of ranked) {
    const sig = activeTraits(g.traits).slice(0, 3).sort().join(" + ");
    if (!sig) continue;
    const r = compMap.get(sig) ?? { games: 0, placements: [] };
    r.games++;
    r.placements.push(g.placement);
    compMap.set(sig, r);
  }
  const topComps = [...compMap.entries()]
    .sort((a, b) => b[1].games - a[1].games)
    .slice(0, 5)
    .map(([sig, v]) => ({
      traits: sig.split(" + "),
      games: v.games,
      avgPlacement: round2(avg(v.placements)),
    }));

  // ── Items (skip components, augments, and emblems — full items only) ──
  const itemMap = new Map<string, number>();
  for (const g of ranked) {
    for (const u of g.units) {
      for (const item of u.itemNames) {
        const id = cleanId(item);
        if (
          id.includes("Component") ||
          id.includes("Emblem") ||
          id.includes("HeavenlyPrayer") ||
          id.startsWith("Artifact_") ||
          id === ""
        )
          continue;
        itemMap.set(id, (itemMap.get(id) ?? 0) + 1);
      }
    }
  }
  const topItems = [...itemMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name, count]) => ({ name, count }));

  // ── Little Legend ──
  const legendMap = new Map<string, { itemId: number; games: number }>();
  for (const g of ranked) {
    const key = g.companionContentId;
    const r = legendMap.get(key) ?? { itemId: g.companionId, games: 0 };
    r.games++;
    legendMap.set(key, r);
  }
  const favouriteLittleLegend = [...legendMap.entries()].sort(
    (a, b) => b[1].games - a[1].games
  )[0] ?? null;

  // ── Playstyle ──
  // rarity 0/1/2 = 1/2/3-cost; any ★★★ of a 1/2/3-cost unit = reroll game.
  const rerollGames = ranked.filter((g) =>
    g.units.some((u) => u.tier === 3 && u.rarity <= 2)
  ).length;
  const fast8Games = ranked.filter((g) => g.level >= 8).length;
  const fast9Games = ranked.filter((g) => g.level >= 9).length;

  // ── Streaks ──
  let bestTop4 = 0, curTop4 = 0, worstLoss = 0, curLoss = 0, bestWin = 0, curWin = 0;
  for (const g of ranked) {
    if (g.placement === 1) { curWin++; bestWin = Math.max(bestWin, curWin); } else { curWin = 0; }
    if (g.placement <= 4) {
      curTop4++;
      curLoss = 0;
      bestTop4 = Math.max(bestTop4, curTop4);
    } else {
      curLoss++;
      curTop4 = 0;
      worstLoss = Math.max(worstLoss, curLoss);
    }
  }

  // ── 3-star highlights ──
  const mostThreeStars = ranked
    .map((g) => {
      const stars = g.units
        .filter((u) => u.tier === 3)
        .map((u) => cleanId(u.character_id));
      return { matchId: g.matchId, count: stars.length, units: stars };
    })
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count)[0] ?? null;

  const rarityToCost = (rarity: number): number => {
    if (rarity <= 2) return rarity + 1;
    if (rarity <= 4) return 4;
    return 5;
  };
  const highCostThreeStars = ranked.flatMap((g) =>
    g.units
      .filter((u) => u.tier === 3 && u.rarity >= 3 && u.rarity <= 6)
      .map((u) => ({
        unit: cleanId(u.character_id),
        cost: rarityToCost(u.rarity),
        matchId: g.matchId,
      }))
  );

  // ── Monthly / busiest day ──
  const monthMap = new Map<string, { games: number; placements: number[] }>();
  const dayMap = new Map<string, number>();
  for (const g of ranked) {
    const mk = dateKey(g.datetime, "month");
    const mr = monthMap.get(mk) ?? { games: 0, placements: [] };
    mr.games++;
    mr.placements.push(g.placement);
    monthMap.set(mk, mr);

    const dk = dateKey(g.datetime, "day");
    dayMap.set(dk, (dayMap.get(dk) ?? 0) + 1);
  }
  const monthlyActivity = [...monthMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, v]) => ({
      month,
      games: v.games,
      avgPlacement: round2(avg(v.placements)),
    }));

  const busiestDay = [...dayMap.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;

  return {
    total: games.length,
    byQueue,
    sets: Object.fromEntries([...setMap.entries()].sort((a, b) => a[0] - b[0])),
    ranked: {
      games: ranked.length,
      avgPlacement: round2(avg(placements)),
      top4Rate: ranked.length
        ? round2(ranked.filter((g) => g.placement <= 4).length / ranked.length)
        : 0,
      winRate: ranked.length
        ? round2(ranked.filter((g) => g.placement === 1).length / ranked.length)
        : 0,
      placementDist,
    },
    topUnits,
    topTraits,
    topComps,
    topItems,
    favouriteLittleLegend: favouriteLittleLegend
      ? {
          contentId: favouriteLittleLegend[0],
          itemId: favouriteLittleLegend[1].itemId,
          games: favouriteLittleLegend[1].games,
        }
      : null,
    playstyle: {
      avgLevel: round2(avg(ranked.map((g) => g.level))),
      avgGoldLeft: round2(avg(ranked.map((g) => g.goldLeft))),
      rerollRate: ranked.length ? round2(rerollGames / ranked.length) : 0,
      fast8Rate: ranked.length ? round2(fast8Games / ranked.length) : 0,
      fast9Rate: ranked.length ? round2(fast9Games / ranked.length) : 0,
    },
    highlights: {
      bestWinStreak: bestWin,
      bestTop4Streak: bestTop4,
      longestLosingStreak: worstLoss,
      mostThreeStarsInGame: mostThreeStars,
      highCostThreeStars: highCostThreeStars.slice(0, 10),
    },
    monthlyActivity,
    busiestDay: busiestDay ? { date: busiestDay[0], games: busiestDay[1] } : null,
  };
}

// ── Per-set stats ──────────────────────────────────────────────────────────

function topUnitsFrom(gamesSubset: PlayerGame[], limit = 8) {
  const unitMap = new Map<
    string,
    { games: number; threeStarGames: number; characterId: string }
  >();
  for (const g of gamesSubset) {
    const seen = new Set<string>();
    for (const u of g.units) {
      const id = cleanId(u.character_id);
      if (seen.has(id)) continue;
      seen.add(id);
      const r = unitMap.get(id) ?? {
        games: 0,
        threeStarGames: 0,
        characterId: u.character_id,
      };
      r.games++;
      if (u.tier === 3) r.threeStarGames++;
      unitMap.set(id, r);
    }
  }
  return [...unitMap.entries()]
    .sort((a, b) => b[1].games - a[1].games)
    .slice(0, limit)
    .map(([name, v]) => ({
      name,
      characterId: v.characterId,
      games: v.games,
      threeStarGames: v.threeStarGames,
    }));
}

function computePerSetStats(games: PlayerGame[], minGames = 5) {
  const setNumbers = [...new Set(games.map((g) => g.setNumber))].sort(
    (a, b) => a - b
  );

  const result: Record<
    string,
    {
      games: number;
      rankedGames: number;
      avgPlacement: number | null;
      top4Rate: number | null;
      winRate: number | null;
      bestWinStreak: number;
      bestTop4Streak: number;
      earlyAvgPlacement: number | null;
      lateAvgPlacement: number | null;
      monthRange: { first: string; last: string } | null;
      topUnits: Array<{
        name: string;
        characterId: string;
        games: number;
        threeStarGames: number;
      }>;
      allModeTopUnits: Array<{
        name: string;
        characterId: string;
        games: number;
        threeStarGames: number;
      }>;
      topComps: Array<{ traits: string[]; games: number; avgPlacement: number }>;
      mostThreeStarsInGame: { count: number; units: string[] } | null;
    }
  > = {};

  for (const setNum of setNumbers) {
    const setGames = games
      .filter((g) => g.setNumber === setNum)
      .sort((a, b) => a.datetime - b.datetime);
    if (setGames.length < minGames) continue;

    const ranked = setGames.filter((g) => g.queueId === Q_RANKED);

    // Month range
    const months = setGames.map((g) => dateKey(g.datetime, "month")).sort();
    const monthRange =
      months.length > 0
        ? { first: months[0], last: months[months.length - 1] }
        : null;

    // Ranked stats
    const placements = ranked.map((g) => g.placement);
    const top4s = ranked.filter((g) => g.placement <= 4).length;
    const wins = ranked.filter((g) => g.placement === 1).length;

    // Improvement arc — first vs second half
    const half = Math.floor(ranked.length / 2);
    const early = ranked.slice(0, half).map((g) => g.placement);
    const late = ranked.slice(half).map((g) => g.placement);

    // Best top-4 streak and win streak in this set
    let bestStreak = 0, curStreak = 0, bestWinStreak = 0, curWinStreak = 0;
    for (const g of ranked) {
      if (g.placement === 1) { curWinStreak++; bestWinStreak = Math.max(bestWinStreak, curWinStreak); } else { curWinStreak = 0; }
      if (g.placement <= 4) { curStreak++; bestStreak = Math.max(bestStreak, curStreak); } else { curStreak = 0; }
    }

    // Most 3-stars in a single game (ranked)
    const mostStars = ranked
      .map((g) => {
        const stars = g.units
          .filter((u) => u.tier === 3)
          .map((u) => cleanId(u.character_id));
        return { count: stars.length, units: stars };
      })
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count)[0] ?? null;

    // Top comps (ranked)
    const compMap = new Map<string, { games: number; placements: number[] }>();
    for (const g of ranked) {
      const sig = activeTraits(g.traits).slice(0, 3).sort().join(" + ");
      if (!sig) continue;
      const r = compMap.get(sig) ?? { games: 0, placements: [] };
      r.games++;
      r.placements.push(g.placement);
      compMap.set(sig, r);
    }
    const topComps = [...compMap.entries()]
      .sort((a, b) => b[1].games - a[1].games)
      .slice(0, 3)
      .map(([sig, v]) => ({
        traits: sig.split(" + "),
        games: v.games,
        avgPlacement: round2(avg(v.placements)),
      }));

    result[setNum] = {
      games: setGames.length,
      rankedGames: ranked.length,
      avgPlacement: ranked.length ? round2(avg(placements)) : null,
      top4Rate: ranked.length ? round2(top4s / ranked.length) : null,
      winRate: ranked.length ? round2(wins / ranked.length) : null,
      bestWinStreak,
      bestTop4Streak: bestStreak,
      earlyAvgPlacement: early.length ? round2(avg(early)) : null,
      lateAvgPlacement: late.length ? round2(avg(late)) : null,
      monthRange,
      topUnits: topUnitsFrom(ranked, 8),
      allModeTopUnits: topUnitsFrom(setGames, 5),
      topComps,
      mostThreeStarsInGame: mostStars,
    };
  }

  return result;
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main() {
  const [, , puuid] = process.argv;

  if (!puuid) {
    console.error("Usage: npx tsx scripts/build-recap.ts <puuid>");
    console.error(
      "Tip: the PUUID is the directory name inside data/raw/"
    );
    process.exit(1);
  }

  const rawDir = path.resolve(process.cwd(), "data", "raw", puuid);
  if (!fs.existsSync(rawDir)) {
    console.error(`No data at ${rawDir}. Run fetch-player first.`);
    process.exit(1);
  }

  // Load all match files
  const files = fs.readdirSync(rawDir).filter((f) => f.endsWith(".json") && f !== "rank.json");
  console.log(`Loading ${files.length} match files for ${puuid.slice(0, 16)}…`);

  const games: PlayerGame[] = [];
  let gameName = "";
  let tagLine = "";

  for (const file of files) {
    const raw = JSON.parse(
      fs.readFileSync(path.join(rawDir, file), "utf-8")
    ) as MatchFile;
    const p = raw.info.participants.find((x) => x.puuid === puuid);
    if (!p) continue;

    if (!gameName && p.riotIdGameName) {
      gameName = p.riotIdGameName;
      tagLine = p.riotIdTagline;
    }

    games.push({
      matchId: raw.metadata.match_id,
      datetime: raw.info.game_datetime,
      queueId: raw.info.queue_id,
      setNumber: raw.info.tft_set_number,
      placement: p.placement,
      level: p.level,
      goldLeft: p.gold_left,
      win: p.win,
      units: p.units,
      traits: p.traits,
      companionId: p.companion.item_ID,
      companionContentId: p.companion.content_ID,
    });
  }

  if (!games.length) {
    console.error("No games found for this PUUID in the loaded files.");
    process.exit(1);
  }

  // Filter to 2026 TFT sets only (sets 16–19); earlier set numbers
  // appear in special/revival modes and shouldn't count toward the year recap.
  const MIN_SET = 16;
  const filteredGames = games.filter((g) => g.setNumber >= MIN_SET);
  const skipped = games.length - filteredGames.length;
  if (skipped > 0) {
    console.log(`  Skipped ${skipped} games from pre-Set${MIN_SET} modes (sets: ${[...new Set(games.filter(g=>g.setNumber < MIN_SET).map(g=>g.setNumber))].join(",")})`);
  }

  console.log(`Player: ${gameName}#${tagLine} — ${filteredGames.length} games (sets 16+)`);

  // Compute stats
  console.log("Computing stats…");
  const stats = computeStats(filteredGames);
  const perSet = computePerSetStats(filteredGames);
  const r = stats.ranked;
  console.log(
    `  Ranked: ${r.games} games | avg placement ${r.avgPlacement} | top-4 ${Math.round(r.top4Rate * 100)}% | wins ${Math.round(r.winRate * 100)}%`
  );

  // Write recap JSON (narrative is derived client-side from stats via preset archetypes)
  const slug = `${gameName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${tagLine.toLowerCase()}`;
  const recapsDir = path.resolve(process.cwd(), "data", "recaps");
  fs.mkdirSync(recapsDir, { recursive: true });

  const recap = {
    player: { gameName, tagLine, puuid },
    computedAt: new Date().toISOString(),
    stats: { ...stats, perSet },
  };

  const outPath = path.join(recapsDir, `${slug}.json`);
  fs.writeFileSync(outPath, JSON.stringify(recap, null, 2), "utf-8");

  console.log(`\nRecap written to:\n  ${outPath}`);
}

main().catch((err: Error) => {
  console.error(`\nError: ${err.message}`);
  process.exit(1);
});
