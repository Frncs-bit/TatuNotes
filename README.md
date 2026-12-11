# TatuNotes

> **Organizador acadêmico desktop *local-first*** que lê seus PDFs, códigos, anotações e imagens, identifica automaticamente a qual disciplina eles pertencem e organiza tudo em pastas reais no seu computador — sem nuvem, sem APIs pagas e sem prender seus arquivos em formatos proprietários.

Estudantes universitários acumulam dezenas de PDFs, listas de exercícios, slides, códigos-fonte e links de aulas espalhados em `Downloads` a cada semestre. O **TatuNotes** resolve esse caos transformando uma pasta comum do computador em uma biblioteca acadêmica viva (`<Biblioteca>/<Semestre>/<Matéria>/<arquivo>`), combinando:

- **Classificador automático offline** (individual e em lote) capaz tanto de alocar documentos em matérias já existentes quanto de sugerir e criar novas disciplinas a partir de um banco curricular embutido;
- **Grafo interativo `Termo ↔ Matéria`** para visualizar, auditar e ajustar os pesos e relações que guiam a classificação;
- **Editor Markdown *Live Preview*** com fórmulas LaTeX (KaTeX), tabelas, blocos de código interativos e formatação rápida (*surround*) pelo teclado;
- **Visualização integrada** de PDFs, imagens, código-fonte e vídeos do YouTube com anotações acopladas logo abaixo do material.

![Tela inicial do TatuNotes mostrando matérias do semestre e itens abertos recentemente](docs/images/home.jpg)

---

## Como Funciona o Parser de Documentos (Passo a Passo)

O coração do TatuNotes é um **motor determinístico e offline de classificação em dois estágios**, projetado para funcionar tanto com semestres já cheios de arquivos quanto no cenário de *cold start* (semestre recém-criado, com poucas ou nenhuma pasta).

### 1. Pipeline Individual (*Standalone*) vs. Pipeline em Lote (*Batch*)

Embora ambos compartilhem o mesmo motor de pontuação, o tratamento de fila, leitura de páginas e aquecimento de contexto muda de acordo com o volume de arquivos:

| Etapa | Modo Individual (*Adicionar documento*) | Modo em Lote (*Organizar pasta*) | Por que existe essa diferença? |
|---|---|---|---|
| **Leitura de PDFs** | Até **5 páginas** | Apenas as **2 primeiras páginas** | Em lote (ex.: 100+ PDFs em `Downloads`), cabeçalho, ementa e primeiros exercícios concentram o vocabulário da disciplina; limitar a 2 páginas corta drasticamente latência e memória. |
| **Ordenação da fila** | Ordem selecionada pelo usuário | **Pré-análise de títulos em blocos de 50** (maior → menor familiaridade) | Documentos óbvios entram primeiro e alimentam o índice local, melhorando a precisão nos arquivos ambíguos que vêm no final. |
| **Imagens e PDFs sem texto** | Classificados apenas pelo título | Empurrados para o **fim da fila** e classificados apenas pelo título | Evita desperdiçar tempo de extração e mantém os arquivos com menos sinal textual por último, em batchs longos pode ajudar a gerar mais contexto antes de classificar o item. |
| **Controle de concorrência** | Processamento direto dos arquivos escolhidos | **Fila deslizante limitada a 8 documentos** | Evita travamento/crash de memória e UI em pastas muito grandes. |
| **Reversão** | Exclusão/movimentação normal do item | Botão **Desfazer por 10 segundos** ao concluir o lote | Garante segurança ao organizar dezenas de arquivos de uma só vez. |

