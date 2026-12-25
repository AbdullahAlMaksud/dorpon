# dorpon · দর্পণ

Dorpon collects news from international RSS feeds, groups coverage of the same event, and translates articles into Bangla. Science (বিজ্ঞান) is the first active section.

[![Node.js](https://img.shields.io/badge/Node.js-22.12%2B%20%7C%2024-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-10.34.9-F69220?style=for-the-badge&logo=pnpm&logoColor=white)](https://pnpm.io/)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-47A248?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Gemini](https://img.shields.io/badge/Google-Gemini-4285F4?style=for-the-badge)](https://ai.google.dev/gemini-api/docs/pricing)

---

## Table of Contents

- [About](#about)
- [Monorepo Architecture](#monorepo-architecture)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Root Monorepo Scripts](#root-monorepo-scripts)
- [Environment Configuration](#environment-configuration)
- [API and MCP](#api-and-mcp)
- [Deployment](#deployment)
- [Contributing](#contributing)
- [License](#license)
- [Contact](#contact)

---

## About

**Dorpon** presents translated reports in a newspaper layout with a lead story, a latest-news column and an archive. The pipeline collects headlines and snippets from six approved publishers, filters for science, and groups coverage of the same event. It translates an original report for each selected story, then saves the Bangla article with its translated source and links to related coverage.

The reader and backend share TypeScript types and Zod schemas for articles, sources, and pipeline progress. Next.js serves the reader, Hono runs the collection and translation pipeline, and PostgreSQL stores articles and job state.

---

## Monorepo Architecture

```text
dorpon/
├── apps/
│   ├── web/             # Next.js reader and pipeline controls
│   └── server/          # Hono REST API, RSS pipeline, scheduler, and MCP server
├── packages/
│   └── shared/          # TypeScript types, Zod schemas, and the source allowlist
├── render.yaml          # Render backend configuration
├── pnpm-workspace.yaml  # Workspace package discovery
└── turbo.json           # Build and typecheck dependencies
```

---

## Features

- **Science news from six publishers.** The approved feeds include ScienceAlert, Live Science, BBC Science Focus, Popular Science, Quanta Magazine, and Phys.org.
- **Manual refresh.** Select **নতুন খবর** to start collection and follow progress. Without a web API secret the button opens the latest published stories.
- **Two collection modes.** The standard run prioritizes new events covered by multiple publishers in the past 24 hours. Remaining science places are filled by reported discoveries, then higher publisher-supplied RSS view counts, then position on [Phys.org’s daily popular list](https://phys.org/sort/popular/1d/). The chart is a popularity signal. Shares and comments are never counted as views. Unranked single-source stories without evidence of a discovery are skipped. The separate manual latest-news option can select one recent science story per publisher.
- **Science topics.** The science filter assigns one topic to each story. Readers can filter by physics, chemistry, biology, mathematics, space, Earth and environment, health, archaeology or other science. At startup, the API fills missing topics using original headline keywords. This leaves existing topic assignments and modification dates intact.
- **Bangla article translation.** The pipeline preserves supported source structure, including headings, links, quotes, and lists. The editor translates image descriptions and credits alongside the complete report. It checks segment coverage, numerals per text group, English prose, repeated link text and suspiciously short passages. Each batch contains up to 16 spans and 1,800 source characters. A failed batch gets up to two retries. When individual paragraphs fail validation, only those paragraphs are requested again. A separate headline request can repair the title without retranslating the report. Other selected stories get their first turn before an alternate publisher is tried. The reader links to the original reporting.
- **Customizable reader.** Search headlines, bookmark stories in the browser, switch between grid and list views, and adjust text size, reading width, spacing, and theme. Noto Serif Bengali is the default. Readers can choose Bornomala Vintage for headlines and articles.
- **Shared daily limits.** Cron, visits, manual refresh, latest mode and MCP share a lease and target four science stories and four features per Dhaka day. Two places across the edition are reserved for articles with at least 1,200 source words. Remaining places favor articles up to 700 words, retaining editorial priority within each length group. The first insertion counts against the limit. A partial edition can resume after cooldown. If long articles are unavailable, their places stay open.
- **জানা-অজানা** (`?category=facts`). The [feature collector](apps/server/src/services/publisher-features.ts) looks for articles from Reader’s Digest, National Geographic Kids History, Ripley’s Stories, ThoughtCo and Lifewire. The People Inc. directory enables Treehugger and TripSavvy when listed. Inaccessible pages are skipped. Features are ranked for educational and practical value and published with a link to the translated original. The [two-reference editorial queue](apps/server/src/services/features.service.ts) and public-domain Met highlights matched to Wikidata remain fallbacks.
- **REST and MCP access.** External clients can read published news, and authorized clients can run the pipeline or register an approved feed.

---

### Adding sections

The active sections come from [approved feeds](packages/shared/src/constants/news-sources.ts). Give each publisher domain a single category from [the category registry](packages/shared/src/constants/categories.ts). The pipeline filters reports and reconciles duplicate coverage within each section. Each section has its own cap. Check article extraction and translation for each new publisher before enabling its feed.

## Tech Stack

| Area | Technologies |
|---|---|
| Web reader | Next.js 16 App Router, React 19, Tailwind CSS 3, Radix UI, and Lucide React |
| Backend | Node.js, Hono, node-postgres, and PostgreSQL |
| News processing | RSS Parser, Cheerio, Gemini structured output, and node-cron |
| Shared validation | TypeScript 5 and Zod 4 |
| Workspace tooling | pnpm 10, Turborepo, and Node.js test runner |
| Production | Vercel for the reader, Render for the API and pipeline |

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 24.x or 22.12+ on the 22.x line
- [pnpm](https://pnpm.io/installation) 10.34.9, as pinned in the root manifest
- A reachable PostgreSQL instance and a [free Gemini API project](https://aistudio.google.com/api-keys)

### Initial Monorepo Setup

```sh
git clone https://github.com/AbdullahAlMaksud/dorpon.git
cd dorpon
pnpm install --frozen-lockfile
```

For **reader-only development**, set `NEWS_API_URL` in `apps/web/.env.local` to a running Dorpon API and `SITE_URL` to `http://localhost:3000`. Run `pnpm dev:reader`. Leaving `API_SECRET` unset disables manual and visit-triggered collection in the reader.

### One-time MongoDB import

Before starting or seeding the API, back up MongoDB and pause all writers, including cron and visitor-triggered runs. Use an empty PostgreSQL database. Set `DATABASE_URL` (prefer a direct connection) and a read-only `MONGODB_URI` including the source database name in `apps/server/.env`. Install development dependencies, then run from the repository root.

```sh
pnpm --filter @dorpon/shared build
pnpm --filter @dorpon/server db:migrate
```

The importer expects at least one article. It copies the five application collections in batches, verifies mapped rows and counts, then commits one transaction. Identical retries are safe before startup. Conflicts roll back all imported rows. Schema creation is separate. Keep writers paused until you see `Migration committed.` and compare the reported counts. Remove the MongoDB URI, set `DATABASE_URL` on Render, start the new API and verify /health and existing article links. Keep the old database for recovery. Reconcile any new writes before switching back.

For **local collection and translation** follow these steps.

1. Copy [apps/server/.env.example](apps/server/.env.example) to `apps/server/.env`. Set `DATABASE_URL`, `GEMINI_API_KEY`, and an `API_SECRET` of at least 32 characters.
2. Copy [apps/web/.env.example](apps/web/.env.example) to `apps/web/.env.local`. Set `SITE_URL=http://localhost:3000`, keep `NEWS_API_URL=http://127.0.0.1:4000`, and use the same `API_SECRET`.
3. Start the reader and API from the repository root.

```sh
pnpm dev
```

Open the [local reader](http://localhost:3000). The backend registers the default RSS feeds at startup. With the API running, use `pnpm pipeline:run` to request the first batch. The number of published stories depends on available coverage and successful translations.

---

## Root Monorepo Scripts

| Command | Description |
|---|---|
| `pnpm dev:reader` | Builds shared types and starts only the reader against a configured API. |
| `pnpm dev` | Builds the shared package and starts the workspace development tasks. |
| `pnpm build` | Builds the shared package, backend, and reader. The reader build uses the configured news API to generate the sitemap. |
| `pnpm typecheck` | Checks TypeScript across the workspace. |
| `pnpm seed` | Builds the shared package and registers the default RSS sources in PostgreSQL. |
| `pnpm pipeline:run` | Starts and monitors a news run against the running local API. |
| `pnpm --filter @dorpon/server test` | Runs backend tests for article extraction, headline and numeral validation, and refresh behavior. |
| `pnpm --filter @dorpon/server mcp:check` | Checks MCP tool discovery, news lookup, and mutation authorization against the running local API. |

---

## Environment Configuration

| Service | Setting | Purpose |
|---|---|---|
| API | `DATABASE_URL` | PostgreSQL connection string. |
| API | `GEMINI_API_KEY` | Render only. Select an unbilled project. The backend calls `gemini-3.5-flash-lite` directly and pauses on confirmed daily provider exhaustion until Pacific midnight. |
| API | `AI_REQUEST_INTERVAL_MS` | Default 10000. Retries and all job modes share a PostgreSQL budget of 50 generation requests per Dhaka day. |
| API and reader | `API_SECRET` | Shared server-side secret for protected pipeline requests. |
| API | `CORS_ORIGINS` | Comma-separated browser origins allowed by the API. |
| API | `PIPELINE_CRON`, `PIPELINE_TIMEZONE` | Schedule for the running backend. The defaults are 07:00 in `Asia/Dhaka`. |
| Reader | `NEWS_API_URL`, `SITE_URL` | Backend API origin and public reader origin. |
| Reader | `CRON_SECRET` | Random server-side secret for Vercel Cron, separate from `API_SECRET`. |

Keep credentials in local environment files or the hosting provider’s secret settings.

---

## API and MCP

The public REST API exposes `GET /health`, `GET /api/v1/news`, and `GET /api/v1/news/:id`. The news list accepts `category`, `topic` (for example `science` with `topic=physics`), `page`, `limit`, `sort` (ranked or latest), and `q` (literal headline search up to 100 characters). Optional zero-based `offset` overrides the page-derived skip. The reader keeps the 13-story front page and shows up to 12 stories on each listing page.

Connect MCP clients with Streamable HTTP at `/mcp` on the configured API. The server accepts MCP requests over `POST`.

| MCP tool | Access | Purpose |
|---|---|---|
| `get_trending_news` | Public | Reads ranked news with Bangla translations and source links. |
| `trigger_news_pipeline` | `x-api-secret` required | Runs the news pipeline and returns the result. |
| `add_news_source` | `x-api-secret` required | Registers an approved RSS or Atom feed. |

---

## Deployment

- **Render** builds and runs the backend from `main` using [render.yaml](render.yaml). Free-tier idling can delay a first request and prevent an in-process scheduled run while the service is asleep. Previously saved articles remain available after the API wakes.
- **Vercel** serves the reader from `apps/web` using [apps/web/vercel.json](apps/web/vercel.json). Set `NEWS_API_URL`, the same `API_SECRET` as Render, and a separate random `CRON_SECRET` in production before deploying. [Vercel Cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs) calls `GET /api/news-refresh` at 01:00 UTC (07:00 Dhaka, within the hour on Hobby). The authorized call wakes the API and starts the same guarded refresh as a visit. Update the UTC cron expression separately if the backend schedule changes. From the linked repository root, run `vercel deploy --prod --scope al-maksud-labs` to deploy the production reader.
- **Gemini.** Use a [free-tier project](https://ai.google.dev/gemini-api/docs/pricing) without billing. Submit only public material that can be processed under the [unpaid service terms](https://ai.google.dev/gemini-api/terms). The app does not enable billing or fall back to a paid provider.

---

## Contributing

1. Fork the repository and create a branch for your change.
2. Run `pnpm typecheck` and `pnpm --filter @dorpon/server test`.
3. Use a descriptive commit message, such as `docs: expand setup instructions`.
4. Push your branch and open a pull request.

---

## License

The repository does not declare a project-wide license. See the bundled [UI component license](apps/web/src/components/ui/LICENSE.md) and [font notice](apps/web/public/brand/font-license.txt) for their respective terms.

---

## Contact

**Abdullah Al Maksud**

[maksud.workspace@gmail.com](mailto:maksud.workspace@gmail.com) · [Website](https://abdullahalmaksud.com/) · [LinkedIn](https://linkedin.com/in/AbdullahAlMaksud) · [GitHub](https://github.com/AbdullahAlMaksud)
