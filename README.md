# TatuNotes

> **Organizador acadêmico desktop offline-first**, construído em **Rust + Tauri 2 + TypeScript**, com classificação automática de documentos em dois estágios, catálogo curricular embutido e armazenamento transparente em pastas reais no disco.

---

## Visão Geral

Estudantes universitários acumulam dezenas de PDFs, slides, listas de exercícios, códigos e anotações espalhados em `Downloads` a cada semestre. O **TatuNotes** resolve esse problema sem prender o usuário a formatos proprietários nem depender de nuvem ou APIs pagas:

- **Disco como fonte da verdade (*Local-First*):** cada semestre e matéria corresponde a uma pasta real no sistema de arquivos (`<Biblioteca>/<Semestre>/<Matéria>/<arquivo>`), indexada por um banco SQLite em modo WAL (`.tatunotes/index.db`).
- **Suporte multimídia e acadêmico:** visualizador integrado para **PDF** (nativo no WebView2 + fallback PDF.js no WebKitGTK), **imagens**, **vídeos do YouTube** (`youtube-nocookie`), **código-fonte** com syntax highlight (`Python, C, C++, Java, JS, TS, SQL, JSON, LaTeX`) e **editor Markdown Live Preview** (CodeMirror 6 + KaTeX estilo Obsidian).
- **Zero lock-in & pronto para Mobile:** toda a lógica de negócio (SQLite, SHA-256, movimentação segura entre discos, parser e catálogo) vive em uma crate Rust agnóstica de sistema operacional (`crates/webfacul-core`), preservando a portabilidade futura para Tauri 2 Mobile (Android/iOS).
- **Empacotamento multiplataforma:** Windows x64 (NSIS) e Arch Linux / CachyOS / Manjaro (`.pkg.tar.zst` / AUR + guarda automática `WEBKIT_DISABLE_DMABUF_RENDERER=1` para Wayland + NVIDIA).

---

## Arquitetura do Sistema

```mermaid
flowchart LR
    UI["Frontend (Vite + TypeScript + Web Components)"]
    Bridge["Tauri 2 IPC Bridge (src-tauri)"]
    Core["webfacul-core (Rust puro, OS-agnostic)"]
    Disk["Pastas Reais (<Lib>/<Semestre>/<Matéria>)"]
    DB["SQLite WAL (.tatunotes/index.db)"]
    Cat["Catálogo Padrão Embutido (JSON) + Local (.tatunotes/catalog.json)"]

    UI <--> Bridge
    Bridge <--> Core
    Core <--> Disk
    Core <--> DB
    Core <--> Cat
```

| Camada | Tecnologias | Responsabilidade |
|---|---|---|
| **Core (`crates/webfacul-core`)** | Rust, `rusqlite` (WAL), `pdf-extract`, `rust-stemmers`, `unicode-normalization`, `sha2` | CRUD de entidades, sincronização de pastas, `safe_move` entre partições (cópia + verificação SHA-256 + remoção), extração de texto, motor de classificação e catálogo JSON |
| **Shell Desktop (`src-tauri`)** | Tauri 2, `tauri-plugin-dialog` | Comandos IPC finos (`spawn_blocking` para I/O pesado), protocolo de assets locais, diálogos nativos |
| **Interface (`src/`)** | TypeScript estrito, Vite 8, CodeMirror 6, KaTeX, `pdfjs-dist` v6, `highlight.js`, `marked` + `DOMPurify` | UI responsiva tema *Floresta*, View Transitions API, busca fuzzy (Damerau-Levenshtein), editor Live Preview e diálogos nativos `<dialog>` |

---

## Lógica do Algoritmo de Classificação (Motor em 2 Estágios)

O diferencial técnico do TatuNotes é um **motor de classificação leve, determinístico e 100% offline** (~100 KB de catálogo embutido, < 10 MB de RAM, latência de poucos milissegundos), projetado para resolver tanto o uso contínuo quanto o problema de *cold start* (início de semestre sem matérias criadas ou com pastas vazias).

