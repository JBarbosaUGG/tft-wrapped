'use client'

import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react'
import Image from 'next/image'
import type { RecapData } from '@/lib/types'

// ── Theme context ──────────────────────────────────────────────────────────

const DEFAULT_TINT = '#575792'
const CardThemeContext = createContext<string>(DEFAULT_TINT)
function useCardTint() { return useContext(CardThemeContext) }

function tintPanel(tint: string, extras: React.CSSProperties = {}): React.CSSProperties {
  return {
    background: `linear-gradient(227deg, ${tint}2b -134%, ${tint}10 100%), linear-gradient(227deg,#1a1a2e -134%,#141424 100%)`,
    boxShadow: `0 1px 0 0 ${tint}99 inset`,
    ...extras,
  }
}

// ── Champion icon helpers ──────────────────────────────────────────────────

// DataDragon version used for the LoL fallback icons (TFT sets whose assets
// aren't on Community Dragon yet still work via Riot's canonical champion art).
const DDRAGON_VERSION = '16.24.1'

function cdnPrimary(characterId: string): string {
  const lower = characterId.toLowerCase()
  return `https://raw.communitydragon.org/latest/game/assets/characters/${lower}/hud/${lower}_square.png`
}

function cdnFallback(characterId: string): string {
  const lower = characterId.toLowerCase()
  if (lower.startsWith('da_')) {
    const base = lower
      .replace(/^da_\d+_/, '')
      .replace(/^da_/, '')
      .replace(/\d+$/, '')
      .replace(/_.*$/, '')
    return `https://raw.communitydragon.org/latest/game/assets/characters/tft_${base}/hud/tft_${base}_square.png`
  }
  return ''
}

// Final fallback: Riot's canonical DataDragon tile for the base LoL champion.
// Covers sets whose TFT-specific CDragon assets aren't published (e.g., 18/19).
// Handles both id shapes the Riot API returns:
//   TFT17_Caitlyn / TFT18_Jinx   → "Caitlyn" / "Jinx"
//   DA_Amumu18 / DA_KSante19     → "Amumu" / "KSante"
function ddragonFallback(characterId: string): string {
  let champ = ''
  const tftMatch = characterId.match(/^TFT\d+[a-z]?_(.+)$/i)
  if (tftMatch) {
    champ = tftMatch[1]
  } else {
    const daMatch = characterId.match(/^DA_(.+?)\d*$/i)
    if (daMatch) champ = daMatch[1]
  }
  champ = champ.replace(/[^a-zA-Z]/g, '')
  if (!champ) return ''
  return `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/img/champion/${champ}.png`
}

// ── Helpers ────────────────────────────────────────────────────────────────

function pct(n: number) { return `${Math.round(n * 100)}%` }

function nameFontSize(name: string, large = false): string {
  const len = name.length
  if (large) {
    if (len > 13) return 'clamp(1.3rem,5.5vw,2.6rem)'
    if (len > 10) return 'clamp(1.8rem,8vw,3.6rem)'
    if (len > 7)  return 'clamp(2.2rem,9.5vw,4.5rem)'
    return 'clamp(3rem,11vw,5.5rem)'
  }
  if (len > 13) return 'clamp(1.2rem,5vw,2.4rem)'
  if (len > 10) return 'clamp(1.6rem,7vw,3.2rem)'
  if (len > 7)  return 'clamp(2rem,9vw,4rem)'
  return 'clamp(2.5rem,11vw,4.5rem)'
}


function monthLabel(yyyyMM: string) {
  const m = parseInt(yyyyMM.split('-')[1]) - 1
  return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m]
}

function formatDate(yyyyMMDD: string) {
  const [y, m, d] = yyyyMMDD.split('-')
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  return `${months[parseInt(m) - 1]} ${parseInt(d)}, ${y}`
}

type SetData = RecapData['stats']['perSet'][string]

function monthCount(first: string, last: string): number {
  const [fy, fm] = first.split('-').map(Number)
  const [ly, lm] = last.split('-').map(Number)
  return (ly - fy) * 12 + (lm - fm) + 1
}

function setNarrativeLines(setNum: string, data: SetData, busiestDay: { date: string; games: number } | null): string[] {
  const { rankedGames, games, top4Rate, winRate, monthRange, allModeTopUnits, topUnits, bestTop4Streak } = data
  const lines: string[] = []

  if (rankedGames === 0) {
    lines.push(`${games} games, zero ranked. No LP on the line, just vibes.`)
    if (allModeTopUnits[0]) lines.push(`${allModeTopUnits[0].name} lived on every board.`)
    return lines
  }

  const months = monthRange ? monthCount(monthRange.first, monthRange.last) : 1

  if (games >= 350) {
    lines.push(`${games} games in ${months} month${months > 1 ? 's' : ''}. This wasn't a set — it was a lifestyle.`)
  } else if (months === 1) {
    lines.push(`${games} games in a single month. The grind was real.`)
  } else if (games >= 200) {
    lines.push(`${games} games over ${months} months — ${rankedGames} ranked.`)
  } else {
    lines.push(`${months} months, ${rankedGames} ranked, ${games} total.`)
  }

  // Busiest day within this set
  if (busiestDay && monthRange) {
    const dayMonth = busiestDay.date.substring(0, 7)
    const inThisSet = dayMonth >= monthRange.first && dayMonth <= monthRange.last
    if (inThisSet && busiestDay.games >= 10) {
      const hrs = Math.round(busiestDay.games * 35 / 60)
      lines.push(`${busiestDay.games} games in one day — roughly ${hrs} hours straight.`)
    } else if (inThisSet && busiestDay.games >= 7) {
      lines.push(`${busiestDay.games} games in one sitting at your peak.`)
    }
  }

  // Win rate shoutout (only for notably high)
  if (winRate && winRate >= 0.25) {
    lines.push(`${Math.round(winRate * 100)}% win rate — nearly one in four games was a first place.`)
  } else if (winRate && winRate >= 0.19 && lines.length < 2) {
    lines.push(`${Math.round(winRate * 100)}% win rate. Unusually dominant.`)
  }

  // Best streak callout if notable and nothing else filled the slot
  if (bestTop4Streak >= 11 && lines.length < 2) {
    lines.push(`${bestTop4Streak}-game top-4 streak. That's a run you don't forget.`)
  }

  // Top-4 rate shoutout
  if (top4Rate && top4Rate >= 0.6 && lines.length < 2) {
    lines.push(`${Math.round(top4Rate * 100)}% top-4 rate — the lobby feared you.`)
  }

  // Most-starred unit this set
  const starUnit = topUnits.find(u => u.threeStarGames >= 8)
  if (starUnit && lines.length < 3) {
    lines.push(`${starUnit.name} hit ★★★ in ${starUnit.threeStarGames} games this set.`)
  }

  return lines.slice(0, 3)
}

function setTheme(setNum: string, data: SetData): string {
  // Use the most-played ranked trait as the descriptor
  const topTrait = data.topComps
    .flatMap(c => c.traits)
    .reduce<Record<string, number>>((acc, t) => { acc[t] = (acc[t] ?? 0) + 1; return acc }, {})
  const dominant = Object.entries(topTrait).sort((a, b) => b[1] - a[1])[0]?.[0]
  if (dominant) return `Your ${dominant} Era`
  return setName(setNum)
}

function setArcLine(data: SetData): string | null {
  const { earlyAvgPlacement: e, lateAvgPlacement: l } = data
  if (!e || !l) return null
  const diff = e - l
  if (diff > 0.6) return `You peaked early — ${e.toFixed(1)} avg to start, ${l.toFixed(1)} by the end. The meta caught up.`
  if (diff < -0.6) return `You got better as it went on — ${e.toFixed(1)} early, ${l.toFixed(1)} late. The grind paid off.`
  return `Steady all the way through — ${e.toFixed(1)} in your first batch, ${l.toFixed(1)} in your last.`
}

// ── Computed personality ───────────────────────────────────────────────────

