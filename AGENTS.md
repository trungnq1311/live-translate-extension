# AGENTS.md

## Project Overview

Three-component repo: Chrome Extension (`extension/`), Node.js backend (`server/`), Next.js dashboard (`web/`). No monorepo tooling—each has独立 `package.json`.

## Running the Project

```bash
# Backend (Express + WebSocket)
cd server && npm run dev

# Dashboard (Next.js 16)
cd web && npm run dev

# Extension - load unpacked at chrome://extensions
```

## Key Commands

- **Server**: `npm run dev` (uses `--watch` flag for hot reload)
- **Web**: `npm run dev` | `npm run build` | `npm run lint`
- **Test**: Server has `npm run test` (Node native test runner)

## Architecture

- **Extension**: MV3 Chrome extension using Offscreen Document API + AudioWorklet for audio capture
- **Server**: Express + WebSocket (ws), ES modules (`"type": "module"`), Node 20+
- **Web**: Next.js 16 (App Router), Auth0, Stripe, Tailwind CSS v4

## Environment Setup

- `server/`: copy `.env.example` → `.env`
- `web/`: copy `env.example` → `.env.local`
- Both require Auth0, Stripe, Deepgram/DeepL/Google Cloud keys

## Important Constraints

- Extension's `externally_connectable` matches `https://iris-app-translate.vercel.app/*` and `http://localhost:3000/*`
- Server connects to PostgreSQL on Railway
- Dashboard hosted on Vercel, backend on Railway