use std::collections::{HashMap, HashSet};
use std::path::Path;

use rust_stemmers::{Algorithm, Stemmer};
use unicode_normalization::UnicodeNormalization;

/// Stopwords comuns em português + inglês acadêmico básico.
const STOPWORDS: &[&str] = &[
    "de", "da", "do", "das", "dos", "em", "no", "na", "nos", "nas", "um", "uma", "uns", "umas",
    "para", "por", "com", "sem", "sob", "sobre", "entre", "ate", "apos", "como", "que", "qual",
    "quais", "quem", "onde", "quando", "porque", "pois", "mas", "porem", "contudo", "todavia",
    "entao", "logo", "assim", "tambem", "muito", "mais", "menos", "bem", "mal", "ja", "ainda",
    "so", "apenas", "nao", "sim", "nem", "ou", "se", "ao", "aos", "as", "os", "ele", "ela",
    "eles", "elas", "isso", "isto", "aquilo", "este", "esta", "estes", "estas", "esse", "essa",
    "esses", "essas", "aquele", "aquela", "seu", "sua", "seus", "suas", "meu", "minha", "nosso",
    "nossa", "ser", "estar", "ter", "haver", "fazer", "ir", "vir", "ver", "dar", "foi", "sao",
    "era", "eram", "seja", "sejam", "pode", "podem", "deve", "devem", "tem", "temos", "tinha",
    "cada", "todo", "toda", "todos", "todas", "outro", "outra", "outros", "outras", "mesmo",
    "mesma", "parte", "pagina", "capitulo", "exercicio", "exercicios", "questao", "questoes",
    "pdf", "jpg", "jpeg", "png", "webp", "the", "and", "for", "with", "from", "that", "this",
    "are", "was", "were", "have", "has",
];

pub const CONFIDENT_MIN_SCORE: f64 = 0.18;
pub const CONFIDENT_MIN_MARGIN: f64 = 0.06;
pub const MIN_SUGGESTION_SCORE: f64 = 0.08;
pub const CATALOG_MIN_SCORE: f64 = 0.16;
pub const CATALOG_MIN_MARGIN: f64 = 0.05;

/// Resultado da tokenização: mapa stem -> frequência e stem -> forma legível mais frequente.
pub struct Tokenized {
    pub terms: HashMap<String, f64>,
    pub surface: HashMap<String, String>,
}

fn strip_diacritics(s: &str) -> String {
    s.nfkd()
        .filter(|c| !unicode_normalization::char::is_combining_mark(*c))
        .collect()
}

pub fn tokenize(text: &str, weight: f64) -> Tokenized {
    let stopwords: HashSet<&str> = STOPWORDS.iter().copied().collect();
    let stemmer = Stemmer::create(Algorithm::Portuguese);

    let mut terms: HashMap<String, f64> = HashMap::new();
    let mut surface_counts: HashMap<String, HashMap<String, usize>> = HashMap::new();

    for raw in text.split(|c: char| !c.is_alphanumeric()) {
        if raw.len() < 2 {
            continue;
        }
        let lower = raw.to_lowercase();
        let ascii = strip_diacritics(&lower);
        if ascii.len() < 2 || ascii.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        if stopwords.contains(ascii.as_str()) {
            continue;
        }
        let stem = stemmer.stem(&ascii).into_owned();
        if stem.len() < 2 {
            continue;
        }
        *terms.entry(stem.clone()).or_insert(0.0) += weight;
        *surface_counts
            .entry(stem)
            .or_default()
            .entry(lower)
            .or_insert(0) += 1;
    }

    let surface = surface_counts
        .into_iter()
        .map(|(stem, forms)| {
            let best = forms
                .into_iter()
                .max_by_key(|(_, c)| *c)
                .map(|(w, _)| w)
                .unwrap_or_else(|| stem.clone());
            (stem, best)
        })
        .collect();

    Tokenized { terms, surface }
}

pub fn merge_terms(target: &mut HashMap<String, f64>, src: &HashMap<String, f64>, scale: f64) {
    for (k, v) in src {
        *target.entry(k.clone()).or_insert(0.0) += v * scale;
    }
}

/// Limite de tamanho (25 MB) para extração de texto em PDF, evitando travamentos/OOM em livros escaneados gigantes.
const MAX_PDF_EXTRACT_BYTES: u64 = 25 * 1024 * 1024;

