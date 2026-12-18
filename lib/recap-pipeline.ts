import path from 'path'
import fs from 'fs'

// ── Queue IDs ──────────────────────────────────────────────────────────────
const Q_RANKED = 1100
const Q_NORMAL = 1090
const Q_HYPER  = 1130
const Q_DOUBLE = 1160

const START_TIME = 1767225600 // 2026-01-01T00:00:00Z

const REGION_HOSTS: Record<string, string> = {
  americas: 'https://americas.api.riotgames.com',
  europe:   'https://europe.api.riotgames.com',
  asia:     'https://asia.api.riotgames.com',
  sea:      'https://sea.api.riotgames.com',
}

// Dev-key budget: 100 req / 120 s and 20 req / sec. Leave 10% headroom on the
// long window so transient slowness doesn't push us into 429s.
const LONG_WINDOW_MS = 120_000
const LONG_WINDOW_MAX = 90
const SHORT_WINDOW_MS = 1_000
const SHORT_WINDOW_MAX = 18
const FETCH_CONCURRENCY = 6

// ── Types ──────────────────────────────────────────────────────────────────

interface Unit {
  character_id: string
  itemNames: string[]
  rarity: number
  tier: number
}

interface Trait {
  name: string
  num_units: number
  style: number
  tier_current: number
  tier_total: number
}

interface Participant {
  puuid: string
  riotIdGameName: string
  riotIdTagline: string
  placement: number
  level: number
  last_round: number
  gold_left: number
  time_eliminated: number
  win: boolean
  companion: { item_ID: number; content_ID: string }
  units: Unit[]
  traits: Trait[]
}

interface MatchFile {
  metadata: { match_id: string }
  info: {
    game_datetime: number
    queue_id: number
    tft_set_number: number
    tft_game_type: string
    participants: Participant[]
  }
}

interface PlayerGame {
  matchId: string
  datetime: number
  queueId: number
  setNumber: number
  placement: number
  level: number
  goldLeft: number
  win: boolean
  units: Unit[]
  traits: Trait[]
  companionId: number
  companionContentId: string
}

export type ProgressCallback = (msg: string, pct: number) => void

// ── Path utilities ─────────────────────────────────────────────────────────

function dataBase(): string {
  return process.env.VERCEL ? '/tmp' : path.join(process.cwd(), 'data')
}

export function getRecapPath(slug: string): string | null {
  const repoPath = path.join(process.cwd(), 'data', 'recaps', `${slug}.json`)
  if (fs.existsSync(repoPath)) return repoPath
  const tmpPath = path.join('/tmp', 'recaps', `${slug}.json`)
  if (fs.existsSync(tmpPath)) return tmpPath
  return null
}

export function makeSlug(gameName: string, tagLine: string): string {
  return `${gameName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${tagLine.toLowerCase()}`
}

// ── Helpers ────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms))
}

function cleanId(raw: string): string {
  return raw
    .replace(/^DA_\d+_/, '')
    .replace(/^TFT\d+[a-z]?_/, '')
    .replace(/^DA_/, '')
    .replace(/_.+$/, '')
    .replace(/\d+$/, '')
}

