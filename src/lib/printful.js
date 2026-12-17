import fs from "node:fs";
import path from "node:path";
import { printfulOverrides } from "@/config/shop";

const PRINTFUL_API_BASE = "https://api.printful.com";
const MOCKUP_PUBLIC_DIR = path.join(process.cwd(), "public/shirts/printful");
const CACHE_META_PATH = path.join(MOCKUP_PUBLIC_DIR, ".cache-meta.json");
const BUILD_CATALOG_CACHE_PATH = path.join(
  process.cwd(),
  ".next/cache/ppl-printful-catalog.json"
);
const BUILD_CATALOG_CACHE_TTL_MS = 30 * 1000;
const CATALOG_CACHE_TTL_MS =
  process.env.NODE_ENV === "production" ? 5 * 60 * 1000 : 60 * 1000;

function createBucketState() {
  return {
    limit: null,
    remaining: null,
    resetAt: 0,
    policy: null,
  };
}

function getRuntimeState() {
  if (!globalThis.__pplPrintfulState) {
    globalThis.__pplPrintfulState = {
      inFlight: null,
      cachedItems: null,
      cachedAt: 0,
      cacheExpiresAt: 0,
      cachedToken: null,
      storeId: null,
      storeIdResolved: false,
      v2StylesByProduct: new Map(),
      rateLimits: {
        general: createBucketState(),
        mockup: createBucketState(),
      },
    };
  }
  // Ensure fields exist if an older dev-server state object was already in globalThis
  if (!globalThis.__pplPrintfulState.rateLimits) {
    globalThis.__pplPrintfulState.rateLimits = {
      general: createBucketState(),
      mockup: createBucketState(),
    };
  }
  return globalThis.__pplPrintfulState;
}

