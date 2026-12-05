# AWANI server

A small Node server that will run on Render as `awani-server`. Today it
handles the contact form. Phase 3 adds Stripe checkout.

## Run it locally

```bash
cd server
npm install
cp .env.example .env   # print-only email, no passwords needed
npm run dev            # http://localhost:8790/health
```

Then run the site with `VITE_API_URL=http://localhost:8790 npm run dev` from
the repo root (the site dev server runs on port 3000 or 5173; both are in
`ALLOWED_ORIGINS` in `.env.example`).

With `MAIL_MODE=console`, emails are printed in the terminal instead of sent.

## Tests

```bash
npm test
```

## Settings

All settings come from environment variables; see `.env.example`. The server
refuses to start, and lists every problem, if a setting is missing or wrong.
In production it also refuses print-only email and non-https sites.

## Endpoints

| Method | Path       | What it does                                                 |
| ------ | ---------- | ------------------------------------------------------------ |
| GET    | `/health`  | Render's health check. Returns `{"ok":true}`.                |
| POST   | `/contact` | Contact form. JSON `{name, email, message}`. 5 per 15 min per visitor. |

## Safety

- Only the sites in `ALLOWED_ORIGINS` can call it from a browser.
- Requests over 16 KB are refused. Security headers on every response.
- Everything a visitor types is escaped before it goes into an email.
- A hidden `website` field catches spam bots; their messages are dropped.
- SMTP must use an encrypted port (465 or 587) with the certificate checked.
- Logs never include a visitor's message or address.
