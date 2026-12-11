// Visualização interativa do Grafo Bipartido (Termo <-> Matéria + Pré-requisitos).
// Canvas 2D + d3-force (MIT, offline, 60 FPS), cores automáticas por semelhança de termos,
// destaque visual para peso local, edição manual e exportação JSON / PNG.
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import {
  exportCatalogJson,
  getKnowledgeGraph,
  importCatalogJson,
  resetCatalog,
  upsertCatalogSubject,
} from '../repo';
import { notifyChanged } from '../state';
import {
  isTauri,
  type GraphSubjectNode,
  type GraphTermNode,
  type KnowledgeGraphData,
} from '../tauri';
import { confirmDialog } from '../ui/dialogs';
import { downloadBlob, esc, toast } from '../ui/dom';
import { icon } from '../ui/icons';
import { getThemeCanvasPalette } from '../ui/theme';

type DisplayMode = 'bridges' | 'all' | 'subjects' | 'prereqs';

interface SimNode extends SimulationNodeDatum {
  id: string;
  kind: 'subject' | 'term';
  label: string;
  shortLabel: string;
  color: string;
  radius: number;
  isLocal: boolean;
  origin: string;
  degree: number;
  subject?: GraphSubjectNode;
  term?: GraphTermNode;
}

interface SimLink extends SimulationLinkDatum<SimNode> {
  kind: 'term' | 'prereq';
  weight: number;
  origin: string;
  rawTerm?: string;
}

const normStr = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