#### Passo a passo do fluxo em lote (*Organizar pasta*)
1. **Varredura rápida (`< 10 ms`):** lista os arquivos suportados na pasta escolhida, ignorando formatos não suportados e separando imagens para o final da fila.
2. **Pré-análise em blocos de 50 títulos:** sem abrir o conteúdo dos arquivos, o motor pontua a familiaridade de cada nome de arquivo em lotes de 50 itens e reordena a fila do mais claro para o mais ambíguo.
3. **Janela deslizante de 8 documentos:** um worker assíncrono pré-calcula até **8 documentos prontos** por vez. O primeiro card aparece na tela assim que o 1º arquivo termina; cada vez que o usuário clica em **Aceitar e próximo** ou **Pular**, 1 vaga é liberada e o próximo arquivo da fila entra em cálculo.
4. **PDFs escaneados sem texto:** se durante a extração um PDF não retornar texto (`!hasText`), ele é deslocado dinamicamente para o fim da fila e avaliado apenas pelo título.
5. **Revisão em pilha + "Aceitar todos":** o usuário pode revisar item a item ou acionar **Aceitar todos**, que processa o restante em *streaming* 1-a-1 (poupando duplicatas e itens sem destino seguro para revisão manual). Ao concluir, um aviso oferece **Desfazer** por 10 segundos.

![Modal de organização em lote com fila deslizante limitada a 8 documentos](docs/images/batch-queue.jpg)

---

### 2. Tratamento de Dados e Contagem de Tokens

Antes de comparar um arquivo com qualquer disciplina, o parser normaliza os dados brutos para reduzir ruído linguístico:

1. **Extração controlada:**
   - **PDFs:** leitura por página (2 páginas em batch, 5 em standalone), protegida contra arquivos gigantes (**limite de 25 MB**) e PDFs corrompidos (`catch_unwind`).
   - **Markdown, texto e código (`.md`, `.txt`, `.py`, `.c`, `.cpp`, `.java`, `.js`, `.ts`, `.sql`, `.json`, `.tex`):** leitura UTF-8 limitada aos primeiros **256 KB**.
   - **Imagens e PDFs sem camada de texto:** seguem apenas com os tokens do nome do arquivo.
2. **Normalização linguística:**
   - Decomposição Unicode `NFKD` com remoção de acentos (`"Álgebra"` → `"algebra"`), conversão para minúsculas e filtragem de *stopwords* em português e inglês acadêmico.
   - Aplicação de *stemming* em português (Snowball), agrupando flexões na mesma raiz (ex.: `normalizacao`, `normalizar` → `normalizaca`), mas preservando as palavras originais (*surface forms*) para mostrar na interface exatamente quais termos motivaram a sugestão.
3. **Ponderação estrutural dos tokens (por posição no documento):**
   - **Corpo do documento:** peso `1.0×`.
   - **10 primeiras linhas não vazias:** peso **dobrado (`2.0×`)** — é onde quase sempre aparecem o cabeçalho da universidade, o título da lista/prova e o nome da disciplina.
   - **Título do arquivo:** peso **`4.5×`** — nomes como `lista02_metodos_numericos.pdf` carregam altíssimo sinal mesmo em arquivos curtos ou escaneados.
   - **Código ou nome específico da disciplina nas 10 primeiras linhas ou no título:** aplica **reforço triplicado**, priorizando imediatamente a disciplina correspondente.

---

### 3. Estágio 1 vs. Estágio 2 — Como os Pesos Decidem o Destino

```mermaid
flowchart TD
    A["Arquivo (PDF / Markdown / Código / Imagem)"] --> B["Extração (5p standalone / 2p batch) + NFKD + Stemmer PT\nPesos: corpo 1x | 10 primeiras linhas 2x | título 4.5x"]
    B --> C["Estágio 1: Pastas Locais do Semestre\n(nome 3x + keywords 4x + histórico de docs 1x)"]
    C --> C1["Famílias de pastas ('Métodos' -> MN I/II)\n+ Enriquecimento silencioso em pastas novas"]
    C1 --> D{"Convergência Garantida?\n(score >= 0.18 e margin >= 0.06)"}
    D -- "Sim" --> E["Aloca diretamente na matéria existente\n(Catálogo padrão ignorado)"]
    D -- "Não (moderada, fraca ou semestre vazio)" --> F["Estágio 2: Catálogo Ativo + Grafo\n(Local mesclado sobre Padrão embutido)"]
    F --> G["Score Híbrido Assimétrico (2 passos)\n0.45*Cosseno + 0.55*Cobertura_IDF + Sinergia + Bônus Exato"]
    G --> H{"Passa na guarda contra ruído?"}
    H -- "Sim" --> I["Sugere Top-3 matérias próximas\ne cria + aloca a pasta em 1 clique"]
    H -- "Não (ex: boleto, foto genérica)" --> J["Escolha manual (sem alucinação)"]
```