function formatResetTime(timestampMs) {
  return new Date(timestampMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function parseHeaderNumber(headers, name) {
  const raw = headers?.get?.(name);
  if (raw == null || raw === "") return null;
  const num = Number.parseFloat(raw);
  return Number.isFinite(num) ? num : null;
}

function parseRetryAfterSeconds(headers) {
  const raw = headers?.get?.("retry-after");
  if (!raw) return null;
  const asNum = Number.parseFloat(raw);
  if (Number.isFinite(asNum)) return Math.max(0, asNum);
  const asDate = Date.parse(raw);
  if (Number.isFinite(asDate)) {
    return Math.max(0, (asDate - Date.now()) / 1000);
  }
  return null;
}

function getCooldownRemainingMs(bucketName) {
  const bucket = getRuntimeState().rateLimits[bucketName];
  if (!bucket) return 0;
  if (bucket.remaining !== null && bucket.remaining <= 0 && bucket.resetAt > Date.now()) {
    return bucket.resetAt - Date.now();
  }
  return 0;
}

function recordRateLimitHeaders(bucketName, res, label) {
  const bucket = getRuntimeState().rateLimits[bucketName];
  if (!bucket || !res?.headers) return;

  const limit = parseHeaderNumber(res.headers, "x-ratelimit-limit");
  const remaining = parseHeaderNumber(res.headers, "x-ratelimit-remaining");
  const resetSec = parseHeaderNumber(res.headers, "x-ratelimit-reset");
  const retryAfterSec = parseRetryAfterSeconds(res.headers);
  const policy = res.headers.get("x-ratelimit-policy") || null;

  if (limit !== null) bucket.limit = limit;
  if (remaining !== null) bucket.remaining = remaining;
  if (policy) bucket.policy = policy;

  const waitSec =
    res.status === 429
      ? retryAfterSec ?? resetSec ?? 60
      : resetSec;

  if (res.status === 429) {
    bucket.remaining = 0;
  }

  if (waitSec !== null && (res.status === 429 || bucket.remaining === 0 || resetSec !== null)) {
    bucket.resetAt = Date.now() + Math.max(waitSec, 1) * 1000 + 500;
  }

  const quotaStr = `${bucket.remaining ?? "?"}/${bucket.limit ?? "?"}`;
  const policyStr = bucket.policy ? ` [policy: ${bucket.policy}]` : "";

  if (res.status === 429) {
    const cooldownSec = Math.ceil(Math.max(waitSec ?? 60, 1));
    console.warn(
      `[printful] 429 Too Many Requests on ${label} (${bucketName} bucket: ${quotaStr}) — cooldown ${cooldownSec}s (until ${formatResetTime(bucket.resetAt)})${policyStr}`
    );
    return;
  }

  if (bucketName === "mockup" && bucket.limit !== null) {
    const resetInSec = bucket.resetAt > Date.now()
      ? Math.ceil((bucket.resetAt - Date.now()) / 1000)
      : Math.ceil(resetSec ?? 0);
    if (bucket.remaining === 0) {
      console.warn(
        `[printful] mockup quota exhausted (${quotaStr}) after ${label} — cooldown ${resetInSec}s (until ${formatResetTime(bucket.resetAt)})${policyStr}`
      );
    } else {
      console.info(
        `[printful] mockup quota: ${quotaStr} remaining (resets in ${resetInSec}s)${policyStr}`
      );
    }
  } else if (bucketName === "general" && bucket.remaining !== null && bucket.remaining <= 10) {
    const resetInSec = bucket.resetAt > Date.now()
      ? Math.ceil((bucket.resetAt - Date.now()) / 1000)
      : Math.ceil(resetSec ?? 0);
    console.warn(
      `[printful] general quota low (${quotaStr}) after ${label} — resets in ${resetInSec}s${policyStr}`
    );
  }
}

/**
 * Printful API fetch wrapper that tracks Printful's rate-limit headers
 * (`X-Ratelimit-Limit`, `X-Ratelimit-Remaining`, `X-Ratelimit-Reset`,
 * `X-Ratelimit-Policy`, `Retry-After`) separately for the `general` and
 * `mockup` buckets.
 *
 * - In `next dev`, skips requests immediately while a bucket is cooling down
 *   and logs the exact remaining cooldown instead of hanging page loads.
 * - In `next build` (`NODE_ENV === "production"`), waits out the cooldown and
 *   retries so static exports finish cleanly.
 */
async function printfulFetch(
  url,
  init,
  { bucket = "general", label = url, maxRetries = 2 } = {}
) {
  const isProdBuild = process.env.NODE_ENV === "production";
  const bucketState = getRuntimeState().rateLimits[bucket];
  const maxAttempts = isProdBuild ? maxRetries : 0;

  for (let attempt = 0; attempt <= maxAttempts; attempt++) {
    const cooldownMs = getCooldownRemainingMs(bucket);
    if (cooldownMs > 0) {
      const waitSec = Math.ceil(cooldownMs / 1000);
      const quotaStr = `${bucketState.remaining ?? 0}/${bucketState.limit ?? "?"}`;
      if (!isProdBuild || attempt === maxAttempts) {
        console.warn(
          `[printful] ${bucket} bucket on cooldown (${waitSec}s remaining, resets at ${formatResetTime(bucketState.resetAt)}, quota ${quotaStr}) — skipping ${label}`
        );
        return null;
      }

      const cappedWaitMs = Math.min(cooldownMs, 65000);
      console.warn(
        `[printful] ${bucket} bucket exhausted (${quotaStr}); waiting ${Math.ceil(cappedWaitMs / 1000)}s before ${label}...`
      );
      await new Promise((resolve) => setTimeout(resolve, cappedWaitMs));
    }

    const res = await fetch(url, init);
    recordRateLimitHeaders(bucket, res, label);

    if (res.status !== 429) {
      return res;
    }

    if (attempt === maxAttempts) {
      return res;
    }

    const waitMs = Math.min(Math.max(getCooldownRemainingMs(bucket), 1000), 65000);
    console.warn(
      `[printful] Waiting ${Math.ceil(waitMs / 1000)}s to retry ${label}...`
    );
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  return null;
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function formatPrice(retailPrice, currency = "USD") {
  const num = Number.parseFloat(retailPrice);
  if (Number.isNaN(num)) return "";
  const formatted = Number.isInteger(num) ? String(num) : num.toFixed(2);
  return currency === "USD" ? `$${formatted}` : `${formatted} ${currency}`;
}

const TECHNIQUE_PHRASES = {
  dtg: "dtg printed",
  dtfilm: "dtf printed",
  dtf: "dtf printed",
  embroidery: "embroidered",
  embroidered: "embroidered",
  screenprint: "screenprinted",
  screenprinted: "screenprinted",
  sublimation: "sublimation printed",
  "cut-sew": "all-over printed",
  "direct-to-fabric": "all-over printed",
};

function normalizeTechniquePhrase(raw) {
  const key = String(raw || "").trim().toLowerCase();
  if (!key) return "";
  return TECHNIQUE_PHRASES[key] || key;
}

function resolvePrintMethodPhrase(firstVariant, template, override) {
  if (override?.printMethod) {
    return normalizeTechniquePhrase(override.printMethod);
  }

  const placements = template?.placements || [];
  if (placements.length > 0) {
    const primaryPlacements = placements.filter(
      (p) => p?.placement && !p.placement.startsWith("label_")
    );
    const source = primaryPlacements.length > 0 ? primaryPlacements : placements;
    const phrases = [
      ...new Set(
        source
          .map((p) => normalizeTechniquePhrase(p?.technique_key))
          .filter(Boolean)
      ),
    ];
    if (phrases.length > 0) {
      return phrases.join(" + ");
    }
  }

  const fileTypes = (firstVariant?.files || [])
    .map((f) => String(f?.type || "").toLowerCase())
    .filter((t) => t && t !== "preview" && !t.startsWith("label_"));
  const inferred = new Set();
  for (const type of fileTypes) {
    if (type.includes("embroidery")) inferred.add("embroidered");
    else if (type.includes("dtf")) inferred.add("dtf printed");
    else if (type === "default" || type === "front" || type === "back" || type.startsWith("sleeve")) {
      inferred.add("dtg printed");
    }
  }
  if (inferred.size > 0) {
    return [...inferred].join(" + ");
  }

  return "printed";
}

/**
 * Normalize inconsistent Printful catalog product names into a clean
 * `<brand> <model>` string, e.g.:
 * - "Unisex Oversized Garment-Dyed T-Shirt | Bella + Canvas 4810 (Washed Maroon / S)" -> "bella + canvas 4810"
 * - "Bella+Canvas BC6110 (Washed Black / S)" -> "bella + canvas 6110"
 * - "Unisex Max Heavyweight Short Sleeve Tee | Shaka Wear SHMHSS (Dark Grey / S)" -> "shaka wear shmhss"
 */
function normalizeBlankName(rawName) {
  let name = String(rawName || "")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .trim();
  if (!name) return "";

  // Printful often prefixes generic descriptors before a pipe: "Unisex ... | Brand Model"
  if (name.includes("|")) {
    const segments = name
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length >= 2) {
      name = segments[segments.length - 1];
    }
  }

  name = name
    .toLowerCase()
    .replace(/\bbella\s*\+\s*canvas\b/g, "bella + canvas")
    .replace(/\bbella\s+canvas\b/g, "bella + canvas")
    .replace(/\b(bella \+ canvas)\s+bc(?=\d)/g, "$1 ")
    .replace(/\s+/g, " ")
    .trim();

  return name;
}

/**
 * Derive clean blank + printing technique info from Printful's catalog product
 * name and template placements, e.g.:
 * "dtg printed on a bella + canvas 4810 (washed maroon)"
 */
function formatBlankInfo(firstVariant, template, override) {
  const blankName = normalizeBlankName(firstVariant?.product?.name);
  const color = firstVariant?.color?.trim();
  if (!blankName) return "";

  const method = resolvePrintMethodPhrase(firstVariant, template, override);
  const article = /^[aeiou]|^la\b/.test(blankName) && !/^uni/i.test(blankName)
    ? "an"
    : "a";
  return color
    ? `${method} on ${article} ${blankName} (${color.toLowerCase()})`
    : `${method} on ${article} ${blankName}`;
}

function readCacheMeta() {
  try {
    if (!fs.existsSync(CACHE_META_PATH)) return {};
    return JSON.parse(fs.readFileSync(CACHE_META_PATH, "utf8")) || {};
  } catch {
    return {};
  }
}

function writeCacheMeta(meta) {
  try {
    fs.mkdirSync(MOCKUP_PUBLIC_DIR, { recursive: true });
    fs.writeFileSync(CACHE_META_PATH, JSON.stringify(meta, null, 2));
  } catch {
    // Non-fatal; mockups themselves are still written
  }
}

/**
 * Account-level Printful tokens need an `X-PF-Store-Id` header on store-scoped
 * endpoints. If `PRINTFUL_STORE_ID` isn't explicitly set, auto-select the active
 * storefront from `GET /stores` (skipping the default "Personal orders" store).
 */
async function resolveStoreHeaders(baseHeaders) {
  const explicitStoreId = process.env.PRINTFUL_STORE_ID?.trim();
  if (explicitStoreId) {
    return { ...baseHeaders, "X-PF-Store-Id": explicitStoreId };
  }

  const state = getRuntimeState();
  if (state.storeIdResolved) {
    return state.storeId
      ? { ...baseHeaders, "X-PF-Store-Id": state.storeId }
      : baseHeaders;
  }

  try {
    const res = await printfulFetch(
      `${PRINTFUL_API_BASE}/stores`,
      { headers: baseHeaders },
      { bucket: "general", label: "GET /stores" }
    );
    if (!res?.ok) {
      if (res && (res.status === 401 || res.status === 403)) {
        state.storeIdResolved = true;
      }
      return baseHeaders;
    }
    const json = await res.json();
    const stores = json?.result || [];
    state.storeIdResolved = true;
    if (stores.length === 0) return baseHeaders;

    const nonPersonal = stores.filter(
      (s) => s?.name?.trim().toLowerCase() !== "personal orders"
    );
    const chosen = nonPersonal[0] || stores[0];
    if (chosen?.id) {
      state.storeId = String(chosen.id);
      return { ...baseHeaders, "X-PF-Store-Id": state.storeId };
    }
  } catch {
    // Store-level tokens don't need X-PF-Store-Id
  }

  return baseHeaders;
}

/**
 * Fetch saved Printful Product Templates (requires account-level token with
 * `product_templates/read`). Returns [] gracefully if unavailable.
 */
async function getProductTemplates(headers) {
  try {
    const res = await printfulFetch(
      `${PRINTFUL_API_BASE}/product-templates?limit=100`,
      { headers },
      { bucket: "general", label: "GET /product-templates" }
    );
    if (!res?.ok) return [];
    const json = await res.json();
    return json?.result?.items || [];
  } catch {
    return [];
  }
}

/**
 * Match a store sync product to its Printful Product Template so v2 Mockup
 * Generator can render the exact Design Maker placements, scale, and labels.
 */
function findMatchingTemplate(syncProduct, activeVariants, slug, override, templates) {
  if (!templates.length) return null;

  if (override?.productTemplateId) {
    const exact = templates.find((t) => t.id === override.productTemplateId);
    if (exact) return exact;
  }

  const firstVariant = activeVariants[0];
  const productId = firstVariant?.product?.product_id;
  const variantIds = activeVariants.map((v) => v.variant_id).filter(Boolean);

  if (productId && variantIds.length > 0) {
    const candidates = templates.filter(
      (t) =>
        t.product_id === productId &&
        Array.isArray(t.available_variant_ids) &&
        variantIds.some((id) => t.available_variant_ids.includes(id))
    );

    if (candidates.length === 1) return candidates[0];

    if (candidates.length > 1) {
      const exactSlugMatch = candidates.find((t) => slugify(t.title) === slug);
      if (exactSlugMatch) return exactSlugMatch;

      const productName = (syncProduct?.name || "").toLowerCase();
      const partialMatch = candidates.find((t) => {
        const title = (t.title || "").toLowerCase();
        return title && (productName.includes(title) || title.includes(productName));
      });
      if (partialMatch) return partialMatch;

      // Tie-break by closest timestamp to the sync product's preview file
      const previewCreated =
        firstVariant?.files?.find((f) => f?.type === "preview")?.created || 0;
      if (previewCreated) {
        return [...candidates].sort(
          (a, b) =>
            Math.abs((a.updated_at || a.created_at || 0) - previewCreated) -
            Math.abs((b.updated_at || b.created_at || 0) - previewCreated)
        )[0];
      }

      return candidates[0];
    }
  }

  return templates.find((t) => slugify(t.title) === slug) || null;
}

/**
 * Look up v2 mockup style IDs for a catalog product's requested placements
 * (e.g. Flat Front + Flat Back), falling back to any matching view if the
 * blank doesn't offer the requested category.
 */
async function resolveV2StyleIds({
  headers,
  productId,
  variantId,
  placements,
  optionGroup = "Flat",
}) {
  const state = getRuntimeState();
  let json = state.v2StylesByProduct.get(productId);
  if (!json) {
    const res = await printfulFetch(
      `${PRINTFUL_API_BASE}/v2/catalog-products/${productId}/mockup-styles?limit=100`,
      { headers, cache: "force-cache" },
      { bucket: "general", label: `GET /v2/catalog-products/${productId}/mockup-styles` }
    );
    if (!res?.ok) return {};
    json = await res.json();
    state.v2StylesByProduct.set(productId, json);
  }

  const seen = new Map();
  for (const group of json?.data || []) {
    for (const style of group?.mockup_styles || []) {
      if (!style?.id || seen.has(style.id)) continue;
      if (
        Array.isArray(style.restricted_to_variants) &&
        variantId &&
        !style.restricted_to_variants.includes(variantId)
      ) {
        continue;
      }
      seen.set(style.id, style);
    }
  }

  const allStyles = [...seen.values()];
  const wantedCategory = optionGroup?.toLowerCase();
  const result = {};

  for (const placement of placements) {
    const targetView = placement === "front" ? "front" : "back";
    const matchingView = allStyles.filter(
      (s) => s.view_name?.trim().toLowerCase() === targetView
    );
    const chosen =
      (wantedCategory
        ? matchingView.find(
            (s) => s.category_name?.trim().toLowerCase() === wantedCategory
          )
        : null) || matchingView[0];
    if (chosen?.id) {
      result[placement] = chosen.id;
    }
  }

  return result;
}

/**
 * Generate & cache transparent PNG mockups for ALL missing/stale Product
 * Templates in ONE batched `POST /v2/mockup-tasks` request (preserving exact
 * Design Maker sizing, placement, multi-layer edits, and inside neck labels
 * while consuming only a single mockup rate-limit hit).
 */
async function generateAndCacheTemplateMockupsBatch({
  headers,
  jobs,
  cacheMeta,
}) {
  const savedByKey = new Map();
  if (!jobs.length) return savedByKey;

  const prepared = [];
  for (const job of jobs) {
    if (!job.templateId || !job.productId || !job.variantId || !job.placements.length) {
      continue;
    }
    const styleMap = await resolveV2StyleIds({
      headers,
      productId: job.productId,
      variantId: job.variantId,
      placements: job.placements,
      optionGroup: job.optionGroup,
    });
    const styleIds = job.placements.map((p) => styleMap[p]).filter(Boolean);
    if (styleIds.length === 0) continue;
    prepared.push({ job, styleMap, styleIds });
  }

  if (prepared.length === 0) return savedByKey;

  const batchLabel =
    prepared.length === 1
      ? `POST /v2/mockup-tasks (${prepared[0].job.displaySlug})`
      : `POST /v2/mockup-tasks (batch of ${prepared.length}: ${prepared
          .map((p) => p.job.displaySlug)
          .join(", ")})`;

  const createRes = await printfulFetch(
    `${PRINTFUL_API_BASE}/v2/mockup-tasks`,
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        format: "png",
        products: prepared.map(({ job, styleIds }) => ({
          source: "product_template",
          product_template_id: job.templateId,
          catalog_variant_ids: [job.variantId],
          mockup_style_ids: styleIds,
        })),
      }),
    },
    { bucket: "mockup", label: batchLabel }
  );

  if (!createRes?.ok) return savedByKey;
  const created = await createRes.json();
  const createdTasks = Array.isArray(created?.data) ? created.data : [];

  const pendingById = new Map();
  for (let i = 0; i < createdTasks.length && i < prepared.length; i++) {
    const taskId = createdTasks[i]?.id;
    if (taskId) {
      pendingById.set(taskId, prepared[i]);
    }
  }

  if (pendingById.size === 0) return savedByKey;

  const pollTasks = async (taskIds) => {
    const batchRes = await printfulFetch(
      `${PRINTFUL_API_BASE}/v2/mockup-tasks?id=${taskIds.join(",")}`,
      { headers },
      {
        bucket: "general",
        label: `GET /v2/mockup-tasks (${taskIds.length} task${taskIds.length === 1 ? "" : "s"})`,
      }
    );
    if (batchRes?.ok) {
      const json = await batchRes.json();
      return Array.isArray(json?.data) ? json.data : [];
    }

    // Fallback to per-ID polling if comma-separated query isn't accepted
    if (taskIds.length > 1 && batchRes && batchRes.status !== 429) {
      const tasks = [];
      for (const id of taskIds) {
        const res = await printfulFetch(
          `${PRINTFUL_API_BASE}/v2/mockup-tasks?id=${id}`,
          { headers },
          { bucket: "general", label: `GET /v2/mockup-tasks (${id})` }
        );
        if (!res?.ok) continue;
        const json = await res.json();
        if (json?.data?.[0]) tasks.push(json.data[0]);
      }
      return tasks;
    }

    return null;
  };

  for (let attempt = 0; attempt < 18 && pendingById.size > 0; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const tasks = await pollTasks([...pendingById.keys()]);
    if (!tasks) break;

    for (const task of tasks) {
      const entry = pendingById.get(task?.id);
      if (!entry) continue;

      if (task.status === "completed") {
        const { job, styleMap } = entry;
        const mockups = task.catalog_variant_mockups?.[0]?.mockups || [];
        const saved = new Set();

        for (const placement of job.placements) {
          const expectedStyleId = styleMap[placement];
          const target =
            mockups.find((m) => m.style_id === expectedStyleId) ||
            mockups.find((m) => m.view?.trim().toLowerCase() === placement);
          if (!target?.mockup_url) continue;

          const imgRes = await fetch(target.mockup_url);
          if (!imgRes.ok) continue;
          const buf = Buffer.from(await imgRes.arrayBuffer());
          const outPath = path.join(
            MOCKUP_PUBLIC_DIR,
            `${job.cacheKey}-${placement}.png`
          );
          fs.mkdirSync(path.dirname(outPath), { recursive: true });
          fs.writeFileSync(outPath, buf);
          saved.add(placement);
        }

        if (saved.size > 0) {
          savedByKey.set(job.cacheKey, saved);
          cacheMeta[job.cacheKey] = {
            source: "v2-template",
            templateId: job.templateId,
            templateUpdatedAt: job.templateUpdatedAt,
            optionGroup: job.optionGroup,
          };
        }

        pendingById.delete(task.id);
      } else if (task.status === "failed") {
        console.warn(
          `[printful] v2 mockup task ${task.id} failed for ${entry.job.displaySlug}`
        );
        pendingById.delete(task.id);
      }
    }
  }

  return savedByKey;
}

