import fs from 'node:fs/promises'
import path from 'node:path'
import bundledConfig from '../../cairn.config.json'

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

function parseConfig(parsed: Partial<CairnConfig>): CairnConfig {
  return {
    githubUser: parsed.githubUser ?? DEFAULTS.githubUser,
    trackedWindowDays: parsed.trackedWindowDays ?? DEFAULTS.trackedWindowDays,
    pinnedRepos: Array.isArray(parsed.pinnedRepos) ? parsed.pinnedRepos : DEFAULTS.pinnedRepos,
    weeklyGoalPrs:
      typeof parsed.weeklyGoalPrs === 'number' && parsed.weeklyGoalPrs > 0
        ? parsed.weeklyGoalPrs
        : DEFAULTS.weeklyGoalPrs,
  }
}

export async function readConfig(): Promise<CairnConfig> {
  const override = process.env.CAIRN_CONFIG
  const configPath = override ?? path.join(process.cwd(), 'cairn.config.json')
  try {
    const raw = await fs.readFile(configPath, 'utf8')
    return parseConfig(JSON.parse(raw) as Partial<CairnConfig>)
  } catch {
    return parseConfig(bundledConfig as Partial<CairnConfig>)
  }
}

export function cacheDir(): string {
  return process.env.CAIRN_CACHE_DIR ?? path.join(process.cwd(), '.cache', 'cairn')
}
