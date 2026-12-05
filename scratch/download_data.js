const { createClient } = require("@supabase/supabase-js");
const dotenv = require("dotenv");
const fs = require("fs");
const path = require("path");

dotenv.config({ path: path.join(__dirname, "../.env.local") });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Supabase credentials missing from environment.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function readAllRows(table, orderColumns) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    let query = supabase.from(table).select("*");
    for (const col of orderColumns) query = query.order(col);
    const { data, error } = await query.range(offset, offset + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

async function sync() {
  try {
    console.log("Fetching data from Supabase...");

    const [parties, guests, groups, guestGroups, events, guestEvents, allSiteConfigs] = await Promise.all([
      readAllRows("parties", ["name", "id"]),
      readAllRows("guests", ["last_name", "first_name", "id"]),
      readAllRows("groups", ["name", "id"]),
      readAllRows("guest_groups", ["guest_id", "group_id"]),
      readAllRows("events", ["date", "start_time", "id"]),
      readAllRows("guest_events", ["guest_id", "event_id"]),
      readAllRows("site_configs", ["key"]),
    ]);

    const siteConfigs = allSiteConfigs.filter(
      (row) => typeof row.key === "string" && !row.key.startsWith("backup_")
    );

    console.log(
      `Fetched ${parties.length} parties, ${guests.length} guests, ${groups.length} groups, ${events.length} events, ${guestEvents.length} guest_events, ${siteConfigs.length} site configs.`
    );

    // Raw database dump (live Supabase remains the sole source of truth for guest/event/RSVP tables)
    const rawBackup = {
      parties,
      guests,
      groups,
      guest_groups: guestGroups,
      events,
      guest_events: guestEvents,
      site_configs: siteConfigs,
    };

    const configUiDir = path.join(__dirname, "../config/ui");
    const backupDir = path.join(__dirname, "../database_backups");

    if (!fs.existsSync(configUiDir)) fs.mkdirSync(configUiDir, { recursive: true });
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

    const backupPath = path.join(backupDir, "supabase_backup.json");
    fs.writeFileSync(backupPath, JSON.stringify(rawBackup, null, 2));
    console.log(`Saved full Supabase backup: ${backupPath}`);

    // Overwrite local config/ui files from siteConfigs
    const uiKeys = ["admin", "dj_lineup", "faq", "general", "map", "registry", "story", "travel", "weekend", "images", "meals", "gallery"];
    for (const k of uiKeys) {
      const found = siteConfigs.find((item) => item.key === k);
      if (found && found.value) {
        const filePath = path.join(configUiDir, `${k}.json`);
        fs.writeFileSync(filePath, JSON.stringify(found.value, null, 2));
        console.log(`- Synced UI Config: ${filePath}`);
      }
    }

    console.log("Synchronization complete!");
  } catch (error) {
    console.error("Synchronization failed:", error);
    process.exit(1);
  }
}

sync();