/**
 * Fallback v1 Mockup Generator for any store product without a matching
 * Product Template.
 */
async function generateAndCacheV1Mockup({
  headers,
  productId,
  variantId,
  placement,
  file,
  outPath,
  optionGroup = "Flat",
}) {
  const imageUrl = file?.preview_url || file?.url;
  if (!productId || !variantId || !imageUrl) return false;

  const pfRes = await printfulFetch(
    `${PRINTFUL_API_BASE}/mockup-generator/printfiles/${productId}`,
    { headers, cache: "force-cache" },
    { bucket: "general", label: `GET /mockup-generator/printfiles/${productId}` }
  );
  if (!pfRes?.ok) return false;
  const pfJson = await pfRes.json();

  const variantMap = pfJson?.result?.variant_printfiles?.find(
    (v) => v.variant_id === variantId
  );
  const printfileId = variantMap?.placements?.[placement];
  const printfile = pfJson?.result?.printfiles?.find(
    (p) => p.printfile_id === printfileId
  );
  const areaWidth = printfile?.width || 1800;
  const areaHeight = printfile?.height || 2400;

  const srcW = file.width || 2400;
  const srcH = file.height || 2400;
  const maxWidthRatio = placement === "front" ? 0.52 : 0.82;
  const maxHeightRatio = placement === "front" ? 0.55 : 0.82;
  const fitScale = Math.min(
    (areaWidth * maxWidthRatio) / srcW,
    (areaHeight * maxHeightRatio) / srcH
  );
  const width = Math.round(srcW * fitScale);
  const height = Math.round(srcH * fitScale);
  const left = Math.round((areaWidth - width) / 2);
  const top = Math.round(areaHeight * (placement === "front" ? 0.1 : 0.06));

  const basePayload = {
    variant_ids: [variantId],
    format: "png",
    files: [
      {
        placement,
        image_url: imageUrl,
        position: {
          area_width: areaWidth,
          area_height: areaHeight,
          width,
          height,
          top,
          left,
        },
      },
    ],
  };

  const viewOption = placement === "front" ? "Front" : "Back";
  const requestTask = (payload) =>
    printfulFetch(
      `${PRINTFUL_API_BASE}/mockup-generator/create-task/${productId}`,
      {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      { bucket: "mockup", label: `POST /mockup-generator/create-task/${productId} (${placement})` }
    );

  let createRes = await requestTask(
    optionGroup
      ? {
          ...basePayload,
          option_groups: [optionGroup],
          options: [viewOption],
        }
      : basePayload
  );

  if (!createRes?.ok && createRes?.status !== 429 && optionGroup && getCooldownRemainingMs("mockup") === 0) {
    createRes = await requestTask(basePayload);
  }
  if (!createRes?.ok) return false;

  const created = await createRes.json();
  const taskKey = created?.result?.task_key;
  if (!taskKey) return false;

  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const pollRes = await printfulFetch(
      `${PRINTFUL_API_BASE}/mockup-generator/task?task_key=${taskKey}`,
      { headers },
      { bucket: "general", label: `GET /mockup-generator/task (${placement})` }
    );
    if (!pollRes?.ok) return false;
    const pollJson = await pollRes.json();
    const status = pollJson?.result?.status;

    if (status === "completed") {
      const mockups = pollJson.result.mockups || [];
      const target =
        mockups.find((m) => m.placement === placement) || mockups[0];
      const targetUrl =
        target?.mockup_url ||
        target?.extra?.find(
          (e) => e.option?.toLowerCase() === placement
        )?.url;
      if (!targetUrl) return false;

      const imgRes = await fetch(targetUrl);
      if (!imgRes.ok) return false;
      const buf = Buffer.from(await imgRes.arrayBuffer());
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, buf);
      return true;
    }

    if (status === "failed") return false;
  }

  return false;
}

