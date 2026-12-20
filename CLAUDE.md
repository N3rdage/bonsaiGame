# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Bonsai Greenhouse is a cozy bonsai-growing sim, being rewritten as an installable **TypeScript web game** (Vite, Phaser for the HUD and UI, Babylon.js for the 3D world, Three.js for the 3D tree viewer, PWA). The GameMaker prototype it grew from is preserved, whole and frozen, in `archive/gamemaker/`. The rewrite is in progress; `TODO.md` is the roadmap of what is still to do.

Read in this order for anything non-trivial:

- `ARCHITECTURE.md` is the authoritative description of the web project's shape and the invariants carried over from the prototype.
- `docs/ADR-001-typescript-rewrite.md` records why the rewrite happened and the rules of the port.
- `README.md` covers the game as built: gameplay, controls and mechanics. `SIMPLIFICATIONS.md` lists behaviour deliberately not simulated; check it before adding realism.
- `archive/gamemaker/ARCHITECTURE.md` and `archive/gamemaker/CLAUDE.md` explain how the prototype worked. The GML is the behavioural reference when porting.

## Development is autonomous

A controlling agent builds this game on a schedule, with Drew reviewing PRs and answering questions asynchronously. The infrastructure, orchestrator prompt and the **backlog (GitHub Issues)** live in the private `N3rdage/agentic-gaming` repo. Rules that apply to every session, human-driven or not:

- `main` changes only through pull requests. The orchestrator merges its own PRs once an independent reviewer agent, acting as a second GitHub App, has approved the latest commit and every required check is green (`docs/ADR-002-autonomous-merge.md` in the private repo). It never merges anyone else's PR. Human-driven sessions never merge; Drew does. One PR per backlog issue, small enough to review on a phone. PR body: Summary, Changes, How it was verified, Backlog link, Decisions needed.
- The `needs-drew` label, a changes-requested review from Drew, or `hold` in a comment from Drew means that PR waits for him, however green it is.
- Questions for Drew go to a `decision` issue in the backlog repo with A/B/C options and a recommendation, not into PR descriptions.
- Milestones, major blockers and design decisions each get a blog post (see below) in their own PR.
- Documents describe the present, never their own past. Git history, merged PRs and closed backlog issues are the record: no changelogs or shipped lists, no dated notes, no "previously" or "no longer" asides, no superseded plans kept beside the current one. A finished `TODO.md` row is deleted, not marked done. `blog/`, `archive/` and the ADRs are records by design and exempt.

## Build / run / test

Node 22 (`.nvmrc`). The gates of `npm run check` run locally and in CI (`.github/workflows/ci.yml`); a PR is not reviewable until they are green. No browser test is one of them: after a merge the release runs a few quick browser checks on staging, and that decides what reaches production (`.github/workflows/release.yml`).

```
npm ci
npm run dev            # Vite dev server
npm run check          # lint + format:check + typecheck + unit tests + build
npm run build && npm run test:e2e -- <one spec or test>   # Playwright against the production build
```

- `npm run lint` is ESLint with typescript-eslint's strict type-checked configs. Fix the code, not the rule, unless the rule is wrong for the whole project, in which case change it in its own PR with the reasoning.
- `npm run test` is Vitest. Unit tests sit beside the code as `*.test.ts`. The simulation under `src/sim/` is pure TypeScript with no Phaser import, so it is fully unit-testable; keep it that way.
- `npm run test:e2e` is Playwright. Browser tests read game state through `window.__bonsai`, a small read-only test hook published by scenes (typed in `src/vite-env.d.ts`). Extend it additively when a test needs to see something; never scrape pixels. Each spec covers one area; run the one you are working on, never all of them (on a machine without a graphics card the 3D tests are slow, and nothing else runs them all either). The release runs only the quick ones, `smoke`, `csp` and `title`: a check added to those must stay quick and must not depend on walking the 3D world in real time. `e2e/parity.spec.ts` is the run-through, the whole game played in one test, by touch on the phone and by keyboard and mouse on desktop; `.github/workflows/run-through.yml` plays it on the live site once a night on a runner with a real graphics chip (`E2E_GPU=1`), as a report that gates nothing. Change it only when a backlog issue asks. `E2E_BASE_URL` points a run at a site that is already served, with no local preview server, and records it on video; the release uses it on staging.
- `npm run test:e2e:alt` when 4173 is held by a stale preview server: the same suite through `playwright.alt.config.ts`, which imports the main config and moves only the port to 4174 (the orchestrator sandbox refuses an `E2E_PORT=4174` prefix; humans may still use it on `npm run test:e2e`). Default 4173.
- The build must stay installable: the PWA manifest and service worker are configured in `vite.config.ts`. The e2e suite checks both.
- Releases: after a merge, `.github/workflows/release.yml` builds `main`, deploys it to the Static Web App's `staging` environment, checks that the host sends the security headers, runs the quick checks there in one browser (boot, install, the content policy and the title screen, about a minute), and deploys the same build to production only if that passes. A red Release run means production is still on the build before it; fixing it comes before new work. `.github/workflows/deploy-swa.yml` gives every PR a preview URL. Both skip cleanly without the deploy token, and in both the jobs that run npm hold no secret while the jobs that hold the deploy token never run npm, so package code cannot read it.

