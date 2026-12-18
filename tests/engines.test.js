import { describe, expect, test } from "bun:test";
import ExaEngine from "../engines/exa/index.js";
import ParallelEngine from "../engines/parallel/index.js";
import PerplexityEngine from "../engines/perplexity/index.js";
import TavilyEngine from "../engines/tavily/index.js";

const _context = (payload, status = 200) => {
  const calls = [];
  const sentinelCalls = [];
  return {
    calls,
    sentinelCalls,
    ctx: {
      fetch: async (url, init) => {
        calls.push({ url, init, body: JSON.parse(init.body) });
        return new Response(JSON.stringify(payload), { status });
      },
      sentinel: (response, name) => {
        sentinelCalls.push(name);
        if (!response.ok) throw new Error(`blocked ${response.status}`);
      },
      pagination: () => {},
    },
  };
};

const _engine = (Engine, settings = {}) => {
  const engine = new Engine();
  engine.configure({ apiKey: "k", ...settings });
  return engine;
};

describe("Exa", () => {
  const payload = {
    results: [
      {
        title: "Exa",
        url: "https://exa.ai",
        publishedDate: "2026-11-07T05:31:56Z",
        image: "https://exa.ai/og.png",
        highlights: ["first  highlight", "second"],
      },
    ],
  };

  test("maps results and sends key", async () => {
    const { ctx, calls, sentinelCalls } = _context(payload);
    const results = await _engine(ExaEngine).executeSearch("q", 1, "any", ctx);
    expect(calls[0].url).toBe("https://api.exa.ai/search");
    expect(calls[0].init.headers["x-api-key"]).toBe("k");
    expect(calls[0].body).toMatchObject({ query: "q", type: "auto", numResults: 10 });
    expect(calls[0].body.startPublishedDate).toBeUndefined();
    expect(sentinelCalls).toEqual(["Exa"]);
    expect(results).toEqual([
      {
        title: "Exa",
        url: "https://exa.ai",
        snippet: "first highlight … second",
        source: "Exa",
        thumbnail: "https://exa.ai/og.png",
        publishedAt: "2026-11-07",
      },
    ]);
  });

  test("time filter sets start date", async () => {
    const { ctx, calls } = _context(payload);
    await _engine(ExaEngine).executeSearch("q", 1, "week", ctx);
    const start = new Date(calls[0].body.startPublishedDate).getTime();
    expect(Date.now() - start).toBeCloseTo(7 * 86_400_000, -5);
  });

  test("custom range", async () => {
    const { ctx, calls } = _context(payload);
    ctx.dateFrom = "2026-01-01";
    ctx.dateTo = "2026-02-01";
    await _engine(ExaEngine).executeSearch("q", 1, "custom", ctx);
    expect(calls[0].body.startPublishedDate).toBe("2026-01-01T00:00:00.000Z");
    expect(calls[0].body.endPublishedDate).toBe("2026-02-01T00:00:00.000Z");
  });
});

describe("Parallel", () => {
  const payload = {
    search_id: "s",
    results: [
      {
        url: "https://parallel.ai",
        title: "Parallel",
        publish_date: "2024-01-15",
        excerpts: ["## Heading\nbody text", "more"],
      },
    ],
  };

  test("maps results and sends key", async () => {
    const { ctx, calls } = _context(payload);
    const results = await _engine(ParallelEngine).executeSearch("q", 1, "any", ctx);
    expect(calls[0].url).toBe("https://api.parallel.ai/v1/search");
    expect(calls[0].init.headers["x-api-key"]).toBe("k");
    expect(calls[0].body).toMatchObject({
      search_queries: ["q"],
      mode: "fast",
      advanced_settings: { max_results: 10 },
    });
    expect(calls[0].body.objective).toBeUndefined();
    expect(results).toEqual([
      {
        title: "Parallel",
        url: "https://parallel.ai",
        snippet: "Heading body text … more",
        source: "Parallel",
        publishedAt: "2024-01-15",
      },
    ]);
  });

  test("custom range sets after_date", async () => {
    const { ctx, calls } = _context(payload);
    ctx.dateFrom = "2026-01-01";
    await _engine(ParallelEngine, { mode: "advanced" }).executeSearch("q", 1, "custom", ctx);
    expect(calls[0].body.mode).toBe("advanced");
    expect(calls[0].body.advanced_settings.source_policy).toEqual({ after_date: "2026-01-01" });
  });
});

