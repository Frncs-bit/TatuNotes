# Relatorio.md [CHANGELOG]

> RULE: Prepend an entry under `## LOG` on EVERY code iteration or sprint close. Include date, branch, `git log` ref, file delta, tests run.

## FORMAT
```markdown
### YYYY-MM-DD | <sprint/iter> | `<branch>`
- commits: `<hash> <msg>`
- delta: `<path>: <summary>`
- tests: `<cmd/check> -> PASS|N/A`
```

## LOG

### 2026-12-11 | Hotfix — Gradiente do tema Floresta desligado por padrão | `main`
- commits: `5a76b17` `Fix: desativar gradiente de fundo por padrao no tema Floresta em theme.ts, index.html e styles.css`
- delta:
  - `src/ui/theme.ts`, `index.html`, `src/styles.css`: `florestaGradient` alterado para `false` por padrão (e CSS do gradiente aplicado apenas com `[data-floresta-gradient='1']`).
- tests: `npm.cmd run build` (`tsc --noEmit && vite build`) -> PASS

### 2026-12-11 | Sprint 5 — Merge na `main` (README Técnico + 3 Prints de Surround) | `main`
- commits: `0ea6792` `Chore: merge sprint/5-readme-docs (README tecnico passo a passo com prints limpos e regra README_DOCS) na main` (inclui `ebc7af2` substituindo `editor-surround.gif` por `editor-surround-{1,2,3}.png`)
- delta:
  - Removido `docs/images/editor-surround.gif` e adicionada sequência de 3 prints (`editor-surround-{1,2,3}.png`) no `README.md` e `agents_local/Architecture.md`.
  - Merged `sprint/5-readme-docs` (16 arquivos) na `main` após aprovação explícita do usuário.
- tests: revisão visual das imagens e estrutura Markdown (PASS)

### 2026-12-11 | Sprint 5 — Reescrita Técnica do README + Prints Limpos + GIF Surround + Regra `README_DOCS` | `sprint/5-readme-docs`
- commits: `40eb4ce` `Feature: reescrita tecnica passo a passo do README com prints limpos, GIF de surround pelo teclado e regra README_DOCS em README.md, AGENTS.md, Architecture.md e docs/images`
- delta:
  - `README.md`: reescrito com descrição do app e print da Home no topo, pipeline passo a passo do parser (Individual vs. Em Lote, contagem de tokens, pesos, problemas resolvidos, aplicação concreta do grafo com exemplos `jacobi`/`vetor`/`Métodos` e failsafes), seção dedicada ao editor Markdown com GIF animado do surround pelo teclado (`ContextMenu`/`Shift+F10`), e arquitetura/stack resumidas em menor destaque ao final.
  - `docs/images/*`: 6 prints limpos + 3 versões limpas sem anotações vermelhas (`graph-jacobi.png`, `graph-overview.png`, `catalog-fallback-dropdown.png`) + `editor-surround.gif` capturado em execução real.
  - `AGENTS.md`, `agents_local/Architecture.md`: substituída a regra `PORTFOLIO_LOG` por `README_DOCS` refletindo a nova estrutura narrativa do README e mapeados os assets em `docs/images/*`.
- tests: revisão visual de todas as imagens limpas e do `editor-surround.gif` (PASS)