function avg(nums: number[]): number {
  if (!nums.length) return 0
  return nums.reduce((a, b) => a + b, 0) / nums.length
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

// Riot's TFT rarity encoding has gaps: 0/1/2 map to 1/2/3-cost directly, but 4-costs
// are rarity 4 (not 3) and 5-costs are rarity 6 (not 4 or 5). The old `rarity + 1`
// formula silently mislabeled 4-costs as 5 and 5-costs as 7.
function rarityToCost(rarity: number): number {
  if (rarity <= 2) return rarity + 1
  if (rarity <= 4) return 4
  return 5
}

function dateKey(ms: number, format: 'month' | 'day'): string {
  const d = new Date(ms)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  if (format === 'month') return `${y}-${m}`
  return `${y}-${m}-${String(d.getUTCDate()).padStart(2, '0')}`
}

function activeTraits(traits: Trait[]): string[] {
  return traits
    .filter(t => t.style > 0)
    .sort((a, b) => b.num_units - a.num_units || b.style - a.style)
    .map(t => cleanId(t.name))
}

// ── Riot fetch ─────────────────────────────────────────────────────────────

// Sliding-window limiter: tracks timestamps against both the long (100/2min)
// and short (20/sec) Riot dev-key windows. Serializes callers at the ticket
// counter but lets the actual fetch run in parallel.
const windowTimestamps: number[] = []
let pauseUntil = 0
let acquireChain: Promise<void> = Promise.resolve()

async function acquireRateToken(): Promise<void> {
  const mine = acquireChain.then(async () => {
    while (true) {
      const now = Date.now()
      if (now < pauseUntil) {
        await sleep(pauseUntil - now)
        continue
      }
      while (windowTimestamps.length && now - windowTimestamps[0] >= LONG_WINDOW_MS) {
        windowTimestamps.shift()
      }
      const recent = windowTimestamps.filter(t => now - t < SHORT_WINDOW_MS).length
      if (windowTimestamps.length >= LONG_WINDOW_MAX) {
        await sleep(LONG_WINDOW_MS - (now - windowTimestamps[0]) + 25)
        continue
      }
      if (recent >= SHORT_WINDOW_MAX) {
        await sleep(SHORT_WINDOW_MS - (now - windowTimestamps[windowTimestamps.length - recent]) + 25)
        continue
      }
      windowTimestamps.push(Date.now())
      return
    }
  })
  acquireChain = mine.catch(() => {})
  return mine
}

async function riotFetch(url: string): Promise<unknown> {
  const apiKey = process.env.RIOT_API_KEY
  if (!apiKey) throw new Error('RIOT_API_KEY is not set in environment')

  while (true) {
    await acquireRateToken()
    const response = await fetch(url, { headers: { 'X-Riot-Token': apiKey } })

    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After')
      const waitMs = retryAfter ? (parseInt(retryAfter, 10) + 1) * 1000 : 60_000
      // Back everyone off: parallel workers should also pause until the retry window elapses
      pauseUntil = Math.max(pauseUntil, Date.now() + waitMs)
      await sleep(waitMs)
      continue
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error(`API key rejected (${response.status}). Regenerate at https://developer.riotgames.com`)
    }

    if (response.status === 404) {
      throw new Error(`Player not found — check that the Riot ID is correct`)
    }

    if (!response.ok) {
      throw new Error(`Riot API error ${response.status} ${response.statusText}`)
    }

    return await response.json()
  }
}

// ── Stats computation ──────────────────────────────────────────────────────