/// Extrai texto das primeiras `max_pages` páginas de um PDF com `pdf-extract`.
/// Retorna string vazia se não houver texto, exceder o limite de tamanho ou falhar.
pub fn extract_pdf_text_limited(path: &Path, max_pages: usize) -> String {
    if max_pages == 0 {
        return String::new();
    }
    if let Ok(meta) = std::fs::metadata(path) {
        if meta.len() > MAX_PDF_EXTRACT_BYTES {
            return String::new();
        }
    }
    std::panic::catch_unwind(|| match pdf_extract::extract_text_by_pages(path) {
        Ok(pages) => pages.into_iter().take(max_pages).collect::<Vec<_>>().join("\n"),
        Err(_) => String::new(),
    })
    .unwrap_or_default()
}

/// Extrai texto de um PDF (até 5 páginas por padrão).
pub fn extract_pdf_text(path: &Path) -> String {
    extract_pdf_text_limited(path, 5)
}

/// Retorna as primeiras `count` linhas não vazias do texto (para ponderação de cabeçalho/título).
pub fn first_non_empty_lines(text: &str, count: usize) -> String {
    text.lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .take(count)
        .collect::<Vec<_>>()
        .join("\n")
}

pub struct SubjectProfile {
    pub id: String,
    pub name: String,
    pub terms: HashMap<String, f64>,
}

pub struct Classification {
    pub subject_id: Option<String>,
    pub subject_name: Option<String>,
    pub score: f64,
    pub margin: f64,
    pub confident: bool,
    pub reasons: Vec<String>,
}

/// Classifica um vetor de termos do documento contra os perfis das matérias de um semestre.
pub fn classify(doc: &Tokenized, profiles: &[SubjectProfile]) -> Classification {
    classify_with_thresholds(doc, profiles, CONFIDENT_MIN_SCORE, CONFIDENT_MIN_MARGIN)
}