### 2026-12-11 | Sprint 4a — Encerramento & Merge na `main` + Skill Local `train-dataset` | `main`
- commits: `b10989b` `Chore: merge sprint/4-mudancas-iteracoes (multi-tema, editor pro, grafo amplo, splash Manim e portfolio log) na main`
- delta:
  - Merged `sprint/4-mudancas-iteracoes` (24 arquivos) na `main` após aprovação explícita do usuário.
  - `agents_local/Sprints.md`: status da Sprint `4a` atualizado para `DONE (b10989b)`.
  - `agents_local/skills/train-dataset/SKILL.md`, `AGENTS.md`, `agents_local/Architecture.md`: criada e registrada a skill local `train-dataset` para treinar/atualizar catálogos `tatunotes-catalog/v1` a partir de anexos do usuário.
  - Criada também skill global fora do repo em `C:\Users\franc\.gemini\config\skills\tatu-animations\` (+ `resources/tatu-mark.png`).
- tests: `npx.cmd tsc --noEmit` (PASS), `npm.cmd run build` (PASS), `cargo test -p webfacul-core` (20/20 PASS), `npm.cmd run tauri build` (PASS)

### 2026-12-11 | Sprint 4a — Splash Minimalista (Contraste & Centralização do Tatu) + Rebuild Release `.exe` | `sprint/4-mudancas-iteracoes`
- commits: `348261e` `Fix: animacao de entrada minimalista com emblema do tatu em alto contraste e centralizado no anel em splash.ts, styles.css e tatu_intro.py`
- delta:
  - `src/styles.css`: corrigido contraste do `tatu-mark.png` (silhueta creme sobre fundo transparente) colocando-o sobre badge `background: var(--c-moss)` (igual ao `.brand-mark`), e ajustado espaçamento do título abaixo do anel.
  - `src/ui/splash.ts`, `scripts/tatu_intro.py`: simplificada a animação para apenas 2 eixos sutis + 1 anel circular `Create()` + 1 pulso suave, centralizados exatamente no emblema via `getBoundingClientRect()`.
  - Recompilado release Windows em `target/release/webfacul.exe` e `target/release/bundle/nsis/TatuNotes_0.1.0_x64-setup.exe`.
- tests: inspeção visual no navegador (PASS), `npm.cmd run tauri build` (PASS)

### 2026-12-11 | Sprint 4a — Correção de tela preta no startup (WebView2) + Build Release Windows `.exe` | `sprint/4-mudancas-iteracoes`
- commits: `40e1243` `Fix: failsafe de saida e viewport no splash Manim, clamp de threshold na sidebar e recuperacao de erro no boot em splash.ts, sidebar.ts e main.ts`
- delta:
  - `src/ui/splash.ts`: adicionados timers failsafe rígidos independentes do `requestAnimationFrame` (`leaveFailsafe` + `hardFailsafe`), sincronização dinâmica do tamanho do viewport dentro de `drawFrame` (evita canvas `0x0` no boot inicial do HWND WebView2), captura do `start` no 1º frame real (impede pulo da vinheta em cold-start) e `try/catch` defensivo.
  - `src/ui/sidebar.ts`: clamp no `threshold` do `IntersectionObserver` (`1 / Math.max(1, window.innerWidth)`) impedindo `RangeError` (`Infinity`) quando `window.innerWidth === 0` no carregamento inicial do WebView2.
  - `src/main.ts`: tratamento `.catch()` no `boot()` garantindo remoção da splash e exibição de erro explícito com botão de recarregar em vez de tela preta silenciosa.
  - Build release Tauri gerado em `target/release/webfacul.exe` e instalador NSIS em `target/release/bundle/nsis/TatuNotes_0.1.0_x64-setup.exe`.
- tests: `npx.cmd tsc --noEmit` (PASS), `npm.cmd run build` (PASS), `cargo test -p webfacul-core` (20/20 PASS), `npm.cmd run tauri build` (PASS)

### 2026-12-11 | Sprint 4a — Editor (Tabelas GFM + Menu Surround), Grafo (Apenas Disciplinas + Quadro Amplo), Splash Manim & Portfolio Log | `sprint/4-mudancas-iteracoes`
- commits: `eb4f302` `Feature: tabelas GFM e menu rapido surround no editor, modo apenas disciplinas e quadro amplo no grafo, splash Manim e secao autoral em editor.ts, graph.ts, splash.ts, styles.css, README.md e AGENTS.md`
- delta:
  - `src/ui/editor.ts`, `src/styles.css`: renderização de tabelas GFM em Live Preview via `TableWidget` no `blockWidgetField` (`StateField`), substituição das opções de linguagens específicas por uma única opção `Código` (` ```text\nbloco de texto\n``` ` com seleção em `bloco de texto`), auto-scroll com setas (`scrollIntoView`), menu rápido no botão direito envolvendo (surround) o texto selecionado (`Shift + Clique direito` preserva o menu nativo) e seleção automática do bloco/parágrafo inteiro ao acionar pela tecla `ContextMenu` / `Shift+F10`.
  - `src/views/graph.ts`, `src/styles.css`: adicionado modo `"Apenas disciplinas"` (oculta termos e agrupa disciplinas irmãs suavemente por matiz de semelhança), quadro `#/grafo` esticado em largura total (`.view:has(.graph-page)`) e maior altura (`min-height: 680px`), movendo `#g-inspector` para baixo em grade horizontal.
  - `src/ui/splash.ts`, `src/main.ts`, `src/styles.css`, `scripts/tatu_intro.py`: vinheta de entrada estilo Manim em Canvas 2D HiDPI a 60 FPS (`NumberPlane` + curvas paramétricas `Create()` + convergência revelando `public/tatu-mark.png`), rodando a cada abertura, sensível ao tema ativo e pulável com clique/`Esc` (+ cena Manim Community opcional em Python).
  - `README.md`, `AGENTS.md`, `agents_local/{Architecture,Design}.md`: adicionada seção criteriosa de autoria e separação de mérito (algoritmos e sistemas vs. assistência da IA) no `README.md` e regra `PORTFOLIO_LOG` em `AGENTS.md`.
- tests: `npx.cmd tsc --noEmit` (PASS), `npm.cmd run build` (PASS), `cargo test -p webfacul-core` (20/20 PASS)

### 2026-12-10 | Sprint 4a — Unificação tipográfica do Grimório + Toggle de gradiente no Floresta | `sprint/4-mudancas-iteracoes`
- commits: `8c627a5` `Fix: unificar fonte e tamanho do Grimorio aos demais temas e adicionar toggle de gradiente no Floresta em theme.ts, settings.ts e styles.css`
- delta:
  - `src/styles.css`, `src/main.ts`, `agents_local/Design.md`: removidas fontes customizadas do Grimório (`Cinzel`/`Cormorant`/`Plus Jakarta Sans`) para manter exatamente a mesma família e tamanho (`Fraunces Variable` + `Nunito Sans Variable`) dos outros dois temas.
  - `src/ui/theme.ts`, `src/views/settings.ts`, `index.html`, `src/styles.css`: adicionado toggle `florestaGradient` (ON/OFF) nas Configurações aplicando gradiente atmosférico radial (padrão Lazuli adaptado ao Floresta) quando ligado e fundo sólido limpo quando desligado.
