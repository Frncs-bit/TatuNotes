use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use unicode_normalization::UnicodeNormalization;

use crate::models::{
    CatalogSummary, CoreError, CoreResult, GraphPrereqEdge, GraphSubjectNode, GraphTermEdge,
    GraphTermNode, KnowledgeGraphData, Subject,
};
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
    #[serde(default)]
    pub keyword_weights: HashMap<String, f64>,
    #[serde(default)]
    pub prerequisites: Vec<String>,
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

/// Mescla termos de `prior_terms` (catálogo padrão) em `local_terms` SEM dupla contagem semântica:
/// se um stem já existe localmente (ex.: usuário digitou "normalização" e o padrão tem "normalizacao"),
/// prevalece `max(peso_local, peso_padrao * scale)` em vez de somar ambos.
pub fn merge_terms_dedup(
    local_terms: &mut HashMap<String, f64>,
    prior_terms: &HashMap<String, f64>,
    scale: f64,
) {
    for (stem, &pw) in prior_terms {
        let scaled = pw * scale;
        local_terms
            .entry(stem.clone())
            .and_modify(|existing| {
                if scaled > *existing {
                    *existing = scaled;
                }
            })
            .or_insert(scaled);
    }
}

/// Resolve o peso configurado para uma keyword específica (respeita `keyword_weights` se definido).
pub fn keyword_weight_for(entry: &CatalogSubject, kw: &str, default_weight: f64) -> f64 {
    if let Some(&w) = entry.keyword_weights.get(kw) {
        return w.clamp(0.5, 8.0);
    }
    let norm_kw = normalize_lookup_key(kw);
    for (k, &w) in &entry.keyword_weights {
        if normalize_lookup_key(k) == norm_kw {
            return w.clamp(0.5, 8.0);
        }
    }
    default_weight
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
    for kw in &entry.keywords {
        let w = keyword_weight_for(entry, kw, 2.5);
        merge_terms(&mut terms, &tokenize(kw, w).terms, 1.0);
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

/// Motor em 2 passos sobre Grafo Bipartido `Termo <-> Matéria` (Alternativa 2):
/// - Passo 1 (varredura completa sem dropout precoce): percorre o índice invertido para selecionar
///   as Top-8 candidatas com maior interseção ponderada por IDF + sinais exatos.
/// - Passo 2 (re-ranqueamento fino nas Top-8): aplica sinergia multiplicativa saturada por
///   diversidade de termos distintos (`vetor + determinante`), bônus de desempate por termos
///   exclusivos no Top-8 e suporte direcional de pré-requisitos (`A -> B` quando `B` já tem >= 2 termos próprios).
pub fn rank_catalog_candidates(
    doc: &crate::parser::Tokenized,
    file_stem: &str,
    first_10_lines: &str,
    raw_text: &str,
    catalog: &SubjectCatalog,
    existing_subject_names: &[String],
    max_results: usize,
) -> Vec<crate::models::NewSubjectSuggestion> {
    const TOP_K_STAGE1: usize = 8;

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

    // Mapeia quantos termos distintos de cada código do catálogo inteiro aparecem no documento
    // (usado no Passo 2 para suporte direcional de pré-requisitos A -> B).
    let mut code_hits: HashMap<String, usize> = HashMap::new();
    for entry in &catalog.subjects {
        if let Some(code) = &entry.code {
            let terms = catalog_entry_terms(entry);
            let hits = terms.keys().filter(|k| doc_vec.contains_key(*k)).count();
            if hits > 0 {
                code_hits.insert(normalize_lookup_key(code), hits);
            }
        }
    }

    // ---------- PASSO 1: Índice invertido (Grafo Bipartido Termo <-> Matéria) ----------
    let mut inverted: HashMap<String, Vec<(usize, f64)>> = HashMap::new();
    let mut p_norms: Vec<f64> = Vec::with_capacity(indexed.len());
    let mut p_weight_sums: Vec<f64> = Vec::with_capacity(indexed.len());

    for (pos, (_, p)) in indexed.iter().enumerate() {
        let (p_vec, p_norm, p_w_sum) = tfidf_vec(&p.terms);
        p_norms.push(p_norm);
        p_weight_sums.push(p_w_sum);
        if p_norm == 0.0 || p_w_sum == 0.0 {
            continue;
        }
        for (stem, pw) in p_vec {
            inverted.entry(stem).or_default().push((pos, pw));
        }
    }

    struct Acc {
        dot: f64,
        matched_p_w: f64,
        matched_stems: Vec<(String, f64, f64)>, // (stem, contrib, idf)
    }

    let mut accs: Vec<Acc> = (0..indexed.len())
        .map(|_| Acc {
            dot: 0.0,
            matched_p_w: 0.0,
            matched_stems: Vec::new(),
        })
        .collect();

    for (stem, &dw) in &doc_vec {
        if let Some(postings) = inverted.get(stem) {
            let term_idf = idf(stem);
            for &(pos, pw) in postings {
                let c = dw * pw;
                let acc = &mut accs[pos];
                acc.dot += c;
                acc.matched_p_w += pw;
                acc.matched_stems.push((stem.clone(), c, term_idf));
            }
        }
    }

    let norm_stem = normalize_lookup_key(file_stem);
    let norm_top10 = normalize_lookup_key(first_10_lines);
    let header_slice: String = raw_text.chars().take(2500).collect();
    let norm_header = normalize_lookup_key(&header_slice);

    struct Stage1Candidate {
        pos: usize,
        cat_idx: usize,
        cosine: f64,
        coverage: f64,
        exact_bonus: f64,
        exact_reason: Option<String>,
        rough_score: f64,
    }

    let mut stage1: Vec<Stage1Candidate> = Vec::new();
    for (pos, (cat_idx, _)) in indexed.iter().enumerate() {
        let p_norm = p_norms[pos];
        let p_w_sum = p_weight_sums[pos];
        if p_norm == 0.0 || p_w_sum == 0.0 {
            continue;
        }
        let acc = &accs[pos];
        let entry = &catalog.subjects[*cat_idx];
        let cosine = acc.dot / (doc_norm * p_norm);
        let coverage = acc.matched_p_w / p_w_sum;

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

        let rough_score = 0.45 * cosine + 0.55 * coverage + exact_bonus;
        let passes = exact_bonus > 0.0 || (acc.matched_stems.len() >= 2 && rough_score >= 0.08);
        if !passes {
            continue;
        }
        stage1.push(Stage1Candidate {
            pos,
            cat_idx: *cat_idx,
            cosine,
            coverage,
            exact_bonus,
            exact_reason,
            rough_score,
        });
    }

    stage1.sort_by(|a, b| {
        b.rough_score
            .partial_cmp(&a.rough_score)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    stage1.truncate(TOP_K_STAGE1);

    if stage1.is_empty() {
        return vec![];
    }

    // ---------- PASSO 2: Re-ranqueamento fino nas Top-8 candidatas ----------
    // Conta em quantas candidatas do Top-8 cada stem aparece (para desempate por termos exclusivos).
    let mut topk_stem_df: HashMap<&str, usize> = HashMap::new();
    for cand in &stage1 {
        for (stem, _, _) in &accs[cand.pos].matched_stems {
            *topk_stem_df.entry(stem.as_str()).or_insert(0) += 1;
        }
    }

    let mut ranked: Vec<(usize, f64, Vec<String>)> = Vec::with_capacity(stage1.len());
    for cand in stage1 {
        let acc = &accs[cand.pos];
        let entry = &catalog.subjects[cand.cat_idx];

        // 1) Sinergia multiplicativa saturada por diversidade de termos distintos de alto IDF
        let strong_distinct = acc
            .matched_stems
            .iter()
            .filter(|(_, _, tidf)| *tidf >= 2.2)
            .count();
        let synergy = 1.0 + 0.22 * (strong_distinct as f64).ln_1p();

        // 2) Desempate por termos exclusivos dentro do Top-8 (df_in_top_k == 1)
        let exclusive_hits = acc
            .matched_stems
            .iter()
            .filter(|(s, _, tidf)| *tidf >= 2.0 && topk_stem_df.get(s.as_str()).copied().unwrap_or(0) == 1)
            .count();
        let exclusive_bonus = ((exclusive_hits as f64) * 0.032).min(0.16);

        // 3) Suporte direcional de pré-requisitos (A -> B):
        // Só aplica se B já possui >= 2 termos próprios no documento (nunca gera falso positivo sozinho).
        let mut prereq_bonus = 0.0;
        if acc.matched_stems.len() >= 2 && !entry.prerequisites.is_empty() {
            let supported = entry
                .prerequisites
                .iter()
                .filter(|pcode| {
                    code_hits
                        .get(&normalize_lookup_key(pcode))
                        .copied()
                        .unwrap_or(0)
                        >= 2
                })
                .count();
            prereq_bonus = ((supported as f64) * 0.04).min(0.08);
        }

        let base_combined = (0.40 * cand.cosine + 0.50 * cand.coverage) * synergy;
        let score = (base_combined + exclusive_bonus + prereq_bonus + cand.exact_bonus).min(1.0);

        if cand.exact_bonus == 0.0 && score < 0.09 {
            continue;
        }

        let mut contrib: Vec<(String, f64)> = acc
            .matched_stems
            .iter()
            .map(|(s, c, _)| {
                let excl_mult = if topk_stem_df.get(s.as_str()).copied().unwrap_or(0) == 1 {
                    1.35
                } else {
                    1.0
                };
                (s.clone(), c * excl_mult)
            })
            .collect();
        contrib.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

        let mut reasons: Vec<String> = Vec::new();
        if let Some(er) = cand.exact_reason {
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

        ranked.push((cand.cat_idx, score, reasons));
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

fn hsl_to_hex(h: f64, s: f64, l: f64) -> String {
    let h = ((h % 360.0) + 360.0) % 360.0;
    let c = (1.0 - (2.0 * l - 1.0).abs()) * s;
    let x = c * (1.0 - ((h / 60.0) % 2.0 - 1.0).abs());
    let m = l - c / 2.0;
    let (r1, g1, b1) = if h < 60.0 {
        (c, x, 0.0)
    } else if h < 120.0 {
        (x, c, 0.0)
    } else if h < 180.0 {
        (0.0, c, x)
    } else if h < 240.0 {
        (0.0, x, c)
    } else if h < 300.0 {
        (x, 0.0, c)
    } else {
        (c, 0.0, x)
    };
    let r = ((r1 + m) * 255.0).round().clamp(0.0, 255.0) as u8;
    let g = ((g1 + m) * 255.0).round().clamp(0.0, 255.0) as u8;
    let b = ((b1 + m) * 255.0).round().clamp(0.0, 255.0) as u8;
    format!("#{r:02X}{g:02X}{b:02X}")
}

/// Calcula cores automáticas por semelhança de termos entre matérias (seriação por vizinho mais próximo):
/// matérias irmãs (que compartilham mais termos e/ou pré-requisitos) ficam adjacentes no círculo cromático
/// e recebem tonalidades próximas e harmônicas para o tema Floresta.
pub fn compute_similarity_colors(
    stem_sets: &[HashSet<String>],
    prereq_pairs: &[(usize, usize)],
) -> Vec<(String, usize)> {
    let n = stem_sets.len();
    if n == 0 {
        return vec![];
    }

    let mut prereq_adj: HashSet<(usize, usize)> = HashSet::new();
    for &(a, b) in prereq_pairs {
        prereq_adj.insert((a, b));
        prereq_adj.insert((b, a));
    }

    let sim = |i: usize, j: usize| -> f64 {
        if i == j {
            return 0.0;
        }
        let a = &stem_sets[i];
        let b = &stem_sets[j];
        let shared = if a.len() <= b.len() {
            a.iter().filter(|t| b.contains(*t)).count()
        } else {
            b.iter().filter(|t| a.contains(*t)).count()
        };
        let denom = (a.len() + b.len()) as f64;
        let dice = if denom > 0.0 { (2.0 * shared as f64) / denom } else { 0.0 };
        let prereq_boost = if prereq_adj.contains(&(i, j)) { 0.14 } else { 0.0 };
        dice + prereq_boost
    };

    // Total de afinidade por matéria (para escolher hubs de partida)
    let mut degree_sum = vec![0.0; n];
    for i in 0..n {
        for j in (i + 1)..n {
            let s = sim(i, j);
            if s > 0.0 {
                degree_sum[i] += s;
                degree_sum[j] += s;
            }
        }
    }

    let mut visited = vec![false; n];
    let mut order: Vec<(usize, usize)> = Vec::with_capacity(n); // (node_idx, cluster_id)
    let mut cluster_id = 0usize;

    while order.len() < n {
        // Inicia novo cluster pelo nó não visitado com maior conectividade
        let start = (0..n)
            .filter(|&i| !visited[i])
            .max_by(|&a, &b| {
                degree_sum[a]
                    .partial_cmp(&degree_sum[b])
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
            .unwrap();
        visited[start] = true;
        order.push((start, cluster_id));
        let mut current = start;

        loop {
            let mut best_next: Option<(usize, f64)> = None;
            for cand in 0..n {
                if visited[cand] {
                    continue;
                }
                let s = sim(current, cand);
                if s >= 0.06 {
                    if best_next.is_none_or(|(_, best_s)| s > best_s) {
                        best_next = Some((cand, s));
                    }
                }
            }
            if let Some((next_idx, _)) = best_next {
                visited[next_idx] = true;
                order.push((next_idx, cluster_id));
                current = next_idx;
            } else {
                break;
            }
        }
        cluster_id += 1;
    }

    let mut result = vec![("#6B7F4E".to_string(), 0usize); n];
    for (rank, (idx, cl)) in order.into_iter().enumerate() {
        let hue = (rank as f64 / n as f64) * 340.0 + 12.0;
        let sat = 0.48;
        let light = 0.41 + ((cl % 3) as f64) * 0.03;
        result[idx] = (hsl_to_hex(hue, sat, light), cl);
    }
    result
}

/// Constrói a visualização global do grafo bipartido `Termo <-> Matéria` + `Pré-requisitos`,
/// integrando matérias do catálogo ativo e identificações locais do usuário (sem separação por semestre),
/// deduplicando termos semanticamente iguais (mesmo stem) e aplicando cores automáticas por semelhança.
pub fn build_knowledge_graph(
    catalog: &SubjectCatalog,
    custom_catalog: bool,
    all_local_subjects: &[Subject],
) -> KnowledgeGraphData {
    // 1) Lista unificada de matérias (catálogo + eventuais matérias puramente locais)
    struct RawSub {
        id: String,
        code: Option<String>,
        name: String,
        aliases: Vec<String>,
        keywords: Vec<String>,
        keyword_weights: HashMap<String, f64>,
        prerequisites: Vec<String>,
        is_local: bool,
        local_subject_ids: Vec<String>,
        local_keywords: Vec<String>,
    }

    let mut raw_subs: Vec<RawSub> = catalog
        .subjects
        .iter()
        .map(|entry| {
            let id = entry
                .code
                .as_deref()
                .map(|c| format!("sub:{}", normalize_lookup_key(c)))
                .unwrap_or_else(|| format!("sub:{}", normalize_lookup_key(&entry.name)));
            RawSub {
                id,
                code: entry.code.clone(),
                name: entry.name.clone(),
                aliases: entry.aliases.clone(),
                keywords: entry.keywords.clone(),
                keyword_weights: entry.keyword_weights.clone(),
                prerequisites: entry.prerequisites.clone(),
                is_local: false,
                local_subject_ids: Vec::new(),
                local_keywords: Vec::new(),
            }
        })
        .collect();

    // Associa matérias locais existentes (deduplicando com o catálogo quando houver match exato/família)
    for local in all_local_subjects {
        let matched_indices: Vec<usize> = {
            if let Some(exact) = match_existing_subject_to_catalog(&local.name, catalog) {
                catalog
                    .subjects
                    .iter()
                    .position(|s| s.name == exact.name && s.code == exact.code)
                    .into_iter()
                    .collect()
            } else {
                let fam = match_existing_subjects_to_catalog_family(&local.name, catalog);
                fam.into_iter()
                    .filter_map(|m| {
                        catalog
                            .subjects
                            .iter()
                            .position(|s| s.name == m.name && s.code == m.code)
                    })
                    .collect()
            }
        };

        if !matched_indices.is_empty() {
            for idx in matched_indices {
                let target = &mut raw_subs[idx];
                target.is_local = true;
                if !target.local_subject_ids.contains(&local.id) {
                    target.local_subject_ids.push(local.id.clone());
                }
                for kw in &local.keywords {
                    let clean = kw.trim();
                    if !clean.is_empty()
                        && !target.local_keywords.iter().any(|k| k.eq_ignore_ascii_case(clean))
                    {
                        target.local_keywords.push(clean.to_string());
                    }
                }
            }
        } else {
            // Matéria puramente local (não existe no catálogo)
            let norm_name = normalize_lookup_key(&local.name);
            if let Some(existing) = raw_subs
                .iter_mut()
                .find(|s| normalize_lookup_key(&s.name) == norm_name)
            {
                existing.is_local = true;
                existing.local_subject_ids.push(local.id.clone());
                for kw in &local.keywords {
                    let clean = kw.trim();
                    if !clean.is_empty()
                        && !existing.local_keywords.iter().any(|k| k.eq_ignore_ascii_case(clean))
                    {
                        existing.local_keywords.push(clean.to_string());
                    }
                }
            } else {
                raw_subs.push(RawSub {
                    id: format!("local:{}", local.id),
                    code: None,
                    name: local.name.clone(),
                    aliases: vec![],
                    keywords: vec![],
                    keyword_weights: HashMap::new(),
                    prerequisites: vec![],
                    is_local: true,
                    local_subject_ids: vec![local.id.clone()],
                    local_keywords: local.keywords.clone(),
                });
            }
        }
    }

    // 2) Constrói arestas Termo <-> Matéria com deduplicação semântica por stem
    let mut term_edges: Vec<GraphTermEdge> = Vec::new();
    let mut term_meta: HashMap<String, (String, String, f64, usize)> = HashMap::new(); // stem -> (label, origin, max_weight, degree)
    let mut stem_sets: Vec<HashSet<String>> = vec![HashSet::new(); raw_subs.len()];

    for (sub_idx, sub) in raw_subs.iter().enumerate() {
        // Primeiro coleta stems do catálogo padrão
        let mut per_sub: HashMap<String, (String, f64, String)> = HashMap::new(); // stem -> (raw_term, weight, origin)
        for kw in &sub.keywords {
            let tok = tokenize(kw, 1.0);
            let default_w = sub
                .keyword_weights
                .get(kw)
                .copied()
                .or_else(|| {
                    let nk = normalize_lookup_key(kw);
                    sub.keyword_weights
                        .iter()
                        .find(|(k, _)| normalize_lookup_key(k) == nk)
                        .map(|(_, &v)| v)
                })
                .unwrap_or(2.5)
                .clamp(0.5, 8.0);
            for (stem, _) in tok.terms {
                let surface = tok.surface.get(&stem).cloned().unwrap_or_else(|| kw.clone());
                per_sub
                    .entry(stem)
                    .and_modify(|e| {
                        if default_w > e.1 {
                            e.1 = default_w;
                        }
                    })
                    .or_insert((surface, default_w, "default".to_string()));
            }
        }

        // Depois aplica identificações locais do usuário com peso maior (4.0) e deduplicação semântica
        for lkw in &sub.local_keywords {
            let tok = tokenize(lkw, 1.0);
            let local_w = sub
                .keyword_weights
                .get(lkw)
                .copied()
                .unwrap_or(4.0)
                .clamp(0.5, 8.0);
            for (stem, _) in tok.terms {
                let surface = tok.surface.get(&stem).cloned().unwrap_or_else(|| lkw.clone());
                per_sub
                    .entry(stem)
                    .and_modify(|e| {
                        // Já existia no default -> NÃO soma; usa max e marca local_override!
                        e.1 = e.1.max(local_w);
                        e.2 = "local_override".to_string();
                        e.0 = surface.clone();
                    })
                    .or_insert((surface, local_w, "local".to_string()));
            }
        }

        for (stem, (raw_term, weight, origin)) in per_sub {
            stem_sets[sub_idx].insert(stem.clone());
            let term_id = format!("term:{stem}");
            term_edges.push(GraphTermEdge {
                source: term_id,
                target: sub.id.clone(),
                weight,
                origin: origin.clone(),
                raw_term: raw_term.clone(),
            });

            term_meta
                .entry(stem)
                .and_modify(|(lbl, orig, max_w, deg)| {
                    *deg += 1;
                    if weight > *max_w {
                        *max_w = weight;
                    }
                    if origin == "local" || origin == "local_override" {
                        if *orig == "default" {
                            *orig = origin.clone();
                        }
                        *lbl = raw_term.clone();
                    }
                })
                .or_insert((raw_term, origin, weight, 1));
        }
    }

    // 3) Constrói arestas de pré-requisitos (código -> índice)
    let mut code_to_idx: HashMap<String, usize> = HashMap::new();
    for (i, s) in raw_subs.iter().enumerate() {
        if let Some(c) = &s.code {
            code_to_idx.insert(normalize_lookup_key(c), i);
        }
    }
    let mut prereq_pairs: Vec<(usize, usize)> = Vec::new();
    let mut prereq_edges: Vec<GraphPrereqEdge> = Vec::new();
    for (target_idx, sub) in raw_subs.iter().enumerate() {
        for pcode in &sub.prerequisites {
            if let Some(&src_idx) = code_to_idx.get(&normalize_lookup_key(pcode)) {
                if src_idx != target_idx {
                    prereq_pairs.push((src_idx, target_idx));
                    prereq_edges.push(GraphPrereqEdge {
                        source: raw_subs[src_idx].id.clone(),
                        target: sub.id.clone(),
                    });
                }
            }
        }
    }

    // 4) Cores automáticas baseadas na semelhança de termos (matérias irmãs -> cores parecidas)
    let sim_colors = compute_similarity_colors(&stem_sets, &prereq_pairs);

    let subjects: Vec<GraphSubjectNode> = raw_subs
        .into_iter()
        .enumerate()
        .map(|(i, s)| {
            let (color, cluster_group) = sim_colors[i].clone();
            GraphSubjectNode {
                id: s.id,
                code: s.code,
                name: s.name,
                aliases: s.aliases,
                keywords: s.keywords,
                keyword_weights: s.keyword_weights,
                prerequisites: s.prerequisites,
                color,
                is_local: s.is_local,
                local_subject_ids: s.local_subject_ids,
                local_keywords: s.local_keywords,
                term_count: stem_sets[i].len(),
                cluster_group,
            }
        })
        .collect();

    let mut terms: Vec<GraphTermNode> = term_meta
        .into_iter()
        .map(|(stem, (label, origin, max_weight, degree))| GraphTermNode {
            id: format!("term:{stem}"),
            stem,
            label,
            origin,
            max_weight,
            degree,
        })
        .collect();
    terms.sort_by(|a, b| b.degree.cmp(&a.degree).then_with(|| a.label.cmp(&b.label)));

    KnowledgeGraphData {
        subjects,
        terms,
        term_edges,
        prereq_edges,
        custom_catalog,
    }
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

    #[test]
    fn catalog_every_subject_has_at_least_20_keywords_and_valid_prereqs() {
        let cat = default_catalog();
        assert_eq!(cat.subjects.len(), 146);
        for sub in &cat.subjects {
            assert!(
                sub.keywords.len() >= 20,
                "{} tem apenas {} keywords (mínimo 20)",
                sub.name,
                sub.keywords.len()
            );
            for p in &sub.prerequisites {
                assert!(!p.trim().is_empty());
            }
        }
        let ed = cat.subjects.iter().find(|s| s.code.as_deref() == Some("CK0209")).unwrap();
        assert!(ed.prerequisites.contains(&"CB0661".to_string()));
        assert!(ed.prerequisites.contains(&"CK0211".to_string()));
    }

    #[test]
    fn catalog_two_stage_synergy_and_prereq_boost_work() {
        let cat = default_catalog();
        // Exemplo clássico: vetor + determinante -> Álgebra Linear vence CG / Métodos Numéricos
        let doc = tokenize("Exercícios de vetor e determinante, matriz inversa e autovalor", 1.0);
        let top = rank_catalog_candidates(&doc, "lista_exercicios", "", "", cat, &[], 3);
        assert_eq!(top.first().map(|s| s.name.as_str()), Some("Álgebra Linear"));

        // Disciplina avançada (CG I) com termos próprios + termos do pré-requisito (Álgebra Linear)
        let cg_doc = tokenize(
            "Revisão de vetor e matriz. Pipeline gráfico, rasterização, shader, glsl, opengl, ray tracing, z-buffer.",
            1.0,
        );
        let top_cg = rank_catalog_candidates(&cg_doc, "aula_02", "", "", cat, &[], 3);
        assert_eq!(top_cg.first().map(|s| s.name.as_str()), Some("Computação Gráfica I"));
    }

    #[test]
    fn catalog_dedup_prevents_double_counting_same_stem() {
        let mut local = tokenize("normalização sql", 4.0).terms;
        let prior = tokenize("normalizacao sql bcnf", 2.5).terms;
        let norm_stem = tokenize("normalizacao", 1.0).terms.keys().next().unwrap().clone();
        let before_norm = local[&norm_stem];
        merge_terms_dedup(&mut local, &prior, 0.65);
        assert_eq!(local[&norm_stem], before_norm, "não deve somar termo já presente localmente");
        assert!(local.contains_key("bcnf"), "termo exclusivo do catálogo deve ser incluído");
    }
}