#### Estágio 1 — Prioridade Absoluta ao Contexto Local
Cada matéria já criada no semestre ativo constrói um perfil vetorial TF-IDF com:
- **Nome da matéria:** peso `3.0×`
- **Palavras-chave do usuário:** peso `4.0×`
- **Histórico de documentos já salvos naquela pasta:** peso `1.0×`

Antes de sugerir qualquer nova disciplina, o motor aplica duas proteções importantes:
- **Reconhecimento de famílias de pastas existentes:** lê as pastas atuais e identifica quando uma pasta genérica representa claramente uma disciplina ou família — por exemplo, uma pasta chamada `"Métodos"` ou `"Métodos Numéricos"` absorve documentos de *Métodos Numéricos I* e *Métodos Numéricos II*, impedindo que o Estágio 2 sugira criar pastas duplicadas.
- **Enriquecimento silencioso (*Cold-Start Smoothing*):** se uma pasta local acabou de ser criada e ainda tem poucos arquivos (`< 3` docs) ou poucas palavras-chave (`< 5`), o motor injeta temporariamente o vocabulário correspondente do catálogo em escala reduzida (`0.65` quando vazia, `0.45` quando parcial). Conforme você adiciona seus próprios arquivos, o histórico real passa a dominar naturalmente.

Se a pontuação local atingir **convergência garantida** (`score >= 0.18` **e** margem sobre o 2º colocado `margin >= 0.06`), o documento vai direto para a matéria existente e o catálogo padrão é ignorado.

#### Estágio 2 — Catálogo Padrão + Local (Fallback e Criação Sob Demanda)
Quando a convergência local é moderada, fraca ou o semestre ainda está vazio, o motor consulta o **Catálogo Ativo** (sempre mesclando o catálogo local do usuário com prioridade sobre o catálogo padrão embutido — o padrão nunca é descartado).

**Por que não usar similaridade de cosseno pura aqui?**
Em PDFs universitários reais (10 a 40 páginas, 500 a 1.500 termos únicos) comparados contra perfis enxutos de catálogo (~20–30 palavras-chave por disciplina), a norma L2 do documento longo penaliza severamente o cosseno simétrico. Para resolver isso, o ranking usa um **score híbrido assimétrico**:

$$\text{score} = \min\left(1.0,\; 0.45 \cdot \text{cosseno} + 0.55 \cdot \text{cobertura}_{\text{IDF}} + \text{bônus\_exato}\right)$$

- **Cobertura ponderada por IDF:** mede qual fração do vocabulário característico da disciplina apareceu no documento — tornando a pontuação imune ao tamanho do PDF.
- **Bônus exato com limite de palavra:** prioriza código oficial ou nome específico nas 10 primeiras linhas (`+0.75` / `+0.72`) e no título (`+0.60` / `+0.45`), evitando falsos positivos por substring.
- **Top-3 opções próximas:** se nenhuma matéria local bateu com segurança, o seletor exibe as 3 disciplinas mais próximas do catálogo padrão para criar a pasta (já populada com aliases e keywords) e alocar o arquivo em um clique.

![Dropdown sugerindo criação das Top-3 matérias mais próximas do banco padrão](docs/images/catalog-fallback-dropdown.png)
*Quando o arquivo não converge para nenhuma pasta existente, o Estágio 2 sugere as disciplinas mais próximas do banco padrão pelos tokens encontrados no documento.*

---

### 4. Como o Grafo é Aplicado no Classificador

A tela **Grafo** não separa matérias por semestre: ela exibe a **lógica global** que o classificador segue ao relacionar termos e disciplinas.

