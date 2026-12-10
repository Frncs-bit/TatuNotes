//! Gerador offline (dev-only) de `default_catalog.json` a partir de uma pasta de documentos
//! organizada por matéria: `<input>/<Nome da Matéria>/*.{pdf,md,txt,py,c,cpp,java,js,ts,sql,tex}`.
//!
//! Uso:
//!   cargo run -p webfacul-core --bin build_catalog -- \
//!     --input "C:\docs_curso" \
//!     --output "crates/webfacul-core/data/default_catalog.json" \
//!     --institution "UFC" \
//!     --course "Ciência da Computação" \
//!     --max-terms 45

use std::env;
use std::fs;
use std::path::{Path, PathBuf};

use webfacul_core::catalog::{CatalogSubject, SubjectCatalog, CATALOG_SCHEMA_VERSION};
use webfacul_core::parser::{extract_pdf_text, extract_top_terms_per_corpus};

const COLORS: &[&str] = &[
    "#6B7F4E", "#8FA382", "#C2703D", "#A65E46", "#C9A04A",
    "#B79E78", "#7A5638", "#5E7275", "#7D5A6B", "#8A8A4A",
];
const ICONS: &[&str] = &[
    "folha", "broto", "cogumelo", "montanha", "flor", "pinheiro",
    "gota", "sol", "pena", "bolota", "lua", "onda",
];

fn collect_subject_text(dir: &Path) -> String {
    let mut out = String::new();
    let Ok(entries) = fs::read_dir(dir) else {
        return out;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            out.push('\n');
            out.push_str(&collect_subject_text(&path));
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();
        let text = match ext.as_str() {
            "pdf" => extract_pdf_text(&path),
            "md" | "markdown" | "txt" | "py" | "c" | "h" | "cpp" | "java" | "js" | "ts" | "sql"
            | "tex" | "latex" => fs::read_to_string(&path).unwrap_or_default(),
            _ => String::new(),
        };
        if !text.is_empty() {
            out.push('\n');
            out.push_str(&text);
        }
    }
    out
}

fn split_code_and_name(folder: &str) -> (Option<String>, String) {
    if let Some((left, right)) = folder.split_once(" - ") {
        let code = left.trim();
        let name = right.trim();
        if !code.is_empty() && !name.is_empty() && code.len() <= 12 && code.chars().all(|c| c.is_alphanumeric()) {
            return (Some(code.to_string()), name.to_string());
        }
    }
    (None, folder.trim().to_string())
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let mut input: Option<PathBuf> = None;
    let mut output: Option<PathBuf> = None;
    let mut institution = "UFC".to_string();
    let mut course = "Ciência da Computação".to_string();
    let mut max_terms: usize = 45;

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--input" if i + 1 < args.len() => {
                input = Some(PathBuf::from(&args[i + 1]));
                i += 2;
            }
            "--output" if i + 1 < args.len() => {
                output = Some(PathBuf::from(&args[i + 1]));
                i += 2;
            }
            "--institution" if i + 1 < args.len() => {
                institution = args[i + 1].clone();
                i += 2;
            }
            "--course" if i + 1 < args.len() => {
                course = args[i + 1].clone();
                i += 2;
            }
            "--max-terms" if i + 1 < args.len() => {
                max_terms = args[i + 1].parse().unwrap_or(45);
                i += 2;
            }
            _ => {
                i += 1;
            }
        }
    }

    let Some(input_dir) = input else {
        eprintln!("Uso: build_catalog --input <pasta_materias> --output <arquivo.json> [--institution UFC] [--course \"...\"] [--max-terms 45]");
        std::process::exit(1);
    };
    let output_path = output.unwrap_or_else(|| PathBuf::from("crates/webfacul-core/data/default_catalog.json"));

    let mut folders: Vec<(Option<String>, String, String)> = Vec::new();
    let entries = fs::read_dir(&input_dir).expect("Falha ao ler pasta --input");
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let Some(folder_name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let (code, name) = split_code_and_name(folder_name);
        let text = collect_subject_text(&path);
        if !text.trim().is_empty() {
            folders.push((code, name, text));
        }
    }
    folders.sort_by(|a, b| a.1.to_lowercase().cmp(&b.1.to_lowercase()));

    let corpus: Vec<(String, String)> = folders
        .iter()
        .map(|(_, name, text)| (name.clone(), text.clone()))
        .collect();
    let top_map = extract_top_terms_per_corpus(&corpus, max_terms);

    let subjects: Vec<CatalogSubject> = folders
        .into_iter()
        .enumerate()
        .map(|(idx, (code, name, _))| {
            let keywords = top_map.get(&name).cloned().unwrap_or_default();
            let aliases = code.iter().cloned().collect();
            CatalogSubject {
                code,
                name,
                aliases,
                semester_hint: None,
                color: COLORS[idx % COLORS.len()].to_string(),
                icon: ICONS[idx % ICONS.len()].to_string(),
                keywords,
                keyword_weights: std::collections::HashMap::new(),
                prerequisites: vec![],
            }
        })
        .collect();

    let catalog = SubjectCatalog {
        schema_version: CATALOG_SCHEMA_VERSION,
        id: format!("{}-custom", institution.to_lowercase().replace(' ', "-")),
        name: format!("{institution} — {course}"),
        institution,
        course,
        language: "pt-BR".to_string(),
        subjects,
    };

    if let Some(parent) = output_path.parent() {
        fs::create_dir_all(parent).expect("Falha ao criar pasta de saída");
    }
    let json = serde_json::to_string_pretty(&catalog).expect("Falha ao serializar JSON");
    fs::write(&output_path, format!("{json}\n")).expect("Falha ao gravar arquivo de saída");
    println!(
        "Catálogo gerado com {} matérias em {}",
        catalog.subjects.len(),
        output_path.display()
    );
}
