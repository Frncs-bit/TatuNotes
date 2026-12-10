use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use webfacul_core::{
    AdoptFolderReport, BatchScanResult, BatchUndoReport, BatchUndoRequest, CatalogSubjectPatch,
    CatalogSummary, FolderScanListing, Item, KnowledgeGraphData, Library, ParseSuggestion,
    Semester, Subject, SyncReport, UntrackedFolder,
};

struct AppState {
    library: Mutex<Option<Library>>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppConfig {
    library_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LibraryStatus {
    ready: bool,
    path: Option<String>,
    missing: bool,
}

fn config_file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("config.json"))
}

fn load_config(app: &AppHandle) -> AppConfig {
    config_file(app)
        .ok()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_config(app: &AppHandle, cfg: &AppConfig) -> Result<(), String> {
    let path = config_file(app)?;
    let data = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(path, data).map_err(|e| e.to_string())
}

fn with_lib<T>(state: &State<AppState>, f: impl FnOnce(&Library) -> webfacul_core::CoreResult<T>) -> Result<T, String> {
    let guard = state.library.lock().map_err(|_| "Estado interno indisponível".to_string())?;
    let lib = guard
        .as_ref()
        .ok_or_else(|| "Biblioteca ainda não configurada".to_string())?;
    f(lib).map_err(|e| e.to_string())
}

// ---------- Biblioteca / First-Run Wizard (F2) ----------
#[tauri::command]
fn get_library_status(app: AppHandle, state: State<AppState>) -> Result<LibraryStatus, String> {
    let mut guard = state.library.lock().map_err(|_| "Estado interno indisponível".to_string())?;
    if let Some(lib) = guard.as_ref() {
        let p = lib.root().to_path_buf();
        if p.exists() {
            return Ok(LibraryStatus {
                ready: true,
                path: Some(p.to_string_lossy().to_string()),
                missing: false,
            });
        }
        *guard = None;
        return Ok(LibraryStatus {
            ready: false,
            path: Some(p.to_string_lossy().to_string()),
            missing: true,
        });
    }

    let cfg = load_config(&app);
    let Some(saved_path) = cfg.library_path else {
        return Ok(LibraryStatus {
            ready: false,
            path: None,
            missing: false,
        });
    };

    let p = PathBuf::from(&saved_path);
    if !p.exists() {
        return Ok(LibraryStatus {
            ready: false,
            path: Some(saved_path),
            missing: true,
        });
    }

    let lib = Library::open(p).map_err(|e| e.to_string())?;
    *guard = Some(lib);
    Ok(LibraryStatus {
        ready: true,
        path: Some(saved_path),
        missing: false,
    })
}

#[tauri::command]
fn set_library_path(app: AppHandle, state: State<AppState>, path: String) -> Result<LibraryStatus, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Escolha uma pasta válida".into());
    }
    let pb = PathBuf::from(trimmed);
    let lib = Library::open(pb.clone()).map_err(|e| e.to_string())?;
    save_config(
        &app,
        &AppConfig {
            library_path: Some(trimmed.to_string()),
        },
    )?;
    let mut guard = state.library.lock().map_err(|_| "Estado interno indisponível".to_string())?;
    *guard = Some(lib);
    Ok(LibraryStatus {
        ready: true,
        path: Some(trimmed.to_string()),
        missing: false,
    })
}

// ---------- Meta ----------
#[tauri::command]
fn get_meta(state: State<AppState>, key: String) -> Result<Option<String>, String> {
    with_lib(&state, |lib| lib.get_meta(&key))
}

#[tauri::command]
fn set_meta(state: State<AppState>, key: String, value: Option<String>) -> Result<(), String> {
    with_lib(&state, |lib| lib.set_meta(&key, value.as_deref()))
}

// ---------- Semestres ----------
#[tauri::command]
fn list_semesters(state: State<AppState>) -> Result<Vec<Semester>, String> {
    with_lib(&state, |lib| lib.list_semesters())
}

