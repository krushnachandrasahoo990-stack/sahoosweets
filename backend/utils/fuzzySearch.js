// =============================================================================
// TYPO-TOLERANT FUZZY SEARCH UTILITY (Sweets & Outlets/Locations)
// =============================================================================

function normalizeText(value = '') {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshteinDistance(a = '', b = '') {
  const s = a;
  const t = b;
  const m = s.length;
  const n = t.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

function tokenSimilarity(queryToken, targetToken) {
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

/**
 * Computes fuzzy relevance score in range [0, 1] across candidate searchable strings.
 */
function scoreFuzzyMatch(query = '', fields = []) {
  const cleanQuery = normalizeText(query);
  if (!cleanQuery) return 1;

  const combined = normalizeText(fields.filter(Boolean).join(' '));
  if (!combined) return 0;

  // Direct substring match gets highest confidence
  if (combined.includes(cleanQuery)) return 0.98;

  const queryTokens = cleanQuery.split(' ').filter(Boolean);
  const targetTokens = combined.split(' ').filter(Boolean);
  if (queryTokens.length === 0 || targetTokens.length === 0) return 0;

  let totalScore = 0;
  let matchedCount = 0;

  for (const qt of queryTokens) {
    let bestForToken = 0;
    for (const tt of targetTokens) {
      const sim = tokenSimilarity(qt, tt);
      if (sim > bestForToken) bestForToken = sim;
      if (bestForToken >= 0.98) break;
    }
    if (bestForToken >= 0.52) {
      matchedCount += 1;
      totalScore += bestForToken;
    }
  }

  if (matchedCount === 0) return 0;
  const coverage = matchedCount / queryTokens.length;
  if (coverage < 0.5) return 0;
  return (totalScore / queryTokens.length) * coverage;
}

/**
 * Filters and ranks items by fuzzy score.
 */
function fuzzyFilter(items = [], query = '', getFields) {
  const cleanQuery = normalizeText(query);
  if (!cleanQuery) return items;

  const scored = items
    .map((item) => ({
      item,
      score: scoreFuzzyMatch(cleanQuery, getFields(item))
    }))
    .filter((entry) => entry.score >= 0.45)
    .sort((a, b) => b.score - a.score);

  return scored.map((entry) => entry.item);
}

module.exports = {
  normalizeText,
  levenshteinDistance,
  scoreFuzzyMatch,
  fuzzyFilter
};
