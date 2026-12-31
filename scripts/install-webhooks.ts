import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const DEFAULT_URL = 'https://cairn.benstokoe-cairn.workers.dev/api/github/webhook'

type Hook = {
  id: number
  active?: boolean
  events?: string[]
  config?: { url?: string }
}

type Options = {
  all: boolean
  repos: string[]
  url: string
  dryRun: boolean
  secretFile: string | null
  help: boolean
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    all: false,
    repos: [],
    url: DEFAULT_URL,
    dryRun: false,
    secretFile: null,
    help: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--all') options.all = true
    else if (arg === '--dry-run') options.dryRun = true
    else if (arg === '--help' || arg === '-h') options.help = true
    else if (arg === '--repo') {
      const value = argv[++i]
      if (!value) throw new Error('--repo needs owner/name')
      options.repos.push(value)
    } else if (arg === '--url') {
      const value = argv[++i]
      if (!value) throw new Error('--url needs a URL')
      options.url = value
    } else if (arg === '--secret-file') {
      const value = argv[++i]
      if (!value) throw new Error('--secret-file needs a path')
      options.secretFile = value
    } else if (arg.startsWith('--repo=')) options.repos.push(arg.slice('--repo='.length))
    else if (arg.startsWith('--url=')) options.url = arg.slice('--url='.length)
    else if (arg.startsWith('--secret-file=')) options.secretFile = arg.slice('--secret-file='.length)
    else throw new Error(`Unknown argument: ${arg}`)
  }
  return options
}

function usage(): string {
  return [
    'Usage: bun scripts/install-webhooks.ts --repo owner/name [--repo owner/name ...] [options]',
    '       bun scripts/install-webhooks.ts --all [options]',
    '',
    'Installs or updates the Cairn GitHub webhook (pull_request events) on repositories.',
    'Reads GITHUB_WEBHOOK_SECRET from the environment, or from .dev.vars, or --secret-file.',
    '',
    'Options:',
    `  --repo owner/name   repo to configure (repeatable)`,
    `  --all               every non-archived repo owned by the signed-in gh user`,
    `  --url URL           webhook endpoint (default ${DEFAULT_URL})`,
    '  --secret-file PATH  read GITHUB_WEBHOOK_SECRET from a file instead of env/.dev.vars',
    '  --dry-run           print what would change, do not call write APIs',
    '  --help              show this help',
  ].join('\n')
}

function gh(args: string[], input?: string): string {
  const result = spawnSync('gh', args, { input, encoding: 'utf8' })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error((result.stderr || '').trim() || `gh ${args[0]} failed`)
  }
  return result.stdout
}

function ghJson<T>(args: string[], input?: string): T {
  return JSON.parse(gh(args, input)) as T
}

function readDevVarsSecret(): string | null {
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), '.dev.vars'), 'utf8')
    for (const line of raw.split(/\r?\n/)) {
      const match = /^\s*GITHUB_WEBHOOK_SECRET\s*=\s*(.*)$/.exec(line)
      if (!match) continue
      const value = match[1].trim().replace(/^['"]|['"]$/g, '')
      if (value) return value
    }
  } catch {
    // no .dev.vars
  }
  return null
}

function resolveSecret(options: Options): string | null {
  if (options.secretFile) {
    const value = fs.readFileSync(options.secretFile, 'utf8').trim()
    return value || null
  }
  const fromEnv = process.env.GITHUB_WEBHOOK_SECRET?.trim()
  if (fromEnv) return fromEnv
  return readDevVarsSecret()
}

function ownedRepos(): string[] {
  const login = gh(['api', 'user', '--jq', '.login']).trim()
  const pages = ghJson<Array<Array<{ full_name: string; archived?: boolean; owner?: { login?: string } }>>>([
    'api',
    '--paginate',
    '--slurp',
    'user/repos?affiliation=owner&per_page=100',
  ])
  const names = pages
    .flat()
    .filter((repo) => !repo.archived && repo.owner?.login === login)
    .map((repo) => repo.full_name)
  return [...new Set(names)].sort()
}

function listHooks(repo: string): Hook[] {
  const pages = ghJson<Hook[][]>(['api', '--paginate', '--slurp', `repos/${repo}/hooks?per_page=100`])
  return pages.flat()
}

function hookBody(url: string, secret: string): string {
  return JSON.stringify({
    name: 'web',
    active: true,
    events: ['pull_request'],
    config: {
      url,
      content_type: 'json',
      secret,
      insecure_ssl: '0',
    },
  })
}

function updateBody(url: string, secret: string): string {
  return JSON.stringify({
    active: true,
    events: ['pull_request'],
    config: {
      url,
      content_type: 'json',
      secret,
      insecure_ssl: '0',
    },
  })
}

function redact(message: string, secret: string | null): string {
  if (!secret) return message
  return message.split(secret).join('[redacted]')
}

function configureRepo(repo: string, options: Options, secret: string | null): void {
  const hooks = listHooks(repo)
  const existing = hooks.find((hook) => hook.config?.url === options.url)

  if (options.dryRun) {
    console.log(
      existing
        ? `would update hook #${existing.id} on ${repo} -> ${options.url} (pull_request)`
        : `would create hook on ${repo} -> ${options.url} (pull_request)`,
    )
    return
  }

  if (!secret) {
    throw new Error('GITHUB_WEBHOOK_SECRET is not set (env, .dev.vars, or --secret-file)')
  }

  if (existing) {
    const updated = ghJson<Hook>(
      ['api', '--method', 'PATCH', `repos/${repo}/hooks/${existing.id}`, '--input', '-'],
      updateBody(options.url, secret),
    )
    console.log(
      `updated hook #${updated.id} on ${repo} (active: ${updated.active}, events: ${(updated.events ?? []).join(', ')})`,
    )
    return
  }

  const created = ghJson<Hook>(
    ['api', '--method', 'POST', `repos/${repo}/hooks`, '--input', '-'],
    hookBody(options.url, secret),
  )
  console.log(
    `created hook #${created.id} on ${repo} (active: ${created.active}, events: ${(created.events ?? []).join(', ')})`,
  )
}

function main(): void {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    console.log(usage())
    return
  }
  if (!options.all && options.repos.length === 0) {
    console.error(usage())
    process.exitCode = 1
    return
  }

  const repos = options.all ? ownedRepos() : [...new Set(options.repos)]
  if (repos.length === 0) {
    console.log('No repos selected.')
    return
  }

  const secret = options.dryRun ? null : resolveSecret(options)
  for (const repo of repos) {
    try {
      configureRepo(repo, options, secret)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error(`${repo}: ${redact(message, secret)}`)
      process.exitCode = 1
    }
  }
}

main()