/**
 * If an item's cached PNGs were previously saved under an older slug-based key
 * (before template-ID keying), migrate them in-place so renaming products in
 * Printful never triggers unnecessary mockup regeneration.
 */
function migrateLegacyCachedMockups({ cacheKey, templateId, wantedPlacements, cacheMeta }) {
  if (!templateId || cacheMeta[cacheKey]) return;

  const legacyEntry = Object.entries(cacheMeta).find(
    ([key, meta]) => key !== cacheKey && meta?.templateId === templateId
  );
  if (!legacyEntry) return;

  const [legacyKey, legacyMeta] = legacyEntry;
  let movedAny = false;
  for (const placement of wantedPlacements) {
    const oldPath = path.join(MOCKUP_PUBLIC_DIR, `${legacyKey}-${placement}.png`);
    const newPath = path.join(MOCKUP_PUBLIC_DIR, `${cacheKey}-${placement}.png`);
    if (fs.existsSync(oldPath) && !fs.existsSync(newPath)) {
      try {
        fs.renameSync(oldPath, newPath);
        movedAny = true;
      } catch {
        // Ignore rename failure; regeneration can still recreate it if needed
      }
    }
  }

  if (movedAny || wantedPlacements.every((p) => fs.existsSync(path.join(MOCKUP_PUBLIC_DIR, `${cacheKey}-${p}.png`)))) {
    cacheMeta[cacheKey] = legacyMeta;
    delete cacheMeta[legacyKey];
  }
}

