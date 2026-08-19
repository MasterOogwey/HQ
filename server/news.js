const FINANCE_TOPICS = [
  'financial_markets', 'economy_macro', 'economy_monetary',
  'earnings', 'ipo', 'mergers_and_acquisitions',
];
const MACRO_TOPICS = ['economy_macro', 'economy_monetary'];
const EQUITY_TOPICS = ['earnings', 'financial_markets', 'ipo', 'mergers_and_acquisitions'];
const JOBS_TOPICS = ['economy_fiscal', 'manufacturing'];

export function classifyTag(topics) {
  const names = (topics || []).map(t => t.topic);
  if (names.some(t => MACRO_TOPICS.includes(t))) return 'macro';
  if (names.some(t => EQUITY_TOPICS.includes(t))) return 'equity';
  if (names.some(t => JOBS_TOPICS.includes(t))) return 'jobs';
  return null;
}

export function selectTopNews(articles, maxCount = 5) {
  const scored = articles.map(a => {
    const topics = a.topics || [];
    const tag = classifyTag(topics);
    const financeRelevance = topics
      .filter(t => FINANCE_TOPICS.includes(t.topic))
      .reduce((sum, t) => sum + parseFloat(t.relevance_score || 0), 0);
    return { ...a, tag, financeRelevance };
  });

  const finance = scored
    .filter(a => a.tag)
    .sort((a, b) => b.financeRelevance - a.financeRelevance);

  const major = scored
    .filter(a => !a.tag && (a.relevance_score_overall || 0) > 0.6);

  return [...finance, ...major]
    .slice(0, maxCount)
    .map(a => ({ headline: a.title, tag: a.tag || 'macro', url: a.url || null }));
}
