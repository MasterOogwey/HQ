# HQ

Personal command-center dashboard — recruiting, coursework, and side-project tracking in one place.

## Deploying to Render

1. Push this repo to GitHub.
2. In Render, "New +" → "Blueprint", point it at the repo — it will read `render.yaml`.
3. Get a free Alpha Vantage API key at https://www.alphavantage.co/support/#api-key.
4. Generate a password hash locally: `node -e "console.log(require('bcrypt').hashSync('YOUR_PASSWORD', 10))"` (run inside `server/` after `npm install`).
5. In the Render dashboard, set the `APP_PASSWORD_HASH` and `ALPHA_VANTAGE_API_KEY` env vars (the ones marked `sync: false` above) to the values from steps 3-4.
6. Deploy. The persistent disk at `/data` keeps `hq.db` across redeploys.

## Local development

```bash
npm install --prefix server
npm install --prefix client
cp .env.example .env          # fill in APP_PASSWORD_HASH, SESSION_SECRET, ALPHA_VANTAGE_API_KEY
npm run dev:server            # terminal 1
npm run dev:client            # terminal 2, proxies /api to :3000
```