/**
 * Inspect local disk cache for a Printful product and determine which
 * placements (if any) need mockup generation. Uses stable `template-<id>`
 * filenames so renaming shirts in Printful costs 0 mockup API calls.
 */
function inspectImageCache({
  syncProduct,
  syncVariants,
  assetSlug,
  template,
  optionGroup = "Flat",
  cacheMeta,
}) {
  const firstVariant = syncVariants?.[0];
  const files = firstVariant?.files || [];
  const productId = firstVariant?.product?.product_id;
  const variantId = firstVariant?.variant_id;

  const frontFile = files.find((f) => f?.type === "default" || f?.type === "front");
  const backFile = files.find((f) => f?.type === "back");
  const templatePlacements = new Set(
    (template?.placements || []).map((p) => p?.placement)
  );

  const wantedPlacements = [];
  if (frontFile || templatePlacements.has("front")) wantedPlacements.push("front");
  if (backFile || templatePlacements.has("back")) wantedPlacements.push("back");

  const cacheKey = template?.id
    ? `template-${template.id}`
    : `product-${syncProduct.id}`;

  migrateLegacyCachedMockups({
    cacheKey,
    templateId: template?.id,
    wantedPlacements,
    cacheMeta,
  });

  // Allow manual user-dropped `<assetSlug>-front.png` overrides when not managed by cacheMeta
  const hasManualDrop =
    !cacheMeta[assetSlug] &&
    wantedPlacements.length > 0 &&
    wantedPlacements.every((placement) =>
      fs.existsSync(path.join(MOCKUP_PUBLIC_DIR, `${assetSlug}-${placement}.png`))
    );
  const effectiveKey = hasManualDrop ? assetSlug : cacheKey;

  const prevMeta = cacheMeta[effectiveKey];
  const templateUpdatedAt = template?.updated_at || template?.created_at || null;
  const cacheStale = Boolean(
    !hasManualDrop &&
      prevMeta &&
      ((template &&
        (prevMeta.templateId !== template.id ||
          prevMeta.templateUpdatedAt !== templateUpdatedAt)) ||
        prevMeta.optionGroup !== optionGroup)
  );

  const missingPlacements = hasManualDrop
    ? []
    : wantedPlacements.filter((placement) => {
        const localPath = path.join(
          MOCKUP_PUBLIC_DIR,
          `${effectiveKey}-${placement}.png`
        );
        return cacheStale || !fs.existsSync(localPath);
      });

  return {
    cacheKey: effectiveKey,
    productId,
    variantId,
    files,
    frontFile,
    backFile,
    wantedPlacements,
    missingPlacements,
    cacheStale,
    templateUpdatedAt,
    optionGroup,
  };
}