![Visão geral do grafo global Termo ↔ Matéria com matérias locais destacadas](docs/images/graph-overview.png)
*Visão global do grafo (147 matérias e 3.110 termos). As matérias presentes no armazenamento local aparecem destacadas com rótulo e borda dupla, enquanto seus termos locais/override aparecem com maior peso visual.*

Os conceitos de grafo aplicados diretamente no motor são:

1. **Grafo Bipartido `Termo ↔ Matéria` com deduplicação local:**
   - Cada disciplina conecta-se aos seus termos do catálogo padrão (`2.5×`) e aos termos locais definidos/aprendidos pelo usuário (`4.0×`).
   - Antes de somar termos locais, o motor verifica o *stem* contra o catálogo padrão: se o termo já existe, ele vira um **`Override local (deduplicado)`** usando `max(peso_local, peso_padrão)` em vez de somar os dois — impedindo que um mesmo conceito dobre de peso e distorça a classificação.

2. **Sinergia multiplicativa saturada + desempate em 2 passos (exemplo real: `jacobi` e `vetor`):**
   - Termos amplos aparecem em várias matérias ao mesmo tempo. No exemplo abaixo, **`jacobi`** está conectado a *Métodos Numéricos I* (`4.0×`), *Álgebra Linear Computacional* (`2.5×`) e *Teoria dos Números* (`2.5×`).
   - Em vez de decidir por um único termo ou descartar candidatos cedo demais, o motor avalia primeiro o conjunto de disciplinas candidatas e depois aplica um **fator multiplicativo saturado (`ln(1 + k)`)** sobre os termos compartilhados com o documento + desempate pelos termos exclusivos de cada disciplina.
   - Na prática: se um documento contém **`jacobi` + `interpolação`**, *Teoria dos Números* perde força rapidamente por ter peso menor e não possuir a combinação adjacente; da mesma forma, o termo genérico **`vetor`** é desambiguado automaticamente ao observar o conjunto **`vetor + lista`** (*Estruturas de Dados*) versus **`vetor + matriz`** (*Álgebra Linear* / *Métodos Numéricos*).

![Inspeção do termo jacobi no grafo mostrando peso local 4.0x em Métodos Numéricos I e conexões 2.5x](docs/images/graph-jacobi.png)
*Termo `jacobi` como override local deduplicado (`4.0×` em Métodos Numéricos I vs. `2.5×` em Álgebra Linear Computacional e Teoria dos Números). A combinação com termos adjacentes como `interpolação` resolve a ambiguidade.*

3. **Arestas direcionais de pré-requisitos (`A → B`):**
   - As 147 relações oficiais de pré-requisitos da grade conectam disciplinas encadeadas (ex.: *Técnicas de Programação I* → *Técnicas de Programação II*, *Engenharia de Software I*, *Padrões de Projeto*). Quando uma disciplina forte já aparece no contexto do documento, suas dependentes recebem um suporte direcional moderado que ajuda em casos limítrofes.

![Modo Só pré-requisitos mostrando cadeia direcional a partir de Técnicas de Programação I](docs/images/graph-prereqs.jpg)
*Visualização das setas direcionais de pré-requisitos saindo de Técnicas de Programação I para disciplinas subsequentes.*

4. **Coloração automática por semelhança e edição manual do grafo:**
   - Disciplinas irmãs (que compartilham muitos termos entre si) são ordenadas por similaridade (Sørensen-Dice) e recebem automaticamente **cores próximas** no espectro, facilitando enxergar clusters de área (cálculo/numérico, lógica/teoria, engenharia de software).
   - Clicar em qualquer matéria abre o painel de edição para adicionar/remover termos, ajustar pesos individuais, editar pré-requisitos e exportar o catálogo em JSON ou a visualização em PNG. Também há o modo **Apenas disciplinas** para explorar o mapa curricular sem os nós de termos.

![Editor de termos, pesos e pré-requisitos de uma disciplina diretamente no grafo](docs/images/graph-editor.jpg)
*Inspeção e edição manual de termos, pesos e pré-requisitos de Lógica para Ciência da Computação diretamente na tela do grafo.*

---

### 5. Problemas Encontrados na Prática e Como Foram Resolvidos