function computeStats(games: PlayerGame[]) {
  const ranked = games
    .filter(g => g.queueId === Q_RANKED)
    .sort((a, b) => a.datetime - b.datetime)

  const byQueue = {
    ranked:   games.filter(g => g.queueId === Q_RANKED).length,
    normal:   games.filter(g => g.queueId === Q_NORMAL).length,
    hyperRoll: games.filter(g => g.queueId === Q_HYPER).length,
    doubleUp: games.filter(g => g.queueId === Q_DOUBLE).length,
    other:    games.filter(g => ![Q_RANKED,Q_NORMAL,Q_HYPER,Q_DOUBLE].includes(g.queueId)).length,
  }

  const setMap = new Map<number, number>()
  for (const g of games) setMap.set(g.setNumber, (setMap.get(g.setNumber) ?? 0) + 1)

  const placements = ranked.map(g => g.placement)
  const placementDist: Record<string, number> = {}
  for (let i = 1; i <= 8; i++) placementDist[i] = 0
  for (const p of placements) placementDist[p] = (placementDist[p] ?? 0) + 1

  const unitMap = new Map<string, { games: number; threeStarGames: number; characterId: string }>()
  for (const g of ranked) {
    const seen = new Set<string>()
    for (const u of g.units) {
      const id = cleanId(u.character_id)
      if (seen.has(id)) continue
      seen.add(id)
      const r = unitMap.get(id) ?? { games: 0, threeStarGames: 0, characterId: u.character_id }
      r.games++
      if (u.tier === 3) r.threeStarGames++
      unitMap.set(id, r)
    }
  }
  const topUnits = [...unitMap.entries()]
    .sort((a, b) => b[1].games - a[1].games).slice(0, 10)
    .map(([name, v]) => ({ name, characterId: v.characterId, games: v.games, threeStarGames: v.threeStarGames }))

  const traitMap = new Map<string, { games: number; placements: number[] }>()
  for (const g of ranked) {
    for (const t of activeTraits(g.traits)) {
      const r = traitMap.get(t) ?? { games: 0, placements: [] }
      r.games++; r.placements.push(g.placement)
      traitMap.set(t, r)
    }
  }
  const topTraits = [...traitMap.entries()]
    .sort((a, b) => b[1].games - a[1].games).slice(0, 8)
    .map(([name, v]) => ({ name, games: v.games, avgPlacement: round2(avg(v.placements)) }))

  const compMap = new Map<string, { games: number; placements: number[] }>()
  for (const g of ranked) {
    const sig = activeTraits(g.traits).slice(0, 3).sort().join(' + ')
    if (!sig) continue
    const r = compMap.get(sig) ?? { games: 0, placements: [] }
    r.games++; r.placements.push(g.placement)
    compMap.set(sig, r)
  }
  const topComps = [...compMap.entries()]
    .sort((a, b) => b[1].games - a[1].games).slice(0, 5)
    .map(([sig, v]) => ({ traits: sig.split(' + '), games: v.games, avgPlacement: round2(avg(v.placements)) }))

  const itemMap = new Map<string, number>()
  for (const g of ranked) {
    for (const u of g.units) {
      for (const item of u.itemNames) {
        const id = cleanId(item)
        if (id.includes('Component') || id.includes('Emblem') || id.includes('HeavenlyPrayer') || id.startsWith('Artifact_') || id === '') continue
        itemMap.set(id, (itemMap.get(id) ?? 0) + 1)
      }
    }
  }
  const topItems = [...itemMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, count]) => ({ name, count }))

  const legendMap = new Map<string, { itemId: number; games: number }>()
  for (const g of ranked) {
    const key = g.companionContentId
    const r = legendMap.get(key) ?? { itemId: g.companionId, games: 0 }
    r.games++; legendMap.set(key, r)
  }
  const favouriteLittleLegend = [...legendMap.entries()].sort((a, b) => b[1].games - a[1].games)[0] ?? null

  // Rarity encoding: 0 = 1-cost, 1 = 2-cost, 2 = 3-cost. Any ★★★ of a 1/2/3-cost
  // unit signals a reroll game (level-6/7 slow-roll). Higher-rarity 3-stars (4/5-cost)
  // are hyper-rare and belong to standard play, not reroll identity.
  const rerollGames = ranked.filter(g => g.units.some(u => u.tier === 3 && u.rarity <= 2)).length
  const fast8Games  = ranked.filter(g => g.level >= 8).length
  const fast9Games  = ranked.filter(g => g.level >= 9).length

  let bestTop4 = 0, curTop4 = 0, worstLoss = 0, curLoss = 0, bestWin = 0, curWin = 0
  for (const g of ranked) {
    if (g.placement === 1) { curWin++; bestWin = Math.max(bestWin, curWin) } else { curWin = 0 }
    if (g.placement <= 4) { curTop4++; curLoss = 0; bestTop4 = Math.max(bestTop4, curTop4) }
    else { curLoss++; curTop4 = 0; worstLoss = Math.max(worstLoss, curLoss) }
  }

  const mostThreeStars = ranked
    .map(g => { const stars = g.units.filter(u => u.tier === 3).map(u => cleanId(u.character_id)); return { matchId: g.matchId, count: stars.length, units: stars } })
    .filter(x => x.count > 0).sort((a, b) => b.count - a.count)[0] ?? null

  const highCostThreeStars = ranked.flatMap(g =>
    // rarity 3/4 = 4-cost, 5/6 = 5-cost; higher rarities (7+) are PvE summons/encounters.
    g.units.filter(u => u.tier === 3 && u.rarity >= 3 && u.rarity <= 6).map(u => ({ unit: cleanId(u.character_id), cost: rarityToCost(u.rarity), matchId: g.matchId }))
  )

  const monthMap = new Map<string, { games: number; placements: number[] }>()
  const dayMap   = new Map<string, number>()
  for (const g of ranked) {
    const mk = dateKey(g.datetime, 'month')
    const mr = monthMap.get(mk) ?? { games: 0, placements: [] }
    mr.games++; mr.placements.push(g.placement); monthMap.set(mk, mr)
    const dk = dateKey(g.datetime, 'day')
    dayMap.set(dk, (dayMap.get(dk) ?? 0) + 1)
  }
  const monthlyActivity = [...monthMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, v]) => ({ month, games: v.games, avgPlacement: round2(avg(v.placements)) }))
  const busiestDay = [...dayMap.entries()].sort((a, b) => b[1] - a[1])[0] ?? null

  return {
    total: games.length,
    byQueue,
    sets: Object.fromEntries([...setMap.entries()].sort((a, b) => a[0] - b[0])),
    ranked: {
      games: ranked.length,
      avgPlacement: round2(avg(placements)),
      top4Rate: ranked.length ? round2(ranked.filter(g => g.placement <= 4).length / ranked.length) : 0,
      winRate:  ranked.length ? round2(ranked.filter(g => g.placement === 1).length / ranked.length) : 0,
      placementDist,
    },
    topUnits, topTraits, topComps, topItems,
    favouriteLittleLegend: favouriteLittleLegend
      ? { contentId: favouriteLittleLegend[0], itemId: favouriteLittleLegend[1].itemId, games: favouriteLittleLegend[1].games }
      : null,
    playstyle: {
      avgLevel:    round2(avg(ranked.map(g => g.level))),
      avgGoldLeft: round2(avg(ranked.map(g => g.goldLeft))),
      rerollRate:  ranked.length ? round2(rerollGames / ranked.length) : 0,
      fast8Rate:   ranked.length ? round2(fast8Games  / ranked.length) : 0,
      fast9Rate:   ranked.length ? round2(fast9Games  / ranked.length) : 0,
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
  }
}