function derivePersonality(stats: RecapData['stats']): { title: string; description: string; roast: string } {
  const r = stats.ranked
  const p = stats.playstyle
  const q = stats.byQueue
  const total = stats.total
  const secondPlaces = r.placementDist['2'] ?? 0
  const firstPlaces = r.placementDist['1'] ?? 0
  const streak = stats.highlights.bestTop4Streak
  const fiveCostStars = stats.highlights.highCostThreeStars.filter(x => x.cost >= 5)
  const topUnit = stats.topUnits[0]
  const topLegendShare = stats.favouriteLittleLegend && r.games > 0
    ? stats.favouriteLittleLegend.games / r.games
    : 0

  // 1. Casual visitor — very few games, don't over-interpret noisy stats
  if (total <= 20) {
    return {
      title: 'The Casual Visitor',
      description: `${total} games in 2026 — a drop-in for the vibes. Enough to catch the rhythm of a round, not enough to pretend the meta owes you anything.`,
      roast: `${total} games this year. Short and sweet — the TFT equivalent of trying a free sample and leaving the store.`,
    }
  }

  // 2. Mode specialists — if a non-ranked queue dominates, that defines the player
  if (total >= 30 && q.hyperRoll / total >= 0.55) {
    return {
      title: 'The Hyper Roll Addict',
      description: `${q.hyperRoll} Hyper Roll games — ${pct(q.hyperRoll / total)} of your year. The 15-minute format is your home. Why play chess when you can play speed chess.`,
      roast: `${pct(q.hyperRoll / total)} of your games are Hyper Roll. You looked at the standard format and said "same thing, but faster, and with fewer mistakes allowed."`,
    }
  }
  if (total >= 30 && q.doubleUp / total >= 0.55) {
    return {
      title: 'The Double Up Duo',
      description: `${q.doubleUp} Double Up games this year. Half the reroll, double the trash talk. You've got a partner, a plan, and a shared economy.`,
      roast: `${pct(q.doubleUp / total)} of your games are Double Up. Teamfight Tactics was too lonely — now there's someone to blame in real time.`,
    }
  }
  if (total >= 30 && q.normal / total >= 0.70 && q.ranked / total < 0.15) {
    return {
      title: 'The Normals Enjoyer',
      description: `${pct(q.normal / total)} normal games, ${pct(q.ranked / total)} ranked. No LP at stake, no tilt tax. Just TFT the way it was meant to be played — for fun.`,
      roast: `${q.ranked} ranked games vs ${q.normal} normals. The rank icon stays unawakened. Enlightenment is a quiet game of normals.`,
    }
  }

  // 3. TFT Lifer — extreme volume dominates narrative
  if (total >= 600) {
    return {
      title: 'The TFT Lifer',
      description: `${total} games in 2026. That's more than one match every single day, all year. At this point it isn't a game — it's a second job you're unusually good at.`,
      roast: `${total} games. The Little Legend knows your schedule better than your dentist does.`,
    }
  }

  // 4. Fast-9 rusher — most distinctive style signal
  if (p.fast9Rate >= 0.45) {
    return {
      title: 'The Fast-9 Rusher',
      description: `Level 9 in ${pct(p.fast9Rate)} of games. You're not satisfied with 5-costs — you want them all. ${pct(p.fast8Rate)} of games reach level 8+, and then you just keep going.`,
      roast: `Level 9 in ${pct(p.fast9Rate)} of your games. At that point it's not a strategy — it's a lifestyle. And honestly? It works.`,
    }
  }

  // 5. Fast-8 enjoyer / late-game purist
  if (p.fast8Rate >= 0.75) {
    const goldComment = p.avgGoldLeft > 10
      ? ` and ${p.avgGoldLeft.toFixed(0)}g left in the bank at the end`
      : ''
    return {
      title: p.fast8Rate >= 0.85 ? 'The Late-Game Purist' : 'The Fast-8 Enjoyer',
      description: `Level 8+ in ${pct(p.fast8Rate)} of games${goldComment}. While others are rerolling at 7, you're already shopping for 5-costs. The lobby catches up eventually — but not tonight.`,
      roast: secondPlaces > firstPlaces
        ? `${secondPlaces} second-place finishes in ${r.games} games. The lobbies remember you. So does that one player who keeps stealing first.`
        : `${pct(p.fast8Rate)} of games at level 8+, and ${pct(r.top4Rate)} top-4 rate to show for it. The late-game is your domain.`,
    }
  }

  // 6. Dedicated econ hoarder
  if (p.avgGoldLeft > 12 && p.fast8Rate > 0.5) {
    return {
      title: 'The Level-9 Banker',
      description: `Level 8+ in ${pct(p.fast8Rate)} of games with ${p.avgGoldLeft.toFixed(0)}g still in the bank at death. The interest is accruing. The board is not.`,
      roast: `${p.avgGoldLeft.toFixed(0)} average gold left at death. The econ is immaculate. The spending plan is… developing.`,
    }
  }

  // 7. Reroll specialist / 3-star machine
  if (p.rerollRate > 0.4 || stats.topUnits.some(u => u.threeStarGames > 20)) {
    const bigStar = stats.topUnits.find(u => u.threeStarGames > 15)
    return {
      title: 'The 3-Star Machine',
      description: `${bigStar ? `${bigStar.name} hit ★★★ ${bigStar.threeStarGames} times` : 'Three-star units appear constantly'}. ${pct(r.top4Rate)} top-4 rate and ${pct(r.winRate)} win rate — the lobby respects the commitment.`,
      roast: bigStar
        ? `${bigStar.name} hit ★★★ ${bigStar.threeStarGames} times. That's not luck — that's a plan, executed.`
        : `The reroll game is strong. ${pct(r.top4Rate)} top-4 rate proves it's working.`,
    }
  }

  // 8. Five-cost specialist
  if (fiveCostStars.length >= 5) {
    return {
      title: 'The 5-Cost Believer',
      description: `${fiveCostStars.length} five-cost three-stars built over the year. Each one costs roughly 36 gold to hit. You just keep hitting them.`,
      roast: `${fiveCostStars.length} five-cost three-stars. Each one takes patience, gold, and a little faith. You had all three.`,
    }
  }

  // 9. One-trick — top unit appears in most ranked games
  if (topUnit && r.games >= 30 && topUnit.games / r.games >= 0.6) {
    return {
      title: `The ${topUnit.name} One-Trick`,
      description: `${topUnit.name} on your board in ${pct(topUnit.games / r.games)} of ranked games. Why learn five comps when one works? Specialization is a strategy.`,
      roast: `${topUnit.games} games featuring ${topUnit.name}. Every lobby sees the opener and knows exactly what's coming. You don't care — and the ${pct(r.top4Rate)} top-4 rate says you shouldn't.`,
    }
  }

  // 10. Little Legend loyalist — one companion in 70%+ of games
  if (topLegendShare >= 0.7 && r.games >= 30) {
    return {
      title: 'The Little Legend Loyalist',
      description: `Same Little Legend in ${pct(topLegendShare)} of ranked games. You found the one. Changing it would feel like betrayal.`,
      roast: `${pct(topLegendShare)} of games on one Little Legend. Riot added new ones all year and you looked at exactly zero of them.`,
    }
  }

  // 11. Near-miss specialist
  if (secondPlaces > firstPlaces + 8) {
    return {
      title: 'The Silver Medalist',
      description: `${secondPlaces} second-place finishes against ${firstPlaces} wins. The boards are always there. The top spot just keeps slipping away.`,
      roast: `${secondPlaces} second-place finishes. The boards are always crispy. First place has a standing appointment with you.`,
    }
  }

  // 12. Streak monster
  if (streak >= 12) {
    return {
      title: 'The Hot Streak',
      description: `A ${streak}-game top-4 streak somewhere in this year. When you're locked in, the lobby genuinely cannot stop you. ${pct(r.top4Rate)} top-4 rate backs it up.`,
      roast: `A ${streak}-game top-4 streak. When you're running hot, you are genuinely a different player. The lobbies felt it.`,
    }
  }

  // 13. High win rate
  if (r.winRate >= 0.2) {
    return {
      title: 'The First-Place Hunter',
      description: `${firstPlaces} first-place finishes at a ${pct(r.winRate)} win rate. You're not just playing for top-4 — you're playing to win.`,
      roast: `${firstPlaces} first-place finishes at ${pct(r.winRate)} win rate. Most people play for top-4. You play to win. And you do.`,
    }
  }

  // 14. Climber — late-year placements notably better than early
  {
    const monthly = stats.monthlyActivity
    if (monthly.length >= 4) {
      const earlyChunk = monthly.slice(0, Math.max(1, Math.floor(monthly.length / 3)))
      const lateChunk  = monthly.slice(-Math.max(1, Math.floor(monthly.length / 3)))
      const earlyAvg = earlyChunk.reduce((a, m) => a + m.avgPlacement, 0) / earlyChunk.length
      const lateAvg  = lateChunk.reduce((a, m) => a + m.avgPlacement, 0) / lateChunk.length
      if (earlyAvg - lateAvg >= 0.6) {
        return {
          title: 'The Climber',
          description: `You started the year at ${earlyAvg.toFixed(1)} avg and finished at ${lateAvg.toFixed(1)}. That's not drift — that's growth. The reps paid off.`,
          roast: `From ${earlyAvg.toFixed(1)} to ${lateAvg.toFixed(1)} across the year. The climb is real. Past-you is watching current-you with jealousy.`,
        }
      }
    }
  }

  // 15. Fallback — consistent contender
  return {
    title: 'The Consistent Contender',
    description: `${pct(r.top4Rate)} top-4 rate across ${r.games} ranked games. Not flashy — just reliable. That's harder than it sounds in TFT.`,
    roast: `${r.games} ranked games, ${pct(r.top4Rate)} top-4 rate. In a game this chaotic, consistency is a flex.`,
  }
}

function streakComment(n: number): string {
  if (n >= 15) return "That's one of the best streaks we've ever seen."
  if (n >= 12) return "The lobby had no answer for you."
  if (n >= 9) return "Nine in a row is not an accident."
  if (n >= 6) return "Six straight top-4s. The board was cooking."
  return "Every streak starts somewhere."
}

function losingStreakComment(n: number): string {
  if (n >= 12) return "We don't talk about this stretch."
  if (n >= 8) return "Dark days. You came back though."
  if (n >= 6) return "Everyone has a low point. This was yours."
  return "Could've been worse."
}

// ── Set accent themes ──────────────────────────────────────────────────────

const SET_COLORS: Record<string, { glow: string; accent: string; topBorder: string }> = {
  '14': { glow: 'rgba(255,160,30,0.12)',  accent: '#F4A940', topBorder: '#7a5a2d' },
  '15': { glow: 'rgba(100,220,180,0.1)',  accent: '#5FD4A8', topBorder: '#2d7a60' },
  '16': { glow: 'rgba(244,200,116,0.14)', accent: '#F4C874', topBorder: '#8a6a2d' },
  '17': { glow: 'rgba(60,200,120,0.1)',   accent: '#5FD480', topBorder: '#2d7a50' },
  '18': { glow: 'rgba(255,120,60,0.1)',   accent: '#FF8C60', topBorder: '#7a4a2d' },
  '19': { glow: 'rgba(255,80,180,0.12)',  accent: '#FF70C0', topBorder: '#8a2d6a' },
}