#[tauri::command]
fn get_semester(state: State<AppState>, id: String) -> Result<Option<Semester>, String> {
    with_lib(&state, |lib| lib.get_semester(&id))
}

#[tauri::command]
fn create_semester(state: State<AppState>, name: String) -> Result<Semester, String> {
    with_lib(&state, |lib| lib.create_semester(&name))
}

#[tauri::command]
fn rename_semester(state: State<AppState>, id: String, name: String) -> Result<Semester, String> {
    with_lib(&state, |lib| lib.rename_semester(&id, &name))
}

#[tauri::command]
fn delete_semester(state: State<AppState>, id: String) -> Result<(), String> {
    with_lib(&state, |lib| lib.delete_semester(&id))
}

#[tauri::command]
fn count_items_in_semester(state: State<AppState>, semester_id: String) -> Result<i64, String> {
    with_lib(&state, |lib| lib.count_items_in_semester(&semester_id))
}

// ---------- Matérias ----------
#[tauri::command]
fn list_subjects(state: State<AppState>, semester_id: String) -> Result<Vec<Subject>, String> {
    with_lib(&state, |lib| lib.list_subjects(&semester_id))
}

#[tauri::command]
fn get_subject(state: State<AppState>, id: String) -> Result<Option<Subject>, String> {
    with_lib(&state, |lib| lib.get_subject(&id))
}

#[tauri::command]
fn create_subject(
    state: State<AppState>,
    semester_id: String,
    name: String,
    color: String,
    icon: String,
    keywords: Vec<String>,
) -> Result<Subject, String> {
    with_lib(&state, |lib| {
        lib.create_subject(&semester_id, &name, &color, &icon, keywords)
    })
}

#[tauri::command]
fn update_subject(
    state: State<AppState>,
    id: String,
    name: String,
    color: String,
    icon: String,
    keywords: Vec<String>,
) -> Result<Subject, String> {
    with_lib(&state, |lib| lib.update_subject(&id, &name, &color, &icon, keywords))
}

#[tauri::command]
fn delete_subject(state: State<AppState>, id: String) -> Result<(), String> {
    with_lib(&state, |lib| lib.delete_subject(&id))
}

// ---------- Itens ----------
#[tauri::command]
fn list_items(state: State<AppState>, subject_id: String) -> Result<Vec<Item>, String> {
    with_lib(&state, |lib| lib.list_items(&subject_id))
}

#[tauri::command]
fn get_item(state: State<AppState>, id: String) -> Result<Option<Item>, String> {
    with_lib(&state, |lib| lib.get_item(&id))
}

#[tauri::command]
fn list_all_tags(state: State<AppState>) -> Result<Vec<String>, String> {
    with_lib(&state, |lib| lib.list_all_tags())
}

#[tauri::command]
fn add_file_from_path(
    state: State<AppState>,
    subject_id: String,
    source_path: String,
    move_file: bool,
    custom_name: Option<String>,
    tags: Vec<String>,
) -> Result<Item, String> {
    with_lib(&state, |lib| {
        lib.add_file_from_path(
            &subject_id,
            Path::new(&source_path),
            move_file,
            custom_name.as_deref(),
            tags,
        )
    })
}

#[tauri::command]
fn add_file_from_bytes(
    state: State<AppState>,
    subject_id: String,
    file_name: String,
    mime_hint: Option<String>,
    bytes: Vec<u8>,
    tags: Vec<String>,
) -> Result<Item, String> {
    with_lib(&state, |lib| {
        lib.add_file_from_bytes(&subject_id, &file_name, mime_hint.as_deref(), &bytes, tags)
    })
}

#[tauri::command]
fn add_youtube(
    state: State<AppState>,
    subject_id: String,
    youtube_id: String,
    name: String,
) -> Result<Item, String> {
    with_lib(&state, |lib| lib.add_youtube(&subject_id, &youtube_id, &name))
}