| Problema encontrado | Causa raiz | Solução implementada |
|---|---|---|
| **Crash / travamento ao organizar pastas grandes** | Tentar extrair e classificar dezenas/centenas de PDFs simultaneamente estourava memória e travava a interface. | **Fila deslizante limitada a 8 documentos** + pré-análise leve de títulos em blocos de 50 + limite de 2 páginas por PDF no modo batch. |
| **Cosseno puro dava scores baixíssimos em PDFs longos** | Um PDF de 30 páginas tem ~1.000 tokens únicos; a norma L2 do documento diluía a interseção com ~25 keywords da disciplina. | **Score híbrido assimétrico** (`0.45 * cosseno + 0.55 * cobertura_IDF`) somado ao bônus exato de cabeçalho/título. |
| **Cold start (pastas novas ou vazias)** | No início do semestre não há histórico de documentos para o TF-IDF local aprender. | **Banco padrão embutido em JSON** (146 disciplinas, `>= 20` keywords cada) + **enriquecimento silencioso** de pastas novas + ordenação da fila batch dos títulos mais claros para os mais ambíguos. |
| **Dupla influência de termos locais sobre o padrão** | Se o usuário cadastrava uma keyword que já existia no catálogo padrão, o mesmo stem acabava contando duas vezes. | **Deduplicação semântica por stem** (`local_override` aplicando `max` em vez de soma). |
| **Falsos positivos por aliases genéricos ou arquivos aleatórios** | Aliases de 1 palavra como `"Álgebra"` colidiam com `"álgebra relacional"` (Bancos de Dados), e boletos/fotos recebiam sugestões aleatórias. | Remoção de aliases genéricos amplos, **desempate em 2 passos** e **guarda contra ruído** (exige match exato ou `>= 2` termos distintos com `score >= 0.09`). |

---

### 6. Failsafes e Integridade de Dados

- **Movimentação segura entre partições (`safe_move`):** ao mover um arquivo, tenta `rename` atômico; se origem e destino estiverem em discos/partições diferentes (`EXDEV`), copia o arquivo, verifica o hash **SHA-256** de ponta a ponta e só então remove o original.
- **Detecção de duplicatas por conteúdo (SHA-256):** impede importar o mesmo arquivo duas vezes no mesmo semestre mesmo que tenha sido renomeado.
- **Proteção contra PDFs gigantes ou corrompidos:** recusa extração de texto acima de **25 MB** e encapsula o extrator em `catch_unwind` para que um PDF malformado nunca derrube o app.
- **Desfazer por 10 segundos no lote:** devolve arquivos movidos à pasta de origem via `safe_move`, remove cópias e apaga matérias recém-criadas que ficaram vazias.
- **Sincronização com o disco real no startup:** se você criar pastas manualmente dentro da pasta da biblioteca pelo Explorer/gerenciador de arquivos, ao abrir o TatuNotes ele detecta as pastas novas na raiz e pergunta em qual semestre alocá-las.

---

## Editor de Notas Markdown & Produtividade

O editor foi desenhado para escrita técnica rápida (resumos, algoritmos, provas e fórmulas) sem caixas pesadas nem alternância manual entre modo "editar" e "visualizar":

- **Live Preview contínuo:** títulos, negrito, checklists clicáveis, **tabelas GFM** e **fórmulas LaTeX (KaTeX)** aparecem renderizados diretamente no texto; a sintaxe Markdown bruta só se revela na linha onde está o cursor.
- **Bloco de código interativo unificado (`Código`):** em vez de poluir o menu com dezenas de linguagens, há uma única opção `Código` que gera o bloco com o cursor pronto para digitar e renderiza um card dedicado com **numeração de linhas**, botão **Copiar** e botão **Editar**.
- **Notas integradas aos materiais:** além de notas `.md` avulsas, vídeos do YouTube, PDFs, imagens e códigos têm uma área de notas Markdown logo abaixo do visualizador.
- **Menu rápido `/` com auto-scroll:** digitar `/` abre o menu de blocos e navegar pelas setas (`↑`/`↓`) rola a lista automaticamente mantendo a opção focada sempre visível.
- **Surround rápido pelo teclado (`ContextMenu` / `Shift+F10`) e botão direito:**
  - Clicar com o **botão direito** sobre um trecho selecionado abre o menu rápido e envolve (*surround*) a seleção no formato escolhido — código, negrito, itálico, citação, etc. (`Shift + Clique direito` preserva o menu nativo do sistema).
  - Acionar pela **tecla de menu de contexto do teclado** (ou `Shift+F10`) sem precisar selecionar manualmente **seleciona automaticamente o bloco de texto inteiro** ao redor do cursor e abre o menu rápido, permitindo transformar um pseudocódigo ou parágrafo em bloco de código ou negrito sem tirar as mãos do teclado.

