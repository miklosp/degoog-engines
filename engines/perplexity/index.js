export const outgoingHosts = ["api.perplexity.ai"];

const API_URL = "https://api.perplexity.ai/search";
const RESULT_COUNT = 10;
const SNIPPET_MAX = 320;
const RECENCY_FILTERS = ["hour", "day", "week", "month", "year"];

const _usDate = (iso) => {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${m}/${d}/${y}`;
};

const _snippet = (text) => {
  const flat = (text ?? "")
    .replace(/^#+\s*/gm, "")
    .replace(/^\.\.\.$/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > SNIPPET_MAX ? `${flat.slice(0, SNIPPET_MAX)}…` : flat;
};

export default class PerplexityEngine {
  name = "Perplexity";
  bangShortcut = "pplx";

  settingsSchema = [
    {
      key: "apiKey",
      label: "API Key",
      type: "password",
      secret: true,
      required: true,
      placeholder: "Enter your Perplexity API key",
      description: "Get an API key at perplexity.ai/account/api",
    },
    {
      key: "searchType",
      label: "Search Type",
      type: "select",
      options: ["web", "fast"],
      default: "web",
      description: "fast trades some quality for lower latency.",
    },
  ];

  apiKey = "";
  searchType = "web";

  configure(settings) {
    this.apiKey = settings.apiKey || "";
    this.searchType = settings.searchType || "web";
  }

  async executeSearch(query, page = 1, timeFilter, context) {
    if (!this.apiKey) return [];
    context?.pagination?.({ total: 1 });
    if (page > 1) return [];

    const doFetch = context?.fetch ?? fetch;
    const body = {
      query,
      max_results: RESULT_COUNT,
      max_tokens_per_page: 256,
      search_type: this.searchType,
    };
    if (RECENCY_FILTERS.includes(timeFilter)) body.search_recency_filter = timeFilter;
    if (timeFilter === "custom") {
      if (context?.dateFrom) body.search_after_date_filter = _usDate(context.dateFrom);
      if (context?.dateTo) body.search_before_date_filter = _usDate(context.dateTo);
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
      snippet: _snippet(item.snippet),
      source: this.name,
      publishedAt: item.date?.slice(0, 10),
    }));
  }
}
