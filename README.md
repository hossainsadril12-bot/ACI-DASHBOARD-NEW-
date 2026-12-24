# ACI Media Dashboard

One web dashboard for ACI Consumer Brands' media work:

| Section | What it shows |
| --- | --- |
| **Home** | Key numbers from the main pages |
| **Campaign Performance** | ATL, Digital, OOH and Influencer results |
| **Plan** | Campaigns by date (timeline, calendar, list) and budgets against real spend |
| **Media Spend** | Monthly Activity Calendar and FY Media Spend |
| **Channel Wise Spend** | Electronic, Digital, and Press & Radio cost |
| **Billing & Statement** | Billing overview, vendor statement, billing data sheet and OOH bills |
| **Data Entry** | Excel uploads, manual entry, upload history, and businesses and brands |
| **Settings** | People and their access, data sources, the USD rate and My Access |

Data comes from the client's own Excel files or is typed in. Every file is checked before it is published, and every upload is a version you can restore.

## Repository layout

```
aci-media-dashboard/   the app (Next.js 16, React 19, Tailwind 4, shadcn/ui on Base UI, Drizzle ORM, SQLite)
docs/spine/specs/      the design spec
docs/spine/plans/      the build plans, one per step
.spine/                project config
ACI Media Dashboard Deep Research.pdf, ACI Media Dashboard User Flow and Wireframes.html   source research and wireframes
```

## Run it locally

You need Node.js 22.12 or newer. There is no database to set up: the app keeps all its data in one folder.

```bash
cd aci-media-dashboard
npm install
npm run admin:hash              # makes the admin password hash
cp .env.example .env.local      # fill in the data folder, the admin user and the hash
npm run dev                     # http://localhost:3000
```

The app does not start without a data folder outside the app and a proper admin password hash. It creates its tables by itself.

## Put it on a server

The guide is [aci-media-dashboard/deploy/README.md](aci-media-dashboard/deploy/README.md): one small Linux server with Docker, https and nightly backups.

## Tests

```bash
npm test               # unit tests (Vitest, in-memory SQLite with the real migrations)
npm run test:e2e       # browser tests (Playwright) on their own temp folder, removed after the run
npm run demo:phase3    # visible, slowed-down walkthrough on an empty temp folder
```

## Notes

- The admin signs in to change data. The admin can add people with their own access, and can make sign-in required to read any page.
- The admin can download a backup from the top bar. Put one back on the server with `npm run store:restore`.
- `.env*` files are never committed. Only `.env.example` (empty values) is in the repository.
