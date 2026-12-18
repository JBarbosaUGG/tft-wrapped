import { notFound } from 'next/navigation'
import fs from 'fs'
import path from 'path'
import type { RecapData } from '@/lib/types'
import WrappedClient from './WrappedClient'

function getRecapPath(slug: string): string | null {
  const repoPath = path.join(process.cwd(), 'data', 'recaps', `${slug}.json`)
  if (fs.existsSync(repoPath)) return repoPath
  const tmpPath = path.join('/tmp', 'recaps', `${slug}.json`)
  if (fs.existsSync(tmpPath)) return tmpPath
  return null
}

export async function generateStaticParams() {
  const dir = path.join(process.cwd(), 'data', 'recaps')
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ slug: f.replace('.json', '') }))
}

export default async function WrappedPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const filePath = getRecapPath(slug)
  if (!filePath) notFound()

  const recap: RecapData = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
  return <WrappedClient recap={recap} />
}
