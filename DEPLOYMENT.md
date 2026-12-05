# 🚀 Deployment & Administration Workflows

This guide covers deployment pipelines, environment configuration, database backup syncs, and administrative site management.

---

## 🔑 Environment Configuration

To run the application, copy the template `.env.example` to `.env.local` and configure your API credentials.

| Key | Description | Scope |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase endpoint URL | Client & Server |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public client API key (respects RLS) | Client & Server |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret admin database key (bypasses RLS) | Server-only (Admin endpoints & scripts) |
| `NEXT_PUBLIC_MAPBOX_TOKEN` | Public token for loading map interfaces | Client |
| `GEMINI_API_KEY` | API key for Gemini chat models | Server-only (AI routes) |

---

## ☁️ Google Cloud Run Deployment

The production site is containerized using a multi-stage Docker build and deployed to Google Cloud Run.

### Guest-list connection failures

If invitations cannot load, inspect the **Wedding** project in the Supabase dashboard first. A paused project can cause its API hostname to stop resolving. Resume the existing project; do not create a replacement database to address an outage. Wait for the project and its Data API to finish starting before retrying sign-in. During startup, gateway errors or a temporary schema-cache error can occur even while tables appear in the dashboard.

The public URL and anonymous key must belong to the same project. The service-role/secret key is server-only. Next.js embeds public variables in browser builds, so changed credentials require restarting local development and an approved rebuild/deployment for production.

Supabase's dashboard offers upgrading the free project to prevent future pauses. Plan or billing changes require the owner's approval. The application retries transient reads once; it does not automatically repeat database writes.

### Scheduled database activity

Google Cloud Scheduler job `wedding-database-activity` in project `wedding-497923`, region `us-central1`, reads `/api/get-site-config?key=general` from the production Cloud Run service at 00:13, 06:13, 12:13, and 18:13 in `America/Los_Angeles`. The endpoint performs an uncached Supabase settings read. The job contains no credentials and changes no guest or RSVP data. It runs independently of a local computer or Codex subscription, with up to three retries after failures.

Regular activity can reduce free-project pausing, but Supabase only guarantees no inactivity pauses on a paid plan. This job does not automatically resume a project that has already paused. Cloud Scheduler includes three free jobs per billing account; additional jobs are billed at the provider's current rate.

View execution history in the [Cloud Scheduler console](https://console.cloud.google.com/cloudscheduler?project=wedding-497923). To stop the activity:

```powershell
gcloud scheduler jobs pause wedding-database-activity --project wedding-497923 --location us-central1
```

To restart it, replace `pause` with `resume`. The job is managed separately from website deployment, so normal releases do not recreate or disable it.

### The Deployment Scripts (`scripts/deploy.ps1` / `scripts/deploy.sh`)
Running the script executes the complete build sequence:
```powershell
.\scripts\deploy.ps1
```
Or on macOS/Linux:
```bash
./scripts/deploy.sh
```
1. **Configures Active Project**: Sets the active target to Google Cloud Project `wedding-497923`.
2. **Enables Cloud APIs**: Ensures Google Cloud Build, Artifact Registry, Resource Manager, and Cloud Run APIs are active.
3. **Injects Variables Dynamically**: Reads the local `.env.local` variables and injects them securely into the build environment and container environment using `gcloud run deploy --set-build-env-vars` and `--set-env-vars`, preventing hardcoded secret key leaks in source control.

---

## 🔄 Local-Cloud Synchronization Workflows

Because the administrator can edit UI configurations directly in the live Admin portal, a mismatch can occur if you run a deployment that overwrites changes with stale local UI files. Use the sync scripts inside `scratch/` to manage UI configurations and local database backups.

```mermaid
graph LR
    LocalConfigs[Local /config/ui Files] -- 1. sync_ui_to_supabase.js --> SupabaseDB[(Supabase Database)]
    SupabaseDB -- 2. download_data.js --> LocalConfigs
```

### 1. Downloading Cloud Changes & Full Backup Locally
To download the latest UI configs (`config/ui/`) and write a full raw JSON backup of all Supabase tables (`parties`, `guests`, `groups`, `guest_groups`, `events`, `guest_events`, `site_configs`) to `database_backups/supabase_backup.json`:
```bash
node scratch/download_data.js
```

### 2. Uploading Local UI Configs to Cloud
To override cloud `site_configs` UI entries with local `/config/ui/` modifications:
```bash
node scratch/sync_ui_to_supabase.js
```
This updates the UI configs inside Supabase's `site_configs` table (it never touches guest, party, event, or RSVP tables).

---

## 👥 Fresh Database Initializations & Disaster Recovery

If you are setting up a fresh Supabase database instance or recovering from an outage:
1. Copy the tables and schema from `schema.sql` into the Supabase SQL editor.
2. Enable Row-Level Security policies by executing the queries inside `supabase_rls_policies.sql`.
3. Log into your wedding website `/admin` dashboard and use the **Backups** tab (**Cloud Restore Points** or **Restore From File** with a JSON backup from `database_backups/`). Guest, party, group, and event data lives exclusively in Supabase (no local guest seed files exist).