#[tauri::command]
fn update_item(
    state: State<AppState>,
    id: String,
    name: String,
    tags: Vec<String>,
    subject_id: String,
) -> Result<Item, String> {
    with_lib(&state, |lib| lib.update_item(&id, &name, tags, &subject_id))
}

#[tauri::command]
fn delete_item(state: State<AppState>, id: String) -> Result<(), String> {
    with_lib(&state, |lib| lib.delete_item(&id))
}

#[tauri::command]
fn create_markdown_note(
    state: State<AppState>,
    subject_id: String,
    name: String,
    content: String,
    tags: Vec<String>,
) -> Result<Item, String> {
    with_lib(&state, |lib| lib.create_markdown_note(&subject_id, &name, &content, tags))
}

#[tauri::command]
fn read_item_text(state: State<AppState>, item_id: String) -> Result<String, String> {
    with_lib(&state, |lib| lib.read_item_text(&item_id))
}

#[tauri::command]
fn read_item_snippet(state: State<AppState>, item_id: String, max_bytes: usize) -> Result<String, String> {
    with_lib(&state, |lib| lib.read_item_snippet(&item_id, max_bytes))
}

#[tauri::command]
fn sync_subject_folder(state: State<AppState>, subject_id: String) -> Result<SyncReport, String> {
    with_lib(&state, |lib| lib.sync_subject_folder(&subject_id))
}

#[tauri::command]
fn save_item_text(state: State<AppState>, item_id: String, content: String) -> Result<Item, String> {
    with_lib(&state, |lib| lib.save_item_text(&item_id, &content))
}

#[tauri::command]
fn save_item_notes(state: State<AppState>, item_id: String, notes: String) -> Result<(), String> {
    with_lib(&state, |lib| lib.save_item_notes(&item_id, &notes))
}

#[tauri::command]
fn save_thumb(state: State<AppState>, item_id: String, bytes: Vec<u8>) -> Result<(), String> {
    with_lib(&state, |lib| lib.save_thumb(&item_id, &bytes))
}

#[tauri::command]
fn resolve_item_path(state: State<AppState>, item_id: String) -> Result<Option<String>, String> {
    with_lib(&state, |lib| {
        Ok(lib
            .resolve_item_path(&item_id)?
            .map(|p| p.to_string_lossy().to_string()))
    })
}

#[tauri::command]
fn resolve_thumb_path(state: State<AppState>, item_id: String) -> Result<Option<String>, String> {
    with_lib(&state, |lib| {
        Ok(lib
            .resolve_thumb_path(&item_id)?
            .map(|p| p.to_string_lossy().to_string()))
    })
}

#[tauri::command]
fn read_item_bytes(state: State<AppState>, item_id: String) -> Result<Vec<u8>, String> {
    let path = with_lib(&state, |lib| lib.resolve_item_path(&item_id))?
        .ok_or_else(|| "Arquivo não encontrado".to_string())?;
    fs::read(path).map_err(|e| e.to_string())
}

// ---------- Recentes ----------
#[tauri::command]
fn push_recent(state: State<AppState>, item_id: String) -> Result<(), String> {
    with_lib(&state, |lib| lib.push_recent(&item_id))
}

#[tauri::command]
fn get_recent(state: State<AppState>) -> Result<Vec<Item>, String> {
    with_lib(&state, |lib| lib.get_recent())
}

// ---------- Parser (F6) & Catálogo Padrão ----------
#[tauri::command]
async fn analyze_file(
    state: State<'_, AppState>,
    semester_id: String,
    file_path: String,
) -> Result<ParseSuggestion, String> {
    with_lib(&state, |lib| lib.analyze_file(&semester_id, Path::new(&file_path)))
}

#[tauri::command]
async fn analyze_file_batch(
    state: State<'_, AppState>,
    semester_id: String,
    file_path: String,
) -> Result<ParseSuggestion, String> {
    with_lib(&state, |lib| lib.analyze_file_batch(&semester_id, Path::new(&file_path)))
}

