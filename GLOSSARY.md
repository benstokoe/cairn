# Cairn

Cairn measures how productive Ben has been building software with AI, from GitHub alone.

## Language

### Measure

**Landed Work**:
A pull request merged into a **Tracked Repo**'s default branch. The unit of the headline number.
_Avoid_: task, completed item, done

**Tracked Repo**:
A repository under Ben's GitHub account pushed within the last 90 days, plus any pinned repo.
_Avoid_: project

**Landed Lines**:
Lines added by **Landed Work**, excluding lockfiles, generated and snapshot files. Shown as a receipt beside the headline, never as the headline.
_Avoid_: LOC, lines written

**Quiet Day**:
A **Day** with no **Landed Work**. Shown as zero with a quiet message, never as a failure or a warning.
_Avoid_: zero day, missed day, inactive day

### Time

**Day**:
A calendar day in Europe/London.

**Streak**:
Consecutive **Days** with **Landed Work**, counted back from today. A **Quiet Day** today does not break a streak still running up to yesterday.
_Avoid_: streak count, streak run

### Views

**Today**:
The current **Day**'s landed work; the home view.

**History**:
The trailing 12 weeks of landed work; the second view.

**Overall**:
The all-repos total, shown alongside the per-repo breakdown.
