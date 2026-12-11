---
name: train-dataset
description: >-
  Treina, atualiza ou gera um catalogo curricular JSON (tatunotes-catalog/v1) para o
  motor de classificacao do TatuNotes a partir de anexos enviados pelo usuario
  (grades curriculares, ementas, PDFs, arquivos de texto ou pastas de documentos).
  Use sempre que o usuario enviar anexos para treinar/expandir o banco padrao ou gerar
  um dataset exportavel para outro curso/universidade.
---

# SKILL: train-dataset (Treinamento de Catálogo Curricular — TatuNotes)

## OBJETIVO
Converter anexos enviados pelo usuário (grade curricular, ementas, PDFs, listas `.txt`/`.md`/`.csv` ou pastas de materiais) em um catálogo JSON válido no schema `tatunotes-catalog/v1`, pronto para:
- Atualizar o banco padrão embutido (`crates/webfacul-core/data/default_catalog.json`), **ou**
- Gerar um arquivo `.json` externo exportável/importável em `#/configuracoes` ou `#/grafo`.

## ESCOLHA DO MODO DE TREINAMENTO
1. **Modo A — Anexos textuais/ementas (grade `.txt`, `.md`, `.pdf`, `.csv`):**
   - Extrair código oficial (`code`), nome (`name`), siglas/apelidos (`aliases`), pré-requisitos (`prerequisites`) e ementa de cada disciplina.
   - Enriquecer cada disciplina até atingir o baseline de **>= 20 palavras-chave discriminativas** (`keywords`), excluindo nome e código.
2. **Modo B — Pasta local de documentos por matéria (`<pasta>/<Matéria>/*.{pdf,md,txt,py,...}`):**
   - Executar o gerador offline em Rust via TF-IDF inter-matérias (`extract_top_terms_per_corpus`):
     ```powershell
     cargo run -p webfacul-core --bin build_catalog -- `
       --input "<caminho_da_pasta>" `
       --output "<caminho_saida.json>" `
       --institution "<Instituicao>" `
       --course "<Curso>" `
       --max-terms 45
     ```
   - Revisar o JSON gerado para preencher `code`, `aliases`, `prerequisites` e completar matérias com menos de 20 termos.
3. **Modo C — Híbrido (grade oficial + anexos/documentos reais):**
   - Usar a grade para estrutura oficial (`code`, `name`, `prerequisites`) e mesclar termos reais extraídos dos anexos, mantendo termos específicos do professor/curso com `keywordWeights` opcional (ex.: `3.5`–`4.5`).

## SCHEMA OBRIGATÓRIO (`tatunotes-catalog/v1`)
```json
{
  "schema": "tatunotes-catalog/v1",
  "id": "ufc-cc-v2",
  "name": "Ciência da Computação — UFC",
  "institution": "UFC",
  "course": "Ciência da Computação",
  "subjects": [
    {
      "code": "CK0117",
      "name": "Fundamentos de Bancos de Dados",
      "aliases": ["FBD", "Banco de Dados", "Bancos de Dados"],
      "keywords": [
        "modelo relacional", "sql", "normalizacao", "terceira forma normal",
        "chave primaria", "chave estrangeira", "algebra relacional", "ddl", "dml",
        "diagrama er", "entidade relacionamento", "dependencia funcional", "bcnf",
        "transacao", "acid", "indice b-tree", "juncoes", "subconsulta", "visoes", "sgbd"
      ],
      "keywordWeights": { "algebra relacional": 3.5 },
      "prerequisites": ["CK0209"],
      "color": "#5E7275",
      "icon": "montanha"
    }
  ]
}
```
- **Cores válidas (`SUBJECT_COLORS`):** `#6B7F4E`, `#8FA382`, `#C2703D`, `#A65E46`, `#C9A04A`, `#B79E78`, `#7A5638`, `#5E7275`, `#7D5A6B`, `#8A8A4A`.
- **Ícones válidos (`NATURE_ICONS`):** `folha`, `broto`, `cogumelo`, `montanha`, `flor`, `pinheiro`, `gota`, `sol`, `pena`, `bolota`, `lua`, `onda`.

## REGRAS DE QUALIDADE & ANTI-COLISÃO (CRÍTICAS)
1. **Baseline de termos:** cada disciplina MUST ter **`>= 20` palavras-chave técnicas** (ideal: 22–32) tirando o nome e o código.
2. **Proibido alias genérico de 1 palavra:** NUNCA colocar aliases amplos demais que colidam com termos compostos de outras cadeiras (ex.: **não** usar `"Álgebra"` em Álgebra Linear, pois colide com `"álgebra relacional"` em Bancos de Dados; **não** usar `"Sistemas"` ou `"Teoria"` isolados). Use siglas oficiais (`FBD`, `ED`, `SO`, `APA`, `IHC`) ou nomes curtos específicos (`"Métodos Numéricos"`).
3. **Sem duplicação de stem:** evite incluir variações triviais da mesma raiz em português (ex.: `normalizar` + `normalização` caem no mesmo stem Snowball); prefira termos distintos e bigramas técnicos (`"árvore rubro-negra"`, `"programação dinâmica"`).
4. **Integridade de pré-requisitos:** todo código em `prerequisites` MUST existir em `subjects[*].code`, estar em MAIÚSCULAS e nunca apontar para a própria disciplina.
5. **Privacidade / leveza:** NUNCA armazenar parágrafos inteiros ou texto bruto de PDFs no JSON; apenas termos/palavras-chave concisos.
6. **Confirmar destino antes de sobrescrever:** se o usuário não especificou, confirmar se deseja atualizar `crates/webfacul-core/data/default_catalog.json` (embutido no app) ou exportar um novo arquivo `.json` separado.

## PROCEDIMENTO DE EXECUÇÃO
1. Ler os anexos enviados (via `read_file` ou extração controlada) e listar as disciplinas extraídas + eventuais códigos/pré-requisitos ausentes.
2. Gerar/atualizar o JSON respeitando o schema e as regras anti-colisão acima.
3. Se `crates/webfacul-core/data/default_catalog.json` foi modificado, validar obrigatoriamente com os testes do core Rust:
   ```powershell
   cargo test -p webfacul-core catalog::tests::; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; cargo test -p webfacul-core storage::tests::storage_catalog_
   ```
4. Se gerou um JSON externo para outro curso/faculdade, validar o schema com um teste/checagem rápida (JSON válido, `schema == "tatunotes-catalog/v1"`, cada disciplina com `>= 20` keywords, zero prereqs quebrados).
5. Reportar estatísticas finais ao usuário: total de disciplinas, mínimo/média de keywords por disciplina, total de pré-requisitos ligados e resultado dos testes.