/// Classifica um documento contra perfis usando limiares configuráveis de confiança.
pub fn classify_with_thresholds(
    doc: &Tokenized,
    profiles: &[SubjectProfile],
    confident_min_score: f64,
    confident_min_margin: f64,
) -> Classification {
    if doc.terms.is_empty() || profiles.is_empty() {
        return Classification {
            subject_id: None,
            subject_name: None,
            score: 0.0,
            margin: 0.0,
            confident: false,
            reasons: vec![],
        };
    }

    // IDF suave sobre as matérias do semestre + o documento atual.
    let n_docs = (profiles.len() + 1) as f64;
    let mut df: HashMap<&str, usize> = HashMap::new();
    for p in profiles {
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

    let tfidf_vec = |raw: &HashMap<String, f64>| -> (HashMap<String, f64>, f64) {
        let mut v = HashMap::with_capacity(raw.len());
        let mut norm_sq = 0.0;
        for (k, &tf) in raw {
            let w = (1.0 + tf.ln()).max(0.0) * idf(k);
            norm_sq += w * w;
            v.insert(k.clone(), w);
        }
        (v, norm_sq.sqrt())
    };

    let (doc_vec, doc_norm) = tfidf_vec(&doc.terms);
    if doc_norm == 0.0 {
        return Classification {
            subject_id: None,
            subject_name: None,
            score: 0.0,
            margin: 0.0,
            confident: false,
            reasons: vec![],
        };
    }

    let mut ranked: Vec<(&SubjectProfile, f64, Vec<(String, f64)>)> = Vec::with_capacity(profiles.len());
    for p in profiles {
        if p.terms.is_empty() {
            ranked.push((p, 0.0, vec![]));
            continue;
        }
        let (p_vec, p_norm) = tfidf_vec(&p.terms);
        if p_norm == 0.0 {
            ranked.push((p, 0.0, vec![]));
            continue;
        }
        let mut dot = 0.0;
        let mut contrib: Vec<(String, f64)> = Vec::new();
        for (k, &dw) in &doc_vec {
            if let Some(&pw) = p_vec.get(k) {
                let c = dw * pw;
                dot += c;
                contrib.push((k.clone(), c));
            }
        }
        let sim = dot / (doc_norm * p_norm);
        contrib.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        ranked.push((p, sim, contrib));
    }

    ranked.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

    let (best_profile, best_score, best_contrib) = &ranked[0];
    let second_score = ranked.get(1).map(|r| r.1).unwrap_or(0.0);
    let margin = (*best_score - second_score).max(0.0);

    if *best_score < MIN_SUGGESTION_SCORE {
        return Classification {
            subject_id: None,
            subject_name: None,
            score: *best_score,
            margin,
            confident: false,
            reasons: vec![],
        };
    }

    let confident = *best_score >= confident_min_score
        && (profiles.len() == 1 || margin >= confident_min_margin);

    let reasons = best_contrib
        .iter()
        .take(5)
        .map(|(stem, _)| doc.surface.get(stem).cloned().unwrap_or_else(|| stem.clone()))
        .collect();

    Classification {
        subject_id: Some(best_profile.id.clone()),
        subject_name: Some(best_profile.name.clone()),
        score: *best_score,
        margin,
        confident,
        reasons,
    }
}

/// Extrai os `max_terms` termos legíveis mais discriminativos (TF-IDF inter-matérias)
/// para cada matéria de um corpus em lote. Usado pelo gerador offline `build_catalog`.
pub fn extract_top_terms_per_corpus(
    docs_by_subject: &[(String, String)],
    max_terms: usize,
) -> HashMap<String, Vec<String>> {
    if docs_by_subject.is_empty() || max_terms == 0 {
        return HashMap::new();
    }

    let tokenized: Vec<(&str, Tokenized)> = docs_by_subject
        .iter()
        .map(|(name, text)| (name.as_str(), tokenize(text, 1.0)))
        .collect();

    let n_docs = tokenized.len() as f64;
    let mut df: HashMap<&str, usize> = HashMap::new();
    for (_, tok) in &tokenized {
        for k in tok.terms.keys() {
            *df.entry(k.as_str()).or_insert(0) += 1;
        }
    }

    let mut result = HashMap::with_capacity(tokenized.len());
    for (name, tok) in &tokenized {
        let mut scored: Vec<(String, f64)> = tok
            .terms
            .iter()
            .filter_map(|(stem, &tf)| {
                let d = *df.get(stem.as_str()).unwrap_or(&1) as f64;
                // Ignora termos presentes em >70% das matérias quando o corpus tem >= 4 matérias.
                if tokenized.len() >= 4 && (d / n_docs) > 0.70 {
                    return None;
                }
                let idf = ((n_docs + 1.0) / (d + 1.0)).ln() + 1.0;
                let w = (1.0 + tf.ln()).max(0.0) * idf;
                let surface = tok.surface.get(stem).cloned().unwrap_or_else(|| stem.clone());
                Some((surface, w))
            })
            .collect();
        scored.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        let top = scored
            .into_iter()
            .take(max_terms)
            .map(|(w, _)| w)
            .collect();
        result.insert((*name).to_string(), top);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn profile(id: &str, name: &str, kw: &str, docs: &str) -> SubjectProfile {
        let mut terms = HashMap::new();
        merge_terms(&mut terms, &tokenize(name, 3.0).terms, 1.0);
        merge_terms(&mut terms, &tokenize(kw, 4.0).terms, 1.0);
        merge_terms(&mut terms, &tokenize(docs, 1.0).terms, 1.0);
        SubjectProfile {
            id: id.to_string(),
            name: name.to_string(),
            terms,
        }
    }

    #[test]
    fn parser_normalizes_portuguese_and_classifies_subject() {
        let profiles = vec![
            profile("calc", "Cálculo I", "integral, derivada, limite", "teorema fundamental do calculo integrais indefinidas"),
            profile("fis", "Física I", "cinematica, forca, newton", "leis de newton energia cinetica aceleracao"),
            profile("alg", "Álgebra Linear", "matriz, vetor, autovalor", "espacos vetoriais determinantes transformacoes lineares"),
        ];

        let doc = tokenize("Lista 3 — Cálculo de integrais e derivadas por substituição e limites", 1.0);
        let res = classify(&doc, &profiles);
        assert_eq!(res.subject_id.as_deref(), Some("calc"));
        assert!(res.confident, "esperava confiança alta: score={} margin={}", res.score, res.margin);
        assert!(!res.reasons.is_empty());
    }

    #[test]
    fn parser_routes_textless_doc_to_manual() {
        let profiles = vec![
            profile("calc", "Cálculo I", "integral, derivada", ""),
            profile("fis", "Física I", "newton, forca", ""),
        ];
        // Imagem genérica sem texto nem nome indicativo
        let doc = tokenize("IMG_20261208_104512.jpg", 1.0);
        let res = classify(&doc, &profiles);
        assert!(!res.confident);
        assert!(res.subject_id.is_none());
    }

    #[test]
    fn parser_extract_top_terms_filters_common_words() {
        let corpus = vec![
            ("Banco de Dados".into(), "universidade sql normalizacao chave primaria sql relacional".into()),
            ("Redes".into(), "universidade tcp udp roteamento protocolo ethernet tcp".into()),
            ("Compiladores".into(), "universidade lexico sintatico ast gramatica parser".into()),
            ("Grafos".into(), "universidade dijkstra kruskal aresta vertice bfs".into()),
        ];
        let top = extract_top_terms_per_corpus(&corpus, 5);
        let bd = &top["Banco de Dados"];
        assert!(bd.iter().any(|w| w == "sql"));
        assert!(!bd.iter().any(|w| w == "universidade"), "termo comum a todas as matérias deveria ser filtrado");
    }
}