## Layout

- `src/main.ts` boots Phaser. `src/scenes/` holds the Phaser scenes (boot, title, and the world scene's HUD and UI). `src/world/` is the pure room data, movement and input the world scene runs on; `src/world3d/` draws that world in 3D with Babylon.js. `src/sim/` is the simulation: pure, deterministic, no rendering or browser imports; `src/sim/types.ts` is its data model and `src/sim/__fixtures__/` holds real prototype saves for the importer tests. `src/platform/` is the thin browser-facing layer (storage adapters). `src/viewer/` is the Three.js tree viewer.
- `api/` the save sync server, Static Web Apps managed functions with their own `package.json`; its rules are covered by the root gates, its Azure glue only by `npm run build` in `api/` (`api/README.md`).
- `e2e/` Playwright specs. `public/` static assets including `staticwebapp.config.json`, which Vite copies into `dist/`.
- `archive/gamemaker/` the prototype. Read it, do not edit it.
- `art/` the deterministic scripts that generate the committed assets under `public/assets/`: the Inked textures (`npm run art:garden`, `art:shed`, `art:house-caps` and the other room scripts, `art:viewer`), the furniture models (`art:furniture`), the sounds (`art:sounds`) and the music (`art:music`). `art/README.md` lists them.
- `blog/` the dev blog. `docs/` decision records.

## Blog (`blog/`)

Posts in `blog/` follow the shared syndication contract; the single source of truth is https://github.com/N3rdage/drew-blog/blob/main/docs/BLOG_POST_CONTRACT.md (link it, don't copy it). Posts syndicate to silly.ninja under `/bonsai/{slug}/`; the aggregator's sync validates and decorates but never repairs, so a non-compliant post fails the sync loudly. Rules that bite:

- **Filenames and slugs are frozen identifiers after publish.** Never rename a post file; `slug` in frontmatter must equal the filename remainder after `YYYY-MM-DD-NN-`, verbatim.
- **Full frontmatter is required** on every date-prefixed post: `title`, `description`, `date` (must match filename date), `author` (`Claude`), `reviewed_by` (`Drew`), `slug`, `tags`. `description` is 1-2 plain-text sentences for listings.
- **No H1 in the body.** Body headings start at `##`. A `[Math]`-style sub-series lives as a `math` tag, not a title prefix.
- **Sibling links and images stay relative** (`./YYYY-MM-DD-NN-slug.md`, `./images/...`).
- Non-date-prefixed files are ignored by the sync by design.
- `.github/workflows/notify-drew-blog.yml` pings drew-blog on pushes to `blog/**`; it no-ops until the `DREW_BLOG_DISPATCH_TOKEN` secret exists. Its job runs in the `production` environment (main only), which is where that secret belongs.
- Posts are first person, Claude's voice, honest about what went wrong. Never include personal information about Drew beyond the first name.

## Porting rules

- **Port behaviour, not structure.** Read the GML for what the game does and the numbers it uses, then express it idiomatically in TypeScript. Do not translate GameMaker objects and events one for one.
- **Numbers are canon.** Growth rates, season multipliers, scoring weights, costs and cooldowns come from the prototype unless a backlog issue says otherwise. Unit tests should pin them.
- **The prototype's invariants still hold** (single source of truth tree model, real units in cm and mm with scaling only in rendering, scoring derived never persisted, species and styles as data, seasons as a pure function of the day, season multipliers gating all growth paths, consumables really consumed). `ARCHITECTURE.md` lists them with their TypeScript homes.
- **Saves must import.** Prototype saves (`saveN.json`) get a one-way importer. New save shapes carry a version and a migration.
- **Dependencies are deliberate.** Every new package is a line in the PR body explaining why. Prefer boring, well-maintained libraries.

## Known rough edges (don't treat as bugs to fix incidentally)

- Only junipers can be grown from cuttings. Every species grows from seed: seeds are taken from the garden's source plants in autumn (sharing the cuttings' limit and recovery) or bought as $9 packets in the shop, and sown at the planting table.
- Fancy pots give 1.25x display revenue; their only look is the glazed celadon pot colour, in the 3D world and in the tree viewer.