- tests: `npx.cmd tsc --noEmit` (PASS), `npm run build` (PASS)

### 2026-12-10 | Sprint 4a — 3 Iterações de UI/UX, Temas (Floresta/Lazuli/Grimório), Editor Pro & Polimento | `sprint/4-mudancas-iteracoes`
- commits:
  - `edac19b` `Feature: sistema multi-tema Floresta, Lazuli com ornamentos/fantasminhas, Grimorio com fundos CC0 e tela #/configuracoes em src/ui/theme.ts, ornaments.ts, settings.ts e styles.css`
  - `028b5cc` `Feature: atalhos pro no editor Markdown, menu slash e widget interativo de blocos de codigo com copiar e linhas em editor.ts, markdown.ts, item.ts e styles.css`
  - `9620b79` `Feature: icones Lucide uniformes, quadro #/grafo maior com busca debounce 1.5s e canvas tematico, e correcoes de alinhamento e contraste em icons.ts, graph.ts e styles.css`
- delta:
  - **Iteração 1:** `src/ui/theme.ts`, `src/ui/ornaments.ts`, `src/views/settings.ts`, `public/themes/{grimoire-desk,grimoire-horizon}.jpg` (Wikimedia Commons CC0/Public Domain), `@fontsource/{cinzel,cormorant-garamond,plus-jakarta-sans,jetbrains-mono}`, prevenção de FOUC + `color-scheme` em `index.html`, ornamentos SVG exclusivos (`BotanicalCornerSvg`, `HangingLanternSvg`, `SpectralGhostSvg`, `GrimoireFiligreeSvg`) com toggle, e tela `#/configuracoes`.
  - **Iteração 2:** `src/ui/editor.ts`, `src/ui/markdown.ts`, `src/views/item.ts`: atalhos completos (`Ctrl+B/I/E/K`, `Ctrl+Shift+C/X/L/M`, `Ctrl+1..4`, `Ctrl+S`, continuação inteligente de listas), menu flutuante `/`, diálogo de cola de atalhos e widget especial de bloco de código (`CodeBlockWidget` via `StateField`) com syntax highlight, badge da linguagem, numeração de linhas opcional e botão Copiar.
  - **Iteração 3:** `src/ui/icons.ts` migrado para `lucide` oficial (`stroke-width="1.85"`, `currentColor`), `src/views/graph.ts` com quadro maior (`min-height: 600px`), busca com debounce de `1,5s`, canvas reativo aos 3 temas (`getThemeCanvasPalette`), correção do input de busca sem `.field`, eliminação de fundos `#fff` hardcoded em modo escuro e foco acessível `:focus-visible`.
- tests: `cargo test -p webfacul-core` (20/20 PASS), `npx.cmd tsc --noEmit` (PASS), `npm run build` (PASS)

### 2026-12-10 | Sprint 3a — Encerramento & Merge na `main` | `main`
- commits: `3fd483d` `Chore: merge sprint/3-grafo-catalogo (catalogo 20+ keywords, grafo bipartido 2-passos e visualizacao #/grafo) na main`
- delta:
  - Merged `sprint/3-grafo-catalogo` (18 arquivos) na `main` após aprovação do usuário.
  - `agents_local/Sprints.md`: status da Sprint `3a` atualizado para `DONE`.
- tests: `cargo test -p webfacul-core` (20/20 PASS), `cargo check --workspace` (PASS), `npx.cmd tsc --noEmit` (PASS), `npm run build` (PASS)

### 2026-12-10 | Sprint 3a — Catálogo 20+ keywords + pré-requisitos, Grafo Bipartido 2-passos e Visualização `#/grafo` | `sprint/3-grafo-catalogo`
- commits: `4346373` `Feature: catalogo UFC 20+ keywords e pre-requisitos, motor 2-passos em grafo bipartido com deduplicacao e visualizacao interativa #/grafo em webfacul-core, src-tauri e src`
- delta:
  - `crates/webfacul-core/data/default_catalog.json`: todas as 146 disciplinas atualizadas para baseline `>= 20` keywords técnicas (média 26,4, min 20, max 37) + 147 arestas oficiais de `prerequisites` + `keywordWeights` opcional.
  - `crates/webfacul-core/src/{catalog,models,storage}.rs`: motor em 2 passos sobre grafo bipartido `Termo <-> Matéria` (Top-8 por IDF + sinergia multiplicativa saturada + desempate por termos exclusivos + suporte direcional de pré-requisitos `A -> B`), `merge_terms_dedup` anti-dupla contagem semântica (`local_override` usando `max`), `compute_similarity_colors` (seriação por semelhança de termos para colorir matérias irmãs com tons próximos), `get_knowledge_graph` e `upsert_catalog_subject`.
  - `src-tauri/src/lib.rs`, `src/{tauri,repo,main,styles}.*`, `index.html`, `src/ui/icons.ts`, `src/views/graph.ts`: nova tela `#/grafo` em `d3-force` + Canvas 2D sem separação de semestre, com destaque visual para peso/origem local, cores dinâmicas por semelhança, busca, modos de exibição, painel lateral de edição de termos/pesos/pré-requisitos e exportação JSON / PNG + importação JSON.
