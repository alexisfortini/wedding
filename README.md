# 💍 Customizable Wedding Invitation & Concierge Website Template

Welcome to a premium, elegant, and highly customizable Next.js wedding invitation website template. This project is built for modern couples who want a stunning, responsive invitation portal complete with interactive guest management, personalized itineraries, map guides, and a built-in AI concierge assistant. 

---

## ✨ Features & Highlights

* **🎨 Liquid Glass Design System**: Frosted glassmorphism overlays (`backdrop-blur-lg`), smooth transitions, and GPU-accelerated background parallax layouts optimized for mobile and desktop screens.
* **🤖 AI Wedding Concierge**: Integrated Gemini-powered chat assistant that serves as a custom concierge, answering guest questions about accommodations, dress codes, schedules, weather, and venue details.
* **🗺️ Interactive Mapbox Guides**: Fully integrated Mapbox maps showcasing wedding venues, hotels, local dining favorites, and activities with custom markers, colors, and travel recommendations.
* **🔒 Secure Admin Portal**: A passcode-protected `/admin` panel enabling couples to:
  * Add, edit, or delete guests and group households.
  * Define access groups (e.g., `Bridal Party`, `Rehearsal Dinner`) to restrict schedule visibility.
  * Schedule events with public or private visibility tag gates.
  * Instantly export guest list spreadsheets formatted for direct upload into **Aisle Planner**.
  * Back up, restore, or reset database states locally or from JSON backups.
* **📷 Sequential Gallery Grid**: A performant engagement gallery featuring sequential cascade loading animations, auto-generated WebP thumbnails for speed, and a high-resolution interactive fullscreen lightbox viewer.
* **Live database records**: Guest invitations, households, schedules, and RSVPs come from Supabase. Database outages show retryable errors; browser storage only remembers the invitation identifier and never substitutes guest records.

---

## 📂 Project Structure & Configurations

UI layout/copy fallback settings are kept in `/config/ui/`. If a fresh clone is built, template UI files are automatically copied from `/config.default/ui/` to `/config/ui/` so the site compiles out-of-the-box. Guest, party, group, event, and RSVP data lives exclusively in **live Supabase** (no local guest seed JSON files are used).

### 1. Website UI Fallback Settings (`/config/ui/`)
* **`general.json`** 📝: Partner names, wedding date, location string, RSVP open dates, and deadline notifications.
* **`admin.json`** 🔐: List of authorized administrators and the passcode used to log into the admin dashboard (defaults to `indio2027`).
* **`faq.json`** ❓: Styled Q&A lists including dress codes, plus-one policies, parking exceptions, and shoes suitable for grass lawns.
* **`weekend.json`** 🗓️: Main titles and descriptions for the weekend schedule.
* **`dj_lineup.json`** 🎵: Schedule times, names, and tracks for performing artists.
* **`story.json`** 💕: Text slides and subtitles detailing the couple's relationship timeline.
* **`travel.json`** ✈️: Airports, travel tips, hotel room blocks, and recommended dining/activity lists.
* **`registry.json`** 🎁: Registry cash funds, target descriptions, and dynamic button actions.
* **`map.json`** 📍: Coordinates, marker details (hotels, airports, venue), custom colors, and zoom levels.

---

## 🚀 Getting Started

### 1. Setup Environment Keys
Create a local environment file by copying the template:
```bash
cp .env.example .env.local
```
Open `.env.local` and add your project-specific credentials for:
* **Supabase** (Database connection & RLS configuration)
* **Mapbox** (Public map rendering token)
* **Google Gemini** (API key for the AI concierge chat)

### 2. Start the Development Server
Install dependencies and run the hot-reloading development server:
```bash
npm install
npm run dev
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser to view the website.

### 3. Sync UI Configs & Backups
To download a full database backup (`database_backups/supabase_backup.json`) and latest UI configs (`config/ui/`) locally, or push local UI config modifications back to Supabase:
* **Pull cloud UI configs & full database backup locally**:
  ```bash
  node scratch/download_data.js
  ```
* **Push local UI configs to cloud**:
  ```bash
  node scratch/sync_ui_to_supabase.js
  ```

### 4. Build for Production
To compile TypeScript, optimize image loaders, and generate static pages:
```bash
npm run build
```

---

## 📦 Container Deployment

The project is fully Dockerized and optimized for hosting on **Google Cloud Run**.

To build the container and deploy the service to your active Google Cloud project:
```powershell
.\scripts\deploy.ps1
```
(Or `./scripts/deploy.sh` on macOS/Linux.)

---

## 🛡️ License

This project is open-source and customizable. Built with ❤️ for Alexis & Kelsey.
