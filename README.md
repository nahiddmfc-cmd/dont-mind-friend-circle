# Don't Mind Friend Circle (Est. 26 Feb 2005)

Official portal: static front-end (`index.html`) + Vercel serverless API (`/api`) + Supabase (database & photo storage).

## One-time setup

1. **Supabase** → create a free project.
2. Supabase → **SQL Editor** → paste and run `supabase/schema.sql` (creates the tables and a public `photos` bucket).
3. Supabase → **Project Settings → API**: copy the *Project URL* and the **service_role** key.
4. **Vercel** → your project → **Settings → Environment Variables**, add:

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | Project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key (secret) |
   | `ADMIN_USERNAME` | e.g. `admin` |
   | `ADMIN_PASSWORD` | a strong password (this replaces the old hard-coded `1234`) |
   | `SESSION_SECRET` | any long random string |

5. **Redeploy** (Deployments → ⋯ → Redeploy). The first time you log in as admin, the demo content (events, notices, funds, gallery, sample members) is saved to the database. After that, everything you add is shared by all visitors.

## How it works

- Public visitors see approved members, gallery, events, notices, funds.
- **Member self-registration**: "Register as Member" → username + password. The request is `pending` and is **not** shown publicly until an admin approves it (Admin Panel → Members → *Pending Approval*). Members can log in to see their status/profile; once approved they get a Member ID and can view their ID card.
- Admin login is verified on the server against `ADMIN_USERNAME` / `ADMIN_PASSWORD`. To change the password, change the env var and redeploy.
- Photos are compressed in the browser, uploaded through `/api/admin` to the Supabase `photos` bucket, and stored as normal URLs.

## Local development

`npm i -g vercel`, then `vercel dev` (needs the same env vars, e.g. `vercel env pull`). Plain `serve` only shows demo data because there is no `/api`.

## Files

- `api/` — serverless functions (`state`, `login`, `me`, `register`, `contact`, `admin`; `_lib.js` is shared code)
- `supabase/schema.sql` — database schema
- `index.html` — the whole front-end