let sharpLoader = null;
async function getSharp() {
  if (!sharpLoader) {
    sharpLoader = import("sharp")
      .then((mod) => mod?.default || mod)
      .catch(() => null);
  }
  return sharpLoader;
}

/**
 * Ensure a compressed `.webp` sibling exists alongside a cached Printful `.png`
 * mockup (typically ~85% smaller for faster mobile/LCP loads while keeping the
 * `.png` intact for OpenGraph/social previews).
 */
async function ensureWebpSibling(pngPath, webpPath) {
  let tmpPath = null;
  try {
    if (fs.existsSync(webpPath)) {
      const pngStat = fs.statSync(pngPath);
      const webpStat = fs.statSync(webpPath);
      if (webpStat.mtimeMs >= pngStat.mtimeMs && webpStat.size > 0) {
        return true;
      }
    }
    const sharp = await getSharp();
    if (!sharp) return false;
    tmpPath = `${webpPath}.${process.pid}.${Math.random()
      .toString(36)
      .slice(2)}.tmp`;
    await sharp(pngPath).webp({ quality: 84, effort: 4 }).toFile(tmpPath);
    fs.renameSync(tmpPath, webpPath);
    tmpPath = null;
    return fs.existsSync(webpPath);
  } catch {
    if (tmpPath && fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure
      }
    }
    return fs.existsSync(webpPath);
  }
}

function readBuildCatalogCache() {
  if (process.env.NODE_ENV !== "production") return null;
  try {
    if (!fs.existsSync(BUILD_CATALOG_CACHE_PATH)) return null;
    const raw = JSON.parse(fs.readFileSync(BUILD_CATALOG_CACHE_PATH, "utf8"));
    if (
      raw &&
      Array.isArray(raw.items) &&
      raw.items.length > 0 &&
      typeof raw.cachedAt === "number" &&
      Date.now() - raw.cachedAt < BUILD_CATALOG_CACHE_TTL_MS
    ) {
      return raw.items;
    }
  } catch {
    // Ignore stale or partially written cache
  }
  return null;
}

function writeBuildCatalogCache(items) {
  if (process.env.NODE_ENV !== "production" || !Array.isArray(items) || items.length === 0) {
    return;
  }
  let tmpPath = null;
  try {
    fs.mkdirSync(path.dirname(BUILD_CATALOG_CACHE_PATH), { recursive: true });
    tmpPath = `${BUILD_CATALOG_CACHE_PATH}.${process.pid}.${Math.random()
      .toString(36)
      .slice(2)}.tmp`;
    fs.writeFileSync(
      tmpPath,
      JSON.stringify({ cachedAt: Date.now(), items })
    );
    fs.renameSync(tmpPath, BUILD_CATALOG_CACHE_PATH);
    tmpPath = null;
  } catch {
    if (tmpPath && fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure
      }
    }
  }
}

/**
 * Assemble the final `images[]` array from locally cached PNGs (preferring
 * compressed WebP siblings for page rendering while preserving PNG `ogSrc` for
 * social previews), falling back to Printful's store preview URL if needed.
 */
async function buildImageList(syncProduct, plan) {
  const title = (syncProduct?.name || "printful item").toLowerCase();
  const images = [];

  for (const placement of plan.wantedPlacements) {
    const pngFilename = `${plan.cacheKey}-${placement}.png`;
    const pngPath = path.join(MOCKUP_PUBLIC_DIR, pngFilename);
    if (fs.existsSync(pngPath)) {
      const webpFilename = `${plan.cacheKey}-${placement}.webp`;
      const webpPath = path.join(MOCKUP_PUBLIC_DIR, webpFilename);
      const hasWebp = await ensureWebpSibling(pngPath, webpPath);
      const pngSrc = `/shirts/printful/${pngFilename}`;
      const renderSrc = hasWebp ? `/shirts/printful/${webpFilename}` : pngSrc;
      images.push({
        href: renderSrc,
        src: renderSrc,
        shopSrc: renderSrc,
        ogSrc: pngSrc,
        width: 1000,
        height: 1000,
        alt: `${title} climbing graphic tee — ${placement} view`,
      });
    }
  }

  if (images.length === 0) {
    const previewFile = plan.files.find(
      (f) => f?.type === "preview" || f?.type?.includes("preview")
    );
    const src = previewFile?.preview_url || syncProduct?.thumbnail_url;
    if (src) {
      images.push({
        href: src,
        src,
        shopSrc: src,
        ogSrc: src,
        width: previewFile?.width || 1000,
        height: previewFile?.height || 1000,
        alt: `${title} climbing graphic tee — front view`,
      });
    }
  }

  return images;
}

const STYLE_DELIMITER_RE = /^(.+?)\s*(\/\/|\\\\)\s*(.+)$/;

function parseProductName(rawName, fallbackId) {
  const cleaned = String(rawName || "").trim();
  const match = cleaned.match(STYLE_DELIMITER_RE);

  if (match) {
    const baseTitle = match[1].trim().toLowerCase();
    const delimiter = match[2];
    const styleLabel = match[3].trim().toLowerCase();
    const fullTitle = `${baseTitle} ${delimiter} ${styleLabel}`;
    const baseSlug = slugify(baseTitle || `printful-${fallbackId}`);
    const styleId = slugify(styleLabel || `style-${fallbackId}`);
    const assetSlug = slugify(`${baseTitle}-${styleLabel}` || `printful-${fallbackId}`);
    return {
      baseTitle,
      fullTitle,
      delimiter,
      baseSlug,
      styleLabel,
      styleId,
      assetSlug,
    };
  }

  const baseTitle = cleaned.toLowerCase();
  const baseSlug = slugify(cleaned || `printful-${fallbackId}`);
  return {
    baseTitle,
    fullTitle: baseTitle,
    delimiter: null,
    baseSlug,
    styleLabel: null,
    styleId: null,
    assetSlug: baseSlug,
  };
}

