# Jack Teletherapy — Online Therapy Infrastructure Platform

## Overview

Jack Teletherapy is a full-stack telehealth marketplace connecting patients with culturally-competent therapists. It handles the full lifecycle from provider discovery and booking through live video sessions, billing, and clinical documentation.

## Architecture

```
┌──────────────────────────────────────────────┐
│             Client (Browser / PWA)           │
└─────────────────────┬────────────────────────┘
                      │
                      ▼
┌──────────────────────────────────────────────┐
│          Firebase App Hosting                │
│  ┌────────────────────────────────────────┐  │
│  │  Next.js Application                  │  │
│  │  - Pages & Components (React/Tailwind) │  │
│  │  - API Routes  (app/api/*)             │  │
│  │  - Auth Middleware                     │  │
│  └───────────────┬────────────────────────┘  │
└──────────────────┼───────────────────────────┘
                   │
         ┌─────────┴──────────────┐
         │                        │
         ▼                        ▼
┌─────────────────┐     ┌──────────────────────┐
│    Firebase     │     │   Cloud SQL          │
│                 │     │   (PostgreSQL)        │
│  Auth           │     │                      │
│  (Identity)     │     │  Users, Providers    │
│                 │     │  Appointments        │
│  Firestore      │     │  Clinical Notes      │
│  (Presence &    │     │  Payments, Ledger    │
│   Messaging)    │     │                      │
│                 │     └──────────────────────┘
│  Storage        │
│  (Recordings,   │
│   Avatars)      │
└─────────────────┘
```

## Stack

| Layer                 | Technology                                                          |
| --------------------- | ------------------------------------------------------------------- |
| Frontend              | Next.js (App Router), React 19, TypeScript, Tailwind CSS, Shadcn/ui |
| Backend               | Next.js Route Handlers (`app/api/*`), Firebase Admin SDK            |
| Database              | Cloud SQL (PostgreSQL) via `pg` library                             |
| Real-time / Messaging | Firebase Firestore (presence + in-session chat)                     |
| Auth                  | Firebase Authentication                                             |
| Video / Voice         | LiveKit Cloud (WebRTC)                                              |
| Scheduling            | Cal.com Platform API                                                |
| Payments              | Stripe Connect (Sandbox → Production)                               |
| File Storage          | Firebase Storage                                                    |
| Deployment            | Firebase App Hosting (`apphosting.yaml`)                            |

## Key API Routes

| Route                                | Purpose                                  |
| ------------------------------------ | ---------------------------------------- |
| `app/api/nppes/lookup`               | NPI verification for provider onboarding |
| `app/api/provider/configure-cal-com` | Cal.com scheduling sync                  |
| `app/api/stripe/connect/onboard`     | Stripe Connect payout onboarding         |
| `app/api/livekit/token`              | LiveKit JWT generation for care rooms    |
| `app/api/appointments/*`             | Appointment lifecycle management         |

## Local Development

```bash
# Install dependencies
npm install

# Start dev server
npm run dev

# Type check
npm run type-check

# Lint
npm run lint

# Run tests
npm test
```

## Environment Variables

See `.env.local.example` for required variables. Key groups:

- `NEXT_PUBLIC_FIREBASE_*` — Firebase client config
- `FIREBASE_ADMIN_*` — Firebase Admin SDK (server-side)
- `DATABASE_URL` — Cloud SQL connection string
- `LIVEKIT_*` — LiveKit API credentials
- `STRIPE_*` — Stripe Connect keys
- `CALCOM_*` — Cal.com OAuth credentials