- tests: `cargo test -p webfacul-core` (20/20 PASS), `cargo check --workspace` (PASS), `npx.cmd tsc --noEmit` (PASS), `npm run build` (PASS)

### 2026-12-10 | Sprint 2 — Encerramento & Merge na `main` | `main`
- commits: `faf9cb5` `Chore: merge sprint/2-sort-lote (banco padrao UFC, README, lote em stack com fila de 8, desfazer 10s, icone tatu e adocao de pastas) na main`
- delta:
  - Merged `sprint/2-sort-lote` (incluindo `sprint/2-banco-padrao`, 22 arquivos) na `main` após aprovação do usuário.
  - `agents_local/Sprints.md`: status das Sprints `2a` e `2` atualizado para `DONE`.
- tests: `cargo test -p webfacul-core` (16/16 PASS), `cargo check --workspace` (PASS), `npx.cmd tsc --noEmit` (PASS), `npm run build` (PASS)

### 2026-12-10 | Sprint 2 — Ícone tatu na janela + detecção de pastas novas na raiz no startup | `sprint/2-sort-lote`
- commits: `503e812` `Feature: icone tatu na janela em runtime e deteccao de pastas novas na raiz da biblioteca no startup em src-tauri, storage.rs, forms.ts e main.ts`
- delta:
  - `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`: ativada feature `image-png` no Tauri e aplicado `win.set_icon(icons/128x128.png)` no `.setup()` para garantir o ícone do tatu na barra/gerenciador de janelas em runtime (Windows/Linux).
  - `crates/webfacul-core/src/{models,storage}.rs`: adicionados `list_untracked_root_folders` e `adopt_root_folder` (alocar pasta solta em `<Lib>/` dentro de um semestre como matéria já enriquecida + indexada, ou importar como novo semestre).
  - `src/tauri.ts`, `src/repo.ts`, `src/ui/forms.ts`, `src/main.ts`: diálogo `adoptRootFoldersDialog` disparado automaticamente ao abrir o app quando há pastas novas na raiz da biblioteca, perguntando em qual semestre alocar cada uma.
- tests: `cargo test -p webfacul-core` (16/16 PASS), `cargo check --workspace` (PASS), `npx.cmd tsc --noEmit` (PASS), `npm run build` (PASS)

### 2026-12-10 | Sprint 2 — Pré-ranking de títulos (50x), famílias de pastas, peso 2x/3x, limite de páginas PDF e Desfazer 10s | `sprint/2-sort-lote`
- commits: `93733d8` `Feature: pre-ranking de titulos em lotes de 50, familias de pastas, peso 2x/3x nas 10 linhas, limite de paginas PDF e Desfazer 10s em webfacul-core, src-tauri e src`
- delta:
  - `crates/webfacul-core/src/parser.rs`: `extract_pdf_text_limited` via `extract_text_by_pages` (2 páginas em batch, até 5 em standalone) e `first_non_empty_lines(10)`.
  - `crates/webfacul-core/src/catalog.rs`: `match_existing_subjects_to_catalog_family` (ex.: `"Métodos"` / `"Métodos Numéricos"` casa `Métodos Numéricos I` e `II`), `score_title_familiarity` e bônus triplicado para código/nome específico nas 10 primeiras linhas.
  - `crates/webfacul-core/src/storage.rs`, `models.rs`, `src-tauri/src/lib.rs`: `scan_folder_for_semester` (pré-análise de títulos em chunks de 50, imagens no final), `analyze_file_batch` (2 páginas), peso 2x nas 10 primeiras linhas + 4.5x no título + 3x para nome/código específico, e `undo_batch_action`.
  - `src/ui/dom.ts`, `forms.ts`, `views/home.ts`, `styles.css`: PDFs sem texto/imagens empurrados para o final da fila, e toast com botão **Desfazer** ativo por 10 segundos após o lote.
- tests: `cargo test -p webfacul-core` (15/15 PASS), `cargo check --workspace` (PASS), `npx.cmd tsc --noEmit` (PASS), `npm run build` (PASS)

### 2026-12-10 | Sprint 2 — Fila deslizante de 8 documentos + comandos async | `sprint/2-sort-lote`
- commits: `a66fa33` `Fix: fila deslizante de 8 arquivos, comandos async e limite de 25MB em PDF para evitar crash em pastas grandes em storage.rs, lib.rs e forms.ts`
- delta:
  - `crates/webfacul-core/src/{models,storage}.rs`: novo `scan_folder` (`FolderScanListing`) listando apenas caminhos suportados sem extrair texto nem hash; `parser.rs` limita extração `pdf-extract` a 25 MB para evitar OOM em PDFs gigantes.
  - `src-tauri/src/lib.rs`: `analyze_file`, `scan_folder` e `analyze_folder` convertidos para `async fn` (executam fora da thread principal da UI).
  - `src/ui/forms.ts`, `src/views/home.ts`, `src/tauri.ts`, `src/repo.ts`, `src/styles.css`: `batchStackDialog` agora opera em janela deslizante de no máximo `8` documentos prontos (`BATCH_QUEUE_LIMIT = 8`), preenchendo 1 novo arquivo em background sempre que o usuário aceita/pula um card, e fazendo streaming 1-por-1 no `Aceitar todos`.
