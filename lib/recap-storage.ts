import fs from 'fs'
import path from 'path'
import { Redis } from '@upstash/redis'
import type { RecapData } from './types'

const hasRedis = !!(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
)
const redis = hasRedis ? Redis.fromEnv() : null

const KEY_PREFIX = 'recap:'

function repoPath(slug: string): string {
  return path.join(process.cwd(), 'data', 'recaps', `${slug}.json`)
}

function diskWritePath(slug: string): string {
  const base = process.env.VERCEL
    ? path.join('/tmp', 'recaps')
    : path.join(process.cwd(), 'data', 'recaps')
  return path.join(base, `${slug}.json`)
}

function diskReadPaths(slug: string): string[] {
  return [
    repoPath(slug),
    path.join('/tmp', 'recaps', `${slug}.json`),
  ]
}

export async function loadRecap(slug: string): Promise<RecapData | null> {
  // 1. Committed demo recaps always win — they load instantly with no network hop.
  const repo = repoPath(slug)
  if (fs.existsSync(repo)) {
    return JSON.parse(fs.readFileSync(repo, 'utf-8'))
  }

  // 2. Durable store (survives redeploys / instance spin-down).
  if (redis) {
    const data = await redis.get<RecapData>(`${KEY_PREFIX}${slug}`)
    if (data) return data
  }

  // 3. Local disk fallback — handy for dev and as a warm-instance cache.
  for (const p of diskReadPaths(slug)) {
    if (p === repo) continue
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf-8'))
  }

  return null
}

export async function hasRecap(slug: string): Promise<boolean> {
  if (fs.existsSync(repoPath(slug))) return true
  if (redis) {
    const exists = await redis.exists(`${KEY_PREFIX}${slug}`)
    if (exists) return true
  }
  for (const p of diskReadPaths(slug)) {
    if (fs.existsSync(p)) return true
  }
  return false
}

export async function saveRecap(slug: string, recap: RecapData): Promise<void> {
  if (redis) {
    await redis.set(`${KEY_PREFIX}${slug}`, recap)
  }
  const out = diskWritePath(slug)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, JSON.stringify(recap, null, 2), 'utf-8')
}

export function isRedisConfigured(): boolean {
  return hasRedis
}
