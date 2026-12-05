import { NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { getAuthenticatedUserId } from "@/lib/auth";
import { getStoredAiKey } from "@/lib/ai-key-vault";
import Wallet from "@/models/Wallet";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED_TERMS = new Set([1, 2, 3, 6, 9, 12, 13, 18, 24, 36]);

type ModelRate = {
  walletName?: string;
  bankName?: string;
  annualRate?: number | null;
  minimumDepositVnd?: number | null;
  conditions?: string;
  effectiveDate?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  found?: boolean;
};

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]/g, "");
}

function extractModelText(payload: any): string {
  if (typeof payload?.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim();
  }
  const blocks: string[] = [];
  for (const step of Array.isArray(payload?.steps) ? payload.steps : []) {
    if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
    for (const part of step.content) {
      if (part?.type === "text" && typeof part.text === "string") blocks.push(part.text);
    }
  }
  return blocks.join("\n").trim();
}

function extractGrounding(payload: any) {
  const citations: { url: string; title: string }[] = [];
  const queries: string[] = [];
  const suggestions: string[] = [];

  for (const step of Array.isArray(payload?.steps) ? payload.steps : []) {
    if (step?.type === "google_search_call") {
      const rawQueries = step?.arguments?.queries;
      if (Array.isArray(rawQueries)) {
        for (const query of rawQueries) if (typeof query === "string") queries.push(query);
      }
    }

    if (step?.type === "google_search_result" && Array.isArray(step.result)) {
      for (const item of step.result) {
        if (typeof item?.search_suggestions === "string" && item.search_suggestions.length < 100000) {
          suggestions.push(item.search_suggestions);
        }
      }
    }

    if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
    for (const part of step.content) {
      for (const annotation of Array.isArray(part?.annotations) ? part.annotations : []) {
        if (annotation?.type !== "url_citation" || typeof annotation.url !== "string") continue;
        try {
          const parsed = new URL(annotation.url);
          if (parsed.protocol !== "https:") continue;
          if (!citations.some((item) => item.url === parsed.toString())) {
            citations.push({
              url: parsed.toString(),
              title: typeof annotation.title === "string" ? annotation.title : parsed.hostname
            });
          }
        } catch {
          // Ignore malformed citation URLs.
        }
      }
    }
  }

  return {
    citations: citations.slice(0, 30),
    queries: [...new Set(queries)].slice(0, 15),
    suggestions: suggestions.slice(0, 3).join("\n")
  };
}

function normalizeSourceUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return "";
    url.hash = "";
    url.search = "";
    while (url.pathname.endsWith("/")) url.pathname = url.pathname.slice(0, -1);
    return url.toString().toLowerCase();
  } catch {
    return "";
  }
}

