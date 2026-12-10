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

/// Carrega o catálogo ativo: sempre preserva o catálogo padrão embutido e, se existir
/// `<Lib>/.tatunotes/catalog.json` válido, mescla as matérias locais com prioridade sobre o padrão.
pub fn load_active_catalog(library_root: &Path) -> (SubjectCatalog, bool) {
    let base = default_catalog().clone();
    let path = custom_catalog_path(library_root);
    let Ok(raw) = fs::read_to_string(&path) else {
        return (base, false);
    };
    let Ok(custom) = validate_catalog_json(&raw) else {
        return (base, false);
    };
    (merge_catalogs(base, custom), true)
}

/// Mescla um catálogo local (`custom`) sobre o `base` (padrão):
/// - Matérias do `custom` têm prioridade e sobrescrevem entradas do `base` com mesmo código ou nome.
/// - Todas as demais matérias do `base` permanecem disponíveis (o padrão nunca é descartado).
pub fn merge_catalogs(base: SubjectCatalog, custom: SubjectCatalog) -> SubjectCatalog {
    let mut custom_codes: HashSet<String> = HashSet::new();
    let mut custom_names: HashSet<String> = HashSet::new();
    for s in &custom.subjects {
        if let Some(c) = &s.code {
            let k = normalize_lookup_key(c);
            if !k.is_empty() {
                custom_codes.insert(k);
            }
        }
        let nk = normalize_lookup_key(&s.name);
        if !nk.is_empty() {
            custom_names.insert(nk);
        }
    }

    let mut merged = custom.subjects;
    for s in base.subjects {
        let code_overridden = s
            .code
            .as_deref()
            .is_some_and(|c| custom_codes.contains(&normalize_lookup_key(c)));
        let name_overridden = custom_names.contains(&normalize_lookup_key(&s.name));
        if !code_overridden && !name_overridden {
            merged.push(s);
        }
    }

    SubjectCatalog {
        schema_version: custom.schema_version,
        id: custom.id,
        name: custom.name,
        institution: custom.institution,
        course: custom.course,
        language: custom.language,
        subjects: merged,
    }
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

/// Termos genéricos demais para casar famílias inteiras por palavra única.
const GENERIC_FAMILY_WORDS: &[&str] = &[
    "sistemas",
    "sistema",
    "programacao",
    "introducao",
    "topicos",
    "teoria",
    "fundamentos",
    "analise",
    "desenvolvimento",
    "engenharia",
    "projeto",
    "dados",
    "computacao",
    "software",
    "linguagens",
    "linguagem",
    "tecnicas",
    "banco",
    "bancos",
];

fn strip_level_suffix(norm: &str) -> &str {
    for suffix in [" iv", " iii", " ii", " i", " 4", " 3", " 2", " 1"] {
        if let Some(base) = norm.strip_suffix(suffix) {
            return base.trim();
        }
    }
    norm
}

/// Encontra a entrada exata do catálogo correspondente a uma matéria já criada pelo usuário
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

/// Encontra a(s) entrada(s) do catálogo representadas por uma pasta existente do usuário.
/// Além do match exato, reconhece nomes de família (ex.: "Métodos Numéricos" ou "Métodos"
/// representa tanto "Métodos Numéricos I" quanto "Métodos Numéricos II").
pub fn match_existing_subjects_to_catalog_family<'a>(
    subject_name: &str,
    catalog: &'a SubjectCatalog,
) -> Vec<&'a CatalogSubject> {
    if let Some(exact) = match_existing_subject_to_catalog(subject_name, catalog) {
        return vec![exact];
    }
    let needle = normalize_lookup_key(subject_name);
    if needle.len() < 4 || GENERIC_FAMILY_WORDS.contains(&needle.as_str()) {
        return vec![];
    }

    let needle_base = strip_level_suffix(&needle);
    let needle_tokens: Vec<&str> = needle_base
        .split_whitespace()
        .filter(|t| t.len() >= 3 && !matches!(*t, "de" | "da" | "do" | "das" | "dos" | "em" | "para" | "com"))
        .collect();
    if needle_tokens.is_empty() {
        return vec![];
    }
    if needle_tokens.len() == 1 && (needle_tokens[0].len() < 5 || GENERIC_FAMILY_WORDS.contains(&needle_tokens[0])) {
        return vec![];
    }

    let mut base_matches = Vec::new();
    let mut token_matches = Vec::new();
    for entry in &catalog.subjects {
        let entry_norm = normalize_lookup_key(&entry.name);
        let entry_base = strip_level_suffix(&entry_norm);
        if entry_base == needle_base {
            base_matches.push(entry);
            continue;
        }
        let all_in_name = needle_tokens
            .iter()
            .all(|t| contains_normalized_phrase(&entry_norm, t));
        if all_in_name {
            token_matches.push(entry);
        }
    }

    if !base_matches.is_empty() {
        return base_matches;
    }
    if (1..=4).contains(&token_matches.len()) {
        return token_matches;
    }
    vec![]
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
/// excluindo matérias cujo nome/alias ou família já corresponda a alguma pasta existente no semestre.
pub fn build_catalog_profiles(
    catalog: &SubjectCatalog,
    existing_subject_names: &[String],
) -> Vec<(usize, SubjectProfile)> {
    let existing_keys: HashSet<String> = existing_subject_names
        .iter()
        .map(|s| normalize_lookup_key(s))
        .filter(|s| !s.is_empty())
        .collect();

    let mut family_excluded_names: HashSet<String> = HashSet::new();
    for existing_name in existing_subject_names {
        for matched in match_existing_subjects_to_catalog_family(existing_name, catalog) {
            family_excluded_names.insert(normalize_lookup_key(&matched.name));
        }
    }

    let mut out = Vec::with_capacity(catalog.subjects.len());
    for (idx, entry) in catalog.subjects.iter().enumerate() {
        let entry_name_key = normalize_lookup_key(&entry.name);
        let already_exists = existing_keys.contains(&entry_name_key)
            || family_excluded_names.contains(&entry_name_key)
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

/// Verifica se `phrase` (já normalizada) ocorre com limites de palavra em `haystack` (já normalizado).
pub fn contains_normalized_phrase(haystack: &str, phrase: &str) -> bool {
    if phrase.is_empty() || haystack.len() < phrase.len() {
        return false;
    }
    let hb = haystack.as_bytes();
    let pb = phrase.as_bytes();
    let mut start = 0;
    while let Some(pos) = haystack[start..].find(phrase) {
        let idx = start + pos;
        let left_ok = idx == 0 || hb[idx - 1] == b' ';
        let end = idx + pb.len();
        let right_ok = end == hb.len() || hb[end] == b' ';
        if left_ok && right_ok {
            return true;
        }
        start = idx + 1;
    }
    false
}

/// Pontua e ranqueia as matérias mais próximas do catálogo para um documento.
/// Combina cosseno TF-IDF, cobertura ponderada do perfil (imune ao tamanho de PDFs longos)
/// e bônus de match exato por código/nome/sigla no título do arquivo e nas 10 primeiras linhas.
pub fn rank_catalog_candidates(
    doc: &crate::parser::Tokenized,
    file_stem: &str,
    first_10_lines: &str,
    raw_text: &str,
    catalog: &SubjectCatalog,
    existing_subject_names: &[String],
    max_results: usize,
) -> Vec<crate::models::NewSubjectSuggestion> {
    if doc.terms.is_empty() || max_results == 0 {
        return vec![];
    }

    let indexed = build_catalog_profiles(catalog, existing_subject_names);
    if indexed.is_empty() {
        return vec![];
    }

    let n_docs = (indexed.len() + 1) as f64;
    let mut df: HashMap<&str, usize> = HashMap::new();
    for (_, p) in &indexed {
        for k in p.terms.keys() {
            *df.entry(k.as_str()).or_insert(0) += 1;
        }
    }
    for k in doc.terms.keys() {
        *df.entry(k.as_str()).or_insert(0) += 1;
    }
    let idf = |term: &str| -> f64 {
        let d = *df.get(term).unwrap_or(&0) as f64;
        ((n_docs + 1.0) / (d + 1.0)).ln() + 1.0
    };

    let tfidf_vec = |raw: &HashMap<String, f64>| -> (HashMap<String, f64>, f64, f64) {
        let mut v = HashMap::with_capacity(raw.len());
        let mut norm_sq = 0.0;
        let mut weight_sum = 0.0;
        for (k, &tf) in raw {
            let w = (1.0 + tf.ln()).max(0.0) * idf(k);
            norm_sq += w * w;
            weight_sum += w;
            v.insert(k.clone(), w);
        }
        (v, norm_sq.sqrt(), weight_sum)
    };

    let (doc_vec, doc_norm, _) = tfidf_vec(&doc.terms);
    if doc_norm == 0.0 {
        return vec![];
    }

    let norm_stem = normalize_lookup_key(file_stem);
    let norm_top10 = normalize_lookup_key(first_10_lines);
    let header_slice: String = raw_text.chars().take(2500).collect();
    let norm_header = normalize_lookup_key(&header_slice);

    let mut ranked: Vec<(usize, f64, Vec<String>)> = Vec::new();
    for (idx, p) in &indexed {
        let entry = &catalog.subjects[*idx];
        let (p_vec, p_norm, p_w_sum) = tfidf_vec(&p.terms);
        if p_norm == 0.0 || p_w_sum == 0.0 {
            continue;
        }

        let mut dot = 0.0;
        let mut matched_p_w = 0.0;
        let mut matched_terms = 0usize;
        let mut contrib: Vec<(String, f64)> = Vec::new();
        for (k, &pw) in &p_vec {
            if let Some(&dw) = doc_vec.get(k) {
                let c = dw * pw;
                dot += c;
                matched_p_w += pw;
                matched_terms += 1;
                contrib.push((k.clone(), c));
            }
        }

        let cosine = dot / (doc_norm * p_norm);
        let coverage = matched_p_w / p_w_sum;

        // Bônus por correspondência exata:
        // - Código ou nome específico nas 10 primeiras linhas -> peso triplicado (bônus máximo)
        // - Nome/código/sigla no título do arquivo -> peso elevado
        let mut exact_bonus: f64 = 0.0;
        let mut exact_reason: Option<String> = None;

        if let Some(code) = &entry.code {
            let nc = normalize_lookup_key(code);
            if contains_normalized_phrase(&norm_top10, &nc) {
                exact_bonus = exact_bonus.max(0.75);
                exact_reason = Some(code.clone());
            } else if contains_normalized_phrase(&norm_stem, &nc) {
                exact_bonus = exact_bonus.max(0.60);
                exact_reason = Some(code.clone());
            } else if contains_normalized_phrase(&norm_header, &nc) {
                exact_bonus = exact_bonus.max(0.45);
                exact_reason = Some(code.clone());
            }
        }
        let nname = normalize_lookup_key(&entry.name);
        if nname.len() >= 5 {
            if contains_normalized_phrase(&norm_top10, &nname) {
                exact_bonus = exact_bonus.max(0.72);
                if exact_reason.is_none() {
                    exact_reason = Some(entry.name.clone());
                }
            } else if contains_normalized_phrase(&norm_stem, &nname) {
                exact_bonus = exact_bonus.max(0.60);
                if exact_reason.is_none() {
                    exact_reason = Some(entry.name.clone());
                }
            } else if contains_normalized_phrase(&norm_header, &nname) {
                exact_bonus = exact_bonus.max(0.40);
                if exact_reason.is_none() {
                    exact_reason = Some(entry.name.clone());
                }
            }
        }
        for alias in &entry.aliases {
            let na = normalize_lookup_key(alias);
            if na.len() < 3 {
                continue;
            }
            if contains_normalized_phrase(&norm_stem, &na) {
                exact_bonus = exact_bonus.max(0.45);
                if exact_reason.is_none() {
                    exact_reason = Some(alias.clone());
                }
            } else if na.len() >= 4 && contains_normalized_phrase(&norm_top10, &na) {
                exact_bonus = exact_bonus.max(0.14);
                if exact_reason.is_none() {
                    exact_reason = Some(alias.clone());
                }
            } else if na.len() >= 4 && contains_normalized_phrase(&norm_header, &na) {
                exact_bonus = exact_bonus.max(0.08);
                if exact_reason.is_none() {
                    exact_reason = Some(alias.clone());
                }
            }
        }

        let score = (0.45 * cosine + 0.55 * coverage + exact_bonus).min(1.0);

        // Guarda contra ruído (evita inventar matéria em boletos/arquivos sem relação)
        let passes = exact_bonus > 0.0 || (matched_terms >= 2 && score >= 0.09);
        if !passes {
            continue;
        }

        contrib.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        let mut reasons: Vec<String> = Vec::new();
        if let Some(er) = exact_reason {
            reasons.push(er);
        }
        for (stem, _) in contrib.into_iter().take(5) {
            let word = doc.surface.get(&stem).cloned().unwrap_or(stem);
            if !reasons.iter().any(|r| r.eq_ignore_ascii_case(&word)) {
                reasons.push(word);
            }
            if reasons.len() >= 5 {
                break;
            }
        }

        ranked.push((*idx, score, reasons));
    }

    ranked.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

    let second_score = ranked.get(1).map(|r| r.1).unwrap_or(0.0);
    ranked
        .into_iter()
        .take(max_results)
        .enumerate()
        .map(|(rank_pos, (idx, score, reasons))| {
            let entry = &catalog.subjects[idx];
            let margin = if rank_pos == 0 {
                (score - second_score).max(0.0)
            } else {
                0.0
            };
            let confident = rank_pos == 0 && score >= 0.22 && (second_score == 0.0 || margin >= 0.04);
            crate::models::NewSubjectSuggestion {
                code: entry.code.clone(),
                name: entry.name.clone(),
                aliases: entry.aliases.clone(),
                keywords: entry.keywords.clone(),
                color: entry.color.clone(),
                icon: entry.icon.clone(),
                score,
                confident,
                reasons,
            }
        })
        .collect()
}

/// Pontua rapidamente a familiaridade de um título de arquivo (sem I/O) contra pastas existentes e o catálogo.
/// Usado na pré-análise em lotes de 50 títulos para ordenar a fila do mais claro para o menos claro.
pub fn score_title_familiarity(
    file_stem: &str,
    existing_subject_names: &[String],
    catalog: &SubjectCatalog,
) -> f64 {
    let norm_stem = normalize_lookup_key(file_stem);
    if norm_stem.is_empty() {
        return 0.0;
    }
    let mut best: f64 = 0.0;

    // 1. Match direto com pastas já existentes no semestre (maior prioridade)
    for name in existing_subject_names {
        let nn = normalize_lookup_key(name);
        if nn.len() >= 3 && contains_normalized_phrase(&norm_stem, &nn) {
            best = best.max(1.0);
        }
    }

    // 2. Match com código, nome ou sigla do catálogo
    for entry in &catalog.subjects {
        if let Some(code) = &entry.code {
            let nc = normalize_lookup_key(code);
            if !nc.is_empty() && contains_normalized_phrase(&norm_stem, &nc) {
                best = best.max(0.95);
            }
        }
        let nn = normalize_lookup_key(&entry.name);
        if nn.len() >= 5 && contains_normalized_phrase(&norm_stem, &nn) {
            best = best.max(0.90);
        }
        for alias in &entry.aliases {
            let na = normalize_lookup_key(alias);
            if na.len() >= 3 && contains_normalized_phrase(&norm_stem, &na) {
                best = best.max(0.80);
            }
        }
        for kw in &entry.keywords {
            let nk = normalize_lookup_key(kw);
            if nk.len() >= 4 && contains_normalized_phrase(&norm_stem, &nk) {
                best = best.max(0.45);
            }
        }
    }

    best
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
