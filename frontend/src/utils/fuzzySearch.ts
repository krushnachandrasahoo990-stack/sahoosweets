export function normalizeFuzzyText(value = ''): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshteinDistance(a = '', b = ''): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function tokenSimilarity(queryToken: string, targetToken: string): number {
  if (!queryToken || !targetToken) return 0;
  if (targetToken === queryToken) return 1.0;
  if (targetToken.startsWith(queryToken)) return 0.92;
  if (targetToken.includes(queryToken)) return 0.85;

  const maxLen = Math.max(queryToken.length, targetToken.length);
  if (maxLen <= 2) return 0;

  const dist = levenshteinDistance(queryToken, targetToken);
  const allowedEdits = queryToken.length <= 4 ? 1 : queryToken.length <= 8 ? 2 : 3;
  if (dist <= allowedEdits) {
    return Math.max(0.55, 1 - dist / maxLen);
  }
  return 0;
}

export function scoreFuzzyMatch(query: string, fields: Array<string | undefined>): number {
  const cleanQuery = normalizeFuzzyText(query);
  if (!cleanQuery) return 1;

  const combined = normalizeFuzzyText(fields.filter(Boolean).join(' '));
  if (!combined) return 0;
  if (combined.includes(cleanQuery)) return 0.98;

  const queryTokens = cleanQuery.split(' ').filter(Boolean);
  const targetTokens = combined.split(' ').filter(Boolean);
  if (queryTokens.length === 0 || targetTokens.length === 0) return 0;

  let totalScore = 0;
  let matchedCount = 0;

  for (const qt of queryTokens) {
    let best = 0;
    for (const tt of targetTokens) {
      const sim = tokenSimilarity(qt, tt);
      if (sim > best) best = sim;
      if (best >= 0.98) break;
    }
    if (best >= 0.52) {
      matchedCount += 1;
      totalScore += best;
    }
  }

  if (matchedCount === 0) return 0;
  const coverage = matchedCount / queryTokens.length;
  if (coverage < 0.5) return 0;
  return (totalScore / queryTokens.length) * coverage;
}

export function fuzzyFilter<T>(items: T[], query: string, getFields: (item: T) => Array<string | undefined>): T[] {
  const cleanQuery = normalizeFuzzyText(query);
  if (!cleanQuery) return items;
  return items
    .map((item) => ({ item, score: scoreFuzzyMatch(cleanQuery, getFields(item)) }))
    .filter((entry) => entry.score >= 0.45)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);
}