function parseJson(text: string): any {
  const cleaned = text.replace(/^\uFEFF/, "")
    .replace(/^\s*\`\`\`(?:json)?\s*/i, "")
    .replace(/\s*\`\`\`\s*$/i, "").trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error("Model response was not valid JSON.");
  }
}

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: "You must sign in first." }, { status: 401 });

    const body = await req.json();
    const provider = body.provider === "groq" ? "groq" : "gemini";
    const providerName = provider === "groq" ? "Groq" : "Gemini";
    const selectedModel = provider === "groq" ? "openai/gpt-oss-120b" : "gemini-3.8-flash";
    const apiKey = await getStoredAiKey(userId, provider);
    const termMonths = Number(body.termMonths);

    if (!apiKey || apiKey.length > 300) {
      return NextResponse.json({ message: `Enter a valid ${providerName} API key.` }, { status: 400 });
    }
    if (!ALLOWED_TERMS.has(termMonths)) {
      return NextResponse.json({ message: "Invalid deposit term." }, { status: 400 });
    }

    await dbConnect();
    const ownerId = new mongoose.Types.ObjectId(userId);
    const wallets = await Wallet.find({ user_id: ownerId, type: "Bank" })
      .select("_id name balance")
      .lean();

    if (!wallets.length) {
      return NextResponse.json({
        rates: [], citations: [], searchQueries: [], searchSuggestions: "",
        updatedAt: new Date().toISOString(), model: selectedModel, provider
      });
    }

    // The database query is scoped to the authenticated owner's Bank wallets only.
    const ownedBanks = wallets.map((wallet: any) => ({
      walletId: String(wallet._id),
      walletName: String(wallet.name).slice(0, 80)
    }));
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

    const prompt =
      "You are a live web research assistant for Vietnamese bank deposit rates. You MUST execute a live web search using the selected provider search tool in this request. Never use memorized or hard-coded rates.\n\n" +
      "Current date in Vietnam: " + today + "\n" +
      "Required term: " + termMonths + " months.\n" +
      "Compare only ordinary personal VND online term-deposit rates (not counter rates).\n" +
      "Search only the banks identified by these bank-wallet names owned by this FinFuture user:\n" +
      JSON.stringify(ownedBanks) + "\n\n" +
      "Requirements:\n" +
      "1. Search each bank separately. Prefer official bank rate pages, official PDF rate tables, or official deposit product pages. If unavailable, use a reputable secondary source and state that it is secondary.\n" +
      "2. Return only the exact " + termMonths + "-month online rate. Never substitute a branch rate or another term.\n" +
      "3. Exclude VIP, new-customer-only, special campaign, extremely large-balance, or conditional promotional rates from the ordinary rate. State any minimum deposit and material conditions.\n" +
      "4. Do not guess or interpolate. If the exact online rate cannot be verified, set annualRate to null and found to false.\n" +
      "5. Each sourceUrl must be an exact HTTPS URL present in the web-search results or URL citations returned by the selected provider. Never invent URLs. Report the rate effective date if available, otherwise use 'Not stated'.\n" +
      "6. Preserve each walletName exactly as supplied. Return exactly one record for every supplied walletName.\n\n" +
      "Return a single valid JSON object only, no Markdown:\n" +
      '{"rates":[{"walletName":"exact wallet name","bankName":"recognized bank name","annualRate":5.5,"minimumDepositVnd":null,"conditions":"short terms","effectiveDate":"effective date or Not stated","sourceUrl":"exact cited source URL","sourceTitle":"source title","found":true}]}\n' +
      "annualRate is a percentage per year. Use null and found=false when there is no verifiable exact-term online rate.";

    let modelText = "";
    let grounding: { citations: { url: string; title: string }[]; queries: string[]; suggestions: string } = {
      citations: [], queries: [], suggestions: ""
    };

    if (provider === "groq") {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: selectedModel,
          messages: [{
            role: "user",
            content: prompt + "\nThe browser_search tool is mandatory. Use it to inspect live bank pages and current published rates. In sourceUrl, copy one exact HTTPS URL from the executed browser search results or citations. Return JSON only."
          }],
          tools: [{ type: "browser_search" }],
          tool_choice: "required",
          reasoning_effort: "low",
          temperature: 1,
          max_completion_tokens: 3500,
          stream: false,
          citation_options: "disabled"
        }),
        signal: AbortSignal.timeout(55000)
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = Number(payload?.error?.code || response.status);
        const detail = typeof payload?.error?.message === "string" ? payload.error.message : "";
        let message = detail || "Groq cannot search bank rates right now.";
        if (code === 401 || code === 403) message = "Groq did not authorize this API key. Check your Groq key and model access.";
        else if (code === 429) message = "Groq rate limit or free-tier quota reached. Wait and try again.";
        else if (code >= 500) message = "Groq browser search is temporarily unavailable. Try again later.";
        return NextResponse.json({ message, provider, providerStatus: code }, {
          status: code >= 400 && code < 500 ? code : 502
        });
      }

      const message = payload?.choices?.[0]?.message;
      modelText = typeof message?.content === "string" ? message.content.trim() : "";
      const executedTools = Array.isArray(message?.executed_tools) ? message.executed_tools : [];
      const groqSources = [
        ...(Array.isArray(message?.annotations) ? message.annotations : []),
        ...executedTools.flatMap((tool: any) => [
          ...(Array.isArray(tool?.search_results?.results) ? tool.search_results.results : []),
          ...(Array.isArray(tool?.browser_results) ? tool.browser_results : [])
        ])
      ];
      for (const item of groqSources) {
        const rawUrl = typeof item?.url === "string"
          ? item.url
          : typeof item?.url_citation?.url === "string" ? item.url_citation.url : "";
        if (!rawUrl) continue;
        try {
          const url = new URL(rawUrl);
          if (url.protocol !== "https:") continue;
          if (!grounding.citations.some((citation) => citation.url === url.toString())) {
            grounding.citations.push({
              url: url.toString(),
              title: typeof item.title === "string"
                ? item.title.slice(0, 200)
                : typeof item?.url_citation?.title === "string" ? item.url_citation.title.slice(0, 200) : url.hostname
            });
          }
        } catch {
          // Ignore invalid search-result URLs.
        }
      }
    } else {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${selectedModel}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify({
            contents: [{
              role: "user",
              parts: [{ text: prompt + "\nReturn only the requested JSON object. Use Google Search before answering." }]
            }],
            tools: [{ google_search: {} }],
            generationConfig: {
              temperature: 1,
              maxOutputTokens: 3500,
              responseMimeType: "application/json"
            }
          }),
          signal: AbortSignal.timeout(55000)
        }
      );

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = Number(payload?.error?.code || response.status);
        const providerMessage = typeof payload?.error?.message === "string" ? payload.error.message : "";
        console.error("Gemini live bank-rate search failed:", {
          httpStatus: code, status: payload?.error?.status, message: providerMessage
        });

        let message = providerMessage || "Gemini cannot search bank rates right now.";
        if (code === 400) message = "Gemini rejected the search request: " + (providerMessage || "Invalid search request.");
        else if (code === 401 || code === 403) message = "Gemini did not authorize this API key. Check the key and Google AI Studio project.";
        else if (code === 429) message = "Gemini search quota or request limit has been reached. Check your API quota.";
        else if (code === 503) message = "Gemini or Google Search is temporarily overloaded. Try again later.";
        return NextResponse.json({ message, provider, providerStatus: code }, {
          status: code >= 400 && code < 500 ? code : 502
        });
      }

      const candidate = payload?.candidates?.[0];
      modelText = Array.isArray(candidate?.content?.parts)
        ? candidate.content.parts.map((part: any) => typeof part?.text === "string" ? part.text : "").join("\n").trim()
        : "";

      const metadata = candidate?.groundingMetadata || {};
      const webQueries = Array.isArray(metadata.webSearchQueries) ? metadata.webSearchQueries : [];
      grounding.queries = webQueries.filter((query: unknown) => typeof query === "string").slice(0, 15);

      const chunks = Array.isArray(metadata.groundingChunks) ? metadata.groundingChunks : [];
      for (const chunk of chunks) {
        const web = chunk?.web;
        if (typeof web?.uri !== "string") continue;
        try {
          const url = new URL(web.uri);
          if (url.protocol !== "https:") continue;
          if (!grounding.citations.some((item) => item.url === url.toString())) {
            grounding.citations.push({
              url: url.toString(),
              title: typeof web.title === "string" ? web.title.slice(0, 200) : url.hostname
            });
          }
        } catch {
          // Ignore malformed grounding URLs.
        }
      }

      const searchEntryPoint = metadata.searchEntryPoint;
      grounding.suggestions = typeof searchEntryPoint?.renderedContent === "string"
        ? searchEntryPoint.renderedContent.slice(0, 5000)
        : "";
    }

    if (grounding.citations.length === 0) {
      return NextResponse.json({
        message: `${providerName} returned no web-search source URLs. No rate has been accepted as verified.`,
        searchQueries: grounding.queries
      }, { status: 502 });
    }

    if (!modelText) {
      return NextResponse.json({ message: `${providerName} returned no bank-rate data.` }, { status: 502 });
    }

    let parsed: any;
    try {
      parsed = parseJson(modelText);
    } catch {
      console.error(providerName + " bank-rate output was not valid JSON.");
      return NextResponse.json({ message: `${providerName} returned an invalid rate table. Please refresh the search.` }, { status: 502 });
    }

    const modelRates: ModelRate[] = Array.isArray(parsed?.rates) ? parsed.rates : [];
    const rates = ownedBanks.map((wallet) => {
      const item = modelRates.find((rate) =>
        typeof rate.walletName === "string" &&
        normalize(rate.walletName) === normalize(wallet.walletName)
      );

      if (!item) {
        return {
          walletId: wallet.walletId,
          walletName: wallet.walletName,
          bankName: wallet.walletName,
          annualRate: null,
          termMonths,
          channel: "online",
          minimumDepositVnd: null,
          conditions: providerName + " did not return a separate verified record for this wallet.",
          effectiveDate: "Not stated",
          sourceUrl: null,
          sourceTitle: null,
          verified: false
        };
      }

      const claimedUrl = typeof item.sourceUrl === "string" ? item.sourceUrl : "";
      const normalizedClaim = normalizeSourceUrl(claimedUrl);
      const matchedCitation = grounding.citations.find(
        (citation) => normalizeSourceUrl(citation.url) === normalizedClaim && normalizedClaim !== ""
      );
      const rate = typeof item.annualRate === "number" &&
        Number.isFinite(item.annualRate) &&
        item.annualRate > 0 &&
        item.annualRate <= 30
        ? item.annualRate
        : null;
      const verified = item.found === true && rate !== null && Boolean(matchedCitation);

      return {
        walletId: wallet.walletId,
        walletName: wallet.walletName,
        bankName: typeof item.bankName === "string" ? item.bankName.slice(0, 80) : wallet.walletName,
        annualRate: verified ? rate : null,
        termMonths,
        channel: "online",
        minimumDepositVnd: typeof item.minimumDepositVnd === "number" &&
          Number.isFinite(item.minimumDepositVnd) &&
          item.minimumDepositVnd >= 0
          ? item.minimumDepositVnd
          : null,
        conditions: typeof item.conditions === "string" ? item.conditions.slice(0, 500) : "",
        effectiveDate: typeof item.effectiveDate === "string" ? item.effectiveDate.slice(0, 40) : "Not stated",
        sourceUrl: matchedCitation?.url || null,
        sourceTitle: matchedCitation?.title || null,
        verified
      };
    });

    return NextResponse.json({
      rates,
      citations: grounding.citations,
      searchQueries: grounding.queries,
      searchSuggestions: grounding.suggestions,
      updatedAt: new Date().toISOString(),
      model: selectedModel,
      provider
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return NextResponse.json({ message: "The selected AI provider took too long to search. Please try again." }, { status: 504 });
    }
    console.error("POST /api/ai/bank-rates error:", error);
    return NextResponse.json({ message: "Unable to search bank rates right now." }, { status: 500 });
  }
}
