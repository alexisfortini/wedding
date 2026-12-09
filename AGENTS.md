<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Wedding Website AI Agent Guidelines

Welcome, Agent. This document outlines the architecture, database constraints, deployment rules, and configuration patterns of this project. Read this before making changes to prevent data loss or layout errors.

---

## 🚨 Critical Rules & Constraints

1. **NO AUTOMATIC DEPLOYMENTS**:
   * Do **NOT** run `./scripts/deploy.ps1` or `./scripts/deploy.sh` automatically when configuration or code changes.
   * **Always ask** the user for explicit approval before initiating a cloud deployment.
2. **Supabase is the ONLY Source of Truth (NO Local Guest/DB Seed Files)**:
   * All `guests`, `parties`, `groups`, `guest_groups`, `events`, `guest_events`, and `fund_contributions` records live **exclusively in live Supabase**.
   * **There is NO `/config/db/`, `guests.json`, `events.json`, `groups.json`, or `resetToSeeds` endpoint.** Agents must **NEVER** create, restore, or edit local guest/event/group JSON seed files, and must never fall back to local JSON or `localStorage` for guest/party/RSVP data.
   * All guest, party, group, event, and RSVP reads and edits MUST go directly to **live Supabase** (either via the `/admin` portal or a script using `SUPABASE_SERVICE_ROLE_KEY` from `.env.local`).
   * Before running any bulk mutation script against Supabase, always save a timestamped full-table backup JSON into `database_backups/`.
   * **If Supabase is unreachable or paused, STOP and report the error** — never add silent local JSON fallbacks or fabricate local guest/backup files.
3. **Deploy Config Upload (`.gcloudignore`)**:
   * The `/config/ui/` folder contains essential UI fallback files like `general.json` (Alexis & Kelsey's names and date).
   * We use a customized `.gcloudignore` to **override** `.gitignore` and upload `/config/` to Google Cloud Build.
   * Do **NOT** add `/config/` to `.gcloudignore` or modify `.gcloudignore` without explicit instructions, otherwise the website will build with default placeholders.
4. **Deploy and Git Push Together**:
   * Whenever a deployment is approved by the user, always commit and push the source code changes to the git repository alongside running `./scripts/deploy.ps1` (Windows) or `./scripts/deploy.sh` (macOS/Linux) to ensure git history and the live build remain synchronized.
5. **Multi-Machine Sync Before Editing or Deploying**:
   * Always run `git pull --rebase origin main` and `node scratch/download_data.js` before making edits or deploying, so code stays in sync across machines and gitignored `/config/ui/` is never uploaded stale to Google Cloud Build.

---

## 🛠️ Project Architecture

### 1. Configurations (`/config/ui/`)
* **UI Layout & Static Fallback Data**: `general.json`, `story.json`, `faq.json`, `registry.json`, `travel.json`, `map.json`, `admin.json`, `images.json`, `meals.json`, `dj_lineup.json`, `weekend.json` (templated from `/config.default/ui/`).
  * These files provide build-time fallback defaults while live edits are stored in Supabase `site_configs`.
  * Modifying `/config/ui/` or `/config.default/ui/` updates local UI fallbacks, and requires a user-approved deployment to update the live bundle.
* **Database Disaster Recovery**:
  * Use the **Backups** tab in `/admin` (Cloud Restore Points, **Download Backup File**, or **Sync UI Configs & Backup to Local** -> `database_backups/supabase_backup.json` + `/config/ui/`), or run `node scratch/download_data.js`.

### 2. Database Structure (Supabase)
* **Tables**:
  * `guests`: RSVP statuses, notes, dietary requirements, and mailing addresses.
  * `parties`: Guest household groupings (linked to guests via `party_id`).
  * `groups`: Restricted-access segment lists (e.g. "Estate", "Bachelor Party", "Bridal Party").
  * `guest_groups`: Junction table linking guests to visibility groups.
  * `events`: Event dates, locations, and descriptions (linked to RLS groups via `group_id`).
  * `guest_events`: Junction table tracking RSVPs for specific events.
  * `site_configs`: Live UI settings and cloud restore points (`backup_*`).
  * `fund_contributions`: Honeymoon fund contributions.
* **Security & Keys**:
  * Public client: uses `NEXT_PUBLIC_SUPABASE_ANON_KEY` (RLS blocks unauthorized inserts/deletes).
  * Server-side/Admin scripts: use `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` to bypass RLS.

### 3. Key Components
* **[GuestGate.tsx](src/components/GuestGate.tsx)**: Main login landing page. Validates guest names case-insensitively against the Supabase database.
* **[TheWeekend.tsx](src/components/TheWeekend.tsx)**: Displays the timeline events. Includes a click-to-toggle popover tooltip for dress code details (checks if the dress code string contains a `:` to parse details).
* **[admin/page.tsx](src/app/admin/page.tsx)**: Secure admin portal. Admin credentials list is configured in `config/ui/admin.json` (and `site_configs` key `"admin"`).
* **[aislePlannerExporter.ts](src/lib/aislePlannerExporter.ts)**: Serializes guest and party lists into clean CSV files formatted for direct upload into **Aisle Planner**.