| 1. Cursor no bloco de texto | 2. `ContextMenu` / `Shift+F10` seleciona o bloco e abre o menu | 3. `Enter` envolve em card `Código` renderizado |
| :---: | :---: | :---: |
| ![Passo 1: cursor dentro do bloco de texto sem seleção manual](docs/images/editor-surround-1.png) | ![Passo 2: tecla ContextMenu seleciona automaticamente o bloco inteiro e abre o menu rápido](docs/images/editor-surround-2.png) | ![Passo 3: bloco envolvido em card de Código com numeração de linhas, Copiar e Editar](docs/images/editor-surround-3.png) |

*Fluxo 100% pelo teclado: cursor no meio do bloco → `ContextMenu` / `Shift+F10` seleciona o parágrafo inteiro e abre o menu → `Enter` envolve em bloco `Código` renderizado (o mesmo vale para **Negrito**, *Itálico*, citação e demais formatos).*

![Nota Markdown com card de código interativo e fórmulas KaTeX](docs/images/editor-code-katex.jpg)
*Nota acadêmica combinando bloco de código interativo (com numeração de linhas, Copiar e Editar) e expressões matemáticas renderizadas via KaTeX.*

![Visualizador de vídeo do YouTube com área de notas Markdown acoplada abaixo](docs/images/youtube-notes.jpg)
*Videoaula do YouTube embutida com notas Markdown e KaTeX integradas logo abaixo do player.*

---

## Catálogo Portável, Arquitetura Resumida & Execução Local

### Catálogo JSON Exportável (para qualquer curso ou faculdade)
O banco padrão embutido (`tatunotes-catalog/v1`, ~101 KB, 146 disciplinas da UFC com `>= 20` termos e 147 pré-requisitos) pode ser **exportado em JSON** direto pela tela do Grafo ou Configurações, adaptado para qualquer outra universidade/curso e reimportado em `.tatunotes/catalog.json`. Também há um gerador CLI offline (`build_catalog`) que extrai automaticamente os termos mais discriminativos via TF-IDF a partir de pastas locais organizadas por matéria:

```powershell
cargo run -p webfacul-core --bin build_catalog -- `
  --input "C:\caminho\docs_por_materia" `
  --output "crates/webfacul-core/data/default_catalog.json" `
  --institution "UFC" `
  --course "Ciência da Computação" `
  --max-terms 45
```

### Arquitetura em Resumo
Todo o armazenamento é *local-first*: os arquivos vivem em pastas legíveis no disco (`<Biblioteca>/<Semestre>/<Matéria>/<arquivo>`), indexados por um SQLite em modo WAL (`.tatunotes/index.db`). O núcleo de regras de negócio, parser e catálogo fica isolado em uma crate Rust agnóstica de sistema operacional (`crates/webfacul-core`), conectada à interface desktop via Tauri 2 (`src-tauri` + `src/`).

### Como Executar Localmente
Requer **Node.js 20+**, **Rust (Cargo)** e as dependências nativas do Tauri 2 para o seu sistema operacional.

```powershell
# Instalar dependências e rodar em modo desenvolvimento
npm install
npm run tauri dev

# Executar testes do motor de classificação, grafo e armazenamento
cargo test -p webfacul-core

# Gerar executável e instalador de produção
npm run tauri build
```
