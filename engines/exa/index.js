export const outgoingHosts = ["api.exa.ai"];

const API_URL = "https://api.exa.ai/search";
const RESULT_COUNT = 10;
const SNIPPET_MAX = 320;
const TIME_FILTER_DAYS = { hour: 1 / 24, day: 1, week: 7, month: 30, year: 365 };

const _startDate = (timeFilter, dateFrom) => {
  if (timeFilter === "custom") return dateFrom ? new Date(dateFrom).toISOString() : "";
  const days = TIME_FILTER_DAYS[timeFilter];
  return days ? new Date(Date.now() - days * 86_400_000).toISOString() : "";
};

const _snippet = (item) => {
  const text = (item.highlights ?? []).join(" … ") || item.summary || item.text || "";
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > SNIPPET_MAX ? `${flat.slice(0, SNIPPET_MAX)}…` : flat;
};

export default class ExaEngine {
  name = "Exa";
  bangShortcut = "exa";

  settingsSchema = [
    {
      key: "apiKey",
      label: "API Key",
      type: "password",
      secret: true,
      required: true,
      placeholder: "Enter your Exa API key",
      description: "Get an API key at dashboard.exa.ai",
    },
    {
      key: "searchType",
      label: "Search Type",
      type: "select",
      options: ["auto", "fast", "lite", "deep"],
      default: "auto",
      description: "auto balances quality and speed. fast and lite are quicker and cheaper. deep is slow.",
    },
  ];

  apiKey = "";
  searchType = "auto";

  configure(settings) {
    this.apiKey = settings.apiKey || "";
    this.searchType = settings.searchType || "auto";
  }

  async executeSearch(query, page = 1, timeFilter, context) {
    if (!this.apiKey) return [];
    context?.pagination?.({ total: 1 });
    if (page > 1) return [];

    const doFetch = context?.fetch ?? fetch;
    const body = {
      query,
      type: this.searchType,
      numResults: RESULT_COUNT,
      contents: { highlights: true },
    };
    const startPublishedDate = _startDate(timeFilter, context?.dateFrom);
    if (startPublishedDate) body.startPublishedDate = startPublishedDate;
    if (timeFilter === "custom" && context?.dateTo) {
      body.endPublishedDate = new Date(context.dateTo).toISOString();
    }

    const response = await doFetch(API_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "x-api-key": this.apiKey,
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
      snippet: _snippet(item),
      source: this.name,
      thumbnail: item.image ?? "",
      publishedAt: item.publishedDate?.slice(0, 10),
    }));
  }
}