function getStyleSortRank(label) {
  const lower = String(label || "").toLowerCase();
  if (/wmns|women|w-?tee|crop|boxy/.test(lower)) return 1;
  if (/tank|muscle|sleeveless/.test(lower)) return 2;
  if (/long\s*sleeve|^ls$/.test(lower)) return 3;
  if (/hoodie|crew|sweat/.test(lower)) return 4;
  if (/tee|t-?shirt|shirt/.test(lower)) return 0;
  return 5;
}

/**
 * Fetch all active sync products from the configured Printful store and map
 * them into the shop item structure. Products sharing a base name delimited by
 * `//` (e.g. `Find Your Own Line // tee`, `Find Your Own Line // crop`) are
 * grouped into a single shop item with selectable `styles`.
 */
async function fetchPrintfulShopItems(token) {
  const baseHeaders = {
    Authorization: `Bearer ${token}`,
  };

  try {
    const headers = await resolveStoreHeaders(baseHeaders);
    const [listRes, templates] = await Promise.all([
      printfulFetch(
        `${PRINTFUL_API_BASE}/store/products`,
        { headers },
        { bucket: "general", label: "GET /store/products" }
      ),
      getProductTemplates(headers),
    ]);

    if (!listRes?.ok) {
      if (listRes) {
        console.warn(
          `[printful] Failed to fetch store products: HTTP ${listRes.status}`
        );
      }
      return null;
    }

    const listJson = await listRes.json();
    const products = (listJson?.result || []).filter((p) => !p.is_ignored);

    const details = await Promise.all(
      products.map(async (product) => {
        const res = await printfulFetch(
          `${PRINTFUL_API_BASE}/store/products/${product.id}`,
          { headers },
          { bucket: "general", label: `GET /store/products/${product.id}` }
        );
        if (!res?.ok) return null;
        const json = await res.json();
        return json?.result || null;
      })
    );

    const cacheMeta = readCacheMeta();
    const initialMetaSnapshot = JSON.stringify(cacheMeta);

    // Phase 1: parse products, match templates, and check local template-ID cache
    const preparedRecords = [];
    const pendingV2Jobs = [];
    const queuedCacheKeys = new Set();

    for (const detail of details.filter(Boolean)) {
      const { sync_product: syncProduct, sync_variants: syncVariants = [] } =
        detail;
      const activeVariants = syncVariants.filter((v) => !v.is_ignored);
      const firstVariant = activeVariants[0] || syncVariants[0];
      const parsed = parseProductName(syncProduct.name, syncProduct.id);
      const sizes = activeVariants.map((v) => v.size).filter(Boolean);
      const override = {
        ...(printfulOverrides[parsed.baseSlug] || {}),
        ...(printfulOverrides[parsed.assetSlug] || {}),
        ...(printfulOverrides[syncProduct.id] || {}),
      };
      const template = findMatchingTemplate(
        syncProduct,
        activeVariants,
        parsed.assetSlug,
        override,
        templates
      );
      const optionGroup = override.mockupOptionGroup ?? "Flat";
      const imagePlan = inspectImageCache({
        syncProduct,
        syncVariants: activeVariants,
        assetSlug: parsed.assetSlug,
        template,
        optionGroup,
        cacheMeta,
      });

      if (
        imagePlan.missingPlacements.length > 0 &&
        template &&
        !queuedCacheKeys.has(imagePlan.cacheKey)
      ) {
        queuedCacheKeys.add(imagePlan.cacheKey);
        pendingV2Jobs.push({
          cacheKey: imagePlan.cacheKey,
          displaySlug: parsed.assetSlug,
          templateId: template.id,
          templateUpdatedAt: imagePlan.templateUpdatedAt,
          productId: imagePlan.productId,
          variantId: imagePlan.variantId,
          placements: imagePlan.missingPlacements,
          optionGroup,
        });
      }

      preparedRecords.push({
        syncProduct,
        activeVariants,
        firstVariant,
        parsed,
        sizes,
        override,
        template,
        imagePlan,
      });
    }

    // Phase 2: generate ALL missing/stale template mockups in ONE batched v2 call
    let v2SavedByKey = new Map();
    if (pendingV2Jobs.length > 0) {
      try {
        v2SavedByKey = await generateAndCacheTemplateMockupsBatch({
          headers,
          jobs: pendingV2Jobs,
          cacheMeta,
        });
      } catch (err) {
        console.warn(
          "[printful] Batched v2 template mockup generation failed:",
          err?.message || err
        );
      }
    }

    // Phase 3: v1 fallback ONLY for products without a matching template, then build entries
    const rawEntries = [];
    for (const record of preparedRecords) {
      const {
        syncProduct,
        activeVariants,
        firstVariant,
        parsed,
        sizes,
        override,
        template,
        imagePlan,
      } = record;

      const v2Saved = v2SavedByKey.get(imagePlan.cacheKey) || new Set();
      if (!template && imagePlan.missingPlacements.length > 0) {
        const fileByPlacement = {
          front: imagePlan.frontFile,
          back: imagePlan.backFile,
        };
        for (const placement of imagePlan.missingPlacements) {
          if (v2Saved.has(placement)) continue;
          if (getCooldownRemainingMs("mockup") > 0) break;
          const localPath = path.join(
            MOCKUP_PUBLIC_DIR,
            `${imagePlan.cacheKey}-${placement}.png`
          );
          if (!imagePlan.cacheStale && fs.existsSync(localPath)) continue;

          const file = fileByPlacement[placement];
          if (!file) continue;
          try {
            const ok = await generateAndCacheV1Mockup({
              headers,
              productId: imagePlan.productId,
              variantId: imagePlan.variantId,
              placement,
              file,
              outPath: localPath,
              optionGroup: imagePlan.optionGroup,
            });
            if (ok) {
              cacheMeta[imagePlan.cacheKey] = {
                source: "v1-file",
                templateId: null,
                templateUpdatedAt: null,
                optionGroup: imagePlan.optionGroup,
              };
            }
          } catch (err) {
            console.warn(
              `[printful] v1 mockup generation failed for ${parsed.assetSlug} (${placement}):`,
              err?.message || err
            );
          }
        }
      }

      const images = await buildImageList(syncProduct, imagePlan);
      if (images.length === 0) continue;

      rawEntries.push({
        parsed,
        override,
        style: {
          id: parsed.styleId || "default",
          label: parsed.styleLabel || "default",
          title: parsed.fullTitle,
          price: formatPrice(
            firstVariant?.retail_price,
            firstVariant?.currency
          ),
          available: activeVariants.some(
            (v) => v.availability_status === "active"
          ),
          sizingInfo:
            override.sizingInfo || formatBlankInfo(firstVariant, template, override),
          images,
          sizes,
          printfulProductId: syncProduct.id,
          printfulTemplateId: template?.id ?? null,
          printfulVariants: activeVariants.map((v) => ({
            syncVariantId: v.id,
            catalogVariantId: v.variant_id,
            size: v.size,
            color: v.color,
            retailPrice: v.retail_price,
            sku: v.sku,
            availabilityStatus: v.availability_status,
          })),
          priceMap: override.priceMap,
        },
        fallbackDescription: firstVariant?.color
          ? `${firstVariant.color.toLowerCase()} — synced from printful`
          : "synced from printful",
      });
    }

    if (JSON.stringify(cacheMeta) !== initialMetaSnapshot) {
      writeCacheMeta(cacheMeta);
    }

    // Group products that share a `//`-delimited base slug
    const groupedMap = new Map();
    for (const entry of rawEntries) {
      const groupKey = entry.parsed.styleLabel
        ? `group:${entry.parsed.baseSlug}`
        : `single:${entry.parsed.assetSlug}:${entry.style.printfulProductId}`;

      if (!groupedMap.has(groupKey)) {
        groupedMap.set(groupKey, {
          slug: entry.parsed.baseSlug,
          title: entry.parsed.baseTitle,
          entries: [],
        });
      }
      groupedMap.get(groupKey).entries.push(entry);
    }

    const items = [];
    for (const group of groupedMap.values()) {
      const sortedEntries = [...group.entries].sort((a, b) => {
        const rankDiff =
          getStyleSortRank(a.style.label) - getStyleSortRank(b.style.label);
        if (rankDiff !== 0) return rankDiff;
        return a.style.label.localeCompare(b.style.label);
      });

      const primary = sortedEntries[0];
      const mergedOverride = sortedEntries.reduce(
        (acc, e) => ({ ...acc, ...e.override }),
        {}
      );
      const { extraStyles = [], ...itemOverride } = mergedOverride;
      const allStyles = [
        ...sortedEntries.map((e) => e.style),
        ...(Array.isArray(extraStyles) ? extraStyles : []),
      ];
      const hasMultipleStyles = allStyles.length > 1;

      items.push({
        slug: group.slug,
        title: group.title,
        detailTitle: primary.style.title,
        price: primary.style.price,
        available: allStyles.some((s) => s.available !== false),
        source: "printful",
        printfulProductId: primary.style.printfulProductId,
        printfulTemplateId: primary.style.printfulTemplateId,
        description: primary.fallbackDescription,
        sizingInfo: primary.style.sizingInfo,
        images: primary.style.images,
        sizes: primary.style.sizes,
        printfulVariants: primary.style.printfulVariants,
        ...itemOverride,
        // Ensure grouped/primary style fields take precedence over merged override
        ...(hasMultipleStyles ? { styles: allStyles } : {}),
      });
    }

    return items.filter((item) => item.images.length > 0);
  } catch (err) {
    console.warn(
      "[printful] Unable to fetch store products:",
      err?.message || err
    );
    return null;
  }
}

