import { notFound } from 'next/navigation'
import fs from 'fs'
import path from 'path'
import { loadRecap } from '@/lib/recap-storage'
import WrappedClient from './WrappedClient'

export const dynamic = 'force-dynamic'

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
  const recap = await loadRecap(slug)
  if (!recap) notFound()
  return <WrappedClient recap={recap} />
}
