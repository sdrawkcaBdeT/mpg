# The Fuel Atlas

mpg.cashbaggins.dev. Fuel logged since 2016, when I delivered food for BiteSquad.
For tax purposes, initially. 268 fill-ups across two cars, a fill-up entry flow for
the keeper, charts for everyone, and the BiteSquad shift-level exhibit at
`/bitesquad-shifts.html`.

## Stack

FastAPI + async SQLAlchemy (Postgres in prod, SQLite locally), React + Vite frontend
served by the API container, Docker Compose behind a Cloudflare Tunnel on the NAS.
The founding workbook lives untouched at `data/raw/for car use.xlsx`; the importer
(`server/app/services/importer.py`) migrates it deterministically and prints a report
of every correction. `AUTO_IMPORT=true` seeds an empty database on first boot and
never touches a populated one.

Viewing is public. Recording requires keeper mode (owner PIN, signed HTTP-only
cookie); the backend enforces it on every write. The schema is tenant-ready (every
row carries `user_id`) but v1 is single-user.

## Local dev

```bash
python -m venv .venv && .venv/Scripts/pip install -r server/requirements.txt
cd ui/vite-project && npm install && npm run build && cd ../..
OWNER_PIN=1234 JWT_SECRET=dev AUTO_IMPORT=true \
  STATIC_DIR=ui/vite-project/dist \
  .venv/Scripts/python -m uvicorn app.main:app --app-dir server --reload
```

SQLite lands at `data/mpg.db`. For UI work, `npm run dev` on :5173 proxies `/api`.
Re-run the import by hand: `python -m app.services.importer --replace` from `server/`.

## Deploy

One-time: clone on the NAS at `/volume1/python_projects/mpg`, map `Z:\mpg`, copy
`.env.example` to `.env` there and fill it, create the Cloudflare tunnel with public
hostname `mpg.cashbaggins.dev -> http://app:8000`. Every deploy after: push to
`main`, then `./deploy.sh` from Git Bash. The script ships `origin/main`, not the
working tree. Full conventions: [shared site playbook](https://github.com/CashBaggins/cashbaggins-dev/blob/main/docs/site-playbook.md).

## Data

Two vehicles: 2000 Lexus ES 300 (through Oct 2018) and 2012 Honda Civic (Nov 2018
on). Every import-time correction is recorded in the fill's notes and the import
report. Design directions and the pitch archive live in `design/directions/`.

## Shared maintainer references

The private [CashBaggins handbook](https://github.com/CashBaggins/cashbaggins-dev/blob/main/docs/README.md) is the shared reference
for computer and NAS locations, deployment conventions, account adoption and
design guidance. Keep this project's specific build, deployment and recovery
procedures in this repository; consult the handbook before changing shared paths.
