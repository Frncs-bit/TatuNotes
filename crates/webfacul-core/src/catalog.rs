use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use unicode_normalization::UnicodeNormalization;

use crate::models::{CatalogSummary, CoreError, CoreResult};
use crate::parser::{merge_terms, tokenize, SubjectProfile};

pub const CATALOG_SCHEMA_VERSION: u32 = 1;
const DEFAULT_CATALOG_JSON: &str = include_str!("../data/default_catalog.json");
static DEFAULT_CATALOG_CACHE: OnceLock<SubjectCatalog> = OnceLock::new();

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubjectCatalog {
    pub schema_version: u32,
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub institution: String,
    #[serde(default)]
    pub course: String,
    #[serde(default = "default_lang")]
    pub language: String,
    pub subjects: Vec<CatalogSubject>,
}

fn default_lang() -> String {
    "pt-BR".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogSubject {
    #[serde(default)]
    pub code: Option<String>,
    pub name: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    #[serde(default)]
    pub semester_hint: Option<u8>,
    #[serde(default = "default_color")]
    pub color: String,
    #[serde(default = "default_icon")]
    pub icon: String,
    #[serde(default)]
    pub keywords: Vec<String>,
}

fn default_color() -> String {
    "#6B7F4E".to_string()
}

fn default_icon() -> String {
    "folha".to_string()
}

impl SubjectCatalog {
    pub fn summary(&self, custom: bool) -> CatalogSummary {
        CatalogSummary {
            id: self.id.clone(),
            name: self.name.clone(),
            institution: self.institution.clone(),
            course: self.course.clone(),
            subject_count: self.subjects.len(),
            custom,
        }
    }
}

pub fn default_catalog_json() -> &'static str {
    DEFAULT_CATALOG_JSON
}

pub fn default_catalog() -> &'static SubjectCatalog {
    DEFAULT_CATALOG_CACHE.get_or_init(|| {
        validate_catalog_json(DEFAULT_CATALOG_JSON)
            .expect("default_catalog.json embutido precisa ser válido")
    })
}

pub fn custom_catalog_path(library_root: &Path) -> PathBuf {
    library_root.join(".tatunotes").join("catalog.json")
}

pub fn validate_catalog_json(raw: &str) -> CoreResult<SubjectCatalog> {
    let mut cat: SubjectCatalog = serde_json::from_str(raw)?;
    if cat.schema_version != CATALOG_SCHEMA_VERSION {
        return Err(CoreError::InvalidInput(format!(
            "Versão de schema do catálogo não suportada: {} (esperado {})",
            cat.schema_version, CATALOG_SCHEMA_VERSION
        )));
    }
    if cat.name.trim().is_empty() {
        return Err(CoreError::InvalidInput("Nome do catálogo vazio".into()));
    }
    if cat.subjects.is_empty() {
        return Err(CoreError::InvalidInput("O catálogo precisa conter ao menos uma matéria".into()));
    }
    for sub in &mut cat.subjects {
        sub.name = sub.name.trim().to_string();
        if sub.name.is_empty() {
            return Err(CoreError::InvalidInput("Matéria sem nome no catálogo".into()));
        }
        if sub.color.trim().is_empty() {
            sub.color = default_color();
        }
        if sub.icon.trim().is_empty() {
            sub.icon = default_icon();
        }
    }
    Ok(cat)
}

/// Carrega o catálogo customizado em `<Lib>/.tatunotes/catalog.json` se existir e for válido;
/// caso contrário retorna o catálogo padrão embutido no binário.
pub fn load_active_catalog(library_root: &Path) -> (SubjectCatalog, bool) {
    let path = custom_catalog_path(library_root);
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(cat) = validate_catalog_json(&raw) {
            return (cat, true);
        }
    }
    (default_catalog().clone(), false)
}

