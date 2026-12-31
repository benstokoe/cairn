import { Link } from '@tanstack/react-router'
import { plural } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import {
  type CrossedMilestone,
  crossedToday,
  MILESTONE_THRESHOLDS,
  type MilestoneKind,
  type Milestones,
  type NextMilestone,
} from '~/lib/milestones'
import { streakConfigCopy } from '~/lib/streak'

const KINDS: MilestoneKind[] = ['prs', 'lines', 'streak']

const longDayFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const shortDayFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

function utcDate(day: string): Date {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, date))
}

function formatLongDay(day: string): string {
  return longDayFormatter.format(utcDate(day)).replace(',', '')
}

function formatShortDay(day: string): string {
  return shortDayFormatter.format(utcDate(day))
}

function kindLabel(kind: MilestoneKind): string {
  switch (kind) {
    case 'prs':
      return 'Pull requests'
    case 'lines':
      return 'Landed lines'
    case 'streak':
      return 'Streak'
  }
}

function milestoneTitle(kind: MilestoneKind, threshold: number): string {
  switch (kind) {
    case 'prs':
      return `${formatNumber(threshold)} ${plural(threshold, 'PR')}`
    case 'lines':
      return `${formatNumber(threshold)} landed lines`
    case 'streak':
      return `${formatNumber(threshold)}-day streak`
  }
}

function remainingCopy(kind: MilestoneKind, remaining: number): string {
  switch (kind) {
    case 'prs':
      return `${formatNumber(remaining)} more ${plural(remaining, 'PR')}`
    case 'lines':
      return `${formatNumber(remaining)} more ${plural(remaining, 'line')}`
    case 'streak':
      return `${formatNumber(remaining)} more ${plural(remaining, 'day')}`
  }
}

function currentCopy(kind: MilestoneKind, current: number): string {
  switch (kind) {
    case 'prs':
      return `${formatNumber(current)} ${plural(current, 'PR')} merged`
    case 'lines':
      return `${formatNumber(current)} landed lines`
    case 'streak':
      return `${formatNumber(current)} ${plural(current, 'day')} current`
  }
}

function Meter({ current, threshold, label }: { current: number; threshold: number; label: string }) {
  const safeMax = Math.max(1, threshold)
  const value = Math.min(current, safeMax)
  return (
    <span
      className="ops-milestone-meter"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={value}
      aria-label={label}
    >
      <span className="ops-milestone-meter-fill" style={{ transform: `scaleX(${value / safeMax})` }} />
    </span>
  )
}

function paceCopy(next: NextMilestone): string {
  if (!next.projectedDay) return ''
  return `At your current pace: around ${formatLongDay(next.projectedDay)}`
}

export function MilestoneCallout({ milestones, link = true }: { milestones: Milestones; link?: boolean }) {
  const today = crossedToday(milestones)
  const next = milestones.nextUp
  const hasNext = next.remaining > 0 || today.length > 0

  return (
    <section
      className={`ops-milestone-callout${today.length > 0 ? ' is-moment' : ''}`}
      aria-label={today.length > 0 ? 'Milestones crossed today' : 'Next milestone'}
    >
      <span className="ops-milestone-flag">{today.length > 0 ? 'Milestone' : 'Next milestone'}</span>
      <div className="ops-milestone-callout-body">
        {today.length > 0 ? (
          <ul className="ops-milestone-callout-lines">
            {today.map((entry) => (
              <li key={entry.id}>{milestoneTitle(entry.kind, entry.threshold)} — crossed today</li>
            ))}
          </ul>
        ) : (
          <span className="ops-milestone-callout-line">
            {milestoneTitle(next.kind, next.threshold)}
            {hasNext ? ` — ${remainingCopy(next.kind, next.remaining)}` : ' — crossed'}
          </span>
        )}
        <span className="ops-milestone-callout-progress">
          <Meter
            current={next.current}
            threshold={next.threshold}
            label={`Progress toward ${milestoneTitle(next.kind, next.threshold)}`}
          />
          <span className="ops-milestone-callout-next">
            {today.length > 0 ? `Next: ${milestoneTitle(next.kind, next.threshold)}` : ''}
            {today.length > 0 && next.remaining > 0 ? ` — ${remainingCopy(next.kind, next.remaining)}` : ''}
          </span>
        </span>
      </div>
      {link ? (
        <Link className="ops-inline-link ops-milestone-callout-link" to="/milestones">
          All milestones
        </Link>
      ) : null}
    </section>
  )
}