export async function graphView(root: HTMLElement): Promise<(() => void) | void> {
  if (!isTauri()) {
    root.innerHTML = `
      <header class="page-head">
        <h1 class="page-title" tabindex="-1">Grafo do Parser</h1>
      </header>
      <section class="empty-card">
        <h2>Disponível no app desktop</h2>
        <p>A visualização e edição do grafo bipartido Termo ↔ Matéria requer o núcleo Rust local (Tauri).</p>
      </section>`;
    return;
  }

  root.innerHTML = `
    <div class="graph-page">
      <header class="graph-head">
        <div>
          <p class="eyebrow">Lógica global do classificador (sem separação por semestre)</p>
          <h1 class="page-title" tabindex="-1">Grafo Termo ↔ Matéria</h1>
        </div>
        <div class="graph-actions">
          <button type="button" class="btn ghost sm" id="g-export-json">${icon.download} Exportar JSON</button>
          <button type="button" class="btn ghost sm" id="g-import-json">${icon.upload} Importar JSON</button>
          <button type="button" class="btn ghost sm" id="g-export-png">${icon.image} PNG</button>
          <button type="button" class="btn ghost sm" id="g-reset" hidden>Restaurar padrão</button>
          <input type="file" id="g-import-input" accept=".json,application/json" hidden>
        </div>
      </header>

      <div class="graph-toolbar">
        <label class="search graph-search">
          ${icon.search}
          <input id="g-search" class="field" type="search" placeholder="Buscar matéria, código ou termo (aguarda 1,5s)…" autocomplete="off">
        </label>
        <div class="chips" role="group" aria-label="Modo do grafo">
          <button type="button" class="chip" data-mode="bridges" aria-pressed="true">Overview (Pontes + Locais)</button>
          <button type="button" class="chip" data-mode="all" aria-pressed="false">Todos os termos</button>
          <button type="button" class="chip" data-mode="subjects" aria-pressed="false">Apenas disciplinas</button>
          <button type="button" class="chip" data-mode="prereqs" aria-pressed="false">Só pré-requisitos</button>
          <button type="button" class="chip" id="g-toggle-prereq" aria-pressed="true">Setas de pré-requisito</button>
        </div>
      </div>

      <div class="graph-layout">
        <div class="graph-stage" id="g-stage">
          <canvas id="g-canvas"></canvas>
          <div class="graph-zoom">
            <button type="button" class="icon-btn sm" id="g-zin" title="Aproximar" aria-label="Aproximar">+</button>
            <button type="button" class="icon-btn sm" id="g-zout" title="Afastar" aria-label="Afastar">−</button>
            <button type="button" class="btn ghost sm" id="g-fit" title="Ajustar visão">Ajustar</button>
          </div>
          <div class="graph-legend" id="g-legend">
            <span><i class="dot dot-sub"></i> Matéria (cor = semelhança)</span>
            <span><i class="dot dot-sub-local"></i> Matéria local</span>
            <span><i class="dot dot-term-local"></i> Termo local / override (peso maior)</span>
            <span><i class="dot dot-term-def"></i> Termo padrão</span>
            <span><i class="line-prereq"></i> Pré-requisito</span>
          </div>
          <div class="graph-stats" id="g-stats">Carregando grafo…</div>
        </div>

        <aside class="graph-inspector" id="g-inspector" aria-label="Inspetor e editor do grafo">
          <div class="graph-inspector-empty">
            <h2>Inspecionar e Editar</h2>
            <p>Clique em qualquer <strong>matéria</strong> ou <strong>termo</strong> no grafo para ver as conexões, pesos reais, origem (<em>Local</em> vs. <em>Padrão</em>) e editar manualmente.</p>
            <p class="card-meta">Dica: matérias irmãs (com muitos termos em comum) recebem automaticamente cores próximas.</p>
          </div>
        </aside>
      </div>
    </div>`;

  let graphData: KnowledgeGraphData;
  try {
    graphData = await getKnowledgeGraph();
  } catch (err) {
    root.querySelector('#g-stats')!.textContent =
      err instanceof Error ? err.message : 'Erro ao carregar grafo';
    return;
  }

  let mode: DisplayMode = 'bridges';
  let showPrereqs = true;
  let searchQuery = '';
  let selectedId: string | null = null;
  let hoveredId: string | null = null;

  const stage = root.querySelector<HTMLElement>('#g-stage')!;
  const canvas = root.querySelector<HTMLCanvasElement>('#g-canvas')!;
  const ctx = canvas.getContext('2d')!;
  const statsEl = root.querySelector<HTMLElement>('#g-stats')!;
  const inspectorEl = root.querySelector<HTMLElement>('#g-inspector')!;
  const resetBtn = root.querySelector<HTMLButtonElement>('#g-reset')!;

  let width = 800;
  let height = 560;
  let dpr = window.devicePixelRatio || 1;
  let transform = { x: 0, y: 0, k: 0.62 };

  let sim: Simulation<SimNode, SimLink> | null = null;
  let nodes: SimNode[] = [];
  let links: SimLink[] = [];
  let nodeById = new Map<string, SimNode>();
  let neighborMap = new Map<string, Set<string>>();
  let rafId = 0;
  let destroyed = false;

  const resizeCanvas = () => {
    const rect = stage.getBoundingClientRect();
    width = Math.max(320, Math.floor(rect.width));
    height = Math.max(380, Math.floor(rect.height));
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    scheduleDraw();
  };

  const screenToWorld = (sx: number, sy: number) => ({
    x: (sx - width / 2 - transform.x) / transform.k,
    y: (sy - height / 2 - transform.y) / transform.k,
  });

  const buildScene = (keepPositions = false) => {
    const oldPos = new Map<string, { x: number; y: number }>();
    if (keepPositions) {
      for (const n of nodes) {
        if (typeof n.x === 'number' && typeof n.y === 'number') {
          oldPos.set(n.id, { x: n.x, y: n.y });
        }
      }
    }

    resetBtn.hidden = !graphData.customCatalog;

    const subjectNodes: SimNode[] = graphData.subjects.map((s) => {
      const prev = oldPos.get(s.id);
      const short = s.name.length > 26 ? `${s.name.slice(0, 24)}…` : s.name;
      return {
        id: s.id,
        kind: 'subject',
        label: s.code ? `${s.name} (${s.code})` : s.name,
        shortLabel: short,
        color: s.color,
        radius: s.isLocal ? 12.5 : 9.5,
        isLocal: s.isLocal,
        origin: s.isLocal ? 'local' : 'default',
        degree: s.termCount,
        subject: s,
        x: prev?.x,
        y: prev?.y,
      };
    });

    const selectedSub = selectedId?.startsWith('sub:') || selectedId?.startsWith('local:') ? selectedId : null;
    const selectedTerm = selectedId?.startsWith('term:') ? selectedId : null;

    // Decide quais termos incluir no canvas conforme o modo ativo
    const includedTermIds = new Set<string>();
    const qNorm = normStr(searchQuery);
    const showTerms = mode !== 'prereqs' && mode !== 'subjects';

    if (showTerms) {
      for (const t of graphData.terms) {
        const isLocalTerm = t.origin === 'local' || t.origin === 'local_override';
        const matchesQuery = qNorm.length >= 2 && normStr(t.label).includes(qNorm);
        if (mode === 'all' || isLocalTerm || t.degree >= 2 || t.id === selectedTerm || matchesQuery) {
          includedTermIds.add(t.id);
        }
      }
      if (selectedSub) {
        for (const e of graphData.termEdges) {
          if (e.target === selectedSub) includedTermIds.add(e.source);
        }
      }
    }

    const termNodes: SimNode[] = graphData.terms
      .filter((t) => includedTermIds.has(t.id))
      .map((t) => {
        const prev = oldPos.get(t.id);
        const isLocalTerm = t.origin === 'local' || t.origin === 'local_override';
        const r = isLocalTerm
          ? Math.min(8.5, 4.8 + t.maxWeight * 0.45)
          : Math.min(6.2, 2.8 + Math.log2(t.degree + 1) * 1.15);
        return {
          id: t.id,
          kind: 'term',
          label: t.label,
          shortLabel: t.label,
          color: isLocalTerm ? '#C2703D' : '#8C7B6B',
          radius: r,
          isLocal: isLocalTerm,
          origin: t.origin,
          degree: t.degree,
          term: t,
          x: prev?.x,
          y: prev?.y,
        };
      });

    nodes = [...subjectNodes, ...termNodes];
    nodeById = new Map(nodes.map((n) => [n.id, n]));
    neighborMap = new Map(nodes.map((n) => [n.id, new Set<string>()]));

    links = [];
    if (showTerms) {
      for (const e of graphData.termEdges) {
        if (!nodeById.has(e.source) || !nodeById.has(e.target)) continue;
        links.push({
          source: e.source,
          target: e.target,
          kind: 'term',
          weight: e.weight,
          origin: e.origin,
          rawTerm: e.rawTerm,
        });
        neighborMap.get(e.source)?.add(e.target);
        neighborMap.get(e.target)?.add(e.source);
      }
    }
    if (showPrereqs || mode === 'prereqs') {
      for (const pe of graphData.prereqEdges) {
        if (!nodeById.has(pe.source) || !nodeById.has(pe.target)) continue;
        links.push({
          source: pe.source,
          target: pe.target,
          kind: 'prereq',
          weight: 2.0,
          origin: 'prereq',
        });
        neighborMap.get(pe.source)?.add(pe.target);
        neighborMap.get(pe.target)?.add(pe.source);
      }
    }

    statsEl.textContent =
      mode === 'subjects'
        ? `${subjectNodes.length} disciplinas · termos ocultos · ${links.length} pré-requisitos`
        : `${subjectNodes.length} matérias · ${termNodes.length} termos visíveis (${graphData.terms.length} total) · ${links.length} ligações`;

    // No modo "Apenas disciplinas", agrupa levemente pelo matiz de semelhança para manter disciplinas irmãs próximas
    const parseHueAngle = (color: string, idx: number, total: number): number => {
      const m = /hsl\(\s*([\d.]+)/i.exec(color);
      if (m) return (parseFloat(m[1]) * Math.PI) / 180;
      return (idx / Math.max(1, total)) * Math.PI * 2;
    };
    const subjectIndexMap = new Map(subjectNodes.map((n, i) => [n.id, i]));
    const ringRadius = Math.max(220, Math.min(420, subjectNodes.length * 2.4));

    sim?.stop();
    sim = forceSimulation<SimNode>(nodes)
      .force(
        'link',
        forceLink<SimNode, SimLink>(links)
          .id((d) => d.id)
          .distance((l) => (l.kind === 'prereq' ? (mode === 'subjects' ? 110 : 92) : Math.max(42, 84 - l.weight * 7)))
          .strength((l) => (l.kind === 'prereq' ? 0.34 : Math.min(0.85, 0.14 + l.weight * 0.08))),
      )
      .force(
        'charge',
        forceManyBody<SimNode>()
          .strength((n) => {
            if (mode === 'subjects') return -180;
            return n.kind === 'subject' ? -220 : -55;
          })
          .theta(0.92),
      )
      .force('center', forceCenter(0, 0).strength(0.08))
      .force(
        'collide',
        forceCollide<SimNode>((n) => n.radius + (mode === 'subjects' ? 18 : n.kind === 'subject' ? 9 : 4)).iterations(2),
      )
      .alphaDecay(0.035)
      .on('tick', scheduleDraw);

    if (mode === 'subjects' || mode === 'prereqs') {
      sim
        .force(
          'x',
          forceX<SimNode>((n) => {
            const idx = subjectIndexMap.get(n.id) ?? 0;
            return Math.cos(parseHueAngle(n.color, idx, subjectNodes.length)) * ringRadius;
          }).strength(mode === 'subjects' ? 0.09 : 0.045),
        )
        .force(
          'y',
          forceY<SimNode>((n) => {
            const idx = subjectIndexMap.get(n.id) ?? 0;
            return Math.sin(parseHueAngle(n.color, idx, subjectNodes.length)) * ringRadius;
          }).strength(mode === 'subjects' ? 0.09 : 0.045),
        );
    }

    // Pré-estabiliza rapidamente para abrir já organizado
    sim.tick(100);
    scheduleDraw();
  };

  const fitView = () => {
    if (!nodes.length) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of nodes) {
      if (typeof n.x !== 'number' || typeof n.y !== 'number') continue;
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
    if (!isFinite(minX)) return;
    const spanX = Math.max(100, maxX - minX + 120);
    const spanY = Math.max(100, maxY - minY + 120);
    const k = Math.max(0.18, Math.min(1.4, Math.min(width / spanX, height / spanY) * 0.92));
    transform = {
      x: -((minX + maxX) / 2) * k,
      y: -((minY + maxY) / 2) * k,
      k,
    };
    scheduleDraw();
  };

  const centerOnNode = (n: SimNode) => {
    if (typeof n.x !== 'number' || typeof n.y !== 'number') return;
    const k = Math.max(transform.k, 1.05);
    transform = { x: -n.x * k, y: -n.y * k, k };
    scheduleDraw();
  };

  const draw = () => {
    rafId = 0;
    if (destroyed) return;

    const pal = getThemeCanvasPalette();
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, width, height);

    ctx.translate(width / 2 + transform.x, height / 2 + transform.y);
    ctx.scale(transform.k, transform.k);

    const activeFocus = hoveredId ?? selectedId;
    const focusNeighbors = activeFocus ? neighborMap.get(activeFocus) : null;
    const qNorm = normStr(searchQuery);
    const searchMatches = new Set<string>();
    if (qNorm.length >= 2) {
      for (const n of nodes) {
        if (
          normStr(n.label).includes(qNorm) ||
          (n.subject?.aliases.some((a) => normStr(a).includes(qNorm)) ?? false) ||
          (mode === 'subjects' && (n.subject?.keywords.some((k) => normStr(k).includes(qNorm)) ?? false))
        ) {
          searchMatches.add(n.id);
        }
      }
    }

    const isHighlighted = (id: string): boolean => {
      if (activeFocus) return id === activeFocus || (focusNeighbors?.has(id) ?? false);
      if (qNorm.length >= 2) {
        if (searchMatches.has(id)) return true;
        for (const m of searchMatches) {
          if (neighborMap.get(m)?.has(id)) return true;
        }
        return false;
      }
      return true;
    };

    // 1) Arestas
    for (const l of links) {
      const s = l.source as SimNode;
      const t = l.target as SimNode;
      if (typeof s.x !== 'number' || typeof s.y !== 'number' || typeof t.x !== 'number' || typeof t.y !== 'number') continue;

      const edgeHot =
        activeFocus
          ? s.id === activeFocus || t.id === activeFocus
          : qNorm.length >= 2
            ? searchMatches.has(s.id) || searchMatches.has(t.id)
            : true;

      if (l.kind === 'prereq') {
        ctx.save();
        ctx.setLineDash([5 / transform.k, 4 / transform.k]);
        ctx.strokeStyle = edgeHot ? pal.prereqStroke : 'rgba(140, 123, 107, 0.12)';
        ctx.lineWidth = (edgeHot ? 1.5 : 0.8) / transform.k;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();

        // Seta direcional A -> B
        if (edgeHot && transform.k >= 0.4) {
          const dx = t.x - s.x;
          const dy = t.y - s.y;
          const len = Math.hypot(dx, dy) || 1;
          const ux = dx / len;
          const uy = dy / len;
          const tipX = t.x - ux * (t.radius + 3);
          const tipY = t.y - uy * (t.radius + 3);
          const ah = 6 / transform.k;
          ctx.setLineDash([]);
          ctx.fillStyle = pal.prereqArrow;
          ctx.beginPath();
          ctx.moveTo(tipX, tipY);
          ctx.lineTo(tipX - ux * ah - uy * ah * 0.5, tipY - uy * ah + ux * ah * 0.5);
          ctx.lineTo(tipX - ux * ah + uy * ah * 0.5, tipY - uy * ah - ux * ah * 0.5);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      } else {
        const isLocalEdge = l.origin === 'local' || l.origin === 'local_override';
        const baseWidth = Math.max(0.7, Math.min(3.8, (l.weight - 1.2) * 0.72));
        ctx.strokeStyle = isLocalEdge
          ? edgeHot
            ? pal.edgeLocal
            : 'rgba(194, 112, 61, 0.14)'
          : edgeHot
            ? pal.edgeDefault
            : 'rgba(142, 115, 91, 0.06)';
        ctx.lineWidth = (edgeHot ? baseWidth : baseWidth * 0.6) / transform.k;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();
      }
    }

    // 2) Nós
    for (const n of nodes) {
      if (typeof n.x !== 'number' || typeof n.y !== 'number') continue;
      const hot = isHighlighted(n.id);
      const isSelected = n.id === selectedId;
      ctx.globalAlpha = hot ? 1 : 0.16;

      ctx.beginPath();
      ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
      ctx.fillStyle = n.kind === 'term' ? (n.isLocal ? pal.localAccent : pal.inkMuted) : n.color;
      ctx.fill();

      if (n.kind === 'subject') {
        if (n.isLocal || isSelected) {
          ctx.lineWidth = (isSelected ? 3.2 : 2.2) / transform.k;
          ctx.strokeStyle = isSelected ? pal.haloStroke : pal.surface;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius + 2.6 / transform.k, 0, Math.PI * 2);
          ctx.lineWidth = 1.6 / transform.k;
          ctx.strokeStyle = isSelected ? pal.localAccent : pal.haloStroke;
          ctx.stroke();
        } else {
          ctx.lineWidth = 1.1 / transform.k;
          ctx.strokeStyle = pal.surface;
          ctx.stroke();
        }
      } else if (n.isLocal || isSelected) {
        ctx.lineWidth = 1.5 / transform.k;
        ctx.strokeStyle = isSelected ? pal.haloStroke : pal.surface;
        ctx.stroke();
      }
    }

    // 3) Rótulos (LOD inteligente para manter legibilidade em qualquer zoom)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const n of nodes) {
      if (typeof n.x !== 'number' || typeof n.y !== 'number') continue;
      const hot = isHighlighted(n.id);
      const mustShow =
        n.id === selectedId ||
        n.id === hoveredId ||
        (qNorm.length >= 2 && searchMatches.has(n.id)) ||
        (activeFocus && hot && (n.kind === 'subject' || transform.k >= 0.65)) ||
        (n.kind === 'subject' && (transform.k >= (mode === 'subjects' ? 0.52 : 0.72) || n.isLocal)) ||
        (n.kind === 'term' && (transform.k >= 1.35 || (n.isLocal && transform.k >= 0.95)));
      if (!mustShow) continue;

      ctx.globalAlpha = hot ? 0.96 : 0.25;
      const fontSize = (n.kind === 'subject' ? 11.5 : 10) / Math.max(0.75, transform.k);
      ctx.font = `${n.kind === 'subject' ? 700 : 600} ${fontSize}px "Nunito Sans Variable", system-ui, sans-serif`;
      const text = n.kind === 'subject' ? n.shortLabel : n.label;
      const y = n.y + n.radius + 3 / transform.k;

      ctx.lineWidth = 3 / transform.k;
      ctx.strokeStyle = pal.labelOutline;
      ctx.strokeText(text, n.x, y);
      ctx.fillStyle = n.kind === 'subject' ? pal.ink : n.isLocal ? pal.localLabel : pal.inkSoft;
      ctx.fillText(text, n.x, y);
    }

    ctx.restore();
  };

  function scheduleDraw() {
    if (!rafId && !destroyed) {
      rafId = requestAnimationFrame(draw);
    }
  }

  // ---------- Inspetor & Editor Lateral ----------
  const renderInspector = () => {
    if (!selectedId || !nodeById.has(selectedId)) {
      inspectorEl.innerHTML = `
        <div class="graph-inspector-empty">
          <h2>Inspecionar e Editar</h2>
          <p>Clique em qualquer <strong>matéria</strong> ou <strong>termo</strong> no grafo para ver conexões, pesos reais, origem (<em>Local</em> vs. <em>Padrão</em>) e editar manualmente.</p>
          <p class="card-meta">Matérias irmãs recebem automaticamente cores próximas de acordo com a quantidade de termos compartilhados.</p>
        </div>`;
      return;
    }

    const node = nodeById.get(selectedId)!;

    if (node.kind === 'term' && node.term) {
      const t = node.term;
      const connected = graphData.termEdges
        .filter((e) => e.source === t.id)
        .map((e) => ({
          edge: e,
          sub: graphData.subjects.find((s) => s.id === e.target),
        }))
        .filter((x) => !!x.sub)
        .sort((a, b) => b.edge.weight - a.edge.weight);

      const originLabel =
        t.origin === 'local'
          ? 'Local do usuário'
          : t.origin === 'local_override'
            ? 'Override local (deduplicado)'
            : 'Catálogo padrão';

      inspectorEl.innerHTML = `
        <div class="gi-head">
          <div>
            <span class="gi-badge ${t.origin !== 'default' ? 'is-local' : ''}">${esc(originLabel)}</span>
            <h2 class="gi-title">${esc(t.label)}</h2>
            <p class="card-meta">Stem: <code>${esc(t.stem)}</code> · Conectado a ${connected.length} ${connected.length === 1 ? 'matéria' : 'matérias'}</p>
          </div>
          <button type="button" class="icon-btn sm" id="gi-close" aria-label="Fechar">${icon.close}</button>
        </div>
        <div class="gi-section">
          <h3>Matérias conectadas</h3>
          <ul class="gi-list" role="list">
            ${connected
              .map(
                ({ edge, sub }) => `
              <li>
                <button type="button" class="gi-jump" data-jump="${esc(sub!.id)}">
                  <span class="gi-swatch" style="background:${esc(sub!.color)}"></span>
                  <span class="truncate">${esc(sub!.name)}</span>
                  <span class="gi-weight ${edge.origin !== 'default' ? 'is-local' : ''}">${edge.weight.toFixed(1)}×</span>
                </button>
              </li>`,
              )
              .join('')}
          </ul>
        </div>`;

      inspectorEl.querySelector('#gi-close')?.addEventListener('click', () => {
        selectedId = null;
        renderInspector();
        buildScene(true);
      });
      inspectorEl.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach((btn) =>
        btn.addEventListener('click', () => {
          selectedId = btn.dataset.jump!;
          buildScene(true);
          const targetNode = nodeById.get(selectedId);
          if (targetNode) centerOnNode(targetNode);
          renderInspector();
        }),
      );
      return;
    }

    // Matéria selecionada -> Editor completo (keywords + pesos customizados + locais + pré-requisitos)
    const sub = node.subject!;
    const draftKeywords = [...sub.keywords];
    const draftWeights: Record<string, number> = { ...sub.keywordWeights };
    const draftLocalKeywords = [...sub.localKeywords];
    const draftPrereqs = [...sub.prerequisites];

    const subEdgesByRaw = new Map<string, { weight: number; origin: string }>();
    for (const e of graphData.termEdges) {
      if (e.target === sub.id) {
        subEdgesByRaw.set(normStr(e.rawTerm), { weight: e.weight, origin: e.origin });
      }
    }

    const paintSubjectEditor = () => {
      const localSet = new Set(draftLocalKeywords.map(normStr));
      const kwRows = draftKeywords
        .map((kw, i) => {
          const nk = normStr(kw);
          const isOverride = localSet.has(nk);
          const currentW =
            draftWeights[kw] ??
            Object.entries(draftWeights).find(([k]) => normStr(k) === nk)?.[1] ??
            (isOverride ? 4.0 : 2.5);
          return `
            <li class="gi-kw-row">
              <span class="truncate" title="${esc(kw)}">${esc(kw)}</span>
              ${isOverride ? '<span class="gi-mini-tag is-local">Override</span>' : ''}
              <input type="number" class="gi-w-input" data-kw-w="${i}" min="0.5" max="8" step="0.5" value="${currentW.toFixed(1)}" aria-label="Peso de ${esc(kw)}">
              <button type="button" class="icon-btn sm" data-kw-del="${i}" aria-label="Remover ${esc(kw)}">${icon.close}</button>
            </li>`;
        })
        .join('');

      const localOnly = draftLocalKeywords.filter(
        (lk) => !draftKeywords.some((k) => normStr(k) === normStr(lk)),
      );
      const localRows = localOnly
        .map(
          (lk) => `
          <li class="gi-kw-row">
            <span class="truncate">${esc(lk)}</span>
            <span class="gi-mini-tag is-local">Local</span>
            <span class="gi-weight is-local">${(draftWeights[lk] ?? 4.0).toFixed(1)}×</span>
            <button type="button" class="icon-btn sm" data-lkw-del="${esc(lk)}" aria-label="Remover ${esc(lk)}">${icon.close}</button>
          </li>`,
        )
        .join('');

      inspectorEl.innerHTML = `
        <div class="gi-head">
          <div>
            <div class="gi-title-row">
              <span class="gi-swatch lg" style="background:${esc(sub.color)}"></span>
              <h2 class="gi-title">${esc(sub.name)}</h2>
            </div>
            <p class="card-meta">
              ${sub.code ? `<code>${esc(sub.code)}</code> · ` : ''}
              ${sub.isLocal ? '<strong>Presente no app</strong> · ' : 'Catálogo padrão · '}
              ${sub.termCount} termos
            </p>
          </div>
          <button type="button" class="icon-btn sm" id="gi-close" aria-label="Fechar">${icon.close}</button>
        </div>

        <form id="gi-form" class="gi-form">
          <div class="gi-section">
            <h3>Adicionar termo</h3>
            <div class="gi-add-row">
              <input class="field" id="gi-new-kw" placeholder="Ex.: b-tree, normalização…" autocomplete="off">
              <input type="number" class="gi-w-input" id="gi-new-w" min="0.5" max="8" step="0.5" value="${sub.isLocal ? '4.0' : '2.5'}" title="Peso do termo">
              <button type="button" class="btn ghost sm" id="gi-add-btn">+</button>
            </div>
            <p class="card-meta" id="gi-dedup-hint"></p>
          </div>

          ${localRows ? `
          <div class="gi-section">
            <h3>Termos locais exclusivos (${localOnly.length})</h3>
            <ul class="gi-kw-list" role="list">${localRows}</ul>
          </div>` : ''}

          <div class="gi-section">
            <h3>Termos da matéria e pesos (${draftKeywords.length})</h3>
            <ul class="gi-kw-list" role="list">${kwRows}</ul>
          </div>

          <div class="gi-section">
            <label class="field-label">Pré-requisitos <small>códigos separados por vírgula</small>
              <input class="field" name="prereqs" value="${esc(draftPrereqs.join(', '))}" placeholder="CB0661, CK0211">
            </label>
          </div>

          <div class="gi-foot">
            <button type="submit" class="btn primary">Salvar alterações</button>
          </div>
        </form>`;

      inspectorEl.querySelector('#gi-close')?.addEventListener('click', () => {
        selectedId = null;
        renderInspector();
        buildScene(true);
      });

      const newKwInput = inspectorEl.querySelector<HTMLInputElement>('#gi-new-kw')!;
      const newWInput = inspectorEl.querySelector<HTMLInputElement>('#gi-new-w')!;
      const hintEl = inspectorEl.querySelector<HTMLElement>('#gi-dedup-hint')!;

      newKwInput.addEventListener('input', () => {
        const val = normStr(newKwInput.value);
        if (!val) {
          hintEl.textContent = '';
          return;
        }
        const existsInDefault = draftKeywords.some((k) => normStr(k) === val) || subEdgesByRaw.has(val);
        hintEl.textContent = existsInDefault
          ? 'Termo já existe no catálogo: será aplicado como Override (sem duplicar peso).'
          : '';
      });

      inspectorEl.querySelector('#gi-add-btn')?.addEventListener('click', () => {
        const val = newKwInput.value.trim();
        if (!val) return;
        const w = Math.max(0.5, Math.min(8, Number(newWInput.value) || 2.5));
        const existingIdx = draftKeywords.findIndex((k) => normStr(k) === normStr(val));
        if (existingIdx >= 0) {
          draftWeights[draftKeywords[existingIdx]] = w;
        } else {
          draftKeywords.unshift(val);
          if (w !== 2.5) draftWeights[val] = w;
        }
        if (sub.isLocal && !draftLocalKeywords.some((k) => normStr(k) === normStr(val))) {
          draftLocalKeywords.push(val);
        }
        paintSubjectEditor();
      });

      inspectorEl.querySelectorAll<HTMLInputElement>('[data-kw-w]').forEach((inp) =>
        inp.addEventListener('change', () => {
          const idx = Number(inp.dataset.kwW);
          const kw = draftKeywords[idx];
          const w = Math.max(0.5, Math.min(8, Number(inp.value) || 2.5));
          draftWeights[kw] = w;
        }),
      );

      inspectorEl.querySelectorAll<HTMLButtonElement>('[data-kw-del]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.kwDel);
          const [removed] = draftKeywords.splice(idx, 1);
          if (removed) delete draftWeights[removed];
          paintSubjectEditor();
        }),
      );

      inspectorEl.querySelectorAll<HTMLButtonElement>('[data-lkw-del]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const target = btn.dataset.lkwDel!;
          const idx = draftLocalKeywords.findIndex((k) => k === target);
          if (idx >= 0) draftLocalKeywords.splice(idx, 1);
          paintSubjectEditor();
        }),
      );

      inspectorEl.querySelector<HTMLFormElement>('#gi-form')!.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget as HTMLFormElement);
        const prereqsRaw = String(fd.get('prereqs') ?? '');
        const prereqs = prereqsRaw
          .split(/[,\n]+/)
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean);

        // Limpa pesos iguais ao padrão 2.5 para manter JSON enxuto
        const cleanWeights: Record<string, number> = {};
        for (const [k, v] of Object.entries(draftWeights)) {
          if (Math.abs(v - 2.5) > 0.01) cleanWeights[k] = Number(v.toFixed(2));
        }

        try {
          await upsertCatalogSubject({
            code: sub.code,
            name: sub.name,
            aliases: sub.aliases,
            keywords: draftKeywords,
            keywordWeights: cleanWeights,
            prerequisites: prereqs,
            localSubjectIds: sub.localSubjectIds,
            localKeywords: sub.isLocal ? draftLocalKeywords : null,
          });
          toast(`“${sub.name}” salva no grafo`);
          graphData = await getKnowledgeGraph();
          buildScene(true);
          renderInspector();
          notifyChanged();
        } catch (err) {
          toast(err instanceof Error ? err.message : 'Erro ao salvar alterações');
        }
      });
    };

    paintSubjectEditor();
  };

  // ---------- Interações de Ponteiro (Pan, Zoom, Drag, Click, Hover) ----------
  const hitTest = (sx: number, sy: number): SimNode | null => {
    const p = screenToWorld(sx, sy);
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (typeof n.x !== 'number' || typeof n.y !== 'number') continue;
      const hitR = n.radius + 5 / transform.k;
      if ((p.x - n.x) ** 2 + (p.y - n.y) ** 2 <= hitR * hitR) return n;
    }
    return null;
  };

  let dragNode: SimNode | null = null;
  let panning = false;
  let moved = false;
  let lastPtr = { x: 0, y: 0 };

  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    lastPtr = { x: e.clientX, y: e.clientY };
    moved = false;

    const hit = hitTest(sx, sy);
    if (hit) {
      dragNode = hit;
      hit.fx = hit.x;
      hit.fy = hit.y;
      sim?.alphaTarget(0.25).restart();
    } else {
      panning = true;
    }
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (dragNode) {
      const dx = e.clientX - lastPtr.x;
      const dy = e.clientY - lastPtr.y;
      if (Math.hypot(dx, dy) > 2) moved = true;
      const p = screenToWorld(sx, sy);
      dragNode.fx = p.x;
      dragNode.fy = p.y;
      scheduleDraw();
      return;
    }
    if (panning) {
      const dx = e.clientX - lastPtr.x;
      const dy = e.clientY - lastPtr.y;
      if (Math.hypot(dx, dy) > 2) moved = true;
      transform.x += dx;
      transform.y += dy;
      lastPtr = { x: e.clientX, y: e.clientY };
      scheduleDraw();
      return;
    }

    const hit = hitTest(sx, sy);
    const nextHover = hit?.id ?? null;
    if (nextHover !== hoveredId) {
      hoveredId = nextHover;
      canvas.style.cursor = hoveredId ? 'pointer' : 'grab';
      scheduleDraw();
    }
  });

  const endPointer = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (dragNode) {
      dragNode.fx = null;
      dragNode.fy = null;
      sim?.alphaTarget(0);
      if (!moved) {
        selectedId = dragNode.id;
        buildScene(true);
        renderInspector();
      }
      dragNode = null;
    } else if (panning) {
      if (!moved) {
        const hit = hitTest(sx, sy);
        selectedId = hit?.id ?? null;
        buildScene(true);
        renderInspector();
      }
      panning = false;
    }
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left - width / 2;
      const sy = e.clientY - rect.top - height / 2;
      const nextK = Math.max(0.15, Math.min(4.0, transform.k * factor));
      const ratio = nextK / transform.k;
      transform.x = sx - (sx - transform.x) * ratio;
      transform.y = sy - (sy - transform.y) * ratio;
      transform.k = nextK;
      scheduleDraw();
    },
    { passive: false },
  );

  // ---------- Controles da Toolbar ----------
  root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) =>
    btn.addEventListener('click', () => {
      mode = btn.dataset.mode as DisplayMode;
      root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) =>
        b.setAttribute('aria-pressed', String(b.dataset.mode === mode)),
      );
      buildScene(mode !== 'subjects');
      if (mode === 'subjects' || mode === 'prereqs') {
        fitView();
      }
    }),
  );

  const prereqBtn = root.querySelector<HTMLButtonElement>('#g-toggle-prereq')!;
  prereqBtn.addEventListener('click', () => {
    showPrereqs = !showPrereqs;
    prereqBtn.setAttribute('aria-pressed', String(showPrereqs));
    buildScene(true);
  });

  const searchInput = root.querySelector<HTMLInputElement>('#g-search')!;
  const SEARCH_DEBOUNCE_MS = 1500;
  let searchTimer = 0;

  const applySearchNow = () => {
    clearTimeout(searchTimer);
    searchTimer = 0;
    searchQuery = searchInput.value;
    buildScene(true);
    const q = normStr(searchQuery);
    if (q.length >= 2) {
      const exact =
        nodes.find((n) => normStr(n.label) === q || normStr(n.shortLabel) === q) ??
        nodes.find((n) => normStr(n.label).includes(q));
      if (exact) centerOnNode(exact);
    }
  };

  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    if (!searchInput.value.trim()) {
      applySearchNow();
      return;
    }
    statsEl.textContent = 'Aguardando pausa na digitação (1,5s)…';
    searchTimer = window.setTimeout(applySearchNow, SEARCH_DEBOUNCE_MS);
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applySearchNow();
    }
  });

  root.querySelector('#g-zin')?.addEventListener('click', () => {
    transform.k = Math.min(4.0, transform.k * 1.25);
    scheduleDraw();
  });
  root.querySelector('#g-zout')?.addEventListener('click', () => {
    transform.k = Math.max(0.15, transform.k / 1.25);
    scheduleDraw();
  });
  root.querySelector('#g-fit')?.addEventListener('click', fitView);

  // Exportar JSON / Importar JSON / Exportar PNG / Restaurar padrão
  root.querySelector('#g-export-json')?.addEventListener('click', async () => {
    try {
      const raw = await exportCatalogJson();
      downloadBlob(new Blob([raw], { type: 'application/json;charset=utf-8' }), 'tatunotes-catalogo.json');
      toast('Catálogo/Grafo exportado em JSON');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Erro ao exportar JSON');
    }
  });

  const importInput = root.querySelector<HTMLInputElement>('#g-import-input')!;
  root.querySelector('#g-import-json')?.addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const summary = await importCatalogJson(text);
      toast(`Catálogo importado (${summary.subjectCount} matérias ativas)`);
      graphData = await getKnowledgeGraph();
      selectedId = null;
      buildScene(false);
      fitView();
      renderInspector();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'JSON inválido');
    }
  });

  root.querySelector('#g-export-png')?.addEventListener('click', () => {
    canvas.toBlob((blob) => {
      if (!blob) return;
      downloadBlob(blob, 'tatunotes-grafo.png');
      toast('Imagem PNG do grafo exportada');
    }, 'image/png');
  });

  resetBtn.addEventListener('click', async () => {
    const ok = await confirmDialog(
      'Restaurar catálogo padrão',
      'Descartar edições manuais do catálogo local e voltar ao banco padrão embutido? Suas pastas e arquivos não serão alterados.',
      'Restaurar',
      true,
    );
    if (!ok) return;
    await resetCatalog();
    toast('Catálogo restaurado para o padrão');
    graphData = await getKnowledgeGraph();
    selectedId = null;
    buildScene(false);
    fitView();
    renderInspector();
  });

  const onThemeChange = () => scheduleDraw();
  window.addEventListener('wf:theme', onThemeChange);

  const ro = new ResizeObserver(resizeCanvas);
  ro.observe(stage);
  resizeCanvas();
  buildScene(false);
  fitView();

  return () => {
    destroyed = true;
    clearTimeout(searchTimer);
    window.removeEventListener('wf:theme', onThemeChange);
    sim?.stop();
    if (rafId) cancelAnimationFrame(rafId);
    ro.disconnect();
  };
}
