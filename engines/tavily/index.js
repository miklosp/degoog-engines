export const outgoingHosts = ["api.tavily.com"];

const API_URL = "https://api.tavily.com/search";
const RESULT_COUNT = 10;
const SNIPPET_MAX = 320;
const TIME_RANGES = { hour: "day", day: "day", week: "week", month: "month", year: "year" };

const _isoDay = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString().slice(0, 10);
};

const _snippet = (text) => {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > SNIPPET_MAX ? `${flat.slice(0, SNIPPET_MAX)}…` : flat;
};

export default class TavilyEngine {
  name = "Tavily";
  bangShortcut = "tavily";

  settingsSchema = [
    {
      key: "apiKey",
      label: "API Key",
      type: "password",
      secret: true,
      required: true,
      placeholder: "tvly-...",
      description: "Get an API key at app.tavily.com",
    },
    {
      key: "searchDepth",
      label: "Search Depth",
      type: "select",
      options: ["ultra-fast", "fast", "basic", "advanced"],
      default: "basic",
      description: "advanced gives the best results, is slower and costs 2 credits per search instead of 1.",
    },
  ];

  apiKey = "";
  searchDepth = "basic";

  configure(settings) {
    this.apiKey = settings.apiKey || "";
    this.searchDepth = settings.searchDepth || "basic";
  }

  async executeSearch(query, page = 1, timeFilter, context) {
    if (!this.apiKey) return [];
    context?.pagination?.({ total: 1 });
    if (page > 1) return [];

    const doFetch = context?.fetch ?? fetch;
    const body = {
      query,
      search_depth: this.searchDepth,
      max_results: RESULT_COUNT,
      include_published_date: true,
    };
    if (this.searchDepth !== "ultra-fast") body.chunks_per_source = 1;
    if (TIME_RANGES[timeFilter]) body.time_range = TIME_RANGES[timeFilter];
    if (timeFilter === "custom") {
      if (context?.dateFrom) body.start_date = context.dateFrom.slice(0, 10);
      if (context?.dateTo) body.end_date = context.dateTo.slice(0, 10);
    }

    const response = await doFetch(API_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: context?.signal,
    });
    context?.sentinel?.(response, this.name);
    if (!response.ok) return [];

    const data = await response.json();
    return (data?.results ?? []).map((item) => ({
      title: item.title || item.url,
      url: item.url,
      snippet: _snippet(item.content),
      source: this.name,
      publishedAt: item.published_date ? _isoDay(item.published_date) : undefined,
    }));
  }
}