function NextCard({ milestones }: { milestones: Milestones }) {
  const next = milestones.nextUp
  const others = KINDS.filter((kind) => kind !== next.kind).map((kind) => milestones.next[kind])
  const pace = paceCopy(next)
  return (
    <section className="ops-card ops-milestone-next-card" aria-label="Next milestone">
      <header className="ops-card-head">
        <h2>Next milestone</h2>
        <span>{pace || 'Every merge counts toward the next rung'}</span>
      </header>
      <div className="ops-milestone-next-body">
        <div className="ops-milestone-next-main">
          <span className="ops-milestone-next-label">{kindLabel(next.kind)}</span>
          <span className="ops-milestone-next-value">{milestoneTitle(next.kind, next.threshold)}</span>
          <Meter
            current={next.current}
            threshold={next.threshold}
            label={`Progress toward ${milestoneTitle(next.kind, next.threshold)}`}
          />
          <span className="ops-milestone-next-meta">
            {currentCopy(next.kind, next.current)} · {remainingCopy(next.kind, next.remaining)} to go
          </span>
        </div>
        <ul className="ops-milestone-next-others">
          {others.map((entry) => (
            <li key={entry.kind}>
              <span className="ops-milestone-other-label">{kindLabel(entry.kind)}</span>
              <span className="ops-milestone-other-title">{milestoneTitle(entry.kind, entry.threshold)}</span>
              <Meter
                current={entry.current}
                threshold={entry.threshold}
                label={`Progress toward ${milestoneTitle(entry.kind, entry.threshold)}`}
              />
              <span className="ops-milestone-other-meta">
                {remainingCopy(entry.kind, entry.remaining)} to go
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Track({ kind, milestones }: { kind: MilestoneKind; milestones: Milestones }) {
  const next = milestones.next[kind]
  const ladder = MILESTONE_THRESHOLDS[kind]
  const thresholds = ladder.includes(next.threshold) ? ladder : [...ladder, next.threshold]
  const crossed = new Map(
    milestones.crossed.filter((entry) => entry.kind === kind).map((entry) => [entry.threshold, entry]),
  )
  const currentText =
    kind === 'prs'
      ? formatNumber(milestones.totals.prs)
      : kind === 'lines'
        ? formatNumber(milestones.totals.lines)
        : `${formatNumber(milestones.streak)} ${plural(milestones.streak, 'day')}`
  return (
    <section className="ops-card ops-milestone-track" aria-label={`${kindLabel(kind)} milestones`}>
      <header className="ops-card-head">
        <h2>{kindLabel(kind)}</h2>
        <span>{currentText}</span>
      </header>
      <ol className="ops-milestone-ladder">
        {thresholds.map((threshold) => {
          const reached = crossed.get(threshold)
          const isNext = threshold === next.threshold
          const state = reached ? 'is-crossed' : isNext ? 'is-next' : 'is-future'
          return (
            <li className={`ops-milestone-rung ${state}`} key={threshold}>
              <span className="ops-milestone-dot" aria-hidden="true" />
              <span className="ops-milestone-rung-title">{milestoneTitle(kind, threshold)}</span>
              {reached ? (
                <span className="ops-milestone-rung-meta">{formatShortDay(reached.achievedDay)}</span>
              ) : isNext ? (
                <span className="ops-milestone-rung-meta">{formatNumber(next.remaining)} to go</span>
              ) : (
                <span className="ops-milestone-rung-meta"> </span>
              )}
              {isNext ? (
                <span className="ops-milestone-rung-progress">
                  <Meter
                    current={next.current}
                    threshold={next.threshold}
                    label={`Progress toward ${milestoneTitle(kind, threshold)}`}
                  />
                </span>
              ) : null}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function Timeline({ milestones }: { milestones: Milestones }) {
  const entries = [...milestones.crossed].sort(
    (a, b) => b.achievedDay.localeCompare(a.achievedDay) || b.threshold - a.threshold,
  )
  return (
    <section className="ops-card ops-milestone-timeline" aria-label="Milestones crossed">
      <header className="ops-card-head">
        <h2>Crossed so far</h2>
        <span>
          {entries.length} {plural(entries.length, 'milestone')} since{' '}
          {formatShortDay(milestones.earliestDay)}
        </span>
      </header>
      {entries.length === 0 ? (
        <p className="ops-milestone-empty">
          Nothing crossed yet — your first merged pull request sets the first milestone.
        </p>
      ) : (
        <ol className="ops-milestone-timeline-list">
          {entries.map((entry: CrossedMilestone) => (
            <li key={entry.id}>
              <span className="ops-milestone-timeline-date">{formatLongDay(entry.achievedDay)}</span>
              <span className="ops-milestone-timeline-title">
                {milestoneTitle(entry.kind, entry.threshold)}
              </span>
              <span className="ops-milestone-timeline-kind">{kindLabel(entry.kind)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export function MilestonesView({ milestones }: { milestones: Milestones }) {
  const moment = crossedToday(milestones)
  return (
    <>
      <p className="ops-settings-lede ops-milestone-rule">
        Active days only · {streakConfigCopy(milestones.streakConfig)}
      </p>
      {moment.length > 0 ? <MilestoneCallout milestones={milestones} link={false} /> : null}
      <NextCard milestones={milestones} />
      <div className="ops-milestone-tracks">
        {KINDS.map((kind) => (
          <Track key={kind} kind={kind} milestones={milestones} />
        ))}
      </div>
      <Timeline milestones={milestones} />
    </>
  )
}
