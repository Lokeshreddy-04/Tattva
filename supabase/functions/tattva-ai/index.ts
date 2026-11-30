// TATTVA AI gateway — Supabase Edge Function
// Secrets required: GEMINI_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY
// Optional: GEMINI_MODEL (defaults to gemini-3.8-flash)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("TATTVA_ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Action = "discover_topics" | "generate_article" | "answer_reader";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function extractText(data: any): string {
  return (data?.candidates?.[0]?.content?.parts ?? [])
    .map((part: any) => typeof part.text === "string" ? part.text : "")
    .join("\n")
    .trim();
}

function extractSources(data: any) {
  const chunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  return chunks.flatMap((chunk: any) => {
    const web = chunk?.web;
    if (!web?.uri || seen.has(web.uri)) return [];
    seen.add(web.uri);
    return [{ title: web.title ?? web.uri, url: web.uri }];
  });
}

async function callGemini(prompt: string, apiKey: string, model: string) {
  const enableGoogleSearch = Deno.env.get("GEMINI_ENABLE_SEARCH") === "true";
  const fallbackModel = Deno.env.get("GEMINI_FALLBACK_MODEL") ?? "gemini-3.5-flash-lite";
  const models = fallbackModel && fallbackModel !== model ? [model, fallbackModel] : [model];
  const requestBody = JSON.stringify({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    ...(enableGoogleSearch ? { tools: [{ google_search: {} }] } : {}),
    generationConfig: {
      temperature: 0.35,
      maxOutputTokens: 5000,
    },
  });

  let lastStatus = 0;
  let lastMessage = "";
  for (const [modelIndex, activeModel] of models.entries()) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(activeModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    // Keep the complete operation comfortably below Supabase's 150-second
    // Free-plan wall-clock limit, including retries and fallback.
    const attempts = modelIndex === 0 ? 2 : 1;
    let moveToFallback = false;

    for (let attempt = 0; attempt < attempts; attempt++) {
      let response: Response;
      let data: any;
      try {
        response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: requestBody,
          signal: AbortSignal.timeout(22000),
        });
        data = await response.json().catch(() => ({}));
      } catch (error) {
        lastStatus = 504;
        lastMessage = error instanceof Error ? error.message : "Gemini request timed out.";
        console.error(`Gemini request timed out or failed for ${activeModel}.`, lastMessage);
        moveToFallback = true;
        break;
      }

      if (response.ok) {
        const text = extractText(data);
        if (!text) throw new Error("The AI service returned an empty response.");
        return { text, sources: extractSources(data), model: activeModel };
      }

      lastStatus = response.status;
      lastMessage = data?.error?.message ?? response.statusText;
      console.error("Gemini request failed", activeModel, response.status, data?.error?.status, lastMessage);

      if (response.status === 429) {
        throw new Error("AI service is busy. Please try again later.");
      }
      if (response.status !== 503) {
        moveToFallback = true;
        break;
      }

      if (attempt < attempts - 1) {
        console.warn(`Gemini returned 503 for ${activeModel}; retrying once after 1000ms.`);
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    if (modelIndex < models.length - 1 && (moveToFallback || lastStatus === 503 || lastStatus === 504)) {
      console.warn(`Gemini primary model ${activeModel} is unavailable; trying fallback model ${models[modelIndex + 1]}.`);
      continue;
    }
    if (modelIndex === models.length - 1) break;
  }

  console.error("All configured Gemini models failed", lastStatus, lastMessage);
  throw new Error(lastStatus === 503 || lastStatus === 504
    ? "The AI service is taking too long or is temporarily overloaded. Please try again in a minute."
    : "The AI service could not complete this request.");
}

function splitFollowUps(text: string) {
  const match = text.match(/(?:^|\n)EXPLORE NEXT\s*\n((?:[-*]\s*.+\n?){1,3})\s*$/i);
  if (!match) return { answer: text.trim(), followUps: [] as string[] };
  const followUps = match[1].split("\n").map((line) => line.replace(/^[-*]\s*/, "").trim()).filter(Boolean).slice(0, 3);
  return { answer: text.slice(0, match.index).trim(), followUps };
}