### Pipeline de Processamento

```mermaid
flowchart TD
    A["Arquivo (PDF / Markdown / Código / Imagem)"] --> B["Extração de texto + Normalização PT\n(NFKD sem acentos, stopwords, stemmer RSLP/Snowball)"]
    B --> C["Estágio 1: Classificação contra Diretórios Locais\n(nome + keywords + histórico de docs do semestre)"]
    C --> C1["Enriquecimento Silencioso:\nse matéria local tem <2 docs e <5 keywords,\nmescla prior do Catálogo (escala 0.45)"]
    C1 --> D{"Convergência Garantida?\n(score >= 0.18 e margin >= 0.06)"}
    D -- "Sim" --> E["Aloca diretamente na matéria existente\n(Catálogo padrão ignorado)"]
    D -- "Não (moderada, fraca ou semestre vazio)" --> F["Estágio 2: Ranking Assimétrico no Catálogo\n(Local mesclado sobre Padrão embutido)"]
    F --> G["Score Híbrido:\n0.45*Cosseno + 0.55*Cobertura + Bônus Exato"]
    G --> H{"Passa na guarda contra ruído?"}
    H -- "Sim" --> I["Retorna Top-3 opções mais próximas\ne permite criar a matéria + alocar em 1 clique"]
    H -- "Não (ex: boleto, foto sem texto)" --> J["Escolha manual (sem alucinação)"]
```

### 1. Pré-processamento e Extração (`parser.rs`)
- **Extração limitada por páginas:** PDFs passam por `pdf_extract::extract_text_by_pages` (com `catch_unwind` e guarda de **25 MB**), lendo apenas as **2 primeiras páginas** em modo batch (`analyze_file_batch`) e até **5 páginas** em modo standalone (`analyze_file`). Arquivos `.md`, `.txt` e código têm seus primeiros 256 KB lidos em UTF-8.
- **Normalização linguística:** decomposição Unicode `NFKD` com remoção de diacríticos, filtragem de stopwords em português e inglês acadêmico, e *stemming* em português via `rust_stemmers` (Snowball).
- **Ponderação estrutural (Título + 10 primeiras linhas):**
  - Corpo do texto: peso `1.0x`.
  - **10 primeiras linhas não vazias (`first_non_empty_lines`):** peso **dobrado (`2.0x`)**.
  - **Título do arquivo (`stem_name`):** peso **`4.5x`**, preservando as formas originais (*surface forms*) para exibir os termos explicativos na UI.
  - **Código ou nome específico da disciplina nas 10 primeiras linhas (ou título):** aplica **reforço triplicado** para indexação direta daquela disciplina.
  - **Imagens e PDFs sem texto:** classificados exclusivamente pelo título do arquivo.

### 2. Estágio 1 — Prioridade Absoluta ao Contexto Local (`storage.rs`)
- Cada matéria existente no semestre ativo monta um perfil vetorial TF-IDF combinando:
  - Nome da matéria (`peso 3.0`)
  - Palavras-chave definidas pelo usuário (`peso 4.0`)
  - Termos acumulados de todos os documentos já salvos naquela pasta (`item_text.terms`, `peso 1.0`)
- **Reconhecimento de famílias de pastas existentes (`match_existing_subjects_to_catalog_family`):** antes de recomendar uma nova matéria, o motor lê as pastas atuais e detecta se alguma já representa claramente uma disciplina ou família — por exemplo, uma pasta chamada `"Métodos"` ou `"Métodos Numéricos"` é associada automaticamente a *Métodos Numéricos I* e *Métodos Numéricos II*, absorvendo esses documentos e impedindo sugestões duplicadas no Estágio 2.
- **Enriquecimento silencioso (*Cold-Start Smoothing*):** se uma pasta criada ainda tem poucos documentos (`< 3`) ou poucas `keywords` (`< 5`), o motor injeta o vocabulário da disciplina/família correspondente do catálogo com escala moderada (`0.65` vazia / `0.45` parcial). Conforme o usuário adiciona arquivos reais, o histórico próprio passa a dominar naturalmente.
- **Critério de convergência garantida:** utiliza similaridade de cosseno com IDF suave (`log((N+1)/(df+1)) + 1`) e exige `score >= 0.18` **e** margem sobre o segundo colocado `margin >= 0.06`. Quando satisfeito, o catálogo padrão é ignorado.

