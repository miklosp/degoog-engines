export const outgoingHosts = ["api.parallel.ai"];

const API_URL = "https://api.parallel.ai/v1/search";
const RESULT_COUNT = 10;
const SNIPPET_MAX = 320;
const TIME_FILTER_DAYS = { hour: 1, day: 1, week: 7, month: 30, year: 365 };

const _afterDate = (timeFilter, dateFrom) => {
  if (timeFilter === "custom") return dateFrom ? dateFrom.slice(0, 10) : "";
  const days = TIME_FILTER_DAYS[timeFilter];
  return days ? new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10) : "";
};

const _snippet = (excerpts) => {
  const flat = (excerpts ?? [])
    .join(" … ")
    .replace(/^#+\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > SNIPPET_MAX ? `${flat.slice(0, SNIPPET_MAX)}…` : flat;
};

export default class ParallelEngine {
  name = "Parallel";
  bangShortcut = "parallel";

  settingsSchema = [
    {
      key: "apiKey",
      label: "API Key",
      type: "password",
      secret: true,
      required: true,
      placeholder: "Enter your Parallel API key",
      description: "Get an API key at platform.parallel.ai",
    },
    {
      key: "mode",
      label: "Mode",
      type: "select",
      options: ["turbo", "fast", "basic", "advanced"],
      default: "fast",
      description: "fast stays within about a second. advanced gives the best results but is slower.",
    },
  ];

  apiKey = "";
  mode = "fast";

  configure(settings) {
    this.apiKey = settings.apiKey || "";
    this.mode = settings.mode || "fast";
  }

  async executeSearch(query, page = 1, timeFilter, context) {
    if (!this.apiKey) return [];
    context?.pagination?.({ total: 1 });
    if (page > 1) return [];

    const doFetch = context?.fetch ?? fetch;
    const advanced = { max_results: RESULT_COUNT };
    const afterDate = _afterDate(timeFilter, context?.dateFrom);
    if (afterDate) advanced.source_policy = { after_date: afterDate };

    const response = await doFetch(API_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "x-api-key": this.apiKey,
      },
      body: JSON.stringify({
        search_queries: [query],
        mode: this.mode,
        max_chars_total: RESULT_COUNT * SNIPPET_MAX * 2,
        advanced_settings: advanced,
      }),
      signal: context?.signal,
    });
    context?.sentinel?.(response, this.name);
    if (!response.ok) return [];

    const data = await response.json();
    return (data?.results ?? []).map((item) => ({
      title: item.title || item.url,
      url: item.url,
      snippet: _snippet(item.excerpts),
      source: this.name,
      publishedAt: item.publish_date?.slice(0, 10),
    }));
  }
}