function articleContextScore(article: any, terms: string[]) {
  const title = String(article.title ?? "").toLowerCase();
  const category = String(article.category ?? "").toLowerCase();
  const excerpt = String(article.excerpt ?? "").toLowerCase();
  const content = String(article.content ?? "").toLowerCase();
  return terms.reduce((score, term) => score + (title.includes(term) ? 5 : category.includes(term) ? 3 : excerpt.includes(term) ? 2 : content.includes(term) ? 1 : 0), 0);
}

async function retrievePublishedContext(supabase: any, question: string) {
  const { data, error } = await supabase.from("articles")
    .select("slug,title,category,excerpt,content,sources")
    .eq("status", "published").limit(100);
  if (error) {
    console.error("TATTVA article retrieval failed", error.message);
    return { context: "", sources: [] as { title: string; url: string }[] };
  }
  const stopWords = new Set(["what","when","where","which","with","from","that","this","there","their","about","does","have","were","will","would","could","should","explain","tell","give","show","into","than","then","them","they","your","you","the","and","for","are","was","how","why"]);
  const terms = question.toLowerCase().match(/[a-z0-9]{3,}/g)?.filter((term) => !stopWords.has(term)) ?? [];
  const ranked = (data ?? []).map((article: any) => ({ article, score: articleContextScore(article, terms) }))
    .filter((item: any) => item.score > 0).sort((a: any, b: any) => b.score - a.score).slice(0, 4);
  const sources = new Map<string, { title: string; url: string }>();
  const context = ranked.map(({ article }: any) => {
    const articleSources = Array.isArray(article.sources) ? article.sources : [];
    for (const source of articleSources) {
      const url = typeof source?.url === "string" ? source.url : "";
      if (!/^https?:\/\//i.test(url)) continue;
      sources.set(url, { title: typeof source.label === "string" && source.label.trim() ? source.label.trim() : typeof source.title === "string" && source.title.trim() ? source.title.trim() : url, url });
    }
    return [`TITLE: ${article.title}`, `CATEGORY: ${article.category}`, `EXCERPT: ${article.excerpt}`, `CONTENT: ${String(article.content ?? "").slice(0, 3500)}`, `SOURCES: ${JSON.stringify(articleSources)}`].join("\n");
  }).join("\n\n");
  return { context, sources: [...sources.values()].slice(0, 12) };
}

function validateInput(action: unknown, input: any): action is Action {
  if (!["discover_topics", "generate_article", "answer_reader"].includes(String(action))) return false;
  if (!input || typeof input !== "object") return false;
  if (action === "discover_topics") return true;
  if (action === "generate_article") {
    return typeof input.topic === "string" && input.topic.trim().length >= 4 && input.topic.length <= 240;
  }
  if (typeof input.question !== "string" || input.question.trim().length < 3 || input.question.length > 1200) return false;
  return input.history === undefined || (Array.isArray(input.history) && input.history.length <= 8 && input.history.every((item: any) => item && ["user", "assistant"].includes(item.role) && typeof item.content === "string" && item.content.length <= 1200));
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.8-flash";

  if (!supabaseUrl || !anonKey || !geminiKey) {
    return json({ error: "AI service is not configured yet. Ask the TATTVA administrator to finish setup." }, 503);
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Sign in to use TATTVA AI." }, 401);

  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "Your session is invalid or expired. Please sign in again." }, 401);

  let body: any;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }

  const { action, input = {} } = body ?? {};
  if (!validateInput(action, input)) return json({ error: "Please provide a valid AI action and input." }, 400);

  if (action !== "answer_reader") {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError || profile?.role !== "admin") return json({ error: "Only TATTVA admins can use editorial AI tools." }, 403);
  }

  const dailyLimit = action === "answer_reader" ? 10 : 30;
  const { data: quotaAllowed, error: quotaError } = await supabase.rpc("consume_tattva_ai_quota", {
    p_daily_limit: dailyLimit,
  });
  if (quotaError) {
    console.error("TATTVA AI quota check failed", quotaError.message);
    return json({ error: "AI usage controls are not configured. Please contact the administrator." }, 503);
  }
  if (!quotaAllowed) {
    return json({ error: `Daily AI limit reached (${dailyLimit} requests). Please try again tomorrow.` }, 429);
  }

  try {
    let prompt = "";
    if (action === "discover_topics") {
      const category = typeof input.category === "string" ? input.category.slice(0, 100) : "general knowledge, culture, science, society and ideas";
      prompt = `You are TATTVA's editorial topic researcher. Suggest 8 timely, thoughtful article ideas for a curious general audience. Editorial focus: ${category}. Use current web research only if live search is enabled; otherwise do not claim that ideas are trending or current, and do not invent source URLs. Avoid clickbait, unsupported claims, duplicates and topics that are only transient gossip. Return a numbered list. For each idea include: proposed headline, 1-2 sentence angle, why it matters now, and 2-4 source URLs from the research. Clearly distinguish verified facts from interpretation. Do not invent sources.`;
    } else if (action === "generate_article") {
      const category = typeof input.category === "string" ? input.category.slice(0, 100) : "General";
      const audience = typeof input.audience === "string" ? input.audience.slice(0, 100) : "curious general readers";
      prompt = `You are TATTVA's research editor. Research and prepare a fact-checked article draft for the topic: "${input.topic}". Category: ${category}. Audience: ${audience}. Use current web research and prefer primary, authoritative sources only if live search is enabled; otherwise do not invent citations or source URLs and list claims requiring verification. Write original, clear, engaging prose. Never fabricate quotes, statistics, dates, facts or references. If evidence is uncertain or sources disagree, say so. Structure the output as: TITLE, EXCERPT (max 35 words), ARTICLE (Markdown with useful headings), KEY TAKEAWAYS (3-5 bullets), FACTS TO VERIFY (if any). Cite factual claims inline with [1], [2], etc., then finish with SOURCES as a numbered list of title and full URL. This is an unpublished draft for human editorial review, not a final approved article.`;
    } else {
      const history = Array.isArray(input.history)
        ? input.history.slice(-8).map((item: any) => `${item.role === "assistant" ? "TATTVA" : "READER"}: ${String(item.content).slice(0, 1200)}`).join("\n")
        : "";
      const retrieved = await retrievePublishedContext(supabase, input.question);
      prompt = `You are TATTVA's reader knowledge assistant. Answer the reader's latest question accurately and clearly: "${input.question}". Treat the recent conversation as context for follow-up questions, resolving pronouns and references from it. Recent conversation:\n${history || "This is the first question."}\nTATTVA published-article research context (retrieved server-side from published TATTVA articles only): ${retrieved.context || "No matching published TATTVA article was found for this question."}. Use this material where relevant, but do not treat it as unquestionable. If no matching article exists, answer from reliable established knowledge, make clear when the answer is general knowledge rather than sourced from TATTVA, and do not invent citations. Use current web research for factual or time-sensitive claims only if Google Search grounding is enabled; otherwise do not imply that you checked current sources. Write a useful, readable answer with a short heading when helpful, short paragraphs, and bullets for steps or lists. Explain unfamiliar terms and give a simple example when useful. Separate established facts from uncertainty. Never invent references or URLs. End with a heading exactly "EXPLORE NEXT" and 2-3 concise, relevant follow-up questions, each on its own line beginning with "-".`;
    }

    const result = await callGemini(prompt, geminiKey, model);
    const readerAnswer = action === "answer_reader" ? splitFollowUps(result.text) : null;
    const retrievedSources = action === "answer_reader"
      ? (await retrievePublishedContext(supabase, input.question)).sources
      : [];
    const sources = [...new Map([...result.sources, ...retrievedSources].map((source) => [source.url, source])).values()];
    return json({
      action,
      result: readerAnswer?.answer ?? result.text,
      followUps: readerAnswer?.followUps ?? [],
      sources,
      status: action === "generate_article" ? "draft_only" : "completed",
      model: result.model,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected AI service error.";
    return json({ error: message }, 502);
  }
});