- tests: `cargo test -p webfacul-core` (14/14 PASS), `cargo check --workspace` (PASS), `npx.cmd tsc --noEmit` (PASS), `npm run build` (PASS)

### 2026-12-10 | Sprint 2 — Organização de pasta em lote (Popups em Stack + Aceitar todos) & README de portfólio | `sprint/2-sort-lote`
- commits:
  - `9e533f0` `Chore: adicionar README.md de portifolio detalhando arquitetura e algoritmo em README.md e Architecture.md` (em `sprint/2-banco-padrao`, herdado)
  - `9a3cca2` `Feature: organizacao de pasta em lote com popups em stack e Aceitar todos em storage.rs, forms.ts, home.ts e styles.css`
- delta:
  - `README.md`: documentação de portfólio cobrindo arquitetura local-first, pipeline híbrido de classificação em 2 estágios (TF-IDF + enriquecimento silencioso + score assimétrico no catálogo + mesclagem local/padrão) e gerador offline `build_catalog`.
  - `crates/webfacul-core/src/{models,storage}.rs`, `src-tauri/src/lib.rs`, `src/{tauri,repo}.ts`: novo `BatchScanResult` e comando `analyze_folder(semester_id, folder_path, recursive)` reutilizando o motor em 2 estágios + SHA-256.
  - `src/ui/forms.ts`, `src/views/home.ts`, `src/styles.css`: botão **Organizar pasta** na Home e diálogo `batchStackDialog` com cards empilhados visualmente (`.batch-stack` / `.batch-card.is-front|is-back-1|is-back-2`), ações **Pular** / **Aceitar e próximo**, opção **Mover originais** e botão **Aceitar todos (N)** com criação deduplicada de novas matérias.
- tests: `cargo test -p webfacul-core` (14/14 PASS), `cargo check --workspace` (PASS), `npx.cmd tsc --noEmit` (PASS), `npm run build` (PASS)

### 2026-12-10 | Sprint 2a — Mesclagem local+padrão e score assimétrico (Top-3) | `sprint/2-banco-padrao`
- commits: `1570178` `Fix: mesclar catalogo local sobre o padrao e sugerir top-3 materias mais proximas com score assimetrico em catalog.rs, storage.rs e forms.ts`
- delta:
  - `crates/webfacul-core/src/catalog.rs`: `load_active_catalog` agora sempre mescla `.tatunotes/catalog.json` sobre o padrão embutido (prioridade local sem nunca descartar o padrão); novo `rank_catalog_candidates` com score híbrido (cosseno + cobertura ponderada do perfil + bônus de código/nome/sigla) imune a PDFs longos, retornando até 3 opções mais próximas.
  - `crates/webfacul-core/src/models.rs`, `storage.rs`: adicionado `suggested_new_subjects` (`Vec<NewSubjectSuggestion>`) e `confident` em `NewSubjectSuggestion`; catálogo padrão só é ignorado quando há convergência garantida (`cls.confident`) em diretório existente.
  - `src/tauri.ts`, `src/ui/forms.ts`: `suggestAddDialog` exibe as top-3 opções do banco padrão em `<optgroup label="Criar nova matéria (Banco padrão)">`, pré-selecionando a criação automática quando o match é forte ou superior ao match fraco local.
- tests: `cargo test -p webfacul-core` (13/13 PASS), `cargo check --workspace` (PASS), `npx.cmd tsc --noEmit` (PASS), `npm run build` (PASS)

### 2026-12-10 | Sprint 2a — Banco Padrão (Catálogo UFC CC em JSON) | `sprint/2-banco-padrao`
- commits: `02f661b` `Feature: banco padrao UFC em JSON, enriquecimento de materias e sugestao de criacao no parser em webfacul-core, src-tauri e src`
- delta:
  - `crates/webfacul-core/data/default_catalog.json`: catálogo padrão embutido (`tatunotes-catalog/v1`, 146 disciplinas da grade UFC Ciência da Computação — 32 obrigatórias + 114 optativas — com códigos, equivalências/siglas e keywords).
  - `crates/webfacul-core/src/catalog.rs`, `models.rs`, `parser.rs`, `storage.rs`: carregamento embutido + override em `.tatunotes/catalog.json`, enriquecimento silencioso de matérias vazias (match por nome/sigla/código), fallback Estágio 2 sugerindo criação de nova matéria (`suggested_new_subject`), comandos de exportação/importação/reset JSON.
  - `crates/webfacul-core/src/bin/build_catalog.rs`: CLI offline (dev-only) para gerar/atualizar `default_catalog.json` em lote a partir de pastas de documentos via TF-IDF inter-matérias.
  - `src-tauri/src/lib.rs`, `src/tauri.ts`: comandos Tauri `get_catalog_summary`, `export_catalog_json`, `import_catalog_json`, `reset_catalog`.
  - `src/ui/forms.ts`, `src/views/home.ts`, `src/styles.css`: `suggestAddDialog` exibe `+ Criar "<Matéria>"` quando o banco padrão reconhece o documento (inclusive em semestres vazios), cria a matéria já com `keywords` (deduplicando no mesmo lote) e salva o arquivo.