describe("Perplexity", () => {
  const payload = {
    id: "x",
    results: [
      {
        title: "Python",
        url: "https://www.python.org/",
        date: "2026-11-16",
        snippet: "```\n...\nPython is a language.\n## Get Started\nEasy.",
      },
    ],
  };

  test("maps results and sends bearer", async () => {
    const { ctx, calls } = _context(payload);
    const results = await _engine(PerplexityEngine).executeSearch("q", 1, "day", ctx);
    expect(calls[0].url).toBe("https://api.perplexity.ai/search");
    expect(calls[0].init.headers.Authorization).toBe("Bearer k");
    expect(calls[0].body).toMatchObject({
      query: "q",
      max_results: 10,
      search_type: "web",
      search_recency_filter: "day",
    });
    expect(results[0]).toMatchObject({
      title: "Python",
      url: "https://www.python.org/",
      source: "Perplexity",
      publishedAt: "2026-11-16",
    });
    expect(results[0].snippet).toBe("``` Python is a language. Get Started Easy.");
  });

  test("custom range uses MM/DD/YYYY", async () => {
    const { ctx, calls } = _context(payload);
    ctx.dateFrom = "2026-01-02";
    ctx.dateTo = "2026-03-04";
    await _engine(PerplexityEngine).executeSearch("q", 1, "custom", ctx);
    expect(calls[0].body.search_after_date_filter).toBe("01/02/2026");
    expect(calls[0].body.search_before_date_filter).toBe("03/04/2026");
    expect(calls[0].body.search_recency_filter).toBeUndefined();
  });
});

describe("Tavily", () => {
  const payload = {
    results: [
      {
        title: "Messi | Britannica",
        url: "https://www.britannica.com/facts/Lionel-Messi",
        content: "Lionel Messi,  an Argentine footballer.",
        published_date: "Tue, 11 Mar 2025 17:00:00 GMT",
      },
    ],
  };

  test("maps results and sends bearer", async () => {
    const { ctx, calls } = _context(payload);
    const results = await _engine(TavilyEngine).executeSearch("q", 1, "hour", ctx);
    expect(calls[0].url).toBe("https://api.tavily.com/search");
    expect(calls[0].init.headers.Authorization).toBe("Bearer k");
    expect(calls[0].body).toMatchObject({
      query: "q",
      search_depth: "basic",
      max_results: 10,
      chunks_per_source: 1,
      time_range: "day",
    });
    expect(results).toEqual([
      {
        title: "Messi | Britannica",
        url: "https://www.britannica.com/facts/Lionel-Messi",
        snippet: "Lionel Messi, an Argentine footballer.",
        source: "Tavily",
        publishedAt: "2025-03-11",
      },
    ]);
  });

  test("custom range and ultra-fast", async () => {
    const { ctx, calls } = _context(payload);
    ctx.dateFrom = "2026-01-02";
    ctx.dateTo = "2026-03-04";
    await _engine(TavilyEngine, { searchDepth: "ultra-fast" }).executeSearch("q", 1, "custom", ctx);
    expect(calls[0].body).toMatchObject({ start_date: "2026-01-02", end_date: "2026-03-04" });
    expect(calls[0].body.chunks_per_source).toBeUndefined();
    expect(calls[0].body.time_range).toBeUndefined();
  });
});

describe.each([
  ["Exa", ExaEngine],
  ["Parallel", ParallelEngine],
  ["Perplexity", PerplexityEngine],
  ["Tavily", TavilyEngine],
])("%s shared behaviour", (_name, Engine) => {
  test("no key → no request", async () => {
    const { ctx, calls } = _context({ results: [] });
    const engine = new Engine();
    engine.configure({});
    expect(await engine.executeSearch("q", 1, "any", ctx)).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  test("page 2 → no request", async () => {
    const { ctx, calls } = _context({ results: [] });
    expect(await _engine(Engine).executeSearch("q", 2, "any", ctx)).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  test("HTTP error goes through sentinel", async () => {
    const { ctx } = _context({ error: "nope" }, 401);
    await expect(_engine(Engine).executeSearch("q", 1, "any", ctx)).rejects.toThrow("blocked 401");
  });
});
