# Read GitHub only in v1

v1 reads GitHub only. GitHub is the cheapest source and the only one that needs no machine-local access or sync.

## Considered Options

- Claude Code OpenTelemetry export
- Local `~/.claude` transcript ingest
- Capy thread API

## Consequences

Work that never lands on GitHub (planning, research, agent attempts reverted) is not counted. Days spent thinking read as zero.