### 3. Estágio 2 — Ranking Assimétrico no Catálogo (`catalog.rs`)
Quando a convergência local é moderada, fraca ou o semestre ainda está vazio, o motor consulta o **Catálogo Ativo** (sempre mesclando eventual `.tatunotes/catalog.json` local com prioridade sobre o catálogo padrão embutido — o padrão nunca é descartado).

**Por que não usar cosseno puro nesse estágio?**
Em PDFs universitários reais (10–40 páginas, 500–1.500 termos únicos) comparados contra perfis enxutos de catálogo (~20–40 palavras-chave), a norma L2 do documento penaliza severamente o cosseno simétrico. Para resolver isso, o `rank_catalog_candidates` usa um **score híbrido assimétrico**:

$$\text{score} = \min\left(1.0,\; 0.45 \cdot \text{cosseno} + 0.55 \cdot \text{cobertura} + \text{bônus\_exato}\right)$$

- **Cobertura ponderada por IDF ($\text{cobertura}$):** fração do peso vocabular da disciplina presente no documento — imune ao tamanho do PDF.
- **Bônus exato com limite de palavra ($\text{bônus\_exato}$):** prioriza código oficial ou nome específico nas 10 primeiras linhas (`+0.75` / `+0.72`), código/nome/sigla no título do arquivo (`+0.60` / `+0.45`) e menções no cabeçalho, evitando falsos positivos por substring.
- **Guarda contra ruído:** exige ou um match exato ou pelo menos 2 termos distintos com `score >= 0.09`, impedindo sugestões absurdas em documentos genéricos (boletos, comprovantes, imagens sem texto).
- **Top-3 opções próximas:** retorna até 3 disciplinas candidatas ordenadas por relevância. Ao confirmar, o app cria a pasta real da matéria já populada com `aliases + keywords` e aloca o arquivo diretamente nela.

### 4. Catálogo Universal em JSON & Gerador Offline em Lote
- O catálogo padrão embutido (`crates/webfacul-core/data/default_catalog.json`, schema `tatunotes-catalog/v1`) cobre **146 disciplinas** (32 obrigatórias + 114 optativas) em ~101 KB legíveis.
- **Extensibilidade:** o formato JSON aberto permite exportar o catálogo padrão como template, adaptá-lo para qualquer universidade/curso com ferramentas externas e importá-lo em `.tatunotes/catalog.json`.
- **Gerador dev-only (`build_catalog`):** CLI offline em Rust que lê pastas locais de documentos por matéria e extrai automaticamente as top-$N$ palavras mais discriminativas via TF-IDF inter-matérias (`extract_top_terms_per_corpus`), filtrando termos comuns a >70% das disciplinas e nunca armazenando texto bruto de PDFs no catálogo.

```powershell
cargo run -p webfacul-core --bin build_catalog -- `
  --input "C:\meus_docs_por_materia" `
  --output "crates/webfacul-core/data/default_catalog.json" `
  --institution "UFC" `
  --course "Ciência da Computação" `
  --max-terms 45