function topUnitsFrom(gamesSubset: PlayerGame[], limit = 8) {
  const unitMap = new Map<string, { games: number; threeStarGames: number; characterId: string }>()
  for (const g of gamesSubset) {
    const seen = new Set<string>()
    for (const u of g.units) {
      const id = cleanId(u.character_id)
      if (seen.has(id)) continue
      seen.add(id)
      const r = unitMap.get(id) ?? { games: 0, threeStarGames: 0, characterId: u.character_id }
      r.games++; if (u.tier === 3) r.threeStarGames++
      unitMap.set(id, r)
    }
  }
  return [...unitMap.entries()].sort((a, b) => b[1].games - a[1].games).slice(0, limit)
    .map(([name, v]) => ({ name, characterId: v.characterId, games: v.games, threeStarGames: v.threeStarGames }))
}

function computePerSetStats(games: PlayerGame[]) {
  const setNumbers = [...new Set(games.map(g => g.setNumber))].sort((a, b) => a - b)
  const result: Record<string, {
    games: number; rankedGames: number; avgPlacement: number | null; top4Rate: number | null; winRate: number | null
    bestWinStreak: number; bestTop4Streak: number; earlyAvgPlacement: number | null; lateAvgPlacement: number | null
    monthRange: { first: string; last: string } | null
    topUnits: Array<{ name: string; characterId: string; games: number; threeStarGames: number }>
    allModeTopUnits: Array<{ name: string; characterId: string; games: number; threeStarGames: number }>
    topComps: Array<{ traits: string[]; games: number; avgPlacement: number }>
    mostThreeStarsInGame: { count: number; units: string[] } | null
  }> = {}

  for (const setNum of setNumbers) {
    const setGames = games.filter(g => g.setNumber === setNum).sort((a, b) => a.datetime - b.datetime)
    if (setGames.length < 5) continue
    const ranked = setGames.filter(g => g.queueId === Q_RANKED)

    const months = setGames.map(g => dateKey(g.datetime, 'month')).sort()
    const monthRange = months.length > 0 ? { first: months[0], last: months[months.length - 1] } : null

    const placements = ranked.map(g => g.placement)
    const top4s = ranked.filter(g => g.placement <= 4).length
    const wins  = ranked.filter(g => g.placement === 1).length

    const half  = Math.floor(ranked.length / 2)
    const early = ranked.slice(0, half).map(g => g.placement)
    const late  = ranked.slice(half).map(g => g.placement)

    let bestStreak = 0, curStreak = 0, bestWinStreak = 0, curWinStreak = 0
    for (const g of ranked) {
      if (g.placement === 1) { curWinStreak++; bestWinStreak = Math.max(bestWinStreak, curWinStreak) } else { curWinStreak = 0 }
      if (g.placement <= 4) { curStreak++; bestStreak = Math.max(bestStreak, curStreak) } else { curStreak = 0 }
    }

    const mostStars = ranked.map(g => {
      const stars = g.units.filter(u => u.tier === 3).map(u => cleanId(u.character_id))
      return { count: stars.length, units: stars }
    }).filter(x => x.count > 0).sort((a, b) => b.count - a.count)[0] ?? null

    const compMap = new Map<string, { games: number; placements: number[] }>()
    for (const g of ranked) {
      const sig = activeTraits(g.traits).slice(0, 3).sort().join(' + ')
      if (!sig) continue
      const r = compMap.get(sig) ?? { games: 0, placements: [] }
      r.games++; r.placements.push(g.placement); compMap.set(sig, r)
    }
    const topComps = [...compMap.entries()].sort((a, b) => b[1].games - a[1].games).slice(0, 3)
      .map(([sig, v]) => ({ traits: sig.split(' + '), games: v.games, avgPlacement: round2(avg(v.placements)) }))

    result[setNum] = {
      games: setGames.length, rankedGames: ranked.length,
      avgPlacement: ranked.length ? round2(avg(placements)) : null,
      top4Rate:     ranked.length ? round2(top4s / ranked.length) : null,
      winRate:      ranked.length ? round2(wins  / ranked.length) : null,
      bestWinStreak, bestTop4Streak: bestStreak,
      earlyAvgPlacement: early.length ? round2(avg(early)) : null,
      lateAvgPlacement:  late.length  ? round2(avg(late))  : null,
      monthRange,
      topUnits: topUnitsFrom(ranked, 8),
      allModeTopUnits: topUnitsFrom(setGames, 5),
      topComps, mostThreeStarsInGame: mostStars,
    }
  }
  return result
}

