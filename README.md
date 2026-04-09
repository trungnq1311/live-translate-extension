# Iris - Your Personal Translator

Real-time translated subtitles for any video on any website. Powered by AI.

## Features

- **Real-time Translation** - Near-instant subtitles as you watch
- **40+ Languages** - From English to Japanese, Spanish to Arabic
- **Works Everywhere** - YouTube, Netflix, Twitch, and any website with audio
- **Privacy-First** - Audio is processed in real-time, never stored

## Project Structure

```
live-translate-extension/
├── extension/           # Chrome Extension (MV3)
│   ├── manifest.json    # Extension manifest (Iris branding)
│   ├── background.js    # Service worker + external message handler
│   ├── offscreen.html   # Offscreen document container
│   ├── offscreen.js     # Audio capture & WebSocket client
│   ├── audio-processor.js # AudioWorklet for PCM extraction
│   ├── content.js       # Subtitle overlay & video monitoring
│   ├── content.css      # Subtitle styling
│   ├── popup.html       # Extension popup UI
│   ├── popup.js         # Popup logic (dashboard auth flow)
│   ├── popup.css        # Popup styling
│   └── icons/           # Extension icons (16, 32, 48, 128px)
│
├── server/              # Backend (Node.js on Railway)
│   ├── server.js        # Main entry point
│   ├── routes/
│   │   ├── auth.js      # Auth endpoints
│   │   └── stripe.js    # Stripe checkout/portal/webhook
│   ├── services/
│   │   ├── deepgram.js  # Deepgram STT
│   │   ├── translate.js # Google Cloud Translation
│   │   ├── usage.js     # Usage tracking
│   │   └── stripe.js    # Stripe service
│   ├── middleware/
│   │   └── auth.js      # Auth0 + legacy JWT validation
│   ├── config/
│   │   └── tiers.js     # Subscription tier config
│   ├── db/
│   │   ├── schema.sql   # Database schema
│   │   ├── migrations/  # Database migrations
│   │   └── pool.js      # PostgreSQL connection
│   └── ws/handler.js    # WebSocket session handler
│
└── web/                 # Dashboard (Next.js on Vercel)
    ├── src/app/
    │   ├── page.tsx           # Landing page
    │   ├── dashboard/         # Usage stats & controls
    │   ├── pricing/           # Stripe checkout
    │   ├── settings/          # Preferences & extension sync
    │   └── api/               # API routes
    │       ├── auth/[auth0]/  # Auth0 handlers
    │       ├── stripe/        # Stripe checkout/portal
    │       ├── usage/         # Usage proxy
    │       └── user/          # User settings
    └── env.example            # Environment variables
```

## Pricing Tiers

| Tier         | Limit          | Price       |
| ------------ | -------------- | ----------- |
| Free         | 3 hours/month  | $0          |
| Pro          | 12 hours/month | $4.99/month |
| Professional | 60 hours/month | $9.99/month |

## Quick Start (Development)

### 1. Backend Server

```bash
cd server
cp .env.example .env
# Edit .env with your API keys

npm install
npm run dev
```

### 2. Dashboard

```bash
cd web
cp env.example .env.local
# Edit .env.local with your Auth0/Stripe keys

npm install
npm run dev
```

### 3. Chrome Extension

1. Open Chrome and go to `chrome://extensions`
2. Enable "Developer mode"
3. Click "Load unpacked" and select the `extension/` folder
4. Click the extension icon to open popup

## Configuration

### Server Environment Variables

| Variable                       | Description                           |
| ------------------------------ | ------------------------------------- |
| `DATABASE_URL`                 | Railway PostgreSQL connection string  |
| `AUTH0_DOMAIN`                 | Auth0 tenant domain                   |
| `AUTH0_AUDIENCE`               | Auth0 API identifier                  |
| `DEEPGRAM_API_KEY`             | Deepgram API key (STT)                |
| `DEEPL_API_KEY`                | DeepL API key (primary translation)   |
| `GOOGLE_PROJECT_ID`            | GCP project ID (translation fallback) |
| `STRIPE_SECRET_KEY`            | Stripe secret key                     |
| `STRIPE_WEBHOOK_SECRET`        | Stripe webhook secret                 |
| `STRIPE_PRO_PRICE_ID`          | Stripe price ID for Pro tier          |
| `STRIPE_PROFESSIONAL_PRICE_ID` | Stripe price ID for Professional tier |
| `DASHBOARD_URL`                | Dashboard URL for CORS/redirects      |

### Dashboard Environment Variables

| Variable                   | Description                 |
| -------------------------- | --------------------------- |
| `AUTH0_SECRET`             | Random 32+ character string |
| `AUTH0_BASE_URL`           | Dashboard URL               |
| `AUTH0_ISSUER_BASE_URL`    | Auth0 tenant URL            |
| `AUTH0_CLIENT_ID`          | Auth0 application client ID |
| `AUTH0_CLIENT_SECRET`      | Auth0 application secret    |
| `NEXT_PUBLIC_API_URL`      | Backend API URL             |
| `STRIPE_SECRET_KEY`        | Stripe secret key           |
| `NEXT_PUBLIC_EXTENSION_ID` | Chrome extension ID         |

## Tech Stack

- **Extension**: Chrome MV3, Offscreen Document API, AudioWorklet
- **Backend**: Node.js, Express, WebSocket (ws)
- **STT**: Deepgram Nova-3 (streaming)
- **Translation**: DeepL API (primary), Google Cloud NMT (fallback)
- **Database**: PostgreSQL (Railway)
- **Auth**: Auth0 (social login)
- **Payments**: Stripe (subscriptions)
- **Dashboard**: Next.js 14, Tailwind CSS
- **Hosting**: Railway (backend), Vercel (dashboard)

## Chrome Web Store

After deployment:

1. Create developer account ($5 one-time)
2. Create store listing with screenshots
3. Package extension: `cd extension && zip -r ../iris-extension.zip .`
4. Submit for review (1-3 business days)

## License

MIT