```

### 5. Organização em Lote com Fila Deslizante (Janela de 8 Documentos)
Para organizar pastas grandes (como `Downloads` com centenas de PDFs) sem travar a interface nem estourar memória, o fluxo **Organizar pasta** adota um padrão produtor-consumidor limitado:

- **Pré-análise de títulos em blocos de 50 (`scan_folder_for_semester`):** lista os caminhos suportados (< 10 ms) e pontua a familiaridade dos títulos em lotes de **50 documentos** (zero I/O de conteúdo), ordenando a fila da maior para a menor familiaridade. Assim, documentos claros entram primeiro e alimentam o índice local (`item_text`), melhorando a classificação dos arquivos ambíguos que vêm depois.
- **Imagens e PDFs sem texto no final da fila:** imagens já são alocadas no fim na listagem inicial, e PDFs escaneados sem texto (`!hasText`) são deslocados dinamicamente para o fim da fila, sendo classificados apenas pelo título.
- **Janela deslizante limitada a 8 arquivos (`BATCH_QUEUE_LIMIT = 8`):** um worker assíncrono em segundo plano (`analyze_file_batch` como comando `async`, lendo no máximo **2 páginas** por PDF) pré-calcula até **8 documentos prontos** por vez. O primeiro card aparece assim que o 1º arquivo termina, e cada **Aceitar e próximo** ou **Pular** libera 1 vaga e dispara o cálculo do próximo item da fila.
- **Interface em pilha (*Stacked Popups*) + "Aceitar todos":** exibe os cards empilhados visualmente com pré-seleção da matéria existente ou criação automática pelo banco padrão (deduplicando novas matérias no lote). A ação **Aceitar todos** processa os itens restantes em *streaming* 1-por-1 com progresso ao vivo, preservando apenas duplicatas ou arquivos sem destino automático para revisão manual.
- **Desfazer por 10 segundos (`undo_batch_action`):** ao concluir um lote, um toast interativo exibe o botão **Desfazer** por 10 segundos — ao clicar, devolve arquivos movidos à origem via `safe_move`, remove cópias e apaga matérias criadas que ficaram vazias.

---

## Como Executar Localmente

### Pré-requisitos
- Node.js 20+ e npm
- Rust (toolchain estável + Cargo)
- Dependências do Tauri 2 para seu sistema operacional (WebView2 no Windows; `webkit2gtk-4.1`, `gtk3`, `libsoup3`, `librsvg`, `openssl` no Arch Linux)

### Comandos
```powershell
# Instalar dependências frontend
npm install

# Rodar o app desktop em modo desenvolvimento
npm run tauri dev

# Executar testes unitários e de integração do core Rust
cargo test -p webfacul-core

# Checagem de tipos e build do frontend
npx tsc --noEmit
npm run build

