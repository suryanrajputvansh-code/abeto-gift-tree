# Abeto Gift Tree — Vansh Suryan's Tree

A responsive, full-stack Christmas gift-message website inspired by Abeto. Visitors customize a virtual gift box (shape, material, pattern, color, ribbon), write a private note for **Vansh Suryan**, and leave it under the decorated turquoise Christmas tree.

This project gives you a **direct two-link pathway** (no WhatsApp or Discord required, though Discord notifications are also supported):

- **Friend / User Link (`/`)**: Share this public link with friends so they can design a gift box and deliver a message to your tree. Messages remain hidden from other visitors.
- **Host / Receiver Link (`/host?token=YOUR_ADMIN_TOKEN`)**: Your private live receiver inbox where you receive, unwrap, search, and manage every gift and message in real time.

## Features

- Festive Abeto-inspired landing page with falling snow, turquoise layered 3D-style tree, golden star, twinkling fairy lights, hanging ornaments, and interactive gift ring
- Full gift customization wizard:
  - **Shapes**: Cube, Tall, Flat, Hatbox
  - **Materials**: Matte (*velvety*), Glossy (*coated*), Metallic (*mirror*), Holographic (*iridescent*)
  - **Patterns**: Polka dots (*classic*), Stripes (*candy cane*), Tartan (*plaid*), Snowflakes (*wintry*)
  - **15 Colors**: Crimson, Red, Brown, Pink, Gold, Sage green, Teal, Dark green, Light blue, Navy blue, Lavender, Purple, Burgundy, Ivory, Charcoal
  - **7 Ribbons**: Brass, Silver, Ivory, Pink, Red, Green, Black
- Sender name & 400-character message form with live counter and spam protection (rate limiting, honeypot, burst deduplication)
- Real-time updates via Server-Sent Events (SSE) on both the public tree and the Host Receiver Inbox
- Dual storage adapter: local atomic JSON (`data/messages.json`) out of the box, or MongoDB when `MONGODB_URI` is set
- Optional server-side **Discord Webhook** (and optional Discord Bot DM) notifications
- Language toggle (`EN`, `ES`, `FR`) and optional Web Audio festive chimes

## Requirements

- Node.js 18+ (uses built-in `fetch` and `node:test`)
- Optional: MongoDB Atlas URI for cloud persistence
- Optional: Discord server/channel webhook URL

## Local Setup & Development

```bash
npm install
cp .env.example .env
# Edit .env and set a strong random ADMIN_TOKEN
npm start
```

Open:
- **User / Friend Link**: `http://localhost:3000/`
- **Host / Receiver Link**: `http://localhost:3000/host?token=YOUR_ADMIN_TOKEN`

For auto-reload during development:

```bash
npm run dev
```

Run automated tests:

```bash
npm test
```

## Receiving Messages Directly (Host Link vs User Link)

1. Set `ADMIN_TOKEN` in `.env` (or your cloud host's environment variables) to a long random secret, e.g.:
   ```bash
   node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
   ```
2. Send friends your **User Link**: `https://your-app-domain/`
   - Friends only see the tree, total gift count, and wrapped gift boxes. They cannot read anyone else's private note.
3. Open your **Host Link**: `https://your-app-domain/host?token=YOUR_ADMIN_TOKEN`
   - Incoming gifts appear live without refreshing. Click **Unwrap** on any gift to read the full note.

## Optional: Receive Notifications on Discord (`cynicalindian`)

1. In Discord, choose a private channel you control.
2. Go to **Channel Settings -> Integrations -> Webhooks -> New Webhook**.
3. Copy the webhook URL.
4. Set `DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...` in `.env` (or in your hosting dashboard secrets).
5. Restart the server and submit a test gift.

**Security note:** Never expose `DISCORD_WEBHOOK_URL`, `DISCORD_BOT_TOKEN`, or `ADMIN_TOKEN` in frontend JavaScript or commit `.env` to git.

## API Endpoints

- `GET /api/health` — server health and configuration status (no secrets exposed)
- `GET /api/tree` — public tree metadata, gift count, and anonymized box styles (no sender names or messages)
- `GET /api/tree/stream` — SSE stream for real-time public gift count & box updates
- `POST /api/gifts` — submit `{ sender, message, box: { shape, material, pattern, color, ribbon } }`
- `GET /api/inbox` — protected by `x-admin-token` (or Bearer token), returns full submissions newest-first
- `GET /api/inbox/stream` — protected SSE stream for real-time Host Inbox updates
- `DELETE /api/inbox/:id` — protected endpoint to delete a gift

## Deployment (Render / Railway / VPS)

This repository includes a `render.yaml` blueprint for one-click deployment on Render:

1. Push this project to a GitHub repository.
2. In Render (or Railway), create a new Web Service connected to the repo.
3. Set environment secrets:
   - `ADMIN_TOKEN` (long random secret)
   - `MONGODB_URI` (recommended on ephemeral hosts like Render free tier so gifts persist across restarts)
   - `DISCORD_WEBHOOK_URL` (optional)
4. Deploy and open:
   - Friend Link: `https://your-service.onrender.com/`
   - Host Link: `https://your-service.onrender.com/host?token=YOUR_ADMIN_TOKEN`

## Project Structure

```text
abeto-gift-tree/
├── public/
│   ├── index.html          # Friend / User tree page
│   ├── host.html           # Private Host Receiver Inbox
│   ├── styles.css          # Abeto theme, responsive sheet, animations
│   ├── host.css            # Host dashboard styles
│   ├── gift-renderer.js    # 3D-isometric SVG gift box renderer
│   ├── tree-scene.js       # Turquoise sculpted tree + snowfall + gifts
│   ├── app.js              # Gift customizer wizard, i18n, sound, SSE
│   └── host.js             # Host inbox auth, live updates, unwrap modal
├── src/
│   ├── config.js           # Env config & canonical gift design options
│   ├── storage.js          # MongoDB + atomic JSON file storage adapter
│   ├── notifications.js    # Discord Webhook & optional Bot DM sender
│   └── validation.js       # Input validation, spam checks, token auth
├── test/
│   └── api.test.js         # Automated integration tests
├── server.js               # Express server & API routes
├── package.json
├── render.yaml
├── .env.example
├── README.md
└── PROMPT.md
```