// ── Main pipeline ──────────────────────────────────────────────────────────

export async function runRecapPipeline(
  gameName: string,
  tagLine: string,
  region: string,
  onProgress: ProgressCallback
): Promise<{ slug: string; alreadyExisted: boolean }> {
  const host = REGION_HOSTS[region] ?? REGION_HOSTS['americas']
  const slug = makeSlug(gameName, tagLine)

  const existingPath = getRecapPath(slug)
  if (existingPath) {
    onProgress('Recap already exists — loading…', 100)
    return { slug, alreadyExisted: true }
  }

  const rawBase    = path.join(dataBase(), 'raw')
  const recapsBase = path.join(dataBase(), 'recaps')

  // 1. PUUID lookup (account API works from any regional host)
  onProgress('Looking up player…', 2)
  const account = await riotFetch(
    `${host}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`
  ) as { puuid: string; gameName: string; tagLine: string }
  const puuid = account.puuid

  // 2. Page all 2026 match IDs
  onProgress('Fetching match history…', 5)
  const matchIds: string[] = []
  {
    let start = 0
    while (true) {
      const page = await riotFetch(
        `${host}/tft/match/v1/matches/by-puuid/${puuid}/ids?start=${start}&count=200&startTime=${START_TIME}`
      ) as string[]
      if (page.length === 0) break
      matchIds.push(...page)
      start += page.length
      onProgress('Scanning your match history…', 7)
      if (page.length < 200) break
    }
  }

  if (matchIds.length === 0) {
    throw new Error(
      `No TFT matches found in 2026 for ${gameName}#${tagLine} on the ${region} server. ` +
      `If you play on a different server, select the correct region.`
    )
  }

  // 3. Fetch matches concurrently (rate limiter keeps us inside Riot's dev-key budget)
  const matchDir = path.join(rawBase, puuid)
  fs.mkdirSync(matchDir, { recursive: true })

  let nextIdx = 0
  let completed = 0
  async function worker() {
    while (true) {
      const i = nextIdx++
      if (i >= matchIds.length) return
      const matchId = matchIds[i]
      const file = path.join(matchDir, `${matchId}.json`)
      if (!fs.existsSync(file)) {
        const matchData = await riotFetch(`${host}/tft/match/v1/matches/${matchId}`)
        fs.writeFileSync(file, JSON.stringify(matchData), 'utf-8')
      }
      completed++
      const pct = 10 + Math.round((completed / matchIds.length) * 65)
      onProgress('Pulling your match history…', pct)
    }
  }
  await Promise.all(Array.from({ length: FETCH_CONCURRENCY }, () => worker()))

  // 4. Parse games
  onProgress('Computing stats…', 77)
  const games: PlayerGame[] = []
  let foundGameName = gameName
  let foundTagLine  = tagLine

  const files = fs.readdirSync(matchDir).filter(f => f.endsWith('.json') && f !== 'rank.json')
  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(matchDir, file), 'utf-8')) as MatchFile
    const p = raw.info.participants.find(x => x.puuid === puuid)
    if (!p) continue
    if (p.riotIdGameName) { foundGameName = p.riotIdGameName; foundTagLine = p.riotIdTagline }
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
    })
  }

  if (!games.length) throw new Error('No parseable games found')

  const filteredGames = games.filter(g => g.setNumber >= 16)
  const stats  = computeStats(filteredGames)
  const perSet = computePerSetStats(filteredGames)

  // 5. Write recap (narrative is derived client-side from stats via preset archetypes)
  onProgress('Saving your Wrapped…', 96)
  fs.mkdirSync(recapsBase, { recursive: true })
  const recap = {
    player: { gameName: foundGameName, tagLine: foundTagLine, puuid },
    computedAt: new Date().toISOString(),
    stats: { ...stats, perSet },
  }
  const outPath = path.join(recapsBase, `${slug}.json`)
  fs.writeFileSync(outPath, JSON.stringify(recap, null, 2), 'utf-8')

  onProgress('Done!', 100)
  return { slug, alreadyExisted: false }
}