const SET_NAMES: Record<string, string> = {
  '16': 'Lore & Legends',
  '17': 'Space Gods',
  '18': 'Enchanted Wilds',
  '19': 'Prismatic Tour',
}

// Official set live windows (not the player's activity window within the set).
// Used for the Intro per-set graph so each row shows when the set was live, not
// just when this player happened to log in.
const SET_LIVE_RANGE: Record<string, string> = {
  '16': 'Jan–Apr',
  '17': 'Apr–Aug',
  '18': 'Aug–Dec',
  '19': 'Dec–now',
}

function setName(setNum: string) {
  return SET_NAMES[setNum] ?? `Set ${setNum}`
}

function setColors(setNum: string) {
  return SET_COLORS[setNum] ?? { glow: 'rgba(100,100,255,0.1)', accent: '#CDDCFE', topBorder: '#575792' }
}

// ── Background helpers ─────────────────────────────────────────────────────

function setBg(setNum: string): string {
  const known = ['16', '17', '18', '19']
  return known.includes(setNum) ? `/assets/set-${setNum}-bg.jpg` : '/assets/default-bg.jpg'
}

// ── Shared components ──────────────────────────────────────────────────────

function Card({ children, className = '', bgImage: _bgImage }: {
  children: React.ReactNode
  className?: string
  bgImage?: string
}) {
  // Background image is rendered once at the page level (see WrappedClient) so it
  // stays static while scrolling between cards that share the same backdrop.
  // Strip any opaque `bg-navy-*` from the inherited className so the shared layer shows through.
  const cleaned = className.replace(/\bbg-navy-\d+\b/g, '').trim()
  return (
    <div className={`absolute inset-0 flex flex-col items-center justify-center px-6 md:px-16 py-16 overflow-hidden ${cleaned}`}>
      {children}
    </div>
  )
}

function StatBox({ value, label, accent = false, large = false, color }: {
  value: string; label: string; accent?: boolean; large?: boolean; color?: string
}) {
  const tint = useCardTint()
  return (
    <div
      className="flex flex-col items-center justify-center rounded-[4px] px-4 py-3 md:py-4 gap-y-1"
      style={{
        background: `linear-gradient(227deg, ${tint}2b -134%, ${tint}10 100%), linear-gradient(227deg,#1a1a2e -134%,#141424 100%)`,
        boxShadow: `0 1px 0 0 ${tint}99 inset, 0 2px 8px rgba(0,0,0,0.4)`,
      }}
    >
      <span
        className={`font-barlow font-black leading-none ${large ? 'text-5xl md:text-6xl xl:text-7xl' : 'text-4xl md:text-5xl xl:text-6xl'}`}
        style={{ color: color ?? (accent ? '#F4C874' : 'white') }}
      >
        {value}
      </span>
      <span className="text-[10px] md:text-xs xl:text-sm font-semibold tracking-[0.2em] uppercase text-lavender opacity-70">{label}</span>
    </div>
  )
}