- tests: `cargo test -p webfacul-core` (13/13 PASS), `cargo check --workspace` (PASS), `npx.cmd tsc --noEmit` (PASS), `npm run build` (PASS)

### 2026-12-08 | Sprint 1 — Encerramento & Merge na `main` | `main`
- commits: `57b34fd` `Chore: merge sprint/1-mvp-desktop (MVP Desktop TatuNotes) na main`
- delta:
  - Merged `sprint/1-mvp-desktop` (99 files, MVP Desktop TatuNotes completo) into `main` após aprovação do usuário.
  - `agents_local/Sprints.md`: status da Sprint 1 atualizado para `DONE`.
- tests: Todos os testes da Sprint 1 aprovados (`cargo test -p webfacul-core` 7/7 PASS, `tsc --noEmit`, `npm run build`, `npm run tauri build` -> `TatuNotes_0.1.0_x64-setup.exe`).

### 2026-12-08 | Sprint 1 — Novo ícone oficial do TatuNotes | `sprint/1-mvp-desktop`
- commits: `e232137` `Feature: substituir icone do app pelo novo logo tatu adaptado em public/, src-tauri/icons/ e src/ui/icons.ts`
- delta:
  - `public/{tatu-mark.png,icon-192.png,icon-512.png}`, `src-tauri/icons/*`: recortadas margens brancas do logo anexado, removido fundo branco preservando antialiasing, recolorido em creme `#F5F0E6` sobre squircle verde-musgo `#54693E`, e regenerados todos os ícones nativos Tauri (`.ico`, `.icns`, PNGs).
  - `index.html`, `vite.config.ts`, `src/ui/icons.ts`, `src/styles.css`, `agents_local/Architecture.md`: substituído o SVG antigo pelo novo logo (`tatu-mark.png` / `icon-192.png`).
- tests: `npx.cmd tsc --noEmit; npm run build; npm run tauri build` -> PASS (`TatuNotes_0.1.0_x64-setup.exe`, 5.10 MiB)

### 2026-12-08 | Sprint 1 — Cards de matérias na Home + limite de 4 recentes | `sprint/1-mvp-desktop`
- commits: `7237c4a` `Feature: cards de materias do semestre na home e limite de 4 recentes em src/views/home.ts e src/styles.css`
- delta:
  - `src/views/home.ts`, `src/styles.css`: adicionada seção **Matérias** em cards (`.subject-grid` / `.subject-card`) logo abaixo do seletor de semestre na Home; seção **Abertos recentemente** posicionada abaixo e limitada aos últimos 4 arquivos (`recent.slice(0, 4)`).
- tests: `npx.cmd tsc --noEmit; npm run build; npm run tauri build` -> PASS (`TatuNotes_0.1.0_x64-setup.exe`, 5.04 MiB)

### 2026-12-08 | Sprint 1 — Fix botões de adição por semestre e escopo do parser | `sprint/1-mvp-desktop`
- commits: `21ee163` `Fix: exibir botoes de adicao em qualquer semestre e restringir parser/duplicatas ao semestre ativo em src/views/home.ts e storage.rs`
- delta:
  - `src/views/home.ts`: exibe `+ Adicionar documento` e `Nova nota` em qualquer semestre selecionado (mesmo sem matérias ainda — se vazio, orienta e abre o diálogo de nova matéria).
  - `crates/webfacul-core/src/storage.rs`: adicionado `find_duplicate_by_sha256_in_semester` e usado em `analyze_file` para garantir que tanto a classificação quanto a detecção de duplicatas fiquem restritas apenas ao semestre selecionado; adicionado teste unitário validando isolamento entre semestres.
- tests: `cargo test -p webfacul-core` (7/7 PASS), `npx.cmd tsc --noEmit; npm run build; npm run tauri build` -> PASS (`TatuNotes_0.1.0_x64-setup.exe`, 5.04 MiB)

### 2026-12-08 | Sprint 1 — Notas seamless (Live Preview) abaixo de PDF/código/vídeo | `sprint/1-mvp-desktop`
- commits: `24bd0af` `Feature: notas seamless com Live Preview Markdown fora da caixa abaixo de PDF/codigo/video em src/views/item.ts`
- delta:
  - `src/views/item.ts`, `src/ui/editor.ts`, `src/main.ts`, `src/styles.css`: separou o `.viewer-card` (caixa exclusiva para PDF, código, vídeo e imagem) e moveu as notas para fora em `.item-notes-seamless` diretamente sobre o fundo, reutilizando `mountMarkdownEditor` (CodeMirror 6 Live Preview estilo Obsidian + KaTeX + checklists + auto-save via `saveItemNotes` e cleanup no `disposeView`).
- tests: `npx.cmd tsc --noEmit; npm run build; npm run tauri build` -> PASS (`TatuNotes_0.1.0_x64-setup.exe`, 5.04 MiB)