/**
 * Fetch all active sync products from the configured Printful store and map
 * them into the shop item structure, with in-flight promise deduplication and
 * an in-memory TTL cache so Next.js prefetches and multi-page builds don't
 * trigger duplicate Printful API calls or rate limits.
 */
export async function getPrintfulShopItems() {
  const token = process.env.PRINTFUL_API_KEY?.trim();
  if (!token) {
    return [];
  }

  const state = getRuntimeState();
  if (state.cachedToken && state.cachedToken !== token) {
    state.cachedItems = null;
    state.cachedAt = 0;
    state.cacheExpiresAt = 0;
    state.storeId = null;
    state.storeIdResolved = false;
    state.v2StylesByProduct.clear();
    state.rateLimits = {
      general: createBucketState(),
      mockup: createBucketState(),
    };
  }
  state.cachedToken = token;

  const now = Date.now();
  if (state.cachedItems && now < (state.cacheExpiresAt || state.cachedAt + CATALOG_CACHE_TTL_MS)) {
    return state.cachedItems;
  }

  const diskCached = readBuildCatalogCache();
  if (diskCached) {
    state.cachedItems = diskCached;
    state.cachedAt = now;
    state.cacheExpiresAt = now + CATALOG_CACHE_TTL_MS;
    return diskCached;
  }

  const generalCooldownMs = getCooldownRemainingMs("general");
  if (generalCooldownMs > 0 && state.cachedItems) {
    console.warn(
      `[printful] general bucket on cooldown (${Math.ceil(generalCooldownMs / 1000)}s remaining, resets at ${formatResetTime(state.rateLimits.general.resetAt)}) — serving cached catalog.`
    );
    return state.cachedItems;
  }

  if (state.inFlight) {
    return state.inFlight;
  }

  state.inFlight = (async () => {
    const fresh = await fetchPrintfulShopItems(token);
    if (Array.isArray(fresh)) {
      const doneAt = Date.now();
      state.cachedItems = fresh;
      state.cachedAt = doneAt;
      writeBuildCatalogCache(fresh);

      // If any item fell back to a remote preview while the mockup bucket was
      // cooling down, expire the catalog cache right after the mockup cooldown ends.
      const mockupCooldownMs = getCooldownRemainingMs("mockup");
      const hasPendingRemotePreview = fresh.some((item) => {
        const allImgs = item.styles
          ? item.styles.flatMap((s) => s.images || [])
          : item.images || [];
        return allImgs.some((img) => String(img?.src || "").startsWith("http"));
      });
      const ttlMs =
        hasPendingRemotePreview && mockupCooldownMs > 0
          ? Math.min(CATALOG_CACHE_TTL_MS, mockupCooldownMs + 1000)
          : CATALOG_CACHE_TTL_MS;
      state.cacheExpiresAt = doneAt + ttlMs;
      return fresh;
    }
    // Keep serving last good catalog on transient errors / 429s
    return state.cachedItems || [];
  })();

  try {
    return await state.inFlight;
  } finally {
    state.inFlight = null;
  }
}
