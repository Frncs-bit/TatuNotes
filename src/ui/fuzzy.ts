// Busca fuzzy tolerante a erros de digitação (transposição, substituição, inserção, deleção).
// Ex.: "Sdlide", "Slcde", "Sliide" encontram "Slide".

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Distância de Damerau-Levenshtein (trata troca de letras adjacentes como custo 1). */
function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  const d: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, d[i - 2][j - 2] + 1);
      }
      d[i][j] = val;
    }
  }
  return d[m][n];
}

function isSubsequence(needle: string, haystack: string): boolean {
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j++) {
    if (needle[i] === haystack[j]) i++;
  }
  return i === needle.length;
}

function tokenMatches(token: string, targetNorm: string, words: string[]): boolean {
  if (!token) return true;
  if (targetNorm.includes(token)) return true;

  const maxDist = token.length <= 2 ? 0 : token.length <= 4 ? 1 : 2;
  if (maxDist > 0) {
    for (const w of words) {
      if (Math.abs(w.length - token.length) <= maxDist && damerauLevenshtein(token, w) <= maxDist) {
        return true;
      }
      // Também compara prefixo da palavra alvo (ex.: digitar "sldid" buscando "slides")
      if (w.length > token.length) {
        const pref = w.slice(0, token.length);
        if (damerauLevenshtein(token, pref) <= maxDist) return true;
      }
    }
  }

  return token.length >= 3 && isSubsequence(token, targetNorm);
}

export function fuzzyMatch(query: string, target: string): boolean {
  const q = norm(query).trim();
  if (!q) return true;
  const t = norm(target);
  if (t.includes(q)) return true;
  const words = t.split(/[^a-z0-9]+/).filter(Boolean);
  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.every((tok) => tokenMatches(tok, t, words));
}
