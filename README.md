# EliteMed

EliteMed is a web-based educational platform for medical students. It gives students a single academic space to access their modules, past exam papers (annales d'épreuves) and validated pedagogical resources.

The project is built with **React + TypeScript + Vite** on the frontend and **Supabase** as the backend (authentication and database).

## Current Features

[![Architecture diagram](https://gitdiagram.com/diagram-badge.svg)](https://gitdiagram.com/bendjemaaiman/elitemed?utm_source=readme&utm_medium=badge)

[![Architecture diagram of bendjemaaiman/elitemed](https://gitdiagram.com/bendjemaaiman/elitemed/diagram.png)](https://gitdiagram.com/bendjemaaiman/elitemed?utm_source=readme&utm_medium=picture)

- Email / password and Google sign-in, signup with email confirmation, password reset, "stay signed in"
- Public catalogue by faculty (Médecine, Pharmacie, Médecine dentaire) and course detail pages
- Orders with manual payment (CCP, BaridiMob, cash) and receipt upload or WhatsApp/Telegram declaration
- Admin studio (TOTP required): payment review, access grants/revocations, catalogue, audit log, sharing signals
- Paid files served through a ticketed Edge Function that re-checks access and watermarks every PDF page
- Concurrent-session limit, opening rate limit and short-lived document links (see `docs/SECURITY-ALTERNATIVES.md`)

## Tech Stack

| Layer          | Technology                       |
| -------------- | -------------------------------- |
| UI             | React 19                         |
| Language       | TypeScript 5.9                   |
| Build tool     | Vite 8                           |
| Routing        | React Router 7 (installed)       |
| Backend / Auth | Supabase (`@supabase/supabase-js`) |
| Linting        | ESLint 10 + typescript-eslint    |

## Prerequisites

- **Node.js 22.12 or newer** (required by Vite 8 and the Supabase client)
- **npm** (comes with Node.js)
- A **Supabase project** for Auth, PostgreSQL, Storage and Edge Functions.

Check your versions:

```bash
node -v
npm -v
```

## Getting Started

### 1. Clone the repository

```bash
git clone <your-repository-url>
cd elitemed
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy `.env.example` to `.env` and fill it in. The Supabase values are in the dashboard under
**Project Settings → API**; the `VITE_PAYMENT_*` values are the payment details shown to students.

> `.env` is ignored by Git. Only `VITE_*` values reach the browser: never put a service_role key or any secret there.

### 4. Configure Supabase Auth

In the Supabase dashboard, go to **Authentication**:

- Enable the Email provider and email confirmation. Set the minimum password length to 8.
- **Providers → Google**: enable it and add your Google OAuth Client ID and Secret.
- Allow `http://localhost:5173/reinitialiser-mot-de-passe` as a redirect URL for password recovery.
- Set up the matching Turnstile secret in Auth attack protection and enable TOTP for administrators.

The signup trigger creates a student profile. Administrators verify their authenticator before opening the studio. Migration, storage, and email setup are documented in [the backend guide](supabase/README.md).

### 5. Run the development server

```bash
npm run dev
```

Then open http://localhost:5173 in your browser.

## Available Scripts

| Command           | Description                                            |
| ----------------- | ------------------------------------------------------ |
| `npm run dev`     | Start the Vite development server with hot reload      |
| `npm run build`   | Type-check with TypeScript and build for production    |
| `npm run typecheck` | Type-check only                                      |
| `npm run check`   | Lint, type-check and build (run before deploying)      |
| `npm run preview` | Preview the production build locally                   |
| `npm run lint`    | Run ESLint on the project                              |

### Build for production

```bash
npm run build
npm run preview
```

The optimized files are generated in the `dist/` folder.

## Deployment

See [docs/HOSTING.md](docs/HOSTING.md) for Supabase setup, environment variables and ready-made
configuration for Vercel (`vercel.json`), Netlify (`netlify.toml`, `public/_redirects`, `public/_headers`)
and Cloudflare Pages. Security choices are explained in [docs/SECURITY-ALTERNATIVES.md](docs/SECURITY-ALTERNATIVES.md).

## Project Structure

```
elitemed/
├── public/                 # Static files, _headers and _redirects for static hosts
├── src/
│   ├── assets/             # Logo and illustrations (SVG)
│   ├── components/         # Layout, auth (admin MFA, Turnstile), admin and catalogue components
│   ├── context/, hooks/    # Auth provider and data hooks
│   ├── data/               # Editorial catalogue data, contact and payment details
│   ├── lib/                # Supabase client, API calls, validation
│   ├── pages/              # One file per route (admin pages are loaded on demand)
│   ├── styles/             # Shared styles and design tokens
│   ├── App.tsx             # Routes
│   └── main.tsx            # Application entry point
├── supabase/
│   ├── migrations/         # Database schema, policies and functions (apply in order)
│   ├── functions/          # Edge Functions: get-asset (file delivery), notify (emails)
│   └── tests/database/     # SQL test suites
├── docs/                   # SRS, design, hosting and security notes
├── archive/                # Earlier device-lock prototype, kept for reference (not built)
├── vercel.json, netlify.toml
└── .env.example
```

## Troubleshooting

- **Blank page or `Configuration manquante` error**: your `.env` file is missing or the variable names are wrong. Variables must start with `VITE_`, and you must restart `npm run dev` after editing the file.
- **Google sign-in redirects to the wrong page**: check the Redirect URLs in Supabase Authentication settings.
- **`npm install` or `npm run dev` fails with an engine error**: upgrade Node.js to version 22.12 or newer.
- **No confirmation email received**: check your spam folder, or review the email settings in Supabase.

## Roadmap

- Protected routes and student dashboard (using React Router)
- Modules and courses pages
- Past exam papers (annales) library
- Validated pedagogical resources
- User profile management

## License

This project is for educational purposes.
