---
description: Protect locked CSV archive backups from unauthorized agent access
---

# CSV Vault Protection Rule

- **Primary Database:** Supabase (`https://ifurnbsejdwrrfwtvivg.supabase.co`) is the **sole live source of truth** for all restaurant, menu, and directory data.
- **Locked CSV Archive (`archive/csv/`):** All `.csv` backup/import files belong in `archive/csv/` and are cataloged in `archive/csv/INDEX.md`.
- **Permission Required:** NEVER read, parse, import, overwrite, or reference any `.csv` file in `archive/csv/` without **explicit permission from the user**.
