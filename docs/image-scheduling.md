# Running image checks alongside backend tests

**Recommendation for [#145](https://github.com/happticde/gamehub/issues/145) · 19 December 2026.**
Adopt the overlap in a separate delivery change after the image scans pass and a full
comparison confirms the gain. Median elapsed time fell from **7m07s to 4m32s** (36%).
Median runner time rose from **19m39s to 19m59s**. A late backend failure cost an extra
11m45s of image work. The current workflow still waits for the backend.

## What can start earlier

The [image jobs](https://github.com/happticde/gamehub/blob/1f099d6/.github/workflows/checks.yml#L378-L475)
take the image selection and native runner matrix from `select`. Each checks out the same
commit and builds from source using the release version, revision and repository. The frontend
also reads helper and license sources from that checkout. No image downloads backend build
output or license evidence. The backend still produces its own required evidence.

Start selected images once selection, workflow validation, secret scanning, static analysis,
dependency checks, frontend, command-line tools and documentation have finished without failure
or cancellation. Keep planned skips. The [scheduling change](https://github.com/happticde/gamehub/compare/05e709382dceec8753c1781ddf140dd77890f6c4...c28652fd40a58843a683202093359f5f40b36a4a)
removed only `backend` from `images.needs` and adjusted its dependency test. This allows
overlap with **any** remaining backend work, including a slow restore or compilation.
It preserves native builds, startup tests, scans and license extraction.

## Measurements

The [test caller](https://github.com/happticde/gamehub/blob/05e7093/.github/workflows/benchmark-145.yml)
ran the full shared checks sequentially on one branch from [`1f099d6`](https://github.com/happticde/gamehub/commit/1f099d6).
A waited for the backend. B allowed overlap. All 18 jobs ran each time.
No release ran. Release packaging, artifact transfer and publication time are outside this sample.

**All six runs failed at the same security check.** The native 64-bit Arm builds of Core, Ingest
and the [Model Context Protocol](https://modelcontextprotocol.io/) service reported `CVE-2026-124747` and `CVE-2026-38754`
in both [A](https://github.com/happticde/gamehub/actions/runs/50537506626/job/155938769861)
and [B](https://github.com/happticde/gamehub/actions/runs/50537029168/job/155936610864).
All eight images reached scanning. The aggregate rejected the results each time.
These timings measure full checks with blocking scans. Successful release savings remain unverified.

The table shows minutes and seconds in run order, calculated from [GitHub job timestamps](https://docs.github.com/en/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run).
Elapsed time spans first job creation through aggregate completion. Runner time sums all job
durations from start to finish, including the eight image jobs shown separately. Queue sums
creation to start across all jobs, including dispatch overhead. Parallel waits can overlap.
These durations exclude billing adjustments.

| Run | Commit | Elapsed | Runner | Images | Queue | Other prerequisites done | Backend done | First image start | Overlap |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [B1](https://github.com/happticde/gamehub/actions/runs/50536565201) | `c28652f` | 4:29 | 23:59 | 15:31 | 2:07 | 1:48 | 4:14 | 1:53 | 2:21 |
| [B2](https://github.com/happticde/gamehub/actions/runs/50537029168) | `97e06e3` | 4:32 | 19:17 | 11:32 | 2:33 | 1:32 | 3:45 | 1:36 | 2:09 |
| [A2](https://github.com/happticde/gamehub/actions/runs/50537506626) | `66a1361` | 6:27 | 19:39 | 12:21 | 2:10 | 1:29 | 3:41 | 3:45 | 0:00 |
| [A3](https://github.com/happticde/gamehub/actions/runs/50538180136) | `89fa456` | 7:32 | 21:46 | 12:29 | 2:12 | 1:58 | 4:56 | 5:01 | 0:00 |
| [B3](https://github.com/happticde/gamehub/actions/runs/50538942086) | `a5251d9` | 5:02 | 19:59 | 11:16 | 1:44 | 1:30 | 4:50 | 1:34 | 2:18 |
| [A4](https://github.com/happticde/gamehub/actions/runs/50539494834) | `8bf4ffe` | 7:07 | 18:40 | 10:34 | 2:33 | 2:16 | 4:12 | 4:16 | 0:00 |

The three event times are offsets from first job creation. Overlap ends when the backend
or the last image finishes, whichever comes first. Peak concurrency was eight runners in A
and nine in B. Individual image jobs waited 4–17 seconds in A and 4–8 seconds in B.
With fewer free runners the gain may shrink.

The [warm-up](https://github.com/happticde/gamehub/actions/runs/50535748800) took 7m36s and
27m18s of runner time. Only 31 image build steps logged `CACHED`, so it is excluded.
All six measured runs restored package caches and reused layers in all eight images.
B1 had 103 cached steps and the others had 126–128. Backend duration and cache hits varied.
With three observations per schedule the small runner-time difference is inconclusive.

## Failure cost and release safety

In a [separate run](https://github.com/happticde/gamehub/actions/runs/50540267195) at `771950c`,
a branch-only step [failed immediately after the real backend tests passed](https://github.com/happticde/gamehub/actions/runs/50540267195/job/155946438604).
The first image job started at 2m33s. The eight images accounted for **11m45s** of the
20m53s total runner time.
Schedule A would have skipped all eight on backend failure. The [aggregate](https://github.com/happticde/gamehub/actions/runs/50540267195/job/155947927962)
reported both `backend` and `images`. This run is excluded from both medians.

[Actionlint](https://github.com/rhysd/actionlint) and all 75 workflow tests passed on both
schedules. A separate local check invoked the [aggregate command](../scripts/ci/select-checks.py#L220-L242)
with six backend outcomes across five selections. All other results matched their plans.

| Selection | Accepted backend outcome |
| --- | --- |
| Full, Core source, backend tests only | Success only |
| Documentation only, frontend Dockerfile only | Planned skip only |

Failure, cancellation, an absent job or a missing result field always failed.
An unexpected skip failed even with successful images. The [aggregate](https://github.com/happticde/gamehub/blob/1f099d6/.github/workflows/checks.yml#L477-L492)
still directly requires both jobs, runs with `always()` and checks the exact result set.
Both [publication jobs](https://github.com/happticde/gamehub/blob/1f099d6/.github/workflows/release.yml#L53-L97)
require successful verification. Publication loads the scanned archives without rebuilding.
These dependencies were checked statically.

## Adoption and rollback

Assign a delivery milestone and acceptance issue before changing the shared workflow.
Resolve the scan findings separately, repeat the comparison with passing images and check
runner availability and backend failure frequency. If the time saved no longer justifies
the extra work, restore `backend` in `images.needs` and its test expectation.
Rerun the selection tests and confirm that a failed backend prevents image startup.
