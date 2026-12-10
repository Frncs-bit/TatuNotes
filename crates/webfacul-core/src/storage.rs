use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::catalog::{
    build_knowledge_graph, catalog_entry_terms, contains_normalized_phrase, custom_catalog_path,
    load_active_catalog, match_existing_subjects_to_catalog_family, merge_terms_dedup,
    normalize_lookup_key, rank_catalog_candidates, score_title_familiarity, validate_catalog_json,
    CatalogSubject, SubjectCatalog, CATALOG_SCHEMA_VERSION,
};
use crate::models::{
    AdoptFolderReport, BatchScanResult, BatchUndoReport, BatchUndoRequest, CatalogSubjectPatch,
    CatalogSummary, CoreError, CoreResult, DuplicateInfo, FolderScanListing, Item, ItemKind,
    KnowledgeGraphData, ParseSuggestion, Semester, Subject, SyncReport, UntrackedFolder,
};
use crate::parser::{
    classify, extract_pdf_text, extract_pdf_text_limited, first_non_empty_lines, merge_terms,
    tokenize, SubjectProfile,
};

const RECENT_MAX: usize = 7;

pub struct Library {
    root: PathBuf,
    conn: Connection,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn sanitize_name(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            c if c.is_control() => ' ',
            c => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_end_matches('.');
    if trimmed.is_empty() {
        "sem-nome".to_string()
    } else {
        trimmed.to_string()
    }
}

pub fn unique_folder_name(parent: &Path, desired: &str, ignore_current: Option<&str>) -> String {
    let base = sanitize_name(desired);
    if ignore_current == Some(base.as_str()) || !parent.join(&base).exists() {
        return base;
    }
    for i in 2..10_000 {
        let candidate = format!("{base} ({i})");
        if ignore_current == Some(candidate.as_str()) || !parent.join(&candidate).exists() {
            return candidate;
        }
    }
    format!("{base}-{}", &Uuid::new_v4().to_string()[..8])
}

pub fn unique_file_name(dir: &Path, stem: &str, ext: &str) -> String {
    let base = sanitize_name(stem);
    let make = |s: &str| {
        if ext.is_empty() {
            s.to_string()
        } else {
            format!("{s}.{ext}")
        }
    };
    let first = make(&base);
    if !dir.join(&first).exists() {
        return first;
    }
    for i in 2..10_000 {
        let candidate = make(&format!("{base} ({i})"));
        if !dir.join(&candidate).exists() {
            return candidate;
        }
    }
    make(&format!("{base}-{}", &Uuid::new_v4().to_string()[..8]))
}

pub fn sha256_file(path: &Path) -> CoreResult<String> {
    let mut f = fs::File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

pub fn sha256_bytes(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    format!("{:x}", hasher.finalize())
}

/// Move arquivo com segurança mesmo entre discos/partições diferentes (copy -> SHA-256 -> remove).
pub fn safe_move(from: &Path, to: &Path) -> CoreResult<String> {
    let expected_hash = sha256_file(from)?;
    if fs::rename(from, to).is_ok() {
        return Ok(expected_hash);
    }
    fs::copy(from, to)?;
    let copied_hash = sha256_file(to)?;
    if copied_hash != expected_hash {
        let _ = fs::remove_file(to);
        return Err(CoreError::Io(std::io::Error::other(
            "Falha na verificação SHA-256 ao mover arquivo",
        )));
    }
    fs::remove_file(from)?;
    Ok(expected_hash)
}

pub fn infer_kind_and_mime(file_name: &str, provided_mime: Option<&str>) -> Option<(ItemKind, String, String)> {
    let ext = Path::new(file_name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    if ext == "pdf" || provided_mime == Some("application/pdf") {
        return Some((ItemKind::Pdf, "application/pdf".to_string(), "pdf".to_string()));
    }
    let img_mime = match ext.as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "gif" => Some("image/gif"),
        "bmp" => Some("image/bmp"),
        "svg" => Some("image/svg+xml"),
        "avif" => Some("image/avif"),
        _ => provided_mime.filter(|m| m.starts_with("image/")),
    };
    if let Some(m) = img_mime {
        let final_ext = if ext.is_empty() {
            m.split('/').nth(1).unwrap_or("png").replace("jpeg", "jpg")
        } else {
            ext
        };
        return Some((ItemKind::Image, m.to_string(), final_ext));
    }
    if ext == "md" || ext == "markdown" || provided_mime == Some("text/markdown") {
        return Some((ItemKind::Markdown, "text/markdown".to_string(), "md".to_string()));
    }
    let code_mime = match ext.as_str() {
        "txt" => Some("text/plain"),
        "py" => Some("text/x-python"),
        "c" | "h" => Some("text/x-c"),
        "cpp" | "cc" | "cxx" | "hpp" | "hh" => Some("text/x-c++"),
        "java" => Some("text/x-java"),
        "js" | "mjs" | "cjs" => Some("text/javascript"),
        "ts" => Some("text/typescript"),
        "sql" => Some("application/sql"),
        "json" => Some("application/json"),
        "tex" | "latex" | "bib" => Some("application/x-tex"),
        _ => provided_mime.filter(|m| m.starts_with("text/") || *m == "application/json"),
    };
    if let Some(m) = code_mime {
        let final_ext = if ext.is_empty() { "txt".to_string() } else { ext };
        return Some((ItemKind::Code, m.to_string(), final_ext));
    }
    None
}

fn read_text_preview(path: &Path) -> String {
    let Ok(bytes) = fs::read(path) else {
        return String::new();
    };
    let slice = if bytes.len() > 256 * 1024 {
        &bytes[..256 * 1024]
    } else {
        &bytes
    };
    String::from_utf8_lossy(slice).into_owned()
}

impl Library {
    pub fn open(root: PathBuf) -> CoreResult<Self> {
        fs::create_dir_all(&root)?;
        let legacy_meta = root.join(".webfacul");
        let meta_dir = root.join(".tatunotes");
        if legacy_meta.exists() && !meta_dir.exists() {
            let _ = fs::rename(&legacy_meta, &meta_dir);
        }
        fs::create_dir_all(meta_dir.join("thumbs"))?;
        fs::create_dir_all(meta_dir.join("logs"))?;

        let db_path = meta_dir.join("index.db");
        let conn = Connection::open(db_path)?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS semesters (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                folder_name TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS subjects (
                id TEXT PRIMARY KEY,
                semester_id TEXT NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
                name TEXT NOT NULL,
                folder_name TEXT NOT NULL,
                color TEXT NOT NULL,
                icon TEXT NOT NULL,
                keywords TEXT NOT NULL DEFAULT '[]',
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_subjects_semester ON subjects(semester_id);

            CREATE TABLE IF NOT EXISTS items (
                id TEXT PRIMARY KEY,
                subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
                kind TEXT NOT NULL,
                name TEXT NOT NULL,
                rel_path TEXT,
                sha256 TEXT,
                mime TEXT,
                size INTEGER,
                youtube_id TEXT,
                has_thumb INTEGER NOT NULL DEFAULT 0,
                notes TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_items_subject ON items(subject_id);
            CREATE INDEX IF NOT EXISTS idx_items_sha256 ON items(sha256);

            CREATE TABLE IF NOT EXISTS item_tags (
                item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
                tag TEXT NOT NULL,
                PRIMARY KEY (item_id, tag)
            );

            CREATE TABLE IF NOT EXISTS item_text (
                item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
                extracted_len INTEGER NOT NULL DEFAULT 0,
                has_text INTEGER NOT NULL DEFAULT 0,
                terms TEXT NOT NULL DEFAULT '{}'
            );

            CREATE TABLE IF NOT EXISTS recent (
                item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
                opened_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            ",
        )?;

        // Migração segura para bancos criados antes da coluna `notes`.
        let _ = conn.execute("ALTER TABLE items ADD COLUMN notes TEXT NOT NULL DEFAULT ''", []);

        Ok(Self { root, conn })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    // ---------- Meta ----------
    pub fn get_meta(&self, key: &str) -> CoreResult<Option<String>> {
        let v = self
            .conn
            .query_row("SELECT value FROM meta WHERE key = ?1", params![key], |r| r.get(0))
            .optional()?;
        Ok(v)
    }

    pub fn set_meta(&self, key: &str, value: Option<&str>) -> CoreResult<()> {
        match value {
            Some(v) => {
                self.conn.execute(
                    "INSERT INTO meta(key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    params![key, v],
                )?;
            }
            None => {
                self.conn.execute("DELETE FROM meta WHERE key = ?1", params![key])?;
            }
        }
        Ok(())
    }

    // ---------- Semestres ----------
    pub fn list_semesters(&self) -> CoreResult<Vec<Semester>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, name, folder_name, created_at FROM semesters ORDER BY created_at ASC")?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Semester {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    folder_name: r.get(2)?,
                    created_at: r.get(3)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_semester(&self, id: &str) -> CoreResult<Option<Semester>> {
        let row = self
            .conn
            .query_row(
                "SELECT id, name, folder_name, created_at FROM semesters WHERE id = ?1",
                params![id],
                |r| {
                    Ok(Semester {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        folder_name: r.get(2)?,
                        created_at: r.get(3)?,
                    })
                },
            )
            .optional()?;
        Ok(row)
    }

    pub fn create_semester(&self, name: &str) -> CoreResult<Semester> {
        let clean = name.trim();
        if clean.is_empty() {
            return Err(CoreError::InvalidInput("Nome do semestre vazio".into()));
        }
        let folder_name = unique_folder_name(&self.root, clean, None);
        fs::create_dir_all(self.root.join(&folder_name))?;
        let sem = Semester {
            id: Uuid::new_v4().to_string(),
            name: clean.to_string(),
            folder_name,
            created_at: now_ms(),
        };
        self.conn.execute(
            "INSERT INTO semesters(id, name, folder_name, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![sem.id, sem.name, sem.folder_name, sem.created_at],
        )?;
        Ok(sem)
    }

    pub fn rename_semester(&self, id: &str, new_name: &str) -> CoreResult<Semester> {
        let clean = new_name.trim();
        if clean.is_empty() {
            return Err(CoreError::InvalidInput("Nome do semestre vazio".into()));
        }
        let old = self
            .get_semester(id)?
            .ok_or_else(|| CoreError::NotFound(format!("Semestre {id}")))?;
        let new_folder = unique_folder_name(&self.root, clean, Some(&old.folder_name));
        if new_folder != old.folder_name {
            let old_path = self.root.join(&old.folder_name);
            let new_path = self.root.join(&new_folder);
            if old_path.exists() {
                fs::rename(&old_path, &new_path)?;
            } else {
                fs::create_dir_all(&new_path)?;
            }
            // Atualiza rel_path dos itens desse semestre.
            let old_prefix = format!("{}/", old.folder_name);
            let new_prefix = format!("{new_folder}/");
            for sub in self.list_subjects(id)? {
                for it in self.list_items(&sub.id)? {
                    if let Some(rp) = it.rel_path {
                        if let Some(rest) = rp.strip_prefix(&old_prefix) {
                            let updated = format!("{new_prefix}{rest}");
                            self.conn.execute(
                                "UPDATE items SET rel_path = ?1 WHERE id = ?2",
                                params![updated, it.id],
                            )?;
                        }
                    }
                }
            }
        }
        self.conn.execute(
            "UPDATE semesters SET name = ?1, folder_name = ?2 WHERE id = ?3",
            params![clean, new_folder, id],
        )?;
        Ok(Semester {
            id: old.id,
            name: clean.to_string(),
            folder_name: new_folder,
            created_at: old.created_at,
        })
    }

    pub fn delete_semester(&self, id: &str) -> CoreResult<()> {
        let Some(sem) = self.get_semester(id)? else {
            return Ok(());
        };
        for sub in self.list_subjects(id)? {
            self.delete_subject(&sub.id)?;
        }
        let dir = self.root.join(&sem.folder_name);
        if dir.exists() {
            let _ = fs::remove_dir_all(&dir);
        }
        self.conn.execute("DELETE FROM semesters WHERE id = ?1", params![id])?;
        if self.get_meta("currentSemester")?.as_deref() == Some(id) {
            self.set_meta("currentSemester", None)?;
        }
        Ok(())
    }

    pub fn count_items_in_semester(&self, semester_id: &str) -> CoreResult<i64> {
        let count: i64 = self.conn.query_row(
            "SELECT COUNT(i.id) FROM items i JOIN subjects s ON s.id = i.subject_id WHERE s.semester_id = ?1",
            params![semester_id],
            |r| r.get(0),
        )?;
        Ok(count)
    }

    // ---------- Matérias ----------
    pub fn list_subjects(&self, semester_id: &str) -> CoreResult<Vec<Subject>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, semester_id, name, folder_name, color, icon, keywords, created_at
             FROM subjects WHERE semester_id = ?1 ORDER BY name COLLATE NOCASE ASC",
        )?;
        let rows = stmt
            .query_map(params![semester_id], |r| {
                let kw_json: String = r.get(6)?;
                let keywords: Vec<String> = serde_json::from_str(&kw_json).unwrap_or_default();
                Ok(Subject {
                    id: r.get(0)?,
                    semester_id: r.get(1)?,
                    name: r.get(2)?,
                    folder_name: r.get(3)?,
                    color: r.get(4)?,
                    icon: r.get(5)?,
                    keywords,
                    created_at: r.get(7)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_subject(&self, id: &str) -> CoreResult<Option<Subject>> {
        let row = self
            .conn
            .query_row(
                "SELECT id, semester_id, name, folder_name, color, icon, keywords, created_at
                 FROM subjects WHERE id = ?1",
                params![id],
                |r| {
                    let kw_json: String = r.get(6)?;
                    let keywords: Vec<String> = serde_json::from_str(&kw_json).unwrap_or_default();
                    Ok(Subject {
                        id: r.get(0)?,
                        semester_id: r.get(1)?,
                        name: r.get(2)?,
                        folder_name: r.get(3)?,
                        color: r.get(4)?,
                        icon: r.get(5)?,
                        keywords,
                        created_at: r.get(7)?,
                    })
                },
            )
            .optional()?;
        Ok(row)
    }

    pub fn create_subject(
        &self,
        semester_id: &str,
        name: &str,
        color: &str,
        icon: &str,
        keywords: Vec<String>,
    ) -> CoreResult<Subject> {
        let clean = name.trim();
        if clean.is_empty() {
            return Err(CoreError::InvalidInput("Nome da matéria vazio".into()));
        }
        let sem = self
            .get_semester(semester_id)?
            .ok_or_else(|| CoreError::NotFound(format!("Semestre {semester_id}")))?;
        let sem_dir = self.root.join(&sem.folder_name);
        fs::create_dir_all(&sem_dir)?;
        let folder_name = unique_folder_name(&sem_dir, clean, None);
        fs::create_dir_all(sem_dir.join(&folder_name))?;

        let sub = Subject {
            id: Uuid::new_v4().to_string(),
            semester_id: semester_id.to_string(),
            name: clean.to_string(),
            folder_name,
            color: color.to_string(),
            icon: icon.to_string(),
            keywords,
            created_at: now_ms(),
        };
        let kw_json = serde_json::to_string(&sub.keywords)?;
        self.conn.execute(
            "INSERT INTO subjects(id, semester_id, name, folder_name, color, icon, keywords, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                sub.id,
                sub.semester_id,
                sub.name,
                sub.folder_name,
                sub.color,
                sub.icon,
                kw_json,
                sub.created_at
            ],
        )?;
        Ok(sub)
    }

    pub fn update_subject(
        &self,
        id: &str,
        name: &str,
        color: &str,
        icon: &str,
        keywords: Vec<String>,
    ) -> CoreResult<Subject> {
        let clean = name.trim();
        if clean.is_empty() {
            return Err(CoreError::InvalidInput("Nome da matéria vazio".into()));
        }
        let old = self
            .get_subject(id)?
            .ok_or_else(|| CoreError::NotFound(format!("Matéria {id}")))?;
        let sem = self
            .get_semester(&old.semester_id)?
            .ok_or_else(|| CoreError::NotFound(format!("Semestre {}", old.semester_id)))?;
        let sem_dir = self.root.join(&sem.folder_name);
        let new_folder = unique_folder_name(&sem_dir, clean, Some(&old.folder_name));

        if new_folder != old.folder_name {
            let old_dir = sem_dir.join(&old.folder_name);
            let new_dir = sem_dir.join(&new_folder);
            if old_dir.exists() {
                fs::rename(&old_dir, &new_dir)?;
            } else {
                fs::create_dir_all(&new_dir)?;
            }
            let old_prefix = format!("{}/{}/", sem.folder_name, old.folder_name);
            let new_prefix = format!("{}/{}/", sem.folder_name, new_folder);
            for it in self.list_items(id)? {
                if let Some(rp) = it.rel_path {
                    if let Some(rest) = rp.strip_prefix(&old_prefix) {
                        let updated = format!("{new_prefix}{rest}");
                        self.conn.execute(
                            "UPDATE items SET rel_path = ?1 WHERE id = ?2",
                            params![updated, it.id],
                        )?;
                    }
                }
            }
        }

        let kw_json = serde_json::to_string(&keywords)?;
        self.conn.execute(
            "UPDATE subjects SET name = ?1, folder_name = ?2, color = ?3, icon = ?4, keywords = ?5 WHERE id = ?6",
            params![clean, new_folder, color, icon, kw_json, id],
        )?;
        Ok(Subject {
            id: old.id,
            semester_id: old.semester_id,
            name: clean.to_string(),
            folder_name: new_folder,
            color: color.to_string(),
            icon: icon.to_string(),
            keywords,
            created_at: old.created_at,
        })
    }

    pub fn delete_subject(&self, id: &str) -> CoreResult<()> {
        let Some(sub) = self.get_subject(id)? else {
            return Ok(());
        };
        let sem = self.get_semester(&sub.semester_id)?;
        for it in self.list_items(id)? {
            self.delete_item(&it.id)?;
        }
        if let Some(sem) = sem {
            let dir = self.root.join(&sem.folder_name).join(&sub.folder_name);
            if dir.exists() {
                let _ = fs::remove_dir_all(&dir);
            }
        }
        self.conn.execute("DELETE FROM subjects WHERE id = ?1", params![id])?;
        Ok(())
    }

    // ---------- Itens ----------
    fn load_tags(&self, item_id: &str) -> CoreResult<Vec<String>> {
        let mut stmt = self
            .conn
            .prepare("SELECT tag FROM item_tags WHERE item_id = ?1 ORDER BY tag COLLATE NOCASE ASC")?;
        let tags = stmt
            .query_map(params![item_id], |r| r.get(0))?
            .collect::<Result<Vec<String>, _>>()?;
        Ok(tags)
    }

    fn save_tags(&self, item_id: &str, tags: &[String]) -> CoreResult<()> {
        self.conn
            .execute("DELETE FROM item_tags WHERE item_id = ?1", params![item_id])?;
        for t in tags {
            let clean = t.trim();
            if !clean.is_empty() {
                self.conn.execute(
                    "INSERT OR IGNORE INTO item_tags(item_id, tag) VALUES (?1, ?2)",
                    params![item_id, clean],
                )?;
            }
        }
        Ok(())
    }

    fn map_item_row(&self, r: &rusqlite::Row) -> rusqlite::Result<Item> {
        let id: String = r.get(0)?;
        let kind_str: String = r.get(2)?;
        let kind = ItemKind::from_str(&kind_str).unwrap_or(ItemKind::Pdf);
        let has_thumb_i: i64 = r.get(9)?;
        Ok(Item {
            id,
            subject_id: r.get(1)?,
            kind,
            name: r.get(3)?,
            tags: vec![],
            rel_path: r.get(4)?,
            sha256: r.get(5)?,
            mime: r.get(6)?,
            size: r.get(7)?,
            youtube_id: r.get(8)?,
            has_thumb: has_thumb_i != 0,
            created_at: r.get(10)?,
            notes: r.get(11)?,
        })
    }

    pub fn list_items(&self, subject_id: &str) -> CoreResult<Vec<Item>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, subject_id, kind, name, rel_path, sha256, mime, size, youtube_id, has_thumb, created_at, notes
             FROM items WHERE subject_id = ?1 ORDER BY created_at DESC",
        )?;
        let mut items = stmt
            .query_map(params![subject_id], |r| self.map_item_row(r))?
            .collect::<Result<Vec<_>, _>>()?;
        for it in &mut items {
            it.tags = self.load_tags(&it.id)?;
        }
        Ok(items)
    }

    pub fn get_item(&self, id: &str) -> CoreResult<Option<Item>> {
        let item = self
            .conn
            .query_row(
                "SELECT id, subject_id, kind, name, rel_path, sha256, mime, size, youtube_id, has_thumb, created_at, notes
                 FROM items WHERE id = ?1",
                params![id],
                |r| self.map_item_row(r),
            )
            .optional()?;
        match item {
            Some(mut it) => {
                it.tags = self.load_tags(&it.id)?;
                Ok(Some(it))
            }
            None => Ok(None),
        }
    }

    pub fn list_all_tags(&self) -> CoreResult<Vec<String>> {
        let mut stmt = self
            .conn
            .prepare("SELECT DISTINCT tag FROM item_tags ORDER BY tag COLLATE NOCASE ASC")?;
        let tags = stmt
            .query_map([], |r| r.get(0))?
            .collect::<Result<Vec<String>, _>>()?;
        Ok(tags)
    }

    fn subject_dir(&self, subject_id: &str) -> CoreResult<(Semester, Subject, PathBuf)> {
        let sub = self
            .get_subject(subject_id)?
            .ok_or_else(|| CoreError::NotFound(format!("Matéria {subject_id}")))?;
        let sem = self
            .get_semester(&sub.semester_id)?
            .ok_or_else(|| CoreError::NotFound(format!("Semestre {}", sub.semester_id)))?;
        let dir = self.root.join(&sem.folder_name).join(&sub.folder_name);
        fs::create_dir_all(&dir)?;
        Ok((sem, sub, dir))
    }

    fn index_item_text(&self, item_id: &str, kind: &ItemKind, abs_path: &Path, display_name: &str) -> CoreResult<()> {
        let raw_text = match kind {
            ItemKind::Pdf => extract_pdf_text(abs_path),
            ItemKind::Markdown | ItemKind::Code => read_text_preview(abs_path),
            _ => String::new(),
        };
        let extracted_len = raw_text.trim().len() as i64;
        let has_text = extracted_len >= 20;
        let mut tok = tokenize(&raw_text, 1.0);
        let name_tok = tokenize(display_name, 2.0);
        merge_terms(&mut tok.terms, &name_tok.terms, 1.0);
        let terms_json = serde_json::to_string(&tok.terms)?;
        self.conn.execute(
            "INSERT INTO item_text(item_id, extracted_len, has_text, terms)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(item_id) DO UPDATE SET
               extracted_len = excluded.extracted_len,
               has_text = excluded.has_text,
               terms = excluded.terms",
            params![item_id, extracted_len, if has_text { 1 } else { 0 }, terms_json],
        )?;
        Ok(())
    }

    pub fn add_file_from_path(
        &self,
        subject_id: &str,
        source_path: &Path,
        move_file: bool,
        custom_name: Option<&str>,
        tags: Vec<String>,
    ) -> CoreResult<Item> {
        let orig_name = source_path
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or_else(|| CoreError::InvalidInput("Caminho de arquivo inválido".into()))?;
        let (kind, mime, ext) = infer_kind_and_mime(orig_name, None)
            .ok_or_else(|| CoreError::InvalidInput("Formato não suportado (use PDF, imagem, .md, .txt ou código)".into()))?;
        let display_name = custom_name
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| {
                Path::new(orig_name)
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("Sem nome")
                    .to_string()
            });

        let (sem, sub, dir) = self.subject_dir(subject_id)?;
        let final_file_name = unique_file_name(&dir, &display_name, &ext);
        let dest_path = dir.join(&final_file_name);

        let sha = if move_file {
            safe_move(source_path, &dest_path)?
        } else {
            fs::copy(source_path, &dest_path)?;
            sha256_file(&dest_path)?
        };
        let size = fs::metadata(&dest_path)?.len() as i64;
        let rel_path = format!("{}/{}/{}", sem.folder_name, sub.folder_name, final_file_name);

        let item = Item {
            id: Uuid::new_v4().to_string(),
            subject_id: subject_id.to_string(),
            kind: kind.clone(),
            name: display_name.clone(),
            tags: tags.clone(),
            created_at: now_ms(),
            mime: Some(mime),
            size: Some(size),
            sha256: Some(sha),
            rel_path: Some(rel_path),
            youtube_id: None,
            has_thumb: false,
            notes: String::new(),
        };

        self.conn.execute(
            "INSERT INTO items(id, subject_id, kind, name, rel_path, sha256, mime, size, youtube_id, has_thumb, notes, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, 0, '', ?9)",
            params![
                item.id,
                item.subject_id,
                item.kind.as_str(),
                item.name,
                item.rel_path,
                item.sha256,
                item.mime,
                item.size,
                item.created_at
            ],
        )?;
        self.save_tags(&item.id, &tags)?;
        let _ = self.index_item_text(&item.id, &kind, &dest_path, &display_name);
        Ok(item)
    }

    pub fn add_file_from_bytes(
        &self,
        subject_id: &str,
        file_name: &str,
        mime_hint: Option<&str>,
        bytes: &[u8],
        tags: Vec<String>,
    ) -> CoreResult<Item> {
        let (kind, mime, ext) = infer_kind_and_mime(file_name, mime_hint)
            .ok_or_else(|| CoreError::InvalidInput("Formato não suportado (use PDF, imagem, .md, .txt ou código)".into()))?;
        let display_name = Path::new(file_name)
            .file_stem()
            .and_then(|s| s.to_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("Sem nome")
            .to_string();

        let (sem, sub, dir) = self.subject_dir(subject_id)?;
        let final_file_name = unique_file_name(&dir, &display_name, &ext);
        let dest_path = dir.join(&final_file_name);
        fs::write(&dest_path, bytes)?;

        let sha = sha256_bytes(bytes);
        let size = bytes.len() as i64;
        let rel_path = format!("{}/{}/{}", sem.folder_name, sub.folder_name, final_file_name);

        let item = Item {
            id: Uuid::new_v4().to_string(),
            subject_id: subject_id.to_string(),
            kind: kind.clone(),
            name: display_name.clone(),
            tags: tags.clone(),
            created_at: now_ms(),
            mime: Some(mime),
            size: Some(size),
            sha256: Some(sha),
            rel_path: Some(rel_path),
            youtube_id: None,
            has_thumb: false,
            notes: String::new(),
        };

        self.conn.execute(
            "INSERT INTO items(id, subject_id, kind, name, rel_path, sha256, mime, size, youtube_id, has_thumb, notes, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, 0, '', ?9)",
            params![
                item.id,
                item.subject_id,
                item.kind.as_str(),
                item.name,
                item.rel_path,
                item.sha256,
                item.mime,
                item.size,
                item.created_at
            ],
        )?;
        self.save_tags(&item.id, &tags)?;
        let _ = self.index_item_text(&item.id, &kind, &dest_path, &display_name);
        Ok(item)
    }

    pub fn add_youtube(&self, subject_id: &str, youtube_id: &str, name: &str) -> CoreResult<Item> {
        let _ = self
            .get_subject(subject_id)?
            .ok_or_else(|| CoreError::NotFound(format!("Matéria {subject_id}")))?;
        let clean = name.trim();
        let display = if clean.is_empty() { "Vídeo do YouTube" } else { clean };
        let item = Item {
            id: Uuid::new_v4().to_string(),
            subject_id: subject_id.to_string(),
            kind: ItemKind::Youtube,
            name: display.to_string(),
            tags: vec![],
            created_at: now_ms(),
            mime: None,
            size: None,
            sha256: None,
            rel_path: None,
            youtube_id: Some(youtube_id.to_string()),
            has_thumb: false,
            notes: String::new(),
        };
        self.conn.execute(
            "INSERT INTO items(id, subject_id, kind, name, rel_path, sha256, mime, size, youtube_id, has_thumb, notes, created_at)
             VALUES (?1, ?2, 'youtube', ?3, NULL, NULL, NULL, NULL, ?4, 0, '', ?5)",
            params![item.id, item.subject_id, item.name, item.youtube_id, item.created_at],
        )?;
        Ok(item)
    }

    pub fn create_markdown_note(
        &self,
        subject_id: &str,
        name: &str,
        content: &str,
        tags: Vec<String>,
    ) -> CoreResult<Item> {
        let clean = name.trim();
        if clean.is_empty() {
            return Err(CoreError::InvalidInput("Nome da nota vazio".into()));
        }
        let file_name = if clean.to_lowercase().ends_with(".md") {
            clean.to_string()
        } else {
            format!("{clean}.md")
        };
        self.add_file_from_bytes(subject_id, &file_name, Some("text/markdown"), content.as_bytes(), tags)
    }

    pub fn read_item_text(&self, item_id: &str) -> CoreResult<String> {
        let path = self
            .resolve_item_path(item_id)?
            .ok_or_else(|| CoreError::NotFound(format!("Arquivo do item {item_id}")))?;
        let bytes = fs::read(path)?;
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }

    pub fn read_item_snippet(&self, item_id: &str, max_bytes: usize) -> CoreResult<String> {
        let path = self
            .resolve_item_path(item_id)?
            .ok_or_else(|| CoreError::NotFound(format!("Arquivo do item {item_id}")))?;
        let mut f = fs::File::open(path)?;
        let cap = max_bytes.min(4096);
        let mut buf = vec![0u8; cap];
        let n = f.read(&mut buf)?;
        buf.truncate(n);
        Ok(String::from_utf8_lossy(&buf).into_owned())
    }

    /// Sincroniza a pasta real de uma matéria com o SQLite (chamado 1x ao abrir a matéria na sessão).
    /// - Adiciona arquivos suportados colocados diretamente na pasta sem passar pelo app.
    /// - Remove do SQLite itens cujo arquivo foi apagado manualmente da pasta (preserva YouTube).
    pub fn sync_subject_folder(&self, subject_id: &str) -> CoreResult<SyncReport> {
        let (sem, sub, dir) = self.subject_dir(subject_id)?;
        let existing = self.list_items(subject_id)?;

        let mut known_rel = std::collections::HashSet::new();
        let mut removed = 0usize;

        for it in existing {
            if let Some(rel) = &it.rel_path {
                let abs = self.root.join(rel);
                if !abs.exists() {
                    self.delete_item(&it.id)?;
                    removed += 1;
                } else {
                    known_rel.insert(rel.to_lowercase());
                }
            }
        }

        let mut added = 0usize;
        for entry in fs::read_dir(&dir)? {
            let entry = entry?;
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if file_name.starts_with('.') {
                continue;
            }
            let Some((kind, mime, _ext)) = infer_kind_and_mime(file_name, None) else {
                continue;
            };

            let rel_path = format!("{}/{}/{}", sem.folder_name, sub.folder_name, file_name);
            if known_rel.contains(&rel_path.to_lowercase()) {
                continue;
            }

            let display_name = Path::new(file_name)
                .file_stem()
                .and_then(|s| s.to_str())
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("Sem nome")
                .to_string();
            let sha = sha256_file(&path)?;
            let meta = fs::metadata(&path)?;
            let size = meta.len() as i64;
            let created_at = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as i64)
                .unwrap_or_else(now_ms);
            let id = Uuid::new_v4().to_string();

            self.conn.execute(
                "INSERT INTO items(id, subject_id, kind, name, rel_path, sha256, mime, size, youtube_id, has_thumb, notes, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, 0, '', ?9)",
                params![id, subject_id, kind.as_str(), display_name, rel_path, sha, mime, size, created_at],
            )?;
            let _ = self.index_item_text(&id, &kind, &path, &display_name);
            added += 1;
        }

        Ok(SyncReport { added, removed })
    }

    pub fn save_item_text(&self, item_id: &str, content: &str) -> CoreResult<Item> {
        let mut item = self
            .get_item(item_id)?
            .ok_or_else(|| CoreError::NotFound(format!("Item {item_id}")))?;
        let rel = item
            .rel_path
            .clone()
            .ok_or_else(|| CoreError::InvalidInput("Este item não possui arquivo editável".into()))?;
        let abs = self.root.join(&rel);
        fs::write(&abs, content.as_bytes())?;
        let sha = sha256_bytes(content.as_bytes());
        let size = content.len() as i64;
        self.conn.execute(
            "UPDATE items SET sha256 = ?1, size = ?2 WHERE id = ?3",
            params![sha, size, item.id],
        )?;
        item.sha256 = Some(sha);
        item.size = Some(size);
        let _ = self.index_item_text(&item.id, &item.kind, &abs, &item.name);
        Ok(item)
    }

    pub fn save_item_notes(&self, item_id: &str, notes: &str) -> CoreResult<()> {
        let updated = self
            .conn
            .execute("UPDATE items SET notes = ?1 WHERE id = ?2", params![notes, item_id])?;
        if updated == 0 {
            return Err(CoreError::NotFound(format!("Item {item_id}")));
        }
        Ok(())
    }

    pub fn update_item(
        &self,
        id: &str,
        new_name: &str,
        tags: Vec<String>,
        new_subject_id: &str,
    ) -> CoreResult<Item> {
        let clean = new_name.trim();
        if clean.is_empty() {
            return Err(CoreError::InvalidInput("Nome do item vazio".into()));
        }
        let mut item = self
            .get_item(id)?
            .ok_or_else(|| CoreError::NotFound(format!("Item {id}")))?;

        if let Some(old_rel) = item.rel_path.clone() {
            let need_move = new_subject_id != item.subject_id || clean != item.name;
            if need_move {
                let old_abs = self.root.join(&old_rel);
                let ext = old_abs
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_string();
                let (sem, sub, dest_dir) = self.subject_dir(new_subject_id)?;
                let new_file_name = unique_file_name(&dest_dir, clean, &ext);
                let new_abs = dest_dir.join(&new_file_name);
                if old_abs.exists() && old_abs != new_abs {
                    safe_move(&old_abs, &new_abs)?;
                }
                item.rel_path = Some(format!("{}/{}/{}", sem.folder_name, sub.folder_name, new_file_name));
            }
        }

        item.name = clean.to_string();
        item.subject_id = new_subject_id.to_string();
        item.tags = tags.clone();

        self.conn.execute(
            "UPDATE items SET name = ?1, subject_id = ?2, rel_path = ?3 WHERE id = ?4",
            params![item.name, item.subject_id, item.rel_path, item.id],
        )?;
        self.save_tags(&item.id, &tags)?;
        Ok(item)
    }

    pub fn delete_item(&self, id: &str) -> CoreResult<()> {
        let Some(item) = self.get_item(id)? else {
            return Ok(());
        };
        if let Some(rel) = &item.rel_path {
            let abs = self.root.join(rel);
            if abs.exists() {
                let _ = fs::remove_file(&abs);
            }
        }
        if let Some(sha) = &item.sha256 {
            let other_uses: i64 = self.conn.query_row(
                "SELECT COUNT(*) FROM items WHERE sha256 = ?1 AND id != ?2",
                params![sha, id],
                |r| r.get(0),
            )?;
            if other_uses == 0 {
                let thumb = self.thumb_path_for_sha(sha);
                if thumb.exists() {
                    let _ = fs::remove_file(&thumb);
                }
            }
        }
        self.conn.execute("DELETE FROM items WHERE id = ?1", params![id])?;
        Ok(())
    }

    // ---------- Miniaturas e Caminhos ----------
    fn thumb_path_for_sha(&self, sha: &str) -> PathBuf {
        self.root.join(".tatunotes").join("thumbs").join(format!("{sha}.webp"))
    }

    pub fn save_thumb(&self, item_id: &str, bytes: &[u8]) -> CoreResult<()> {
        let item = self
            .get_item(item_id)?
            .ok_or_else(|| CoreError::NotFound(format!("Item {item_id}")))?;
        let key = item.sha256.unwrap_or_else(|| item.id.clone());
        fs::write(self.thumb_path_for_sha(&key), bytes)?;
        self.conn
            .execute("UPDATE items SET has_thumb = 1 WHERE id = ?1", params![item_id])?;
        Ok(())
    }

    pub fn resolve_item_path(&self, item_id: &str) -> CoreResult<Option<PathBuf>> {
        let Some(item) = self.get_item(item_id)? else {
            return Ok(None);
        };
        Ok(item.rel_path.map(|r| self.root.join(r)))
    }

    pub fn resolve_thumb_path(&self, item_id: &str) -> CoreResult<Option<PathBuf>> {
        let Some(item) = self.get_item(item_id)? else {
            return Ok(None);
        };
        if !item.has_thumb {
            return Ok(None);
        }
        let key = item.sha256.unwrap_or(item.id);
        let p = self.thumb_path_for_sha(&key);
        Ok(p.exists().then_some(p))
    }

    // ---------- Recentes ----------
    pub fn push_recent(&self, item_id: &str) -> CoreResult<()> {
        self.conn.execute(
            "INSERT INTO recent(item_id, opened_at) VALUES (?1, ?2)
             ON CONFLICT(item_id) DO UPDATE SET opened_at = excluded.opened_at",
            params![item_id, now_ms()],
        )?;
        self.conn.execute(
            "DELETE FROM recent WHERE item_id NOT IN (
                SELECT item_id FROM recent ORDER BY opened_at DESC LIMIT ?1
            )",
            params![RECENT_MAX as i64],
        )?;
        Ok(())
    }

    pub fn get_recent(&self) -> CoreResult<Vec<Item>> {
        let mut stmt = self.conn.prepare(
            "SELECT i.id, i.subject_id, i.kind, i.name, i.rel_path, i.sha256, i.mime, i.size, i.youtube_id, i.has_thumb, i.created_at, i.notes
             FROM recent r JOIN items i ON i.id = r.item_id
             ORDER BY r.opened_at DESC LIMIT ?1",
        )?;
        let mut items = stmt
            .query_map(params![RECENT_MAX as i64], |r| self.map_item_row(r))?
            .collect::<Result<Vec<_>, _>>()?;
        for it in &mut items {
            it.tags = self.load_tags(&it.id)?;
        }
        Ok(items)
    }

    // ---------- Parser & Duplicatas ----------
    pub fn find_duplicate_by_sha256_in_semester(&self, sha: &str, semester_id: &str) -> CoreResult<Option<DuplicateInfo>> {
        let row = self
            .conn
            .query_row(
                "SELECT i.id, i.name, s.id, s.name
                 FROM items i JOIN subjects s ON s.id = i.subject_id
                 WHERE i.sha256 = ?1 AND s.semester_id = ?2 LIMIT 1",
                params![sha, semester_id],
                |r| {
                    Ok(DuplicateInfo {
                        item_id: r.get(0)?,
                        item_name: r.get(1)?,
                        subject_id: r.get(2)?,
                        subject_name: r.get(3)?,
                    })
                },
            )
            .optional()?;
        Ok(row)
    }

    pub fn find_duplicate_by_sha256(&self, sha: &str) -> CoreResult<Option<DuplicateInfo>> {
        let row = self
            .conn
            .query_row(
                "SELECT i.id, i.name, s.id, s.name
                 FROM items i JOIN subjects s ON s.id = i.subject_id
                 WHERE i.sha256 = ?1 LIMIT 1",
                params![sha],
                |r| {
                    Ok(DuplicateInfo {
                        item_id: r.get(0)?,
                        item_name: r.get(1)?,
                        subject_id: r.get(2)?,
                        subject_name: r.get(3)?,
                    })
                },
            )
            .optional()?;
        Ok(row)
    }

    fn build_subject_profiles(&self, semester_id: &str) -> CoreResult<(Vec<Subject>, Vec<SubjectProfile>)> {
        let subjects = self.list_subjects(semester_id)?;
        let (catalog, _) = load_active_catalog(&self.root);
        let mut profiles = Vec::with_capacity(subjects.len());
        let mut stmt = self.conn.prepare(
            "SELECT t.terms FROM item_text t JOIN items i ON i.id = t.item_id WHERE i.subject_id = ?1",
        )?;

        for sub in &subjects {
            let mut terms: HashMap<String, f64> = HashMap::new();
            merge_terms(&mut terms, &tokenize(&sub.name, 3.0).terms, 1.0);
            if !sub.keywords.is_empty() {
                let kw_joined = sub.keywords.join(" ");
                merge_terms(&mut terms, &tokenize(&kw_joined, 4.0).terms, 1.0);
            }
            let doc_rows = stmt.query_map(params![sub.id], |r| r.get::<_, String>(0))?;
            let mut doc_count = 0usize;
            for row in doc_rows.flatten() {
                if let Ok(doc_terms) = serde_json::from_str::<HashMap<String, f64>>(&row) {
                    if !doc_terms.is_empty() {
                        doc_count += 1;
                        merge_terms(&mut terms, &doc_terms, 1.0);
                    }
                }
            }
            // Enriquecimento silencioso com deduplicação semântica por stem:
            // se o usuário já cadastrou um termo que significa a mesma coisa que o padrão
            // (mesmo stem), prevalece max(peso_local, peso_padrao) sem somar duplicado.
            let family = match_existing_subjects_to_catalog_family(&sub.name, &catalog);
            if !family.is_empty() && (doc_count < 3 || sub.keywords.len() < 5) {
                let scale = if doc_count == 0 { 0.65 } else { 0.45 };
                for cat_entry in family {
                    let cat_terms = catalog_entry_terms(cat_entry);
                    merge_terms_dedup(&mut terms, &cat_terms, scale);
                }
            }
            profiles.push(SubjectProfile {
                id: sub.id.clone(),
                name: sub.name.clone(),
                terms,
            });
        }
        Ok((subjects, profiles))
    }

    pub fn analyze_file(&self, semester_id: &str, file_path: &Path) -> CoreResult<ParseSuggestion> {
        self.analyze_file_with_options(semester_id, file_path, 5)
    }

    pub fn analyze_file_batch(&self, semester_id: &str, file_path: &Path) -> CoreResult<ParseSuggestion> {
        self.analyze_file_with_options(semester_id, file_path, 2)
    }

    pub fn analyze_file_with_options(
        &self,
        semester_id: &str,
        file_path: &Path,
        max_pdf_pages: usize,
    ) -> CoreResult<ParseSuggestion> {
        let file_name = file_path
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or_else(|| CoreError::InvalidInput("Arquivo inválido".into()))?
            .to_string();
        let (kind, _, _) = infer_kind_and_mime(&file_name, None)
            .ok_or_else(|| CoreError::InvalidInput("Formato não suportado (use PDF, imagem, .md, .txt ou código)".into()))?;
        let sha = sha256_file(file_path)?;
        let size = fs::metadata(file_path)?.len() as i64;
        let duplicate = self.find_duplicate_by_sha256_in_semester(&sha, semester_id)?;

        let raw_text = match kind {
            ItemKind::Pdf => extract_pdf_text_limited(file_path, max_pdf_pages),
            ItemKind::Markdown | ItemKind::Code => read_text_preview(file_path),
            _ => String::new(),
        };
        let has_text = raw_text.trim().len() >= 20;
        let top10 = if has_text {
            first_non_empty_lines(&raw_text, 10)
        } else {
            String::new()
        };

        let stem_name = Path::new(&file_name)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(&file_name);

        // Corpo (1.0x) + 10 primeiras linhas (+1.0x -> peso dobrado 2.0x) + título do arquivo (4.5x).
        let mut doc_tok = tokenize(&raw_text, 1.0);
        if !top10.is_empty() {
            let top10_tok = tokenize(&top10, 1.0);
            merge_terms(&mut doc_tok.terms, &top10_tok.terms, 1.0);
            for (k, v) in top10_tok.surface {
                doc_tok.surface.entry(k).or_insert(v);
            }
        }
        let name_tok = tokenize(stem_name, 4.5);
        merge_terms(&mut doc_tok.terms, &name_tok.terms, 1.0);
        for (k, v) in name_tok.surface {
            doc_tok.surface.entry(k).or_insert(v);
        }

        let (subjects, profiles) = self.build_subject_profiles(semester_id)?;
        let (catalog, _) = load_active_catalog(&self.root);

        // Reforço triplicado se o título ou as 10 primeiras linhas contiverem o nome/código
        // de alguma matéria existente (ou de sua família no catálogo).
        let norm_stem = normalize_lookup_key(stem_name);
        let norm_top10 = normalize_lookup_key(&top10);
        for sub in &subjects {
            let sub_norm = normalize_lookup_key(&sub.name);
            let mut hit_phrase: Option<String> = None;
            if sub_norm.len() >= 3
                && (contains_normalized_phrase(&norm_stem, &sub_norm)
                    || contains_normalized_phrase(&norm_top10, &sub_norm))
            {
                hit_phrase = Some(sub.name.clone());
            } else {
                for fam in match_existing_subjects_to_catalog_family(&sub.name, &catalog) {
                    if let Some(code) = &fam.code {
                        let nc = normalize_lookup_key(code);
                        if contains_normalized_phrase(&norm_top10, &nc)
                            || contains_normalized_phrase(&norm_stem, &nc)
                        {
                            hit_phrase = Some(format!("{} {}", sub.name, code));
                            break;
                        }
                    }
                    let fnm = normalize_lookup_key(&fam.name);
                    if fnm.len() >= 5
                        && (contains_normalized_phrase(&norm_top10, &fnm)
                            || contains_normalized_phrase(&norm_stem, &fnm))
                    {
                        hit_phrase = Some(format!("{} {}", sub.name, fam.name));
                        break;
                    }
                }
            }
            if let Some(phrase) = hit_phrase {
                let boost_tok = tokenize(&phrase, 6.0);
                merge_terms(&mut doc_tok.terms, &boost_tok.terms, 1.0);
                for (k, v) in boost_tok.surface {
                    doc_tok.surface.entry(k).or_insert(v);
                }
            }
        }

        let cls = classify(&doc_tok, &profiles);

        // Estágio 2: o catálogo padrão (mesclado com o local) só é ignorado quando há
        // convergência garantida (`cls.confident`) para um diretório que já existe no semestre.
        // Caso contrário (convergência moderada, fraca ou semestre vazio), sugere as opções mais próximas.
        let suggested_new_subjects = if !cls.confident && !doc_tok.terms.is_empty() {
            let existing_names: Vec<String> = subjects.iter().map(|s| s.name.clone()).collect();
            rank_catalog_candidates(
                &doc_tok,
                stem_name,
                &top10,
                &raw_text,
                &catalog,
                &existing_names,
                3,
            )
        } else {
            vec![]
        };
        let suggested_new_subject = suggested_new_subjects.first().cloned();

        Ok(ParseSuggestion {
            file_path: file_path.to_string_lossy().to_string(),
            file_name,
            kind,
            sha256: sha,
            size,
            has_text,
            suggested_subject_id: cls.subject_id,
            suggested_subject_name: cls.subject_name,
            score: cls.score,
            margin: cls.margin,
            confident: cls.confident,
            reasons: cls.reasons,
            duplicate,
            suggested_new_subject,
            suggested_new_subjects,
        })
    }

    // ---------- Organização em lote (pasta) ----------
    fn collect_folder_files(
        dir: &Path,
        recursive: bool,
        supported: &mut Vec<PathBuf>,
        skipped: &mut usize,
    ) -> CoreResult<()> {
        for entry in fs::read_dir(dir)? {
            let entry = entry?;
            let path = entry.path();
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if name.starts_with('.') {
                continue;
            }
            if path.is_dir() {
                if recursive {
                    Self::collect_folder_files(&path, true, supported, skipped)?;
                }
                continue;
            }
            if !path.is_file() {
                continue;
            }
            if infer_kind_and_mime(name, None).is_some() {
                supported.push(path);
            } else {
                *skipped += 1;
            }
        }
        Ok(())
    }

    /// Lista rapidamente os arquivos suportados de uma pasta (sem extrair texto nem calcular hash),
    /// permitindo ao frontend processar uma fila limitada (ex.: 8 arquivos por vez).
    pub fn scan_folder(&self, folder_path: &Path, recursive: bool) -> CoreResult<FolderScanListing> {
        if !folder_path.is_dir() {
            return Err(CoreError::InvalidInput("A pasta selecionada não existe".into()));
        }
        let mut supported = Vec::new();
        let mut skipped_count = 0usize;
        Self::collect_folder_files(folder_path, recursive, &mut supported, &mut skipped_count)?;
        supported.sort_by(|a, b| {
            a.file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_lowercase()
                .cmp(
                    &b.file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("")
                        .to_lowercase(),
                )
        });
        let file_paths = supported
            .into_iter()
            .map(|p| p.to_string_lossy().to_string())
            .collect();
        Ok(FolderScanListing {
            folder_path: folder_path.to_string_lossy().to_string(),
            file_paths,
            skipped_count,
        })
    }

    /// Lista os arquivos suportados e realiza pré-análise de títulos em lotes de 50:
    /// - Documentos com texto (PDF/Markdown/Código) vêm primeiro, ordenados da maior para a menor familiaridade de título.
    /// - Imagens ficam sempre no final da fila (também ordenadas por familiaridade de título).
    pub fn scan_folder_for_semester(
        &self,
        semester_id: &str,
        folder_path: &Path,
        recursive: bool,
    ) -> CoreResult<FolderScanListing> {
        let raw = self.scan_folder(folder_path, recursive)?;
        let existing_names: Vec<String> = self
            .list_subjects(semester_id)?
            .into_iter()
            .map(|s| s.name)
            .collect();
        let (catalog, _) = load_active_catalog(&self.root);

        let mut text_docs: Vec<(f64, String)> = Vec::new();
        let mut images: Vec<(f64, String)> = Vec::new();

        // Pré-análise em lotes de 50 títulos por vez (zero I/O de conteúdo)
        for chunk in raw.file_paths.chunks(50) {
            for p_str in chunk {
                let p = Path::new(p_str);
                let file_name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
                let stem = p.file_stem().and_then(|n| n.to_str()).unwrap_or(file_name);
                let familiarity = score_title_familiarity(stem, &existing_names, &catalog);
                let is_image = infer_kind_and_mime(file_name, None)
                    .is_some_and(|(k, _, _)| k == ItemKind::Image);
                if is_image {
                    images.push((familiarity, p_str.clone()));
                } else {
                    text_docs.push((familiarity, p_str.clone()));
                }
            }
        }

        let cmp_desc = |a: &(f64, String), b: &(f64, String)| {
            b.0.partial_cmp(&a.0)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.1.to_lowercase().cmp(&b.1.to_lowercase()))
        };
        text_docs.sort_by(cmp_desc);
        images.sort_by(cmp_desc);

        let mut ordered = Vec::with_capacity(text_docs.len() + images.len());
        ordered.extend(text_docs.into_iter().map(|(_, p)| p));
        ordered.extend(images.into_iter().map(|(_, p)| p));

        Ok(FolderScanListing {
            folder_path: raw.folder_path,
            file_paths: ordered,
            skipped_count: raw.skipped_count,
        })
    }

    /// Desfaz uma organização em lote: devolve arquivos movidos à origem (via `safe_move`),
    /// remove itens copiados da biblioteca e apaga matérias criadas que ficaram vazias.
    pub fn undo_batch_action(&self, req: &BatchUndoRequest) -> CoreResult<BatchUndoReport> {
        let mut restored_files = 0usize;
        let mut removed_items = 0usize;
        let mut removed_subjects = 0usize;

        for op in &req.items {
            if let Some(item) = self.get_item(&op.item_id)? {
                if op.moved_file {
                    if let Some(rel) = &item.rel_path {
                        let abs_dest = self.root.join(rel);
                        let orig = Path::new(&op.source_path);
                        if abs_dest.exists() {
                            if let Some(parent) = orig.parent() {
                                let _ = fs::create_dir_all(parent);
                            }
                            if safe_move(&abs_dest, orig).is_ok() {
                                restored_files += 1;
                            }
                        }
                    }
                }
                self.delete_item(&op.item_id)?;
                removed_items += 1;
            }
        }

        for sub_id in &req.created_subject_ids {
            if let Ok(items) = self.list_items(sub_id) {
                if items.is_empty() {
                    self.delete_subject(sub_id)?;
                    removed_subjects += 1;
                }
            }
        }

        Ok(BatchUndoReport {
            restored_files,
            removed_items,
            removed_subjects,
        })
    }

    pub fn analyze_folder(
        &self,
        semester_id: &str,
        folder_path: &Path,
        recursive: bool,
    ) -> CoreResult<BatchScanResult> {
        if !folder_path.is_dir() {
            return Err(CoreError::InvalidInput("A pasta selecionada não existe".into()));
        }
        let mut supported = Vec::new();
        let mut skipped_count = 0usize;
        Self::collect_folder_files(folder_path, recursive, &mut supported, &mut skipped_count)?;
        supported.sort_by(|a, b| {
            a.file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_lowercase()
                .cmp(
                    &b.file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("")
                        .to_lowercase(),
                )
        });

        let total_files = supported.len() + skipped_count;
        let mut suggestions = Vec::with_capacity(supported.len());
        for p in supported {
            match self.analyze_file(semester_id, &p) {
                Ok(sug) => suggestions.push(sug),
                Err(_) => skipped_count += 1,
            }
        }

        Ok(BatchScanResult {
            folder_path: folder_path.to_string_lossy().to_string(),
            total_files,
            skipped_count,
            suggestions,
        })
    }

    // ---------- Pastas novas na raiz da biblioteca ----------
    /// Lista pastas presentes diretamente na raiz da biblioteca (`<Lib>/`) que ainda não
    /// estão registradas como semestres no SQLite (ignorando pastas ocultas como `.tatunotes`).
    pub fn list_untracked_root_folders(&self) -> CoreResult<Vec<UntrackedFolder>> {
        let known_semesters: std::collections::HashSet<String> = self
            .list_semesters()?
            .into_iter()
            .map(|s| s.folder_name.to_lowercase())
            .collect();

        let mut found = Vec::new();
        for entry in fs::read_dir(&self.root)? {
            let entry = entry?;
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if name.starts_with('.') {
                continue;
            }
            if known_semesters.contains(&name.to_lowercase()) {
                continue;
            }
            let mut files = Vec::new();
            let mut skipped = 0usize;
            let _ = Self::collect_folder_files(&path, true, &mut files, &mut skipped);
            found.push(UntrackedFolder {
                folder_name: name.to_string(),
                file_count: files.len(),
            });
        }

        found.sort_by(|a, b| a.folder_name.to_lowercase().cmp(&b.folder_name.to_lowercase()));
        Ok(found)
    }

    fn insert_adopted_subject(&self, semester_id: &str, name: &str, folder_name: &str) -> CoreResult<Subject> {
        let (catalog, _) = load_active_catalog(&self.root);
        let family = match_existing_subjects_to_catalog_family(name, &catalog);
        let (color, icon, keywords) = if let Some(first) = family.first() {
            let mut kw: Vec<String> = Vec::new();
            for entry in &family {
                for a in &entry.aliases {
                    if !kw.iter().any(|x| x.eq_ignore_ascii_case(a)) {
                        kw.push(a.clone());
                    }
                }
                for k in &entry.keywords {
                    if !kw.iter().any(|x| x.eq_ignore_ascii_case(k)) {
                        kw.push(k.clone());
                    }
                }
            }
            (first.color.clone(), first.icon.clone(), kw)
        } else {
            ("#6B7F4E".to_string(), "folha".to_string(), vec![])
        };

        let sub = Subject {
            id: Uuid::new_v4().to_string(),
            semester_id: semester_id.to_string(),
            name: name.trim().to_string(),
            folder_name: folder_name.to_string(),
            color,
            icon,
            keywords,
            created_at: now_ms(),
        };
        let kw_json = serde_json::to_string(&sub.keywords)?;
        self.conn.execute(
            "INSERT INTO subjects(id, semester_id, name, folder_name, color, icon, keywords, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                sub.id,
                sub.semester_id,
                sub.name,
                sub.folder_name,
                sub.color,
                sub.icon,
                kw_json,
                sub.created_at
            ],
        )?;
        Ok(sub)
    }

    /// Adota uma pasta solta encontrada na raiz `<Lib>/<folder_name>`:
    /// - Se `target_semester_id` for `Some(id)`: move a pasta para dentro daquele semestre como uma Matéria e indexa seus arquivos.
    /// - Se `target_semester_id` for `None`: registra a pasta como um novo Semestre e importa suas subpastas como Matérias.
    pub fn adopt_root_folder(
        &self,
        folder_name: &str,
        target_semester_id: Option<&str>,
    ) -> CoreResult<AdoptFolderReport> {
        let clean = folder_name.trim();
        if clean.is_empty() || clean.contains('/') || clean.contains('\\') || clean.starts_with('.') {
            return Err(CoreError::InvalidInput("Nome de pasta inválido".into()));
        }
        let src_dir = self.root.join(clean);
        if !src_dir.is_dir() {
            return Err(CoreError::NotFound(format!("Pasta {clean}")));
        }

        if let Some(sem_id) = target_semester_id {
            let sem = self
                .get_semester(sem_id)?
                .ok_or_else(|| CoreError::NotFound(format!("Semestre {sem_id}")))?;
            let sem_dir = self.root.join(&sem.folder_name);
            fs::create_dir_all(&sem_dir)?;
            let dest_folder = unique_folder_name(&sem_dir, clean, None);
            let dest_dir = sem_dir.join(&dest_folder);
            fs::rename(&src_dir, &dest_dir)?;

            let sub = self.insert_adopted_subject(&sem.id, clean, &dest_folder)?;
            let sync = self.sync_subject_folder(&sub.id)?;
            return Ok(AdoptFolderReport {
                semester_id: sem.id,
                subjects_added: 1,
                files_indexed: sync.added,
            });
        }

        // Importar como novo semestre no lugar atual
        let sem = Semester {
            id: Uuid::new_v4().to_string(),
            name: clean.to_string(),
            folder_name: clean.to_string(),
            created_at: now_ms(),
        };
        self.conn.execute(
            "INSERT INTO semesters(id, name, folder_name, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![sem.id, sem.name, sem.folder_name, sem.created_at],
        )?;

        let mut subjects_added = 0usize;
        let mut files_indexed = 0usize;
        let mut loose_files: Vec<PathBuf> = Vec::new();

        for entry in fs::read_dir(&src_dir)? {
            let entry = entry?;
            let path = entry.path();
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if name.starts_with('.') {
                continue;
            }
            if path.is_dir() {
                let sub = self.insert_adopted_subject(&sem.id, name, name)?;
                let sync = self.sync_subject_folder(&sub.id)?;
                subjects_added += 1;
                files_indexed += sync.added;
            } else if path.is_file() && infer_kind_and_mime(name, None).is_some() {
                loose_files.push(path);
            }
        }

        if !loose_files.is_empty() {
            let geral_folder = unique_folder_name(&src_dir, "Geral", None);
            let geral_dir = src_dir.join(&geral_folder);
            fs::create_dir_all(&geral_dir)?;
            for lf in loose_files {
                if let Some(fname) = lf.file_name() {
                    let _ = safe_move(&lf, &geral_dir.join(fname));
                }
            }
            let sub = self.insert_adopted_subject(&sem.id, "Geral", &geral_folder)?;
            let sync = self.sync_subject_folder(&sub.id)?;
            subjects_added += 1;
            files_indexed += sync.added;
        }

        Ok(AdoptFolderReport {
            semester_id: sem.id,
            subjects_added,
            files_indexed,
        })
    }

    // ---------- Catálogo Padrão & Grafo de Conhecimento (Export / Import / Edit) ----------
    pub fn list_all_subjects(&self) -> CoreResult<Vec<Subject>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, semester_id, name, folder_name, color, icon, keywords, created_at
             FROM subjects ORDER BY name COLLATE NOCASE ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                let kw_json: String = r.get(6)?;
                let keywords: Vec<String> = serde_json::from_str(&kw_json).unwrap_or_default();
                Ok(Subject {
                    id: r.get(0)?,
                    semester_id: r.get(1)?,
                    name: r.get(2)?,
                    folder_name: r.get(3)?,
                    color: r.get(4)?,
                    icon: r.get(5)?,
                    keywords,
                    created_at: r.get(7)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_knowledge_graph(&self) -> CoreResult<KnowledgeGraphData> {
        let (catalog, custom) = load_active_catalog(&self.root);
        let all_local = self.list_all_subjects()?;
        Ok(build_knowledge_graph(&catalog, custom, &all_local))
    }

    /// Salva edições feitas na visualização do Grafo:
    /// - Atualiza `subjects.keywords` no SQLite para quaisquer matérias locais associadas;
    /// - Persiste a entrada editada em `<Lib>/.tatunotes/catalog.json` (mesclando sobre o padrão).
    pub fn upsert_catalog_subject(&self, patch: &CatalogSubjectPatch) -> CoreResult<CatalogSummary> {
        let clean_name = patch.name.trim();
        if clean_name.is_empty() {
            return Err(CoreError::InvalidInput("Nome da matéria vazio".into()));
        }

        // 1) Atualiza keywords locais no SQLite se o patch apontar para matérias criadas pelo usuário
        if let Some(local_kws) = &patch.local_keywords {
            for sub_id in &patch.local_subject_ids {
                if let Some(existing) = self.get_subject(sub_id)? {
                    let kw_json = serde_json::to_string(local_kws)?;
                    self.conn.execute(
                        "UPDATE subjects SET keywords = ?1 WHERE id = ?2",
                        params![kw_json, existing.id],
                    )?;
                }
            }
        }

        // 2) Atualiza override no catálogo local `.tatunotes/catalog.json`
        let path = custom_catalog_path(&self.root);
        let mut custom_cat = fs::read_to_string(&path)
            .ok()
            .and_then(|raw| validate_catalog_json(&raw).ok())
            .unwrap_or_else(|| {
                let (active, _) = load_active_catalog(&self.root);
                SubjectCatalog {
                    schema_version: CATALOG_SCHEMA_VERSION,
                    id: format!("{}-local", active.id),
                    name: format!("{} (Editado)", active.name),
                    institution: active.institution,
                    course: active.course,
                    language: active.language,
                    subjects: vec![],
                }
            });

        let patch_code_norm = patch.code.as_deref().map(normalize_lookup_key);
        let patch_name_norm = normalize_lookup_key(clean_name);

        let updated_entry = CatalogSubject {
            code: patch.code.clone(),
            name: clean_name.to_string(),
            aliases: patch.aliases.clone(),
            semester_hint: None,
            color: "#6B7F4E".to_string(),
            icon: "folha".to_string(),
            keywords: patch.keywords.clone(),
            keyword_weights: patch.keyword_weights.clone(),
            prerequisites: patch.prerequisites.clone(),
        };

        if let Some(pos) = custom_cat.subjects.iter().position(|s| {
            let same_code = patch_code_norm.is_some()
                && s.code.as_deref().map(normalize_lookup_key) == patch_code_norm;
            let same_name = normalize_lookup_key(&s.name) == patch_name_norm;
            same_code || same_name
        }) {
            let prev = &custom_cat.subjects[pos];
            custom_cat.subjects[pos] = CatalogSubject {
                semester_hint: prev.semester_hint,
                color: prev.color.clone(),
                icon: prev.icon.clone(),
                ..updated_entry
            };
        } else {
            // Preserva cor/ícone/semesterHint da entrada padrão se existir
            let (active, _) = load_active_catalog(&self.root);
            let base_match = active.subjects.iter().find(|s| {
                (patch_code_norm.is_some()
                    && s.code.as_deref().map(normalize_lookup_key) == patch_code_norm)
                    || normalize_lookup_key(&s.name) == patch_name_norm
            });
            let mut entry = updated_entry;
            if let Some(bm) = base_match {
                entry.semester_hint = bm.semester_hint;
                entry.color = bm.color.clone();
                entry.icon = bm.icon.clone();
            }
            custom_cat.subjects.push(entry);
        }

        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let pretty = serde_json::to_string_pretty(&custom_cat)?;
        fs::write(&path, pretty.as_bytes())?;
        Ok(self.get_catalog_summary())
    }

    pub fn get_catalog_summary(&self) -> CatalogSummary {
        let (cat, custom) = load_active_catalog(&self.root);
        cat.summary(custom)
    }

    pub fn export_catalog_json(&self) -> CoreResult<String> {
        let (cat, _) = load_active_catalog(&self.root);
        Ok(serde_json::to_string_pretty(&cat)?)
    }

    pub fn import_catalog_json(&self, raw_json: &str) -> CoreResult<CatalogSummary> {
        let cat = validate_catalog_json(raw_json)?;
        let path = custom_catalog_path(&self.root);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let pretty = serde_json::to_string_pretty(&cat)?;
        fs::write(&path, pretty.as_bytes())?;
        Ok(self.get_catalog_summary())
    }

    pub fn reset_catalog(&self) -> CoreResult<CatalogSummary> {
        let path = custom_catalog_path(&self.root);
        if path.exists() {
            fs::remove_file(&path)?;
        }
        Ok(self.get_catalog_summary())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn storage_creates_real_folders_handles_collisions_and_moves() {
        let tmp = tempdir().unwrap();
        let lib = Library::open(tmp.path().to_path_buf()).unwrap();

        let sem = lib.create_semester("2026.1").unwrap();
        assert!(tmp.path().join("2026.1").is_dir());

        let calc = lib
            .create_subject(&sem.id, "Cálculo I", "#6B7F4E", "folha", vec!["integral".into(), "derivada".into()])
            .unwrap();
        let fis = lib
            .create_subject(&sem.id, "Física I", "#C2703D", "sol", vec!["newton".into()])
            .unwrap();
        assert!(tmp.path().join("2026.1").join("Cálculo I").is_dir());

        // Adiciona 2 arquivos com o mesmo nome -> verifica sufixo (2)
        let it1 = lib
            .add_file_from_bytes(&calc.id, "Lista 1.pdf", Some("application/pdf"), b"pdf-a", vec!["Lista".into()])
            .unwrap();
        let it2 = lib
            .add_file_from_bytes(&calc.id, "Lista 1.pdf", Some("application/pdf"), b"pdf-b", vec![])
            .unwrap();
        assert_eq!(it1.rel_path.as_deref(), Some("2026.1/Cálculo I/Lista 1.pdf"));
        assert_eq!(it2.rel_path.as_deref(), Some("2026.1/Cálculo I/Lista 1 (2).pdf"));
        assert!(tmp.path().join("2026.1/Cálculo I/Lista 1 (2).pdf").is_file());

        // Detecção de duplicata SHA-256
        let dup = lib.find_duplicate_by_sha256(it1.sha256.as_deref().unwrap()).unwrap();
        assert!(dup.is_some());
        assert_eq!(dup.unwrap().subject_name, "Cálculo I");

        // Mover item para outra matéria move o arquivo real
        let moved = lib
            .update_item(&it1.id, "Lista Newton", vec!["Prova".into()], &fis.id)
            .unwrap();
        assert_eq!(moved.rel_path.as_deref(), Some("2026.1/Física I/Lista Newton.pdf"));
        assert!(!tmp.path().join("2026.1/Cálculo I/Lista 1.pdf").exists());
        assert!(tmp.path().join("2026.1/Física I/Lista Newton.pdf").is_file());

        // Renomear matéria renomeia a pasta real e mantém itens acessíveis
        let renamed_fis = lib
            .update_subject(&fis.id, "Física Clássica", "#C2703D", "sol", vec!["newton".into()])
            .unwrap();
        assert!(tmp.path().join("2026.1/Física Clássica/Lista Newton.pdf").is_file());
        let reloaded = lib.get_item(&it1.id).unwrap().unwrap();
        assert_eq!(
            reloaded.rel_path.as_deref(),
            Some("2026.1/Física Clássica/Lista Newton.pdf")
        );
        assert_eq!(renamed_fis.folder_name, "Física Clássica");

        // Delete item apaga arquivo real
        lib.delete_item(&it1.id).unwrap();
        assert!(!tmp.path().join("2026.1/Física Clássica/Lista Newton.pdf").exists());
    }

    #[test]
    fn storage_analyze_file_matches_subject_by_filename_and_keywords() {
        let tmp = tempdir().unwrap();
        let lib = Library::open(tmp.path().to_path_buf()).unwrap();
        let sem = lib.create_semester("2026.1").unwrap();
        let calc = lib
            .create_subject(&sem.id, "Cálculo I", "#6B7F4E", "folha", vec!["integral".into(), "derivada".into()])
            .unwrap();
        let _fis = lib
            .create_subject(&sem.id, "Física I", "#C2703D", "sol", vec!["newton".into(), "cinematica".into()])
            .unwrap();

        let src_dir = tempdir().unwrap();
        let sample = src_dir.path().join("exercicios_integral_derivada.png");
        fs::write(&sample, b"fake-png-bytes").unwrap();

        let sug = lib.analyze_file(&sem.id, &sample).unwrap();
        assert_eq!(sug.suggested_subject_id.as_deref(), Some(calc.id.as_str()));
        assert!(sug.confident);
        assert!(sug.duplicate.is_none());

        // Outro semestre NÃO pode interferir na sugestão nem na duplicata do parser
        let sem2 = lib.create_semester("2027.1").unwrap();
        let _bio = lib
            .create_subject(&sem2.id, "Biologia", "#54693E", "folha", vec!["celula".into()])
            .unwrap();
        let sug_other_sem = lib.analyze_file(&sem2.id, &sample).unwrap();
        assert!(sug_other_sem.suggested_subject_id.is_none());
        assert!(sug_other_sem.duplicate.is_none());
    }

    #[test]
    fn storage_markdown_code_and_item_notes_roundtrip() {
        let tmp = tempdir().unwrap();
        let lib = Library::open(tmp.path().to_path_buf()).unwrap();
        let sem = lib.create_semester("2026.1").unwrap();
        let alg = lib
            .create_subject(&sem.id, "Algoritmos", "#6B7F4E", "folha", vec!["python".into(), "recursao".into()])
            .unwrap();
        let _fis = lib
            .create_subject(&sem.id, "Física I", "#C2703D", "sol", vec!["newton".into()])
            .unwrap();

        // Nota markdown criada no disco + editada
        let note = lib
            .create_markdown_note(&alg.id, "Resumo Aula 1", "# Recursão\nExemplo em python.", vec!["Resumo".into()])
            .unwrap();
        assert_eq!(note.kind, ItemKind::Markdown);
        assert!(tmp.path().join("2026.1/Algoritmos/Resumo Aula 1.md").is_file());
        assert_eq!(lib.read_item_text(&note.id).unwrap(), "# Recursão\nExemplo em python.");

        lib.save_item_text(&note.id, "# Recursão\nAtualizado com árvore binária.").unwrap();
        assert_eq!(lib.read_item_text(&note.id).unwrap(), "# Recursão\nAtualizado com árvore binária.");

        // Notas abaixo do item (ex.: em um PDF ou vídeo)
        let yt = lib.add_youtube(&alg.id, "dQw4w9WgXcQ", "Aula de Grafos").unwrap();
        lib.save_item_notes(&yt.id, "Revisar BFS no minuto 12:30").unwrap();
        assert_eq!(lib.get_item(&yt.id).unwrap().unwrap().notes, "Revisar BFS no minuto 12:30");

        // Arquivo .py classificado pelo parser via conteúdo UTF-8
        let src_dir = tempdir().unwrap();
        let py_file = src_dir.path().join("exercicio.py");
        fs::write(&py_file, "def fatorial(n):\n    # exemplo de recursao em python\n    return 1 if n <= 1 else n * fatorial(n-1)\n").unwrap();
        let sug = lib.analyze_file(&sem.id, &py_file).unwrap();
        assert_eq!(sug.kind, ItemKind::Code);
        assert!(sug.has_text);
        assert_eq!(sug.suggested_subject_id.as_deref(), Some(alg.id.as_str()));
    }

    #[test]
    fn storage_syncs_subject_folder_and_supports_json_and_latex() {
        let tmp = tempdir().unwrap();
        let lib = Library::open(tmp.path().to_path_buf()).unwrap();
        let sem = lib.create_semester("2026.1").unwrap();
        let sub = lib
            .create_subject(&sem.id, "Compiladores", "#6B7F4E", "folha", vec![])
            .unwrap();
        let sub_dir = tmp.path().join("2026.1").join("Compiladores");

        // Item criado pelo app + YouTube (sem arquivo)
        let app_note = lib.create_markdown_note(&sub.id, "Apagavel", "oi", vec![]).unwrap();
        let yt = lib.add_youtube(&sub.id, "dQw4w9WgXcQ", "Aula 1").unwrap();

        // Usuário joga .json e .tex direto na pasta e apaga Apagavel.md no Explorer
        fs::write(sub_dir.join("gramatica.json"), r#"{"tokens": ["ID", "NUM"]}"#).unwrap();
        fs::write(sub_dir.join("artigo.tex"), r"\documentclass{article}\begin{document}$E=mc^2$\end{document}").unwrap();
        fs::remove_file(sub_dir.join("Apagavel.md")).unwrap();

        let report = lib.sync_subject_folder(&sub.id).unwrap();
        assert_eq!(report.added, 2);
        assert_eq!(report.removed, 1);

        // Segunda chamada sem mudanças -> no-op
        let report2 = lib.sync_subject_folder(&sub.id).unwrap();
        assert_eq!(report2.added, 0);
        assert_eq!(report2.removed, 0);

        let items = lib.list_items(&sub.id).unwrap();
        assert_eq!(items.len(), 3); // gramatica.json + artigo.tex + youtube
        assert!(items.iter().any(|i| i.id == yt.id));
        assert!(!items.iter().any(|i| i.id == app_note.id));

        let json_item = items.iter().find(|i| i.name == "gramatica").unwrap();
        assert_eq!(json_item.kind, ItemKind::Code);
        assert!(lib.read_item_snippet(&json_item.id, 128).unwrap().contains("tokens"));
    }

    #[test]
    fn storage_catalog_enriches_empty_subject_and_suggests_new_subject() {
        let tmp = tempdir().unwrap();
        let lib = Library::open(tmp.path().to_path_buf()).unwrap();
        let sem = lib.create_semester("2026.2").unwrap();

        // 1) Semestre vazio -> analisa arquivo de Banco de Dados -> sugere criar "Fundamentos de Bancos de Dados"
        let src_dir = tempdir().unwrap();
        let sql_doc = src_dir.path().join("lista_fbd.md");
        fs::write(
            &sql_doc,
            "# CK0443 Fundamentos de Bancos de Dados\nModelo entidade relacionamento, normalização 1fn 2fn 3fn bcnf, álgebra relacional, chave primária, chave estrangeira, sql join.\n",
        )
        .unwrap();
        let sug_empty = lib.analyze_file(&sem.id, &sql_doc).unwrap();
        assert!(sug_empty.suggested_subject_id.is_none());
        let new_sub = sug_empty
            .suggested_new_subject
            .expect("esperava sugestão de nova matéria do catálogo padrão");
        assert_eq!(new_sub.name, "Fundamentos de Bancos de Dados");
        assert!(!new_sub.keywords.is_empty());

        // 2) Arquivo genérico sem relação -> não inventa matéria
        let generic_doc = src_dir.path().join("boleto_luz.txt");
        fs::write(&generic_doc, "Fatura mensal de energia elétrica vencimento código de barras pagamento").unwrap();
        let sug_gen = lib.analyze_file(&sem.id, &generic_doc).unwrap();
        assert!(sug_gen.suggested_new_subject.is_none());

        // 3) Matéria criada apenas com sigla ("FBD"), sem keywords e sem arquivos -> enriquecida pelo catálogo
        let fbd = lib
            .create_subject(&sem.id, "FBD", "#6B7F4E", "folha", vec![])
            .unwrap();
        let _fis = lib
            .create_subject(&sem.id, "Física I", "#C2703D", "sol", vec![])
            .unwrap();
        let sug_enriched = lib.analyze_file(&sem.id, &sql_doc).unwrap();
        assert_eq!(sug_enriched.suggested_subject_id.as_deref(), Some(fbd.id.as_str()));
        assert!(sug_enriched.confident);
        assert!(sug_enriched.suggested_new_subject.is_none());
    }

    #[test]
    fn storage_catalog_import_export_reset_roundtrip() {
        let tmp = tempdir().unwrap();
        let lib = Library::open(tmp.path().to_path_buf()).unwrap();
        let summary_default = lib.get_catalog_summary();
        assert!(!summary_default.custom);
        assert!(summary_default.subject_count >= 100);

        let exported = lib.export_catalog_json().unwrap();
        assert!(exported.contains("Fundamentos de Bancos de Dados"));

        let custom_json = r#"{
            "schemaVersion": 1,
            "id": "custom-med",
            "name": "Medicina Custom",
            "institution": "Teste",
            "course": "Medicina",
            "language": "pt-BR",
            "subjects": [
                {
                    "code": "MED01",
                    "name": "Anatomia Humana",
                    "aliases": ["ANAT", "MED01"],
                    "keywords": ["osteologia", "miologia", "sistema nervoso", "anatomia", "músculo", "osso"]
                }
            ]
        }"#;
        let summary_custom = lib.import_catalog_json(custom_json).unwrap();
        assert!(summary_custom.custom);
        assert!(
            summary_custom.subject_count >= 100,
            "catálogo local deve mesclar sobre o padrão sem descartá-lo"
        );

        let sem = lib.create_semester("2026.2").unwrap();
        let src_dir = tempdir().unwrap();
        // Local customizado tem prioridade e funciona
        let doc = src_dir.path().join("resumo_anatomia.md");
        fs::write(&doc, "Resumo de Anatomia Humana: osteologia, miologia, osso e músculo.").unwrap();
        let sug = lib.analyze_file(&sem.id, &doc).unwrap();
        assert_eq!(
            sug.suggested_new_subject.as_ref().map(|s| s.name.as_str()),
            Some("Anatomia Humana")
        );

        // E o padrão UFC continua ativo mesmo com catálogo local importado
        let ufc_doc = src_dir.path().join("lista_01.md");
        let filler = "Texto geral de aula exemplo observacao importante aluno turma semestre atividade ".repeat(40);
        fs::write(
            &ufc_doc,
            format!("{filler}\nSQL, normalização 1fn 2fn 3fn bcnf, modelo relacional, chave primária, chave estrangeira, álgebra relacional, join.\n"),
        )
        .unwrap();
        let sug_ufc = lib.analyze_file(&sem.id, &ufc_doc).unwrap();
        assert_eq!(
            sug_ufc.suggested_new_subject.as_ref().map(|s| s.name.as_str()),
            Some("Fundamentos de Bancos de Dados")
        );
        assert!(!sug_ufc.suggested_new_subjects.is_empty());

        let reset = lib.reset_catalog().unwrap();
        assert!(!reset.custom);
        assert!(reset.subject_count >= 100);
    }

    #[test]
    fn storage_analyze_folder_scans_supported_and_skips_unsupported() {
        let tmp = tempdir().unwrap();
        let lib = Library::open(tmp.path().to_path_buf()).unwrap();
        let sem = lib.create_semester("2026.2").unwrap();
        let _calc = lib
            .create_subject(&sem.id, "Cálculo I", "#6B7F4E", "folha", vec!["integral".into(), "derivada".into()])
            .unwrap();

        let inbox = tempdir().unwrap();
        fs::write(inbox.path().join("lista_derivadas.md"), "Lista de integral definida e derivada parcial").unwrap();
        fs::write(
            inbox.path().join("fbd_normalizacao.txt"),
            "CK0443 SQL normalização 1fn 2fn 3fn bcnf chave primária chave estrangeira álgebra relacional",
        )
        .unwrap();
        fs::write(inbox.path().join("instalador.exe"), b"binary").unwrap();
        fs::create_dir_all(inbox.path().join("sub")).unwrap();
        fs::write(inbox.path().join("sub").join("nested.md"), "Nota em subpasta sobre dijkstra bfs grafos").unwrap();

        // Não recursivo: 2 suportados + 1 ignorado (.exe)
        let res_flat = lib.analyze_folder(&sem.id, inbox.path(), false).unwrap();
        assert_eq!(res_flat.suggestions.len(), 2);
        assert_eq!(res_flat.skipped_count, 1);
        assert_eq!(res_flat.total_files, 3);
        let fbd_sug = res_flat
            .suggestions
            .iter()
            .find(|s| s.file_name == "fbd_normalizacao.txt")
            .unwrap();
        assert_eq!(
            fbd_sug.suggested_new_subject.as_ref().map(|s| s.name.as_str()),
            Some("Fundamentos de Bancos de Dados")
        );

        // Recursivo: inclui nested.md da subpasta
        let res_rec = lib.analyze_folder(&sem.id, inbox.path(), true).unwrap();
        assert_eq!(res_rec.suggestions.len(), 3);
        assert_eq!(res_rec.skipped_count, 1);

        // Listagem rápida (sem extração) retorna os mesmos 2 arquivos no modo plano
        let listing = lib.scan_folder(inbox.path(), false).unwrap();
        assert_eq!(listing.file_paths.len(), 2);
        assert_eq!(listing.skipped_count, 1);

        // Pré-análise de títulos coloca imagens no final e ordena por familiaridade
        fs::write(inbox.path().join("foto_quadro.png"), b"png").unwrap();
        fs::write(inbox.path().join("anotacoes_gerais.md"), "texto generico").unwrap();
        let prioritized = lib.scan_folder_for_semester(&sem.id, inbox.path(), false).unwrap();
        assert!(
            prioritized.file_paths.last().unwrap().ends_with("foto_quadro.png"),
            "imagens devem ficar no final da fila"
        );
        let fbd_pos = prioritized
            .file_paths
            .iter()
            .position(|p| p.ends_with("fbd_normalizacao.txt"))
            .unwrap();
        let gen_pos = prioritized
            .file_paths
            .iter()
            .position(|p| p.ends_with("anotacoes_gerais.md"))
            .unwrap();
        assert!(fbd_pos < gen_pos, "título familiar (fbd) deve vir antes de título genérico");
    }

    #[test]
    fn storage_family_folder_and_batch_undo_work() {
        let tmp = tempdir().unwrap();
        let lib = Library::open(tmp.path().to_path_buf()).unwrap();
        let sem = lib.create_semester("2026.2").unwrap();

        // Pasta existente "Métodos" deve representar Métodos Numéricos I e II
        let metodos = lib
            .create_subject(&sem.id, "Métodos", "#6B7F4E", "folha", vec![])
            .unwrap();
        let _redes = lib
            .create_subject(&sem.id, "Redes I", "#5E7275", "onda", vec![])
            .unwrap();

        let src_dir = tempdir().unwrap();
        let mn_doc = src_dir.path().join("lista_runge_kutta.md");
        fs::write(
            &mn_doc,
            "CK0048 Métodos Numéricos II\nIntegração numérica regra de simpson método de euler runge-kutta diferenças finitas.\n",
        )
        .unwrap();
        let sug = lib.analyze_file_batch(&sem.id, &mn_doc).unwrap();
        assert_eq!(sug.suggested_subject_id.as_deref(), Some(metodos.id.as_str()));
        assert!(sug.confident, "pasta 'Métodos' deveria absorver documentos de Métodos Numéricos I/II");
        assert!(sug.suggested_new_subjects.is_empty());

        // Testar undo de lote (move arquivo + cria nova matéria -> desfaz tudo)
        let new_sub = lib
            .create_subject(&sem.id, "Compiladores", "#C2703D", "sol", vec![])
            .unwrap();
        let movable = src_dir.path().join("aula_comp.md");
        fs::write(&movable, "Análise léxica e sintática AST").unwrap();
        let item = lib
            .add_file_from_path(&new_sub.id, &movable, true, None, vec![])
            .unwrap();
        assert!(!movable.exists());

        let report = lib
            .undo_batch_action(&BatchUndoRequest {
                items: vec![crate::models::UndoItemOp {
                    item_id: item.id,
                    source_path: movable.to_string_lossy().to_string(),
                    moved_file: true,
                }],
                created_subject_ids: vec![new_sub.id.clone()],
            })
            .unwrap();
        assert_eq!(report.restored_files, 1);
        assert_eq!(report.removed_items, 1);
        assert_eq!(report.removed_subjects, 1);
        assert!(movable.exists(), "arquivo movido deveria ter sido devolvido à origem");
        assert!(lib.get_subject(&new_sub.id).unwrap().is_none());
    }

    #[test]
    fn storage_detects_and_adopts_untracked_root_folders() {
        let tmp = tempdir().unwrap();
        let lib = Library::open(tmp.path().to_path_buf()).unwrap();
        let sem = lib.create_semester("2026.1").unwrap();

        // Usuário coloca duas pastas soltas na raiz da biblioteca
        let loose_sub = tmp.path().join("FBD");
        fs::create_dir_all(&loose_sub).unwrap();
        fs::write(loose_sub.join("aula1.md"), "# SQL e Normalização").unwrap();

        let loose_sem = tmp.path().join("2026.2");
        fs::create_dir_all(loose_sem.join("Compiladores")).unwrap();
        fs::write(loose_sem.join("Compiladores").join("lexico.md"), "# Análise Léxica").unwrap();

        let untracked = lib.list_untracked_root_folders().unwrap();
        assert_eq!(untracked.len(), 2);
        assert!(untracked.iter().any(|f| f.folder_name == "FBD" && f.file_count == 1));
        assert!(untracked.iter().any(|f| f.folder_name == "2026.2" && f.file_count == 1));

        // 1) Alocar "FBD" dentro do semestre 2026.1
        let rep1 = lib.adopt_root_folder("FBD", Some(&sem.id)).unwrap();
        assert_eq!(rep1.semester_id, sem.id);
        assert_eq!(rep1.subjects_added, 1);
        assert_eq!(rep1.files_indexed, 1);
        assert!(!tmp.path().join("FBD").exists());
        assert!(tmp.path().join("2026.1").join("FBD").join("aula1.md").is_file());

        // 2) Importar "2026.2" como novo semestre
        let rep2 = lib.adopt_root_folder("2026.2", None).unwrap();
        assert_eq!(rep2.subjects_added, 1);
        assert_eq!(rep2.files_indexed, 1);
        assert!(lib.list_untracked_root_folders().unwrap().is_empty());
    }

    #[test]
    fn storage_knowledge_graph_deduplicates_local_and_persists_edits() {
        let tmp = tempdir().unwrap();
        let lib = Library::open(tmp.path().to_path_buf()).unwrap();
        let sem = lib.create_semester("2026.2").unwrap();
        let fbd = lib
            .create_subject(
                &sem.id,
                "FBD",
                "#6B7F4E",
                "folha",
                vec!["normalização".into(), "meu_termo_exclusivo".into()],
            )
            .unwrap();

        let graph = lib.get_knowledge_graph().unwrap();
        assert!(graph.subjects.len() >= 146);
        assert!(!graph.prereq_edges.is_empty());

        let fbd_node = graph
            .subjects
            .iter()
            .find(|s| s.code.as_deref() == Some("CK0443"))
            .unwrap();
        assert!(fbd_node.is_local);
        assert!(fbd_node.local_subject_ids.contains(&fbd.id));

        // "normalização" (local) já existe no default -> deve aparecer 1 única aresta com origin == "local_override" e peso >= 4.0
        let norm_stem = tokenize("normalizacao", 1.0).terms.keys().next().unwrap().clone();
        let norm_term_id = format!("term:{norm_stem}");
        let norm_edges: Vec<_> = graph
            .term_edges
            .iter()
            .filter(|e| e.target == fbd_node.id && e.source == norm_term_id)
            .collect();
        assert_eq!(norm_edges.len(), 1, "não deve duplicar stem entre local e default");
        assert_eq!(norm_edges[0].origin, "local_override");
        assert!(norm_edges[0].weight >= 4.0);

        // Editar peso customizado e termo via upsert_catalog_subject
        let mut weights = HashMap::new();
        weights.insert("sql".to_string(), 5.5);
        let summary = lib
            .upsert_catalog_subject(&CatalogSubjectPatch {
                code: fbd_node.code.clone(),
                name: fbd_node.name.clone(),
                aliases: fbd_node.aliases.clone(),
                keywords: fbd_node.keywords.clone(),
                keyword_weights: weights,
                prerequisites: fbd_node.prerequisites.clone(),
                local_subject_ids: vec![fbd.id.clone()],
                local_keywords: Some(vec!["normalização".into(), "meu_termo_exclusivo".into(), "chave_extra".into()]),
            })
            .unwrap();
        assert!(summary.custom);

        let updated_sub = lib.get_subject(&fbd.id).unwrap().unwrap();
        assert!(updated_sub.keywords.contains(&"chave_extra".to_string()));

        let graph2 = lib.get_knowledge_graph().unwrap();
        let sql_edge = graph2
            .term_edges
            .iter()
            .find(|e| e.target == fbd_node.id && e.source == "term:sql")
            .unwrap();
        assert!((sql_edge.weight - 5.5).abs() < 0.01);
    }
}
