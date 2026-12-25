import fs from 'node:fs/promises'
import path from 'node:path'

export type CairnConfig = {
  githubUser: string
  trackedWindowDays: number
  pinnedRepos: string[]
  weeklyGoalPrs: number
}

const DEFAULTS: CairnConfig = {
  githubUser: 'benstokoe',
  trackedWindowDays: 90,
  pinnedRepos: [],
  weeklyGoalPrs: 20,
}

export async function readConfig(): Promise<CairnConfig> {
  const configPath = process.env.CAIRN_CONFIG ?? path.join(process.cwd(), 'cairn.config.json')
  try {
    const raw = await fs.readFile(configPath, 'utf8')
    const parsed = JSON.parse(raw) as Partial<CairnConfig>
    return {
      githubUser: parsed.githubUser ?? DEFAULTS.githubUser,
      trackedWindowDays: parsed.trackedWindowDays ?? DEFAULTS.trackedWindowDays,
      pinnedRepos: Array.isArray(parsed.pinnedRepos) ? parsed.pinnedRepos : DEFAULTS.pinnedRepos,
      weeklyGoalPrs:
        typeof parsed.weeklyGoalPrs === 'number' && parsed.weeklyGoalPrs > 0
          ? parsed.weeklyGoalPrs
          : DEFAULTS.weeklyGoalPrs,
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return DEFAULTS
    throw error
  }
}

export function cacheDir(): string {
  return process.env.CAIRN_CACHE_DIR ?? path.join(process.cwd(), '.cache', 'cairn')
}
