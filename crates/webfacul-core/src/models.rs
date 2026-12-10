use std::collections::HashMap;
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("Erro de banco de dados: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("Erro de arquivo/pasta: {0}")]
    Io(#[from] std::io::Error),
    #[error("Erro de serialização: {0}")]
    Json(#[from] serde_json::Error),
    #[error("Registro não encontrado: {0}")]
    NotFound(String),
    #[error("Entrada inválida: {0}")]
    InvalidInput(String),
}

pub type CoreResult<T> = Result<T, CoreError>;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ItemKind {
    Pdf,
    Image,
    Youtube,
    Markdown,
    Code,
}

impl ItemKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            ItemKind::Pdf => "pdf",
            ItemKind::Image => "image",
            ItemKind::Youtube => "youtube",
            ItemKind::Markdown => "markdown",
            ItemKind::Code => "code",
        }
    }

    pub fn from_str(s: &str) -> CoreResult<Self> {
        match s {
            "pdf" => Ok(ItemKind::Pdf),
            "image" => Ok(ItemKind::Image),
            "youtube" => Ok(ItemKind::Youtube),
            "markdown" => Ok(ItemKind::Markdown),
            "code" => Ok(ItemKind::Code),
            other => Err(CoreError::InvalidInput(format!("Tipo de item desconhecido: {other}"))),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Semester {
    pub id: String,
    pub name: String,
    pub folder_name: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Subject {
    pub id: String,
    pub semester_id: String,
    pub name: String,
    pub folder_name: String,
    pub color: String,
    pub icon: String,
    pub keywords: Vec<String>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub subject_id: String,
    pub kind: ItemKind,
    pub name: String,
    pub tags: Vec<String>,
    pub created_at: i64,
    pub mime: Option<String>,
    pub size: Option<i64>,
    pub sha256: Option<String>,
    pub rel_path: Option<String>,
    pub youtube_id: Option<String>,
    pub has_thumb: bool,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateInfo {
    pub item_id: String,
    pub item_name: String,
    pub subject_id: String,
    pub subject_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewSubjectSuggestion {
    pub code: Option<String>,
    pub name: String,
    pub aliases: Vec<String>,
    pub keywords: Vec<String>,
    pub color: String,
    pub icon: String,
    pub score: f64,
    pub confident: bool,
    pub reasons: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogSummary {
    pub id: String,
    pub name: String,
    pub institution: String,
    pub course: String,
    pub subject_count: usize,
    pub custom: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParseSuggestion {
    pub file_path: String,
    pub file_name: String,
    pub kind: ItemKind,
    pub sha256: String,
    pub size: i64,
    pub has_text: bool,
    pub suggested_subject_id: Option<String>,
    pub suggested_subject_name: Option<String>,
    pub score: f64,
    pub margin: f64,
    pub confident: bool,
    pub reasons: Vec<String>,
    pub duplicate: Option<DuplicateInfo>,
    pub suggested_new_subject: Option<NewSubjectSuggestion>,
    pub suggested_new_subjects: Vec<NewSubjectSuggestion>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UndoItemOp {
    pub item_id: String,
    pub source_path: String,
    pub moved_file: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchUndoRequest {
    pub items: Vec<UndoItemOp>,
    pub created_subject_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchUndoReport {
    pub restored_files: usize,
    pub removed_items: usize,
    pub removed_subjects: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderScanListing {
    pub folder_path: String,
    pub file_paths: Vec<String>,
    pub skipped_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchScanResult {
    pub folder_path: String,
    pub total_files: usize,
    pub skipped_count: usize,
    pub suggestions: Vec<ParseSuggestion>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UntrackedFolder {
    pub folder_name: String,
    pub file_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdoptFolderReport {
    pub semester_id: String,
    pub subjects_added: usize,
    pub files_indexed: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphSubjectNode {
    pub id: String,
    pub code: Option<String>,
    pub name: String,
    pub aliases: Vec<String>,
    pub keywords: Vec<String>,
    pub keyword_weights: HashMap<String, f64>,
    pub prerequisites: Vec<String>,
    pub color: String,
    pub is_local: bool,
    pub local_subject_ids: Vec<String>,
    pub local_keywords: Vec<String>,
    pub term_count: usize,
    pub cluster_group: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphTermNode {
    pub id: String,
    pub stem: String,
    pub label: String,
    pub origin: String,
    pub max_weight: f64,
    pub degree: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphTermEdge {
    pub source: String,
    pub target: String,
    pub weight: f64,
    pub origin: String,
    pub raw_term: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphPrereqEdge {
    pub source: String,
    pub target: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeGraphData {
    pub subjects: Vec<GraphSubjectNode>,
    pub terms: Vec<GraphTermNode>,
    pub term_edges: Vec<GraphTermEdge>,
    pub prereq_edges: Vec<GraphPrereqEdge>,
    pub custom_catalog: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogSubjectPatch {
    pub code: Option<String>,
    pub name: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default)]
    pub keyword_weights: HashMap<String, f64>,
    #[serde(default)]
    pub prerequisites: Vec<String>,
    #[serde(default)]
    pub local_subject_ids: Vec<String>,
    #[serde(default)]
    pub local_keywords: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncReport {
    pub added: usize,
    pub removed: usize,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn item_kind_roundtrip() {
        assert_eq!(ItemKind::from_str("pdf").unwrap(), ItemKind::Pdf);
        assert_eq!(ItemKind::from_str("image").unwrap(), ItemKind::Image);
        assert_eq!(ItemKind::from_str("youtube").unwrap(), ItemKind::Youtube);
        assert_eq!(ItemKind::from_str("markdown").unwrap(), ItemKind::Markdown);
        assert_eq!(ItemKind::from_str("code").unwrap(), ItemKind::Code);
        assert!(ItemKind::from_str("docx").is_err());
    }
}
