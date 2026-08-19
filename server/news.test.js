import { describe, it, expect } from 'vitest';
import { classifyTag, selectTopNews } from './news.js';

describe('classifyTag', () => {
  it('tags macro topics', () => {
    expect(classifyTag([{ topic: 'economy_macro', relevance_score: '0.9' }])).toBe('macro');
  });
  it('tags equity topics', () => {
    expect(classifyTag([{ topic: 'earnings', relevance_score: '0.8' }])).toBe('equity');
  });
  it('tags jobs topics', () => {
    expect(classifyTag([{ topic: 'economy_fiscal', relevance_score: '0.7' }])).toBe('jobs');
  });
  it('returns null for unrelated topics', () => {
    expect(classifyTag([{ topic: 'lifestyle', relevance_score: '0.5' }])).toBeNull();
  });
  it('handles empty topics array', () => {
    expect(classifyTag([])).toBeNull();
  });
  it('handles undefined topics', () => {
    expect(classifyTag(undefined)).toBeNull();
  });
  it('prioritizes macro over equity when both present', () => {
    expect(classifyTag([
      { topic: 'economy_macro', relevance_score: '0.5' },
      { topic: 'earnings', relevance_score: '0.9' }
    ])).toBe('macro');
  });
});

describe('selectTopNews', () => {
  it('prioritizes finance articles and caps the total', () => {
    const articles = [
      { title: 'Fed holds rates steady', topics: [{ topic: 'economy_monetary', relevance_score: '0.95' }], overall_sentiment_score: 0.1 },
      { title: 'Local bakery wins award', topics: [], overall_sentiment_score: 0.05, relevance_score_overall: 0.2 },
      { title: 'Big tech earnings beat', topics: [{ topic: 'earnings', relevance_score: '0.9' }], overall_sentiment_score: 0.3 },
      { title: 'Minor blog post', topics: [], overall_sentiment_score: 0.01, relevance_score_overall: 0.1 },
    ];
    const result = selectTopNews(articles, 5);
    expect(result.length).toBeLessThanOrEqual(5);
    expect(result[0].headline).toBe('Fed holds rates steady');
    expect(result.some(a => a.headline === 'Local bakery wins award')).toBe(false);
  });

  it('never returns more than maxCount items', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      title: `Story ${i}`,
      topics: [{ topic: 'financial_markets', relevance_score: '0.5' }],
      overall_sentiment_score: 0.1,
    }));
    expect(selectTopNews(many, 5)).toHaveLength(5);
  });

  it('handles empty articles array', () => {
    expect(selectTopNews([], 5)).toHaveLength(0);
  });

  it('includes major non-finance articles above relevance threshold', () => {
    const articles = [
      { title: 'Breaking news', topics: [], overall_sentiment_score: 0.5, relevance_score_overall: 0.75 },
      { title: 'Regular news', topics: [], overall_sentiment_score: 0.5, relevance_score_overall: 0.4 },
    ];
    const result = selectTopNews(articles, 5);
    expect(result.some(a => a.headline === 'Breaking news')).toBe(true);
    expect(result.some(a => a.headline === 'Regular news')).toBe(false);
  });

  it('sorts finance articles by relevance score', () => {
    const articles = [
      { title: 'Low relevance', topics: [{ topic: 'earnings', relevance_score: '0.3' }], overall_sentiment_score: 0.1 },
      { title: 'High relevance', topics: [{ topic: 'earnings', relevance_score: '0.9' }], overall_sentiment_score: 0.1 },
      { title: 'Mid relevance', topics: [{ topic: 'earnings', relevance_score: '0.6' }], overall_sentiment_score: 0.1 },
    ];
    const result = selectTopNews(articles, 5);
    expect(result[0].headline).toBe('High relevance');
    expect(result[1].headline).toBe('Mid relevance');
    expect(result[2].headline).toBe('Low relevance');
  });

  it('uses default maxCount of 5 when not specified', () => {
    const articles = Array.from({ length: 10 }, (_, i) => ({
      title: `Story ${i}`,
      topics: [{ topic: 'earnings', relevance_score: '0.5' }],
      overall_sentiment_score: 0.1,
    }));
    expect(selectTopNews(articles)).toHaveLength(5);
  });

  it('maps output fields correctly including null url', () => {
    const articles = [
      { title: 'Article 1', topics: [{ topic: 'earnings', relevance_score: '0.8' }], overall_sentiment_score: 0.1 },
      { title: 'Article 2', topics: [{ topic: 'earnings', relevance_score: '0.7' }], overall_sentiment_score: 0.1, url: 'http://example.com' },
    ];
    const result = selectTopNews(articles, 5);
    expect(result[0]).toHaveProperty('headline');
    expect(result[0]).toHaveProperty('tag');
    expect(result[0]).toHaveProperty('url');
    expect(result[1].url).toBe('http://example.com');
  });

  it('assigns non-finance articles tag as macro', () => {
    const articles = [
      { title: 'Major news', topics: [], overall_sentiment_score: 0.5, relevance_score_overall: 0.75 },
    ];
    const result = selectTopNews(articles, 5);
    expect(result[0].tag).toBe('macro');
  });

  it('handles articles with missing topics field', () => {
    const articles = [
      { title: 'No topics', overall_sentiment_score: 0.5, relevance_score_overall: 0.75 },
    ];
    const result = selectTopNews(articles, 5);
    expect(result[0].headline).toBe('No topics');
  });
});