function UnitPortrait({ name, characterId, px = 44 }: { name: string; characterId: string; px?: number }) {
  const [stage, setStage] = useState(0)
  const urls = [cdnPrimary(characterId), cdnFallback(characterId), ddragonFallback(characterId)].filter(Boolean)
  const boxStyle: React.CSSProperties = { width: px, height: px, flexShrink: 0, borderRadius: 4 }

  if (stage >= urls.length) {
    return (
      <div
        style={{ ...boxStyle, background: 'linear-gradient(135deg,#25254B,#191937)', boxShadow: '0 1px 0 0 #575792 inset', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <span style={{ color: '#CDDCFE88', fontFamily: 'var(--font-barlow)', fontWeight: 900, fontSize: px * 0.4 }}>{name[0]}</span>
      </div>
    )
  }
  return (
    <div style={{ ...boxStyle, position: 'relative', overflow: 'hidden', boxShadow: '0 1px 0 0 #575792 inset' }}>
      <Image
        src={urls[stage]}
        alt={name}
        fill
        className="object-cover"
        unoptimized
        onError={() => setStage(s => s + 1)}
      />
    </div>
  )
}

function ChapterBadge({ label, color }: { label: string; color: string }) {
  return (
    <div
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[9px] xl:text-[13px] font-bold tracking-[0.3em] uppercase"
      style={{ background: `${color}18`, border: `1px solid ${color}40`, color }}
    >
      {label}
    </div>
  )
}

// ── Opening cards ──────────────────────────────────────────────────────────

function IntroCard({ recap }: { recap: RecapData }) {
  const { player, stats } = recap
  const personality = derivePersonality(stats)
  const perSetEntries = Object.entries(stats.perSet).sort((a, b) => Number(a[0]) - Number(b[0]))
  const maxGames = Math.max(...perSetEntries.map(([, d]) => d.games))
  const tint = useCardTint()

  return (
    <Card className="bg-navy-900">
      <div className="absolute bottom-0 left-0 right-0 h-px" style={{ background: 'linear-gradient(90deg,transparent,#575792,transparent)' }} />

      <div className="relative text-center space-y-5 md:space-y-7 w-full max-w-sm md:max-w-2xl animate-fade-up">
        <p className="text-[11px] md:text-[16px] xl:text-[22px] font-bold tracking-[0.4em] uppercase text-lavender opacity-60">TFT Wrapped · 2026</p>

        <h1
          className="font-barlow font-black uppercase leading-none tracking-tight w-full"
          style={{ fontSize: nameFontSize(player.gameName, true), background: 'linear-gradient(180deg,#F4C874 25%,#D3A752 84%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', whiteSpace: 'nowrap' }}
        >
          {player.gameName}
        </h1>

        <p className="text-lavender/50 text-sm md:text-lg font-barlow font-bold">{personality.title}</p>

        {/* Per-set breakdown bars */}
        <div
          className="rounded-[4px] p-4 md:p-6 space-y-2.5 md:space-y-4"
          style={tintPanel(tint)}
        >
          {perSetEntries.map(([setNum, data]) => {
            const c = setColors(setNum)
            const barW = Math.round((data.games / maxGames) * 100)
            const mr = data.monthRange
            const playerRange = mr
              ? mr.first === mr.last ? monthLabel(mr.first) : `${monthLabel(mr.first)}–${monthLabel(mr.last)}`
              : ''
            // Prefer the set's official live window when we know it, otherwise
            // fall back to the player's activity window within this set.
            const monthStr = SET_LIVE_RANGE[setNum] ?? playerRange
            return (
              <div key={setNum} className="flex items-center gap-2.5 md:gap-4">
                <span className="text-[9px] md:text-[13px] font-black tracking-widest w-16 md:w-24 flex-shrink-0 text-right leading-tight" style={{ color: c.accent }}>
                  {setName(setNum).toUpperCase()}
                </span>
                <div className="flex-1 h-5 md:h-8 rounded-sm overflow-hidden relative" style={{ background: 'rgba(255,255,255,0.04)' }}>
                  <div
                    className="absolute inset-y-0 left-0 rounded-sm flex items-center pl-2"
                    style={{ width: `${barW}%`, background: `${c.accent}30`, borderRight: `2px solid ${c.accent}` }}
                  />
                </div>
                <span className="font-barlow font-black text-sm md:text-xl text-white w-8 md:w-12 flex-shrink-0">{data.games}</span>
                <span className="text-lavender/30 text-[9px] md:text-xs w-16 md:w-24 flex-shrink-0">{monthStr}</span>
              </div>
            )
          })}
          <div className="pt-1 md:pt-2 border-t border-white/5 flex justify-between items-center">
            <span className="text-lavender/30 text-[9px] md:text-xs uppercase tracking-widest">Total</span>
            <span className="font-barlow font-black text-base md:text-2xl text-gold-400">{stats.total} games</span>
          </div>
        </div>

      </div>

      {/* Scroll prompt */}
      <div className="absolute bottom-10 left-0 right-0 flex flex-col items-center gap-2 pointer-events-none"
        style={{ animation: 'fadeUpLoop 2.4s ease-in-out infinite' }}>
        <p className="text-lavender/40 text-[10px] font-bold tracking-[0.3em] uppercase">Scroll to continue</p>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-lavender/30">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </div>
    </Card>
  )
}

function YearInNumbersCard({ recap }: { recap: RecapData }) {
  const { stats } = recap
  const r = stats.ranked
  const setCount = Object.keys(stats.perSet).length
  const totalHours = Math.round(stats.total * 35 / 60)
  const totalDays = Math.round(stats.total * 35 / 60 / 24 * 10) / 10
  const busiest = stats.busiestDay
  const tint = useCardTint()

  const queueItems = [
    { label: 'Ranked', n: stats.byQueue.ranked },
    { label: 'Normal', n: stats.byQueue.normal },
    { label: 'Double Up', n: stats.byQueue.doubleUp },
    { label: 'Hyper Roll', n: stats.byQueue.hyperRoll },
  ].filter(x => x.n > 0)

  return (
    <Card className="bg-navy-900">
      <div className="relative text-center space-y-5 w-full max-w-sm md:max-w-lg xl:max-w-2xl">
        <p className="text-[11px] md:text-[15px] xl:text-[20px] font-bold tracking-[0.4em] uppercase text-lavender/60 animate-fade-up">2026 By The Numbers</p>

        <div className="animate-pop-in" style={{ animationDelay: '50ms' }}>
          <div
            className="font-barlow font-black leading-none"
            style={{ fontSize: 'clamp(5rem,25vw,9rem)', background: 'linear-gradient(180deg,#F4C874 0%,#D3A752 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}
          >
            {stats.total}
          </div>
          <p className="text-[11px] font-bold tracking-[0.3em] uppercase text-lavender/50 mt-1">total games</p>
        </div>

        <div className="grid grid-cols-2 gap-3 animate-fade-up" style={{ animationDelay: '100ms' }}>
          {queueItems.map(({ label, n }) => (
            <StatBox key={label} value={String(n)} label={label} />
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2 animate-fade-up" style={{ animationDelay: '180ms' }}>
          <div className="text-center">
            <div className="font-barlow font-black text-3xl md:text-5xl text-gold-400">{setCount}</div>
            <div className="text-[9px] text-lavender/40 uppercase tracking-wide">Sets</div>
          </div>
          <div className="text-center">
            <div className="font-barlow font-black text-3xl md:text-5xl text-white">{r.games}</div>
            <div className="text-[9px] text-lavender/40 uppercase tracking-wide">Ranked</div>
          </div>
          <div className="text-center">
            <div className="font-barlow font-black text-3xl md:text-5xl text-lavender/60">~{totalHours}h</div>
            <div className="text-[9px] text-lavender/40 uppercase tracking-wide">Time</div>
          </div>
        </div>

        {busiest && (
          <div
            className="rounded-[4px] px-4 py-3 animate-fade-up"
            style={{ animationDelay: '260ms', background: 'linear-gradient(227deg,#2d2a0d -134%,#1a1800 100%)', boxShadow: '0 1px 0 0 #D3A752 inset' }}
          >
            <p className="text-gold-400 text-[9px] font-bold tracking-widest uppercase mb-1">Busiest Day</p>
            <p className="font-barlow font-black text-2xl md:text-4xl text-white">
              {busiest.games} games{' '}
              <span className="text-lavender/50 text-base font-sans font-normal">on {formatDate(busiest.date)}</span>
            </p>
            <p className="text-lavender/40 text-xs mt-0.5">That's roughly {Math.round(busiest.games * 35 / 60)} hours in one day.</p>
          </div>
        )}
      </div>
    </Card>
  )
}

// ── Deep cuts card ────────────────────────────────────────────────────────

function FactLine({ icon, value, label, sub }: { icon: string; value: string; label: string; sub?: string }) {
  return (
    <div className="flex items-start gap-3 md:gap-4">
      <span className="text-base md:text-xl w-5 md:w-7 flex-shrink-0 mt-0.5 leading-none">{icon}</span>
      <div className="min-w-0 flex-1">
        <span className="font-barlow font-black text-white text-sm md:text-lg xl:text-xl">{value}</span>
        <span className="text-lavender/55 text-sm md:text-lg xl:text-xl"> {label}</span>
        {sub && <p className="text-lavender/35 text-xs md:text-sm xl:text-base mt-0.5 md:mt-1">{sub}</p>}
      </div>
    </div>
  )
}

function DeepCutsCard({ recap }: { recap: RecapData }) {
  const { stats } = recap
  const h = stats.highlights
  const r = stats.ranked
  const wins = r.placementDist['1'] ?? 0
  const seconds = r.placementDist['2'] ?? 0
  const estimatedHours = Math.round(stats.total * 35 / 60)
  const best3Star = [...stats.topUnits].filter(u => u.threeStarGames > 0).sort((a, b) => b.threeStarGames - a.threeStarGames)[0]
  const fiveCostCount = h.highCostThreeStars.filter(x => x.cost >= 5).length
  const { doubleUp, hyperRoll } = stats.byQueue
  const totalThreeStars = stats.topUnits.reduce((s, u) => s + u.threeStarGames, 0)
  const tint = useCardTint()

  return (
    <Card className="bg-navy-900">
      <div className="relative w-full max-w-sm md:max-w-2xl space-y-4 md:space-y-6 animate-fade-up">
        <div className="text-center">
          <p className="text-[9px] md:text-[14px] xl:text-[18px] font-bold tracking-[0.4em] uppercase text-lavender/40">The Details</p>
          <h2 className="font-barlow font-black text-3xl md:text-6xl xl:text-7xl text-white mt-1">Deep Cuts</h2>
        </div>

        <div
          className="rounded-[4px] p-5 md:p-7 space-y-4 md:space-y-5"
          style={tintPanel(tint)}
        >
          <FactLine
            icon="⏱"
            value={`~${estimatedHours} hours`}
            label="of TFT played in 2026"
            sub="Based on a 35-minute average game length."
          />

          {wins === seconds ? (
            <FactLine
              icon="🤝"
              value={`${wins} wins, ${seconds} seconds`}
              label="— suspiciously balanced"
              sub="Some might call that karma."
            />
          ) : wins < seconds ? (
            <FactLine
              icon="🥈"
              value={`${seconds} second-place finishes`}
              label={`vs ${wins} wins`}
              sub="So close, so many times."
            />
          ) : (
            <FactLine
              icon="🏆"
              value={`${wins} wins`}
              label={`vs only ${seconds} second-place finishes`}
              sub="When you're on, you go all the way."
            />
          )}

          {best3Star && (
            <FactLine
              icon="★"
              value={`${best3Star.name} ★★★`}
              label={`hit ${best3Star.threeStarGames} times across all sets`}
              sub={totalThreeStars > 0 ? `${totalThreeStars} total three-star units built in 2026.` : undefined}
            />
          )}

          {fiveCostCount > 0 && (
            <FactLine
              icon="💎"
              value={`${fiveCostCount}×`}
              label="five-cost ★★★ built this year"
              sub="Each one requires roughly 36 gold and a lot of patience."
            />
          )}

          {doubleUp > 0 && (
            <FactLine
              icon="👥"
              value={`${doubleUp} Double Up games`}
              label="with a partner"
              sub="Someone trusted you with their LP."
            />
          )}

          {hyperRoll > 0 && (
            <FactLine
              icon="🎲"
              value={`${hyperRoll} Hyper Roll games`}
              label="when ranked felt too serious"
            />
          )}
        </div>
      </div>
    </Card>
  )
}

// ── Set chapter cards ──────────────────────────────────────────────────────

function SetChapterIntroCard({ setNum, data, chapterNum, busiestDay }: {
  setNum: string; data: SetData; chapterNum: number
  busiestDay: { date: string; games: number } | null
}) {
  const c = setColors(setNum)
  const theme = setTheme(setNum, data)
  const months = data.monthRange
  const monthStr = months
    ? (months.first === months.last ? monthLabel(months.first) : `${monthLabel(months.first)} — ${monthLabel(months.last)}`)
    : ''
  const topUnit = (data.topUnits[0] || data.allModeTopUnits[0])
  const isRanked = data.rankedGames > 0
  const narrativeLines = setNarrativeLines(setNum, data, busiestDay)

  return (
    <Card className="bg-navy-900" bgImage={setBg(setNum)}>
      <div className="absolute top-0 left-0 right-0 h-0.5" style={{ background: `linear-gradient(90deg,transparent,${c.accent},transparent)` }} />

      <div className="relative text-center space-y-5 w-full max-w-sm md:max-w-lg xl:max-w-2xl animate-fade-up">
        <ChapterBadge label={`Chapter ${chapterNum}`} color={c.accent} />

        <div className="space-y-1">
          <div
            className="font-barlow font-black uppercase tracking-tight leading-none"
            style={{ fontSize: 'clamp(2.8rem,13vw,5.5rem)', color: c.accent }}
          >
            {setName(setNum).toUpperCase()}
          </div>
          <p className="text-lavender/40 text-sm uppercase tracking-widest">Set {setNum}</p>
          <p className="font-barlow font-bold text-xl text-white">{theme}</p>
          {monthStr && <p className="text-lavender/40 text-sm tracking-wide">{monthStr} 2026</p>}
        </div>

        {/* Fun narrative lines */}
        <div className="space-y-1.5 animate-fade-up" style={{ animationDelay: '100ms' }}>
          {narrativeLines.map((line, i) => (
            <p key={i} className="text-lavender/60 text-sm md:text-base xl:text-lg leading-snug">{line}</p>
          ))}
        </div>

        {topUnit && (
          <div className="flex items-center justify-center gap-3 pt-1 animate-fade-up" style={{ animationDelay: '200ms' }}>
            <UnitPortrait name={topUnit.name} characterId={topUnit.characterId} px={48} />
            <div className="text-left">
              <p className="text-lavender/40 text-[10px] uppercase tracking-widest">{isRanked ? 'Most Played' : 'Favourite Unit'}</p>
              <p className="font-barlow font-bold text-white text-lg">{topUnit.name}</p>
              {data.topUnits[0]?.threeStarGames > 10 && (
                <p className="text-gold-400 text-xs">★★★ in {data.topUnits[0].threeStarGames} games</p>
              )}
            </div>
          </div>
        )}
      </div>
    </Card>
  )
}

function SetRankedStatsCard({ setNum, data }: { setNum: string; data: SetData }) {
  const c = setColors(setNum)
  const arcLine = setArcLine(data)
  const { avgPlacement, top4Rate, winRate, bestWinStreak, bestTop4Streak } = data

  const placementColor = !avgPlacement ? '#fff'
    : avgPlacement < 3.8 ? '#4ade80'
    : avgPlacement < 4.5 ? '#F4C874'
    : '#f87171'

  return (
    <Card className="bg-navy-900" bgImage={setBg(setNum)}>
      <div className="relative w-full max-w-sm md:max-w-lg xl:max-w-2xl space-y-6">
        <div className="text-center animate-fade-up">
          <ChapterBadge label={`${setName(setNum)} · Ranked`} color={c.accent} />
          <p className="text-lavender/40 text-sm mt-2">{data.rankedGames} ranked games</p>
        </div>

        {/* Big avg placement */}
        <div className="text-center animate-pop-in" style={{ animationDelay: '80ms' }}>
          <div className="font-barlow font-black leading-none" style={{ fontSize: 'clamp(5rem,22vw,8rem)', color: placementColor }}>
            {avgPlacement?.toFixed(2) ?? '—'}
          </div>
          <p className="text-[11px] font-bold tracking-[0.3em] uppercase text-lavender/50 mt-1">avg placement</p>
        </div>

        {/* Rate stats */}
        <div className="grid grid-cols-2 gap-3 animate-fade-up" style={{ animationDelay: '160ms' }}>
          <StatBox value={top4Rate ? pct(top4Rate) : '—'} label="Top 4 Rate" large />
          <StatBox value={winRate ? pct(winRate) : '—'} label="Win Rate" large />
        </div>

        {/* Streaks */}
        <div className="grid grid-cols-2 gap-3 animate-fade-up" style={{ animationDelay: '210ms' }}>
          <div className="rounded-[4px] p-3 text-center" style={{ background: 'linear-gradient(227deg,#2d2a0d -134%,#1a1800 100%)', boxShadow: '0 1px 0 0 #D3A752 inset' }}>
            <div className="font-barlow font-black text-3xl md:text-5xl text-gold-400">{bestWinStreak}</div>
            <div className="text-[8px] text-lavender/40 uppercase tracking-widest mt-0.5">Consec. Wins</div>
            {bestWinStreak >= 2 && (
              <div className="flex justify-center gap-0.5 mt-1.5">
                {Array.from({ length: Math.min(bestWinStreak, 8) }).map((_, i) => (
                  <div key={i} className="w-1.5 h-1.5 rounded-full bg-gold-400/60" />
                ))}
                {bestWinStreak > 8 && <span className="text-gold-400/60 text-[8px] ml-0.5">+{bestWinStreak - 8}</span>}
              </div>
            )}
          </div>
          <div className="rounded-[4px] p-3 text-center" style={{ background: 'linear-gradient(227deg,#1a3028 -134%,#0d1f1a 100%)', boxShadow: `0 1px 0 0 ${c.topBorder} inset` }}>
            <div className="font-barlow font-black text-3xl md:text-5xl text-green-400">{bestTop4Streak}</div>
            <div className="text-[8px] text-lavender/40 uppercase tracking-widest mt-0.5">Consec. Top 4</div>
            {bestTop4Streak >= 2 && (
              <div className="flex justify-center gap-0.5 mt-1.5">
                {Array.from({ length: Math.min(bestTop4Streak, 8) }).map((_, i) => (
                  <div key={i} className="w-1.5 h-1.5 rounded-full bg-green-400/60" />
                ))}
                {bestTop4Streak > 8 && <span className="text-green-400/60 text-[8px] ml-0.5">+{bestTop4Streak - 8}</span>}
              </div>
            )}
          </div>
        </div>

        {/* Arc line */}
        {arcLine && (
          <div
            className="rounded-[4px] px-4 py-3 animate-fade-up"
            style={{ animationDelay: '240ms', background: 'linear-gradient(227deg,#2d2a0d -134%,#1a1800 100%)', boxShadow: `0 1px 0 0 ${c.topBorder} inset` }}
          >
            <p className="text-lavender/70 text-sm md:text-base xl:text-lg leading-relaxed">{arcLine}</p>
          </div>
        )}
      </div>
    </Card>
  )
}

function SetUnitsCard({ setNum, data }: { setNum: string; data: SetData }) {
  const c = setColors(setNum)
  const units = data.topUnits.slice(0, 5)

  return (
    <Card className="bg-navy-900" bgImage={setBg(setNum)}>
      <div className="relative w-full max-w-sm md:max-w-lg xl:max-w-2xl space-y-4">
        <div className="text-center animate-fade-up">
          <ChapterBadge label={`${setName(setNum)} · Units`} color={c.accent} />
        </div>

        <div className="space-y-2">
          {units.map((u, i) => (
            <div
              key={u.name}
              className="flex items-center gap-2.5 animate-fade-up"
              style={{ animationDelay: `${60 + i * 60}ms` }}
            >
              <span className="font-barlow font-black text-xl w-5 text-right flex-shrink-0" style={{ color: i === 0 ? c.accent : 'rgba(205,220,254,0.25)' }}>{i + 1}</span>
              <UnitPortrait name={u.name} characterId={u.characterId} px={44} />
              <div
                className="flex-1 min-w-0 rounded-[4px] px-3 py-2.5 flex items-center justify-between"
                style={tintPanel(c.accent)}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-barlow font-bold text-sm md:text-base xl:text-lg text-white truncate">{u.name}</span>
                  {u.threeStarGames > 0 && (
                    <span className="text-gold-400 text-xs flex-shrink-0">★★★ ×{u.threeStarGames}</span>
                  )}
                </div>
                <span className="text-lavender/40 text-xs flex-shrink-0 ml-2">{u.games}g</span>
              </div>
            </div>
          ))}
        </div>

        {data.mostThreeStarsInGame && data.mostThreeStarsInGame.count >= 3 && (
          <div
            className="rounded-[4px] px-4 py-3 animate-fade-up"
            style={{ animationDelay: '380ms', background: 'linear-gradient(227deg,#2d2a0d -134%,#1a1800 100%)', boxShadow: '0 1px 0 0 #D3A752 inset' }}
          >
            <p className="text-gold-400 text-[9px] font-bold tracking-widest uppercase mb-1">Best Game This Set</p>
            <p className="text-white text-sm font-barlow font-bold">{data.mostThreeStarsInGame.count} three-star units</p>
            <p className="text-lavender/50 text-xs mt-0.5">{data.mostThreeStarsInGame.units.slice(0, 4).join(' · ')}</p>
          </div>
        )}
      </div>
    </Card>
  )
}

function SetCompsCard({ setNum, data }: { setNum: string; data: SetData }) {
  const c = setColors(setNum)
  const comps = data.topComps.slice(0, 3)
  const best = [...comps].sort((a, b) => a.avgPlacement - b.avgPlacement)[0]

  return (
    <Card className="bg-navy-900" bgImage={setBg(setNum)}>
      <div className="relative w-full max-w-sm md:max-w-lg xl:max-w-2xl space-y-5">
        <div className="text-center animate-fade-up">
          <ChapterBadge label={`${setName(setNum)} · Comps`} color={c.accent} />
        </div>

        <div className="space-y-2.5">
          {comps.map((comp, i) => {
            const placementColor = comp.avgPlacement <= 3.5 ? '#4ade80' : comp.avgPlacement <= 4.5 ? '#F4C874' : '#f87171'
            const isTop = i === 0
            return (
              <div
                key={i}
                className="rounded-[4px] p-4 animate-fade-up"
                style={{
                  ...tintPanel(c.accent),
                  boxShadow: `0 1px 0 0 ${isTop ? c.topBorder : `${c.accent}99`} inset,0 2px 8px rgba(0,0,0,0.4)`,
                  animationDelay: `${60 + i * 100}ms`,
                }}
              >
                {isTop && <p className="text-[9px] font-bold tracking-widest uppercase mb-2" style={{ color: c.accent }}>Go-To</p>}
                <div className="flex flex-wrap gap-2 mb-2">
                  {comp.traits.map(t => (
                    <span key={t} className="font-barlow font-bold text-sm xl:text-base" style={{ color: isTop ? c.accent : '#F4C874' }}>{t}</span>
                  ))}
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-lavender/50 text-xs">{comp.games} games</span>
                  <span className="font-barlow font-black text-lg" style={{ color: placementColor }}>
                    {comp.avgPlacement.toFixed(1)} avg
                  </span>
                </div>
              </div>
            )
          })}
        </div>

        {best && comps.length > 1 && (
          <p className="text-lavender/40 text-sm text-center animate-fade-up" style={{ animationDelay: '350ms' }}>
            Best: <span className="font-barlow font-bold" style={{ color: c.accent }}>{best.traits.join(' + ')}</span>
            {' '}at {best.avgPlacement.toFixed(1)} avg
          </p>
        )}
      </div>
    </Card>
  )
}

// ── Casual interlude ───────────────────────────────────────────────────────

function CasualInterludeCard({ casuals }: { casuals: Array<{ setNum: string; data: SetData }> }) {
  const totalCasual = casuals.reduce((s, x) => s + x.data.games, 0)
  const topCasualUnit = casuals
    .flatMap(x => x.data.allModeTopUnits.slice(0, 2).map(u => ({ ...u, setNum: x.setNum })))
    .sort((a, b) => b.games - a.games)[0]

  const monthRanges = casuals
    .filter(x => x.data.monthRange)
    .map(x => `${monthLabel(x.data.monthRange!.first)}–${monthLabel(x.data.monthRange!.last)}`)
  const tint = useCardTint()

  return (
    <Card className="bg-navy-900">
      <div className="relative text-center space-y-6 w-full max-w-sm md:max-w-lg xl:max-w-2xl animate-fade-up">
        <div className="space-y-1">
          <p className="text-[9px] md:text-[13px] xl:text-[17px] font-bold tracking-[0.4em] uppercase text-lavender/40">In Between</p>
          <h2 className="font-barlow font-black text-3xl md:text-5xl xl:text-6xl text-white/70">The Casual Phase</h2>
        </div>

        <div
          className="rounded-[4px] p-5 space-y-4"
          style={tintPanel(tint)}
        >
          <p className="text-lavender/60 text-sm md:text-base xl:text-lg leading-relaxed">
            Not every set needs to be a grind. Sometimes you just play for fun.
          </p>

          <div className="space-y-2">
            {casuals.map(({ setNum, data }) => {
              const c = setColors(setNum)
              const mr = data.monthRange
              return (
                <div key={setNum} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-[8px] font-bold tracking-widest uppercase rounded-full px-2 py-0.5"
                      style={{ background: `${c.accent}15`, border: `1px solid ${c.accent}30`, color: c.accent }}>
                      {setName(setNum)}
                    </span>
                    {mr && <span className="text-lavender/30 text-xs">{monthLabel(mr.first)}–{monthLabel(mr.last)}</span>}
                  </div>
                  <span className="text-lavender/50 text-xs font-barlow font-bold">{data.games}g</span>
                </div>
              )
            })}
          </div>

          <div className="h-px" style={{ background: 'linear-gradient(90deg,transparent,#3a3a60,transparent)' }} />

          <div className="flex items-center justify-between">
            <span className="text-lavender/50 text-sm">{totalCasual} games, no pressure</span>
            {topCasualUnit && (
              <div className="flex items-center gap-2">
                <UnitPortrait name={topCasualUnit.name} characterId={topCasualUnit.characterId} px={32} />
                <span className="text-lavender/40 text-xs">{topCasualUnit.name}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </Card>
  )
}

// ── Epilogue cards ─────────────────────────────────────────────────────────

function preferredPlaystyle(p: { avgLevel: number; avgGoldLeft: number; rerollRate: number; fast8Rate: number; fast9Rate: number }) {
  // Pick the most distinctive signal. Order from strongest signal to weakest.
  // 0.45 threshold: hitting level 9 in nearly half your games requires intent,
  // not just surviving long — no gap check needed since natural game-end variance
  // means fast8Rate will always exceed fast9Rate by 25-40 pp.
  if (p.fast9Rate >= 0.45) return { label: 'Fast 9',      color: '#F4C874', blurb: 'Economy first, hit 9, scale 5-costs.' }
  if (p.fast8Rate >= 0.75 && p.rerollRate < 0.25)
                           return { label: 'Fast 8',      color: '#60a5fa', blurb: 'Hit 8 on 4-2, slam 4-costs, roll down.' }
  if (p.rerollRate >= 0.4) return { label: 'Reroll',      color: '#DC3CB4', blurb: 'Hit the three-stars, ride the carry.' }
  if (p.fast8Rate >= 0.55) return { label: 'Standard 8',  color: '#4ade80', blurb: 'Stable tempo, scale into 4-costs.' }
  if (p.rerollRate >= 0.25) return { label: 'Flex Reroll', color: '#c084fc', blurb: 'You roll when the board calls for it.' }
  return                        { label: 'Flex',         color: '#9B6EFF', blurb: 'No fixed plan — you read the lobby.' }
}

function PlaystyleCard({ recap }: { recap: RecapData }) {
  const { stats } = recap
  const p = stats.playstyle
  const personality = derivePersonality(stats)
  const preferred = preferredPlaystyle(p)
  const tint = useCardTint()

  return (
    <Card className="bg-navy-900">
      <div className="relative text-center space-y-6 max-w-sm md:max-w-lg xl:max-w-2xl w-full">
        <div className="animate-fade-up">
          <p className="text-[9px] md:text-[13px] xl:text-[17px] font-bold tracking-[0.4em] uppercase text-lavender/40">Epilogue · Playstyle</p>
        </div>

        <div className="animate-pop-in" style={{ animationDelay: '80ms' }}>
          <h2
            className="font-barlow font-black uppercase text-4xl xl:text-5xl leading-tight"
            style={{ background: 'linear-gradient(180deg,#F4C874 25%,#D3A752 84%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}
          >
            {personality.title}
          </h2>
        </div>

        <p className="text-lavender/70 text-sm md:text-base xl:text-lg leading-relaxed animate-fade-up" style={{ animationDelay: '160ms' }}>
          {personality.description}
        </p>

        {/* Preferred playstyle callout */}
        <div className="animate-fade-up" style={{ animationDelay: '200ms' }}>
          <p className="text-[9px] md:text-[12px] xl:text-[16px] font-bold tracking-[0.4em] uppercase text-lavender/50 mb-2">Preferred Playstyle</p>
          <div
            className="inline-flex items-center gap-3 rounded-full px-5 py-2 md:px-6 md:py-3"
            style={{ background: `${tint}22`, border: `1.5px solid ${tint}99`, boxShadow: `0 0 24px ${tint}33 inset` }}
          >
            <span className="font-barlow font-black text-2xl md:text-4xl xl:text-5xl uppercase tracking-wide" style={{ color: preferred.color }}>
              {preferred.label}
            </span>
          </div>
          <p className="text-lavender/50 text-xs md:text-sm xl:text-base mt-2">{preferred.blurb}</p>
        </div>

        <div className="grid grid-cols-2 gap-3 animate-fade-up" style={{ animationDelay: '240ms' }}>
          <StatBox value={p.avgLevel.toFixed(1)} label="Avg Level" />
          <StatBox value={`${p.avgGoldLeft.toFixed(0)}g`} label="Gold at Death" accent />
          <StatBox value={pct(p.rerollRate)} label="Reroll Rate" />
          <StatBox value={pct(p.fast9Rate >= 0.2 ? p.fast9Rate : p.fast8Rate)} label={p.fast9Rate >= 0.2 ? 'Reached Lv9' : 'Reached Lv8+'} />
        </div>

        <div
          className="rounded-[4px] px-4 py-3 animate-fade-up"
          style={{ animationDelay: '320ms', ...tintPanel(tint) }}
        >
          <p className="text-lavender/60 text-sm md:text-base xl:text-lg leading-relaxed">
            {p.fast9Rate >= 0.45
              ? `Level 9 in ${pct(p.fast9Rate)} of games. That's not a habit — that's a philosophy.`
              : p.fast8Rate >= 0.8
              ? `Reaching level 8+ in ${pct(p.fast8Rate)} of games is rare. Most players hover around 60%. You live there.`
              : p.fast8Rate >= 0.65
              ? `${pct(p.fast8Rate)} fast-8 rate — you're consistently playing for the late game and 5-costs.`
              : p.rerollRate > 0.35
              ? `Rerolling in ${pct(p.rerollRate)} of games signals real 3-star commitment. When the unit hits, the lobby knows.`
              : p.avgGoldLeft > 10
              ? `${p.avgGoldLeft.toFixed(0)}g at death on average. That gold had a plan. The plan didn't always work out.`
              : `Avg level ${p.avgLevel.toFixed(1)}, ${p.avgGoldLeft.toFixed(0)}g at death. Disciplined and adaptable.`}
          </p>
        </div>
      </div>
    </Card>
  )
}

function StreakDots({ count, color, max }: { count: number; color: string; max: number }) {
  const show = Math.min(count, 12)
  return (
    <div className="flex flex-wrap gap-1 mt-2 justify-center">
      {Array.from({ length: show }).map((_, i) => (
        <div key={i} className="w-2 h-2 rounded-full" style={{ background: color, opacity: 0.6 + (i / show) * 0.4 }} />
      ))}
      {count > 12 && <span className="text-[9px] self-center ml-0.5" style={{ color }}>+{count - 12}</span>}
    </div>
  )
}

function HighlightsCard({ recap }: { recap: RecapData }) {
  const { stats } = recap
  const h = stats.highlights
  const fiveCosts = h.highCostThreeStars.filter(x => x.cost >= 5)
  const fourCosts = h.highCostThreeStars.filter(x => x.cost === 4)
  const maxStreak = Math.max(h.bestWinStreak, h.bestTop4Streak, h.longestLosingStreak)

  return (
    <Card className="bg-navy-900">
      <div className="relative w-full max-w-sm md:max-w-lg xl:max-w-2xl space-y-5">
        <div className="text-center animate-fade-up">
          <p className="text-[9px] md:text-[13px] xl:text-[17px] font-bold tracking-[0.4em] uppercase text-lavender/40">Epilogue · Best Moments</p>
          <p className="text-lavender/60 text-sm mt-1">The plays that defined your 2026.</p>
        </div>

        {/* Streaks — 3 columns */}
        <div className="grid grid-cols-3 gap-2 animate-fade-up" style={{ animationDelay: '80ms' }}>
          <div className="rounded-[4px] p-3 text-center" style={{ background: 'linear-gradient(227deg,#2d2a0d -134%,#1a1800 100%)', boxShadow: '0 1px 0 0 #D3A752 inset' }}>
            <div className="font-barlow font-black text-4xl md:text-6xl text-gold-400">{h.bestWinStreak}</div>
            <div className="text-[8px] text-lavender/40 uppercase tracking-widest mt-1 leading-tight">Consec. Wins</div>
            <StreakDots count={h.bestWinStreak} color="#F4C874" max={maxStreak} />
          </div>
          <div className="rounded-[4px] p-3 text-center" style={{ background: 'linear-gradient(227deg,#1a3028 -134%,#0d1f1a 100%)', boxShadow: '0 1px 0 0 #2d7a5a inset' }}>
            <div className="font-barlow font-black text-4xl md:text-6xl text-green-400">{h.bestTop4Streak}</div>
            <div className="text-[8px] text-lavender/40 uppercase tracking-widest mt-1 leading-tight">Consec. Top 4</div>
            <StreakDots count={h.bestTop4Streak} color="#4ade80" max={maxStreak} />
          </div>
          <div className="rounded-[4px] p-3 text-center" style={{ background: 'linear-gradient(227deg,#2d1515 -134%,#1a0d0d 100%)', boxShadow: '0 1px 0 0 #7a2d2d inset' }}>
            <div className="font-barlow font-black text-4xl md:text-6xl text-red-400">{h.longestLosingStreak}</div>
            <div className="text-[8px] text-lavender/40 uppercase tracking-widest mt-1 leading-tight">Consec. Losses</div>
            <StreakDots count={h.longestLosingStreak} color="#f87171" max={maxStreak} />
          </div>
        </div>

        {/* Streak commentary */}
        <div className="rounded-[4px] px-4 py-2.5 animate-fade-up" style={{ animationDelay: '140ms', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
          <p className="text-lavender/55 text-xs leading-relaxed">{streakComment(h.bestTop4Streak)} {losingStreakComment(h.longestLosingStreak)}</p>
        </div>

        {h.mostThreeStarsInGame && (
          <div className="rounded-[4px] p-4 animate-fade-up" style={{ animationDelay: '160ms', background: 'linear-gradient(227deg,#2d2a0d -134%,#1a1800 100%)', boxShadow: '0 1px 0 0 #D3A752 inset' }}>
            <p className="text-gold-400 text-[9px] font-bold tracking-widest uppercase mb-2">Most 3-Stars in a Single Game</p>
            <div className="flex items-baseline gap-2 mb-1">
              <span className="font-barlow font-black text-4xl md:text-6xl text-gold-400">{h.mostThreeStarsInGame.count}</span>
              <span className="text-lavender/50 text-sm">units on one board</span>
            </div>
            <p className="text-lavender/50 text-xs">{h.mostThreeStarsInGame.units.join(' · ')}</p>
            <p className="text-gold-400/50 text-[10px] mt-2">That lobby had no chance.</p>
          </div>
        )}

        {(fiveCosts.length > 0 || fourCosts.length > 0) && (
          <div className="rounded-[4px] p-4 space-y-2 animate-fade-up" style={{ animationDelay: '240ms', background: 'linear-gradient(227deg,#1e1430 -134%,#120d1f 100%)', boxShadow: '0 1px 0 0 #6b40b0 inset' }}>
            {fiveCosts.length > 0 && (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="font-barlow font-black text-3xl md:text-5xl text-purple-300">{fiveCosts.length}</span>
                  <span className="text-lavender/60 text-sm">five-cost ★★★ in 2026</span>
                </div>
                <p className="text-lavender/50 text-xs">{[...new Set(fiveCosts.map(x => x.unit))].join(' · ')}</p>
                <p className="text-purple-300/50 text-[10px]">Each one costs ~36 gold to hit. You did it {fiveCosts.length} times.</p>
              </>
            )}
            {fourCosts.length > 0 && (
              <p className="text-xs text-lavender/60 pt-1 border-t border-white/5">
                <span className="text-purple-400 font-barlow font-bold">4-cost ★★★ · </span>
                {[...new Set(fourCosts.map(x => x.unit))].join(', ')}
              </p>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}

function PlacementCard({ recap }: { recap: RecapData }) {
  const { stats } = recap
  const r = stats.ranked
  const dist = r.placementDist
  const maxCount = Math.max(...Object.values(dist))

  return (
    <Card className="bg-navy-900">
      <div className="relative w-full max-w-sm md:max-w-lg xl:max-w-2xl space-y-6">
        <div className="text-center animate-fade-up">
          <p className="text-[9px] md:text-[13px] xl:text-[17px] font-bold tracking-[0.4em] uppercase text-lavender/40">Epilogue · Overall Record</p>
          <p className="text-lavender/50 text-xs xl:text-sm mt-1">{r.games} ranked games across the full year</p>
        </div>

        <div className="grid grid-cols-3 gap-3 animate-fade-up" style={{ animationDelay: '80ms' }}>
          <StatBox value={r.avgPlacement.toFixed(2)} label="Avg Place" large accent />
          <StatBox value={pct(r.top4Rate)} label="Top 4" large />
          <StatBox value={pct(r.winRate)} label="Win Rate" large />
        </div>

        <div className="flex items-end gap-1 animate-fade-up" style={{ animationDelay: '180ms', height: 80 }}>
          {[1,2,3,4,5,6,7,8].map(p => {
            const count = dist[p] ?? 0
            const h = maxCount > 0 ? (count / maxCount) * 100 : 0
            const color = p === 1 ? '#F4C874' : p === 2 ? '#c084fc' : p === 3 ? '#60a5fa' : p === 4 ? '#4ade80' : '#f8717180'
            return (
              <div key={p} className="flex flex-col items-center gap-1 flex-1">
                <div className="w-full flex items-end" style={{ height: 68 }}>
                  <div className="w-full rounded-t-sm transition-all" style={{ height: `${h}%`, background: color, opacity: p <= 4 ? 1 : 0.6 }} />
                </div>
                <span className="text-[9px] text-lavender/40">{p}</span>
              </div>
            )
          })}
        </div>

        <div className="grid grid-cols-4 gap-2 animate-fade-up" style={{ animationDelay: '260ms' }}>
          {[1,2,3,4].map(p => (
            <div key={p} className="text-center">
              <div className="font-barlow font-black text-2xl md:text-4xl xl:text-5xl" style={{ color: p === 1 ? '#F4C874' : p === 2 ? '#c084fc' : p === 3 ? '#60a5fa' : '#4ade80' }}>{dist[p] ?? 0}</div>
              <div className="text-[9px] text-lavender/40 uppercase tracking-wide">{p === 1 ? '1st' : p === 2 ? '2nd' : p === 3 ? '3rd' : '4th'}</div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}

function MonthlyCard({ recap }: { recap: RecapData }) {
  const { stats } = recap
  const months = stats.monthlyActivity
  const maxGames = Math.max(...months.map(m => m.games), 1)
  const busiest = stats.busiestDay
  const bestMonth = [...months].filter(m => m.games >= 10).sort((a, b) => a.avgPlacement - b.avgPlacement)[0]
  const worstMonth = [...months].filter(m => m.games >= 5).sort((a, b) => b.avgPlacement - a.avgPlacement)[0]
  const busiestMonth = [...months].sort((a, b) => b.games - a.games)[0]
  const quietMonth = [...months].filter(m => m.games <= 5)[0]

  return (
    <Card className="bg-navy-900">
      <div className="relative w-full max-w-sm md:max-w-lg xl:max-w-2xl space-y-6">
        <div className="text-center animate-fade-up">
          <p className="text-[9px] md:text-[13px] xl:text-[17px] font-bold tracking-[0.4em] uppercase text-lavender/40">Epilogue · The Journey</p>
        </div>

        <div className="animate-fade-up" style={{ animationDelay: '80ms', height: 100 }}>
          <div className="flex items-end gap-1 h-full">
            {months.map((m) => {
              const h = (m.games / maxGames) * 100
              const isHot = m.month === bestMonth?.month
              return (
                <div key={m.month} className="flex flex-col items-center gap-1 flex-1" title={`${monthLabel(m.month)}: ${m.games}g`}>
                  <div className="w-full flex items-end" style={{ height: 80 }}>
                    <div className="w-full rounded-t-sm" style={{ height: `${h}%`, background: isHot ? '#F4C874' : '#383864' }} />
                  </div>
                  <span className="text-[8px] text-lavender/40">{monthLabel(m.month)}</span>
                </div>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 animate-fade-up" style={{ animationDelay: '160ms' }}>
          {bestMonth && (
            <div className="rounded-[4px] p-4 text-center" style={{ background: 'linear-gradient(227deg,#1a3028 -134%,#0d1f1a 100%)', boxShadow: '0 1px 0 0 #2d7a5a inset' }}>
              <p className="text-green-400 text-[9px] font-bold tracking-widest uppercase mb-1">Best Avg</p>
              <div className="font-barlow font-black text-2xl md:text-4xl xl:text-5xl text-green-400">{monthLabel(bestMonth.month)}</div>
              <p className="text-lavender/50 text-xs xl:text-sm mt-1">{bestMonth.avgPlacement.toFixed(1)} avg · {bestMonth.games}g</p>
            </div>
          )}
          {busiestMonth && (
            <div className="rounded-[4px] p-4 text-center" style={{ background: 'linear-gradient(227deg,#2d2a0d -134%,#1a1800 100%)', boxShadow: '0 1px 0 0 #D3A752 inset' }}>
              <p className="text-gold-400 text-[9px] font-bold tracking-widest uppercase mb-1">Most Active</p>
              <div className="font-barlow font-black text-2xl md:text-4xl xl:text-5xl text-gold-400">{monthLabel(busiestMonth.month)}</div>
              <p className="text-lavender/50 text-xs xl:text-sm mt-1">{busiestMonth.games} games played</p>
            </div>
          )}
        </div>

        {worstMonth && bestMonth && worstMonth.month !== bestMonth.month && (
          <div className="rounded-[4px] px-4 py-3 animate-fade-up" style={{ animationDelay: '240ms', background: 'linear-gradient(227deg,#2d1515 -134%,#1a0d0d 100%)', boxShadow: '0 1px 0 0 #7a2d2d inset' }}>
            <p className="text-red-400/80 text-[9px] font-bold tracking-widest uppercase mb-1">Rough Patch</p>
            <p className="text-lavender/60 text-sm xl:text-base">
              <span className="text-red-400 font-barlow font-bold">{monthLabel(worstMonth.month)}</span>
              {' '}— {worstMonth.games} games at {worstMonth.avgPlacement.toFixed(1)} avg.
              {quietMonth && quietMonth.month === worstMonth.month ? ' You barely showed up.' : ' The meta was not on your side.'}
            </p>
          </div>
        )}

        {busiest && (
          <p className="text-lavender/40 text-xs text-center animate-fade-up" style={{ animationDelay: '300ms' }}>
            Peak: <span className="text-white font-barlow font-bold">{busiest.games} games</span> in a single day on {formatDate(busiest.date)}
          </p>
        )}
      </div>
    </Card>
  )
}

function RoastCard({ recap }: { recap: RecapData }) {
  const { player, stats } = recap
  const personality = derivePersonality(stats)
  const roastText = personality.roast

  return (
    <Card className="bg-navy-900">
      <div className="relative text-center space-y-6 max-w-xs md:max-w-lg xl:max-w-2xl">
        <div className="animate-fade-up">
          <p className="text-[9px] md:text-[13px] xl:text-[17px] font-bold tracking-[0.4em] uppercase text-lavender/40">Epilogue · But Also</p>
        </div>
        <div className="text-6xl xl:text-8xl animate-pop-in" style={{ animationDelay: '100ms' }}>🔥</div>
        <div
          className="rounded-[4px] p-5 xl:p-8 animate-fade-up"
          style={{ animationDelay: '200ms', background: 'linear-gradient(227deg,#2d1a0d -134%,#1a0f00 100%)', boxShadow: '0 1px 0 0 #7a4a2d inset' }}
        >
          <p className="text-white text-lg xl:text-2xl font-barlow font-bold leading-snug">
            &ldquo;{roastText}&rdquo;
          </p>
        </div>
        <p className="text-lavender/30 text-xs xl:text-sm animate-fade-up" style={{ animationDelay: '350ms' }}>
          — TFT Wrapped, to {player.gameName}
        </p>
      </div>
    </Card>
  )
}

function ShareCard({ recap }: { recap: RecapData }) {
  const { player, stats } = recap
  const r = stats.ranked
  const personality = derivePersonality(stats)

  return (
    <Card className="bg-navy-900">
      <div className="relative text-center space-y-5 max-w-sm xl:max-w-xl animate-fade-up w-full">
        <p className="text-[10px] md:text-[14px] xl:text-[19px] font-bold tracking-[0.4em] uppercase text-lavender/50">2026 TFT Wrapped</p>

        <h2
          className="font-barlow font-black uppercase leading-none w-full"
          style={{ fontSize: nameFontSize(player.gameName, true), background: 'linear-gradient(180deg,#F4C874 25%,#D3A752 84%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', whiteSpace: 'nowrap' }}
        >
          {player.gameName}
        </h2>

        <p className="font-barlow font-bold text-xl xl:text-2xl text-white/70">{personality.title}</p>

        <div className="grid grid-cols-3 gap-3">
          <StatBox value={String(stats.total)} label="Games" />
          <StatBox value={r.avgPlacement.toFixed(2)} label="Avg Place" accent />
          <StatBox value={pct(r.top4Rate)} label="Top 4" />
        </div>

        <div className="flex flex-wrap justify-center gap-2">
          {Object.keys(stats.perSet).sort().map(s => {
            const c = setColors(s)
            return (
              <span key={s} className="text-[8px] font-bold tracking-widest uppercase rounded-full px-2 py-1"
                style={{ background: `${c.accent}15`, border: `1px solid ${c.accent}30`, color: c.accent }}>
                {setName(s)} · {stats.perSet[s].games}g
              </span>
            )
          })}
        </div>

        <div className="pt-1">
          <div className="h-px w-24 mx-auto" style={{ background: 'linear-gradient(90deg,transparent,#D3A752,transparent)' }} />
        </div>
      </div>
    </Card>
  )
}

// ── Main component ─────────────────────────────────────────────────────────

export default function WrappedClient({ recap }: { recap: RecapData }) {
  const [current, setCurrent] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const cardRefs = useRef<(HTMLDivElement | null)[]>([])

  const CARDS = useMemo(() => {
    const perSet = recap.stats.perSet ?? {}
    const allSets = Object.entries(perSet).sort((a, b) => Number(a[0]) - Number(b[0]))

    const rankedSets = allSets.filter(([, d]) => d.rankedGames >= 20)
    const casualSets = allSets.filter(([, d]) => d.rankedGames < 20)

    const defaultBg = '/assets/default-bg.jpg'
    type CardEntry = { Component: (props: { recap: RecapData }) => React.ReactElement; bg: string; tint: string }
    const cards: CardEntry[] = [
      { Component: IntroCard,         bg: defaultBg, tint: '#6450FF' }, // indigo
      { Component: YearInNumbersCard, bg: defaultBg, tint: '#6450FF' }, // match intro — no color change
      { Component: DeepCutsCard,      bg: defaultBg, tint: '#5050C8' }, // deep blue
    ]

    const casualCard: CardEntry[] = casualSets.length > 0
      ? [{
          Component: ({ recap: _ }: { recap: RecapData }) => <CasualInterludeCard casuals={casualSets.map(([s, d]) => ({ setNum: s, data: d }))} />,
          bg: defaultBg,
          tint: '#7878A0', // neutral gray
        }]
      : []

    let chapterNum = 1
    const bd = recap.stats.busiestDay
    rankedSets.forEach(([setNum, data], idx) => {
      const n = chapterNum++
      const bg = setBg(setNum)
      const tint = setColors(setNum).accent
      cards.push(
        { Component: ({ recap: _ }) => <SetChapterIntroCard setNum={setNum} data={data} chapterNum={n} busiestDay={bd} />, bg, tint },
        { Component: ({ recap: _ }) => <SetRankedStatsCard setNum={setNum} data={data} />, bg, tint },
        { Component: ({ recap: _ }) => <SetUnitsCard setNum={setNum} data={data} />, bg, tint },
        { Component: ({ recap: _ }) => <SetCompsCard setNum={setNum} data={data} />, bg, tint },
      )
      if (idx === 0 && rankedSets.length > 1) cards.push(...casualCard)
    })
    if (rankedSets.length === 1) cards.push(...casualCard)

    cards.push(
      { Component: PlacementCard,  bg: defaultBg, tint: DEFAULT_TINT },
      { Component: PlaystyleCard,  bg: defaultBg, tint: DEFAULT_TINT },
      { Component: HighlightsCard, bg: defaultBg, tint: DEFAULT_TINT },
      { Component: MonthlyCard,    bg: defaultBg, tint: DEFAULT_TINT },
      { Component: RoastCard,      bg: defaultBg, tint: DEFAULT_TINT },
      { Component: ShareCard,      bg: defaultBg, tint: DEFAULT_TINT },
    )

    return cards
  }, [recap.stats.perSet])

  const total = CARDS.length

  // Track active card via IntersectionObserver
  useEffect(() => {
    const els = cardRefs.current
    const observers = els.map((el, i) => {
      if (!el) return null
      const obs = new IntersectionObserver(
        ([entry]) => { if (entry.isIntersecting) setCurrent(i) },
        { root: containerRef.current, threshold: 0.5 }
      )
      obs.observe(el)
      return obs
    })
    return () => observers.forEach(o => o?.disconnect())
  }, [total])

  // Keyboard navigation — scroll to target card
  useEffect(() => {
    const scrollTo = (i: number) => {
      cardRefs.current[Math.max(0, Math.min(i, total - 1))]?.scrollIntoView({ behavior: 'smooth' })
    }
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); scrollTo(current + 1) }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); scrollTo(current - 1) }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [current, total])

  const currentBg = CARDS[current]?.bg ?? '/assets/default-bg.jpg'
  const currentTint = CARDS[current]?.tint ?? DEFAULT_TINT
  const uniqueBgs = useMemo(() => Array.from(new Set(CARDS.map(c => c.bg))), [CARDS])
  const uniqueTints = useMemo(() => Array.from(new Set(CARDS.map(c => c.tint))), [CARDS])

  return (
    <div className="relative">
      {/* Shared background — image layer plus a single top-middle tint wash that cross-fades per card */}
      <div className="fixed inset-0 z-0 pointer-events-none bg-navy-900">
        {uniqueBgs.map(bg => (
          <div
            key={bg}
            className="absolute inset-0 bg-cover bg-center transition-opacity duration-500"
            style={{ backgroundImage: `url(${bg})`, opacity: bg === currentBg ? 0.18 : 0 }}
          />
        ))}
        {uniqueTints.map(t => (
          <div
            key={t}
            className="absolute inset-0 transition-opacity duration-500"
            style={{
              background: `radial-gradient(ellipse 80% 55% at 50% 0%, ${t}33 0%, ${t}12 55%, transparent 85%)`,
              opacity: t === currentTint ? 1 : 0,
            }}
          />
        ))}
      </div>

      {/* Fixed progress bar */}
      <div className="fixed top-0 left-0 right-0 h-1 bg-white/5 z-20">
        <div
          className="h-full transition-all duration-300"
          style={{ width: `${((current + 1) / total) * 100}%`, background: 'linear-gradient(90deg,#575792,#F4C874)' }}
        />
      </div>

      {/* Fixed card counter */}
      <div className="fixed top-3 right-4 z-20 text-[9px] font-bold tracking-widest text-white/20 pointer-events-none">
        {current + 1} / {total}
      </div>

      {/* Scroll container */}
      <div
        ref={containerRef}
        className="relative z-10 h-dvh overflow-y-scroll"
        style={{ scrollSnapType: 'y mandatory' }}
      >
        {CARDS.map(({ Component, tint }, i) => (
          <div
            key={i}
            ref={el => { cardRefs.current[i] = el }}
            className="relative h-dvh w-full"
            style={{ scrollSnapAlign: 'start' }}
          >
            <CardThemeContext.Provider value={tint}>
              <Component recap={recap} />
            </CardThemeContext.Provider>
          </div>
        ))}
      </div>
    </div>
  )
}
