import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { apiFailure, readAllRows, requireAdmin, serverDatabase } from "@/lib/serverDatabase";

export const maxDuration = 60; // 60 seconds max duration

export async function POST(req: Request) {
  try {
    const supabase = serverDatabase();
    await requireAdmin(req, supabase);

    // 1. Fetch all tables directly from Supabase concurrently (with pagination via readAllRows)
    const [parties, guests, groups, guestGroups, events, guestEvents, allSiteConfigs] = await Promise.all([
      readAllRows(supabase, "parties"),
      readAllRows(supabase, "guests"),
      readAllRows(supabase, "groups"),
      readAllRows(supabase, "guest_groups"),
      readAllRows(supabase, "events"),
      readAllRows(supabase, "guest_events"),
      readAllRows(supabase, "site_configs"),
    ]);

    const siteConfigs = allSiteConfigs.filter(
      (row: any) => typeof row.key === "string" && !row.key.startsWith("backup_")
    );

    // 2. Raw database dump (live Supabase remains the sole source of truth for guest/event/RSVP tables)
    const rawBackup = {
      parties,
      guests,
      groups,
      guest_groups: guestGroups,
      events,
      guest_events: guestEvents,
      site_configs: siteConfigs,
    };

    // Determine if we are running in localhost or Cloud Run
    const isCloudRun = !!process.env.K_SERVICE;
    let localPaths: string[] = [];

    // Write UI configs and raw backup to the local filesystem (never write config/db/* guest seed files)
    try {
      const configUiDir = path.join(process.cwd(), "config", "ui");
      const backupDir = path.join(process.cwd(), "database_backups");

      if (!fs.existsSync(configUiDir)) fs.mkdirSync(configUiDir, { recursive: true });
      if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

      const backupPath = path.join(backupDir, "supabase_backup.json");
      fs.writeFileSync(backupPath, JSON.stringify(rawBackup, null, 2));
      localPaths = [backupPath];

      const uiKeys = ["admin", "dj_lineup", "faq", "general", "map", "registry", "story", "travel", "weekend", "images", "meals", "gallery"];
      for (const k of uiKeys) {
        const found = siteConfigs.find((item: any) => item.key === k);
        if (found && found.value) {
          const filePath = path.join(configUiDir, `${k}.json`);
          fs.writeFileSync(filePath, JSON.stringify(found.value, null, 2));
          localPaths.push(filePath);
        }
      }
    } catch (fsError: any) {
      console.error("Failed to write to filesystem:", fsError);
    }

    if (isCloudRun) {
      return NextResponse.json({
        success: true,
        environment: "production",
        message:
          "Successfully fetched Supabase data. Note: Since the app is running in production Cloud Run, local files in Git were not changed permanently. Use the 'Download Backup File' button to download a copy to your computer.",
        data: rawBackup,
      });
    }

    return NextResponse.json({
      success: true,
      environment: "local",
      message: `Successfully synchronized UI configs and full database backup to local files!`,
      files: localPaths.map((p) => path.basename(p)),
    });
  } catch (error: any) {
    console.error("SYNC_TO_LOCAL_ERROR:", error);
    return apiFailure(error);
  }
}
