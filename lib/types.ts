export interface RecapData {
  player: { gameName: string; tagLine: string; puuid: string }
  computedAt: string
  stats: {
    total: number
    byQueue: { ranked: number; normal: number; hyperRoll: number; doubleUp: number; other: number }
    sets: Record<string, number>
    ranked: {
      games: number
      avgPlacement: number
      top4Rate: number
      winRate: number
      placementDist: Record<string, number>
    }
    topUnits: Array<{ name: string; characterId: string; games: number; threeStarGames: number }>
    topTraits: Array<{ name: string; games: number; avgPlacement: number }>
    topComps: Array<{ traits: string[]; games: number; avgPlacement: number }>
    topItems: Array<{ name: string; count: number }>
    favouriteLittleLegend: { contentId: string; itemId: number; games: number } | null
    playstyle: { avgLevel: number; avgGoldLeft: number; rerollRate: number; fast8Rate: number; fast9Rate: number }
    highlights: {
      bestWinStreak: number
      bestTop4Streak: number
      longestLosingStreak: number
      mostThreeStarsInGame: { matchId: string; count: number; units: string[] } | null
      highCostThreeStars: Array<{ unit: string; cost: number; matchId: string }>
    }
    monthlyActivity: Array<{ month: string; games: number; avgPlacement: number }>
    busiestDay: { date: string; games: number } | null
    perSet: Record<string, {
      games: number
      rankedGames: number
      avgPlacement: number | null
      top4Rate: number | null
      winRate: number | null
      bestWinStreak: number
      bestTop4Streak: number
      earlyAvgPlacement: number | null
      lateAvgPlacement: number | null
      monthRange: { first: string; last: string } | null
      topUnits: Array<{ name: string; characterId: string; games: number; threeStarGames: number }>
      allModeTopUnits: Array<{ name: string; characterId: string; games: number; threeStarGames: number }>
      topComps: Array<{ traits: string[]; games: number; avgPlacement: number }>
      mostThreeStarsInGame: { count: number; units: string[] } | null
    }>
  }
}