# Gerar instalador/binário de produção
npm run tauri build
```

---

## Decisões Técnicas de Destaque
- **Detecção de duplicatas por conteúdo (SHA-256):** evita importar o mesmo arquivo duas vezes no semestre mesmo se renomeado.
- **Movimentação segura cross-device (`safe_move`):** tenta `fs::rename`; em caso de erro entre partições (`EXDEV`), realiza cópia -> verificação de hash SHA-256 -> remoção da origem.
- **Busca instantânea sem flicker:** busca fuzzy client-side (Damerau-Levenshtein + subsequência + normalização de acentos) com atualização de DOM sem piscar o foco do campo.
- **Custo computacional mínimo:** zero runtimes de ML/Python/ONNX embutidos; todo o motor de classificação roda nativamente em Rust puro, pronto para desktop e dispositivos móveis.

---

## Autoria, Decisões de Engenharia & Separação de Mérito (Algoritmos e Sistemas)

Este projeto foi desenvolvido com **assistência de IA como acelerador de codificação**, sob direção técnica contínua do autor. Para total transparência com recrutadores e revisores técnicos, esta seção registra **exclusivamente decisões de algoritmos, arquitetura e sistemas** (ignorando design/UI) e separa de forma criteriosa o que partiu do raciocínio de engenharia do autor do que foi implementado/formalizado pela IA.

### Mérito Direto do Autor (Concepção, Arquitetura, Diagnóstico e Heurísticas)

- **Pivotagem arquitetural do classificador (ML pesado → Catálogo JSON embutido e portável):** Partiu da investigação de um classificador neural/em grafos com a grade da UFC avaliando custo computacional, viabilidade mobile e escassez de dados rotulados; decidiu descartar modelos treinados em runtime e especificar um **banco padrão embutido em JSON aberto/exportável**, permitindo que usuários de outros cursos ou universidades clonem e adaptem o catálogo externamente.
- **Política de precedência local vs. padrão e alocação direta:** Definiu a regra de decisão do classificador: o índice local tem prioridade absoluta quando há convergência garantida; o catálogo padrão nunca é descartado e entra em convergência moderada/fraca para sugerir as disciplinas mais próximas e **alocar diretamente em uma nova matéria criada sob demanda** mesmo antes da pasta existir.
- **Diagnóstico de crash em massa e especificação de fila deslizante (`limit = 8`):** Ao testar a organização em lote em uma pasta real com grande volume de arquivos e identificar o travamento, especificou o controle de concorrência em **janela deslizante limitada a 8 documentos**, mantendo os demais em espera e liberando novos cálculos sob demanda conforme o usuário aceita/descarta itens.
- **Heurísticas de domínio do parser e pipeline batch:**
  - **Aquecimento progressivo do índice (pré-análise de 50 títulos por lote):** ordena a fila da maior para a menor familiaridade usando apenas os títulos antes de ler o conteúdo, garantindo que documentos claros populem o índice local primeiro e aumentem a precisão nos documentos ambíguos finais.
  - **Mapeamento por família de pastas existentes:** exigiu a leitura prévia das pastas locais para associar nomes genéricos (ex.: `"Métodos"` / `"Métodos Numéricos"`) à família correspondente (*Métodos Numéricos I/II*), evitando sugestões duplicadas.
  - **Tratamento dedicado para imagens e PDFs escaneados:** deslocamento automático para o fim da fila e classificação restrita ao título.
  - **Ponderação estrutural do documento:** peso dobrado nas 10 primeiras linhas e reforço triplicado quando código ou nome específico da disciplina aparece no cabeçalho/título.
  - **Orçamento de leitura de PDFs grandes:** limite explícito de **2 páginas em batch** e **5 páginas no modo standalone**, equilibrando precisão e latência.
  - **Segurança operacional e sincronização de raiz:** janela de **Desfazer por 10 segundos** após organização em lote e detecção automática de pastas novas criadas fora do app na raiz da biblioteca ao iniciar, perguntando em qual semestre alocá-las.
- **Concepção do Grafo Bipartido `Termo ↔ Matéria` com pré-requisitos e anti-duplicação:**
  - Propôs o modelo de afinidade cumulativa entre termos compartilhados e matérias vizinhas (resolvendo ambiguidades como *"vetor"* + *"determinante"* sem poda precipitada), estabelecendo baseline de 20+ termos + nome + código + arestas de **pré-requisitos**;
  - Exigiu **deduplicação semântica entre termos locais e do catálogo padrão** para impedir super-influência por contagem dupla, visualização global editável/exportável do grafo sem separação de semestre, **coloração automática por semelhança entre matérias irmãs** e modo de inspeção isolada apenas de disciplinas.

### O que foi Assistência da IA (Implementação e Formalização)

- **Escrita de código, plumbing e testes:** implementação das estruturas em Rust (`crates/webfacul-core`), comandos IPC no Tauri 2, renderização interativa em Canvas 2D + `d3-force`, editor CodeMirror 6 e suíte de testes automatizados.
- **Formalização matemática e proteção contra armadilhas numéricas:** escolha da fórmula híbrida assimétrica (`0.45 * cosseno + 0.55 * cobertura`), adaptação da proposta multiplicativa/dropout do autor para **ranking em 2 passos com sinergia saturada (`ln(1 + k)`) + desempate por termos exclusivos** (evitando explosão exponencial de pesos e eliminação prematura), e ordenação cromática via seriação **Sørensen-Dice**.
- **Compilação em lote do dataset inicial:** pesquisa e estruturação das 20+ palavras-chave técnicas e 147 relações de pré-requisitos para as 146 disciplinas a partir da grade curricular da UFC fornecida pelo autor.

> *Registro vivo:* novas decisões relevantes de algoritmos, estruturas de dados e sistemas propostas pelo autor passam a ser incorporadas continuamente nesta seção (conforme a regra `PORTFOLIO_LOG` em `AGENTS.md`).
