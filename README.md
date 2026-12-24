# Signal

Signal is a Next.js market-signal dashboard for decision-support views across market data, sentiment, positioning, and persisted snapshots.

## Project Docs

- Agent map: `AGENTS.md`
- Architecture: `docs/ARCHITECTURE.md`
- Harness standards: `docs/HARNESS.md`
- Testing and verification: `docs/TESTING.md`
- Workflows: `docs/WORKFLOWS.md`
- Scoring rules: `docs/signal-scoring.md`

## Getting Started

Install dependencies and run the development server:

```powershell
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

The home route opens V10.1 Market Pulse at `/v10`. Use `/v9` for the Phase 1–11 fallback. Start with the [shared workspace](src/components/v9/V9Workspace.tsx) for the dashboard UI and the [design guide](docs/design-concepts/README.md) for its visual references.

Create `.env.local` from `.env.example` and fill in the required values before using database-backed or AI-backed routes.

Signal is installable with a static, privacy-bounded offline fallback. Optional background Web Push requires explicit user opt-in and private server configuration; read `docs/pwa-offline-web-push.md` before enabling it.

Protected refresh, admin, and diagnostic routes require `CRON_SECRET` and/or `ADMIN_SECRET`. Those routes fail closed when the secrets are missing.

## Verification

```powershell
npm run lint
npm run typecheck
npm run harness
```

Run `npm run build` for route, framework, dependency, or deployment-related changes.

## Learn More

- Repo workflows: `docs/WORKFLOWS.md`
- Testing details: `docs/TESTING.md`
- Next.js documentation: [nextjs.org/docs](https://nextjs.org/docs)

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