/// Normaliza um texto para comparação de nomes/siglas (sem acentos, minúsculas, espaços colapsados).
pub fn normalize_lookup_key(s: &str) -> String {
    let stripped: String = s
        .to_lowercase()
        .nfkd()
        .filter(|c| !unicode_normalization::char::is_combining_mark(*c))
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect();
    stripped.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Encontra a entrada do catálogo correspondente a uma matéria já criada pelo usuário
/// (por nome normalizado, código ou sigla/alias).
pub fn match_existing_subject_to_catalog<'a>(
    subject_name: &str,
    catalog: &'a SubjectCatalog,
) -> Option<&'a CatalogSubject> {
    let needle = normalize_lookup_key(subject_name);
    if needle.is_empty() {
        return None;
    }
    for entry in &catalog.subjects {
        if normalize_lookup_key(&entry.name) == needle {
            return Some(entry);
        }
        if let Some(code) = &entry.code {
            if normalize_lookup_key(code) == needle {
                return Some(entry);
            }
        }
        if entry
            .aliases
            .iter()
            .any(|a| normalize_lookup_key(a) == needle)
        {
            return Some(entry);
        }
    }
    None
}

/// Constrói o mapa de termos TF ponderado para uma entrada do catálogo.
pub fn catalog_entry_terms(entry: &CatalogSubject) -> HashMap<String, f64> {
    let mut terms = HashMap::new();
    merge_terms(&mut terms, &tokenize(&entry.name, 3.0).terms, 1.0);
    if let Some(code) = &entry.code {
        merge_terms(&mut terms, &tokenize(code, 5.0).terms, 1.0);
    }
    if !entry.aliases.is_empty() {
        let joined = entry.aliases.join(" ");
        merge_terms(&mut terms, &tokenize(&joined, 4.0).terms, 1.0);
    }
    if !entry.keywords.is_empty() {
        let joined = entry.keywords.join(" ");
        merge_terms(&mut terms, &tokenize(&joined, 2.5).terms, 1.0);
    }
    terms
}

/// Constrói os perfis do catálogo para classificação em Estágio 2,
/// excluindo matérias cujo nome/alias já corresponda a alguma matéria do semestre atual.
pub fn build_catalog_profiles(
    catalog: &SubjectCatalog,
    existing_subject_names: &[String],
) -> Vec<(usize, SubjectProfile)> {
    let existing_keys: HashSet<String> = existing_subject_names
        .iter()
        .map(|s| normalize_lookup_key(s))
        .filter(|s| !s.is_empty())
        .collect();

    let mut out = Vec::with_capacity(catalog.subjects.len());
    for (idx, entry) in catalog.subjects.iter().enumerate() {
        let already_exists = existing_keys.contains(&normalize_lookup_key(&entry.name))
            || entry
                .code
                .as_deref()
                .is_some_and(|c| existing_keys.contains(&normalize_lookup_key(c)))
            || entry
                .aliases
                .iter()
                .any(|a| existing_keys.contains(&normalize_lookup_key(a)));
        if already_exists {
            continue;
        }
        let terms = catalog_entry_terms(entry);
        out.push((
            idx,
            SubjectProfile {
                id: idx.to_string(),
                name: entry.name.clone(),
                terms,
            },
        ));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_validates_default_embedded_json() {
        let cat = default_catalog();
        assert_eq!(cat.schema_version, 1);
        assert_eq!(cat.institution, "UFC");
        assert!(cat.subjects.len() >= 100, "esperava grade completa da UFC, veio {}", cat.subjects.len());
    }

    #[test]
    fn catalog_matches_existing_subject_by_acronym_code_and_name() {
        let cat = default_catalog();
        let by_acronym = match_existing_subject_to_catalog("FBD", cat).unwrap();
        assert_eq!(by_acronym.name, "Fundamentos de Bancos de Dados");

        let by_code = match_existing_subject_to_catalog("ck0443", cat).unwrap();
        assert_eq!(by_code.name, "Fundamentos de Bancos de Dados");

        let by_name = match_existing_subject_to_catalog("calculo diferencial e integral i", cat).unwrap();
        assert_eq!(by_name.code.as_deref(), Some("CB0534"));
    }

    #[test]
    fn catalog_rejects_invalid_schema_version() {
        let bad = r#"{"schemaVersion": 99, "id": "x", "name": "X", "subjects": []}"#;
        assert!(validate_catalog_json(bad).is_err());
    }
}