### 2026-12-08 | Sprint 1 — Editor Markdown Live Preview (Obsidian / CodeMirror 6) | `sprint/1-mvp-desktop`
- commits: `e300de8` `Feature: editor Markdown Live Preview estilo Obsidian (CodeMirror 6) e alinhamento de checklists em src/ui/editor.ts e src/styles.css`
- delta:
  - `src/ui/editor.ts`: substituído TipTap por **CodeMirror 6 Live Preview** (`@codemirror/view`, `@codemirror/lang-markdown`, `@lezer/markdown` GFM + KaTeX). Linhas sem cursor ocultam marcadores (`#`, `**`, `*`, `~~`, `` ` ``, `>`, `-`, `[ ]`, `$...$`) e renderizam widgets inline (checkbox circular clicável, bullet, hr, KaTeX); linha ativa revela a sintaxe crua para edição direta (ex.: remover `#`), mantendo tipografia e classes `.cm-*` prontas para futuros temas CSS.
  - `src/styles.css`: corrigido alinhamento inline dos checkboxes (`cm-task-box` + texto na mesma linha) e estilos semânticos `.cm-h1..4`, `.cm-md-*`, `.cm-math-widget`.
  - `agents_local/{Architecture,Design}.md`: atualizados com CodeMirror 6.
- tests: `npx.cmd tsc --noEmit; npm run build; npm run tauri build` -> PASS (`TatuNotes_0.1.0_x64-setup.exe`, 5.04 MiB)

### 2026-12-08 | Sprint 1 — Editor Markdown Live WYSIWYG + KaTeX, Fuzzy Search, Sync 1x, JSON/LaTeX | `sprint/1-mvp-desktop`
- commits:
  - `21ef6d0` `Feature: sync unico da pasta da materia, snippet e suporte JSON/LaTeX em webfacul-core e src-tauri/`
  - `8273253` `Feature: editor Markdown WYSIWYG com KaTeX, busca fuzzy sem flicker, previews e UX minimalista em src/`
- delta:
  - `crates/webfacul-core/src/{models,storage}.rs`, `src-tauri/src/lib.rs`: suporte `.json` e `.tex`/`.latex`/`.bib`, `sync_subject_folder` (adiciona novos arquivos da pasta + remove apagados, preservando YouTube) e `read_item_snippet`.
  - `src/ui/editor.ts`, `src/views/item.ts`, `src/styles.css`: editor Live WYSIWYG Markdown (TipTap + `tiptap-markdown` + checklists circulares + fórmulas LaTeX via KaTeX `$...$` / `$$...$$`) sem caixas/bordas nem modo "md seco"; notas integradas e minimalistas abaixo de PDFs/vídeos/imagens/códigos.
  - `src/ui/viewer.ts`, `src/ui/markdown.ts`: pré-visualização de `.md` e código nas thumbnails dos cards; syntax highlight semântico para JSON e LaTeX (além de Python, C, C++, Java, JS, SQL); badge da linguagem abaixo do nome (`.tag-lang`).
  - `src/ui/fuzzy.ts`, `src/views/subject.ts`, `src/views/home.ts`: busca fuzzy (Damerau-Levenshtein + subsequência) sem flicker no DOM (alterna `li.hidden` somente quando o conjunto muda); sync da pasta 1× por matéria na sessão; botões "Adicionar arquivo / vídeo" e "Nova nota" (sem ícone e sem `.md`) exatamente acima da barra de pesquisa.
- tests:
  - `cargo test -p webfacul-core` -> 7/7 PASS
  - `fuzzyMatch` check (`Sdlide`/`Slcde`/`Sliide` -> `Slide`) -> 5/5 PASS
  - `npx.cmd tsc --noEmit; npm run build` -> PASS
  - `npm run tauri build` -> PASS (`TatuNotes_0.1.0_x64-setup.exe`, 5.04 MiB)

### 2026-12-08 | Sprint 1 — TatuNotes rebrand, UX, Markdown, Code Highlight & Item Notes | `sprint/1-mvp-desktop`
- commits:
  - `f77ded7` `Feature: suporte a notas, markdown (.md) e arquivos de codigo com highlight em webfacul-core e src/`
  - `e83562d` `Feature: rebranding TatuNotes, icone tatu-bola, sidebar rail e ajustes visuais em src/, public/, packaging/ e agents_local/`
- delta:
  - Rebranding para **TatuNotes** + ícone SVG minimalista de tatu-bola brasileiro enrolado (`public/favicon.svg`, `src/ui/icons.ts`, `src-tauri/icons/`, `packaging/arch/{PKGBUILD,tatunotes.desktop}`, `.tatunotes/` com migração automática de `.webfacul/`).
  - Visual/UX: `--r-sm/md/lg` reduzidos (`6/10/14px`), sidebar recolhível em rail no desktop (`src/ui/sidebar.ts`), Home com seletor de semestre abaixo da saudação e cards minimizados dos últimos documentos acessados (`src/views/home.ts`), botões "Adicionar arquivo / vídeo" e "Nova nota .md" movidos para o topo da matéria (`src/views/subject.ts`).
  - Features: notas escritas abaixo de PDF/vídeo/imagem/código no mesmo card (`items.notes`, `save_item_notes`), criação/edição/visualização de `.md` (`marked` + `DOMPurify`, tema padrão Floresta), suporte a `.txt` e código com syntax highlight (`highlight.js`: Python, C, C++, Java, JavaScript, SQL) em `src/ui/markdown.ts`, `src/ui/viewer.ts`, `crates/webfacul-core/src/storage.rs`.
  - `agents_local/Sprints.md`: adicionada **Sprint 7** (notas adesivas/post-it sobre PDF, biblioteca de temas CSS para Markdown estilo Obsidian, download de highlights para linguagens extras).
- tests:
  - `cargo test -p webfacul-core` -> 6/6 PASS
  - `npx.cmd tsc --noEmit; npm run build` -> PASS
  - `npm run tauri build` -> PASS (`TatuNotes_0.1.0_x64-setup.exe`, 3.98 MiB)

### 2026-12-08 | Sprint 1 — Fix wizard inicial | `sprint/1-mvp-desktop`
- commits: `07c3e8a` `Fix: ocultar .app com [hidden] durante wizard inicial em src/styles.css e src/ui/wizard.ts`
- delta:
  - `src/styles.css`: added `[hidden] { display: none !important; }` so `.app[hidden]` (`display: grid`) does not push `.wizard` below the viewport on first run.
  - `src/ui/wizard.ts`: caught `get_library_status` startup error so wizard renders cleanly even on error.
- tests: `npm run tauri build` (`tsc --noEmit` + `vite build` + release NSIS) -> PASS

### 2026-12-08 | Sprint 1 (MVP Desktop — F1..F8) | `sprint/1-mvp-desktop`
- commits:
  - `f00f834` `Feature: prototipo web PWA (Sprint 0) em src/ e agents_local/` (`main` + branch `web-prototype`)
  - `89b3258` `Feature: shell Tauri 2 e crate webfacul-core (F1) em Cargo.toml, crates/ e src-tauri/`
  - `3943b04` `Feature: biblioteca em disco, SQLite e parser TF-IDF (F3/F6) em crates/webfacul-core/`
  - `60e5724` `Feature: adaptador Tauri, wizard inicial, sugestao na home e PKGBUILD (F2/F4/F5/F7) em src-tauri/, src/ e packaging/`
- delta:
  - `crates/webfacul-core/src/{lib,models,parser,storage}.rs`: SQLite WAL (`index.db`), real disk library (`<Lib>/<Sem>/<Subj>/<file>`), `safe_move` SHA-256, `pdf-extract` + PT stemmer + TF-IDF classifier, duplicate SHA-256 detection.
  - `src-tauri/`: Tauri 2 shell, NVIDIA/Wayland `WEBKIT_DISABLE_DMABUF_RENDERER=1` guard, `config.json` library persistence, 29 `invoke` commands, icons, NSIS bundle config.
  - `src/{tauri,db,files,repo,main,styles.css}`, `src/ui/{wizard,forms}.ts`, `src/views/home.ts`: first-run/missing-folder wizard, Tauri adapters w/ web fallback, subject `keywords`, home "Adicionar documento" + editable suggestion dialog.
  - `packaging/arch/{PKGBUILD,webfacul.desktop}`: Arch/CachyOS/Manjaro packaging recipe.
- tests:
  - `cargo test -p webfacul-core` -> 5/5 PASS (`item_kind_roundtrip`, `parser_normalizes_portuguese_and_classifies_subject`, `parser_routes_textless_doc_to_manual`, `storage_creates_real_folders_handles_collisions_and_moves`, `storage_analyze_file_matches_subject_by_filename_and_keywords`)
  - `npx.cmd tsc --noEmit; npm run build` -> PASS
  - `npm run tauri build` -> PASS (`target/release/webfacul.exe` + `target/release/bundle/nsis/Webfacul_0.1.0_x64-setup.exe`, 3.90 MiB)

### 2026-12-08 | Sprints Map Update | `master` (pre-`main`)
- commits: *(uncommitted)*
- delta:
  - `agents_local/Sprints.md`: redefined Sprint 1 as Desktop MVP (full Sprint 0 web parity + simple manual-upload parser + local build); renumbered Sprints 2–6 (batch sort, watcher, export/import, distribution CI, polish).
  - `AGENTS.md`, `agents_local/{Architecture,Tests}.md`: synced sprint references (Sprint 0 = prototype, Sprint 1 = MVP, Sprints 1–6).
- tests: N/A (docs only)

### 2026-12-08 | Agent Docs & Skills | `master` (pre-`main`)
- commits: *(uncommitted)*
- delta:
  - `AGENTS.md`: rewritten as compact agent protocol; registered 4 local skills.
  - `agents_local/{Architecture,Technology,Design,Sprints,Tests,GitWorkflow,Relatorio}.md`: compacted to machine-first spec format.
  - `agents_local/skills/{sprint_commit,tauri-command,ui-dialog,arch-packaging}/SKILL.md`: created.
- tests: N/A (docs only)

### 2026-12-07 | Sprint 0 (Web MVP) | `master` (pre-`main`)
- commits: *(uncommitted — ready for `main` baseline)*
- delta:
  - Scaffold: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `public/{favicon.svg,icon-192.png,icon-512.png}`.
  - Core/storage: `src/{main,state,db,files,repo,pdf,youtube}.ts` (`backup.ts` kept inactive).
  - UI/views: `src/styles.css`, `src/ui/{dom,icons,dialogs,forms,sidebar,breadcrumb,viewer}.ts`, `src/views/{home,subject,item}.ts` (`settings.ts` kept inactive).
- tests: `npm run build` (`tsc --noEmit && vite build`) -> PASS
