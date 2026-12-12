# Locked CSV Archive Index

> [!CAUTION]
> **DO NOT READ, IMPORT, PARSE, OR MODIFY ANY CSV FILE IN THIS FOLDER WITHOUT EXPLICIT PERMISSION FROM THE USER.**
>
> **Primary Source of Truth:** Live **Supabase Cloud Database** (`https://ifurnbsejdwrrfwtvivg.supabase.co`).
>
> Files in `archive/csv/` are **offline backup / disaster-recovery snapshots only**. AI agents and build scripts must NEVER pull data from `archive/csv/` unless the user explicitly asks to inspect or restore from a specific CSV file.

## Stored CSV Backups

| File Name | Area / Scope | Records | Date | Notes |
|---|---|---|---|---|
| *(Ready for exports)* | Full Cloud Backup (`restaurants` + `menu_items`) | — | — | Export anytime from **Admin Panel -> Export Full Cloud Backup (CSV)** |

## Usage Rules
1. Never auto-import or auto-read files in `archive/csv/` during builds, seeds, or bug fixes.
2. Only read or restore a file here when the user explicitly names it or gives permission.
3. All live edits to restaurants, phone numbers, WhatsApp numbers, menus, and map profiles belong directly in **Supabase**.