#[tauri::command]
async fn scan_folder(
    state: State<'_, AppState>,
    semester_id: String,
    folder_path: String,
    recursive: bool,
) -> Result<FolderScanListing, String> {
    with_lib(&state, |lib| {
        lib.scan_folder_for_semester(&semester_id, Path::new(&folder_path), recursive)
    })
}

#[tauri::command]
async fn undo_batch_action(
    state: State<'_, AppState>,
    request: BatchUndoRequest,
) -> Result<BatchUndoReport, String> {
    with_lib(&state, |lib| lib.undo_batch_action(&request))
}

#[tauri::command]
async fn analyze_folder(
    state: State<'_, AppState>,
    semester_id: String,
    folder_path: String,
    recursive: bool,
) -> Result<BatchScanResult, String> {
    with_lib(&state, |lib| {
        lib.analyze_folder(&semester_id, Path::new(&folder_path), recursive)
    })
}

#[tauri::command]
async fn list_untracked_root_folders(state: State<'_, AppState>) -> Result<Vec<UntrackedFolder>, String> {
    with_lib(&state, |lib| lib.list_untracked_root_folders())
}

#[tauri::command]
async fn adopt_root_folder(
    state: State<'_, AppState>,
    folder_name: String,
    semester_id: Option<String>,
) -> Result<AdoptFolderReport, String> {
    with_lib(&state, |lib| lib.adopt_root_folder(&folder_name, semester_id.as_deref()))
}

#[tauri::command]
async fn get_knowledge_graph(state: State<'_, AppState>) -> Result<KnowledgeGraphData, String> {
    with_lib(&state, |lib| lib.get_knowledge_graph())
}

#[tauri::command]
async fn upsert_catalog_subject(
    state: State<'_, AppState>,
    patch: CatalogSubjectPatch,
) -> Result<CatalogSummary, String> {
    with_lib(&state, |lib| lib.upsert_catalog_subject(&patch))
}

#[tauri::command]
fn get_catalog_summary(state: State<AppState>) -> Result<CatalogSummary, String> {
    with_lib(&state, |lib| Ok(lib.get_catalog_summary()))
}

#[tauri::command]
fn export_catalog_json(state: State<AppState>) -> Result<String, String> {
    with_lib(&state, |lib| lib.export_catalog_json())
}

#[tauri::command]
fn import_catalog_json(state: State<AppState>, raw_json: String) -> Result<CatalogSummary, String> {
    with_lib(&state, |lib| lib.import_catalog_json(&raw_json))
}

#[tauri::command]
fn reset_catalog(state: State<AppState>) -> Result<CatalogSummary, String> {
    with_lib(&state, |lib| lib.reset_catalog())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                if let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../icons/128x128.png")) {
                    let _ = win.set_icon(icon);
                }
            }
            Ok(())
        })
        .manage(AppState {
            library: Mutex::new(None),
        })
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            get_library_status,
            set_library_path,
            get_meta,
            set_meta,
            list_semesters,
            get_semester,
            create_semester,
            rename_semester,
            delete_semester,
            count_items_in_semester,
            list_subjects,
            get_subject,
            create_subject,
            update_subject,
            delete_subject,
            list_items,
            get_item,
            list_all_tags,
            add_file_from_path,
            add_file_from_bytes,
            add_youtube,
            update_item,
            delete_item,
            create_markdown_note,
            read_item_text,
            read_item_snippet,
            sync_subject_folder,
            save_item_text,
            save_item_notes,
            save_thumb,
            resolve_item_path,
            resolve_thumb_path,
            read_item_bytes,
            push_recent,
            get_recent,
            analyze_file,
            analyze_file_batch,
            scan_folder,
            undo_batch_action,
            analyze_folder,
            list_untracked_root_folders,
            adopt_root_folder,
            get_knowledge_graph,
            upsert_catalog_subject,
            get_catalog_summary,
            export_catalog_json,
            import_catalog_json,
            reset_catalog,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar Webfacul");
}
