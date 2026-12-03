import { and, desc, eq, gt, isNull, like, or, sql } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { getDb } from "../../../db";
import { pasteRateLimits, pastes } from "../../../db/schema";

const languages = new Set(["plaintext", "javascript", "typescript", "python", "json", "bash", "html", "css", "sql", "go", "rust"]);
const expiryMs: Record<string, number | null> = { "1h": 3_600_000, "1d": 86_400_000, "7d": 604_800_000, "30d": 2_592_000_000, never: null };
const maxRequestBytes = 1_300_000;
const maxDrainBytes = 2_600_000;

async function readJsonBody(request: Request) {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxDrainBytes) {
    return { ok: false as const, status: 413, error: "Request body is too large." };
  }

  const reader = request.body?.getReader();
  if (!reader) return { ok: false as const, status: 400, error: "A JSON request body is required." };

  const chunks: Uint8Array[] = [];
  let size = 0;
  let tooLarge = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxDrainBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false as const, status: 413, error: "Request body is too large." };
      }
      if (size > maxRequestBytes) {
        tooLarge = true;
        chunks.length = 0;
      } else if (!tooLarge) {
        chunks.push(value);
      }
    }
  } catch {
    return { ok: false as const, status: 400, error: "Invalid JSON request body." };
  }
  if (tooLarge) return { ok: false as const, status: 413, error: "Request body is too large." };

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true as const, value: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { ok: false as const, status: 400, error: "Invalid JSON request body." };
  }
}

function randomToken(byteLength: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function publicPaste(paste: typeof pastes.$inferSelect) {
  return { id: paste.id, title: paste.title, content: paste.content, language: paste.language, visibility: paste.visibility, createdAt: paste.createdAt, expiresAt: paste.expiresAt };
}

export async function GET(request: Request) {
  try {
    const db = getDb();
    const url = new URL(request.url);
    const now = new Date().toISOString();
    const limit = Math.min(50, Math.max(1, Number.parseInt(url.searchParams.get("limit") ?? "30", 10) || 30));
    const query = (url.searchParams.get("q") ?? "").trim().slice(0, 80).replace(/[%_]/g, " ");
    const filters = [eq(pastes.visibility, "public"), or(isNull(pastes.expiresAt), gt(pastes.expiresAt, now))];
    if (query) filters.push(or(like(pastes.title, `%${query}%`), like(pastes.content, `%${query}%`))!);
    const rows = await db.select({ id: pastes.id, title: pastes.title, content: pastes.content, language: pastes.language, visibility: pastes.visibility, createdAt: pastes.createdAt, expiresAt: pastes.expiresAt }).from(pastes).where(and(...filters)).orderBy(desc(pastes.createdAt)).limit(limit);
    return Response.json({ pastes: rows });
  } catch {
    return Response.json({ error: "The paste service is temporarily unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  if (!parsed.value || typeof parsed.value !== "object" || Array.isArray(parsed.value)) {
    return Response.json({ error: "A JSON object is required." }, { status: 400 });
  }

  try {
    const input = parsed.value as { title?: unknown; content?: unknown; language?: unknown; visibility?: unknown; expiry?: unknown };
    const title = typeof input.title === "string" ? input.title.trim().slice(0, 100) : "";
    const content = typeof input.content === "string" ? input.content : "";
    const language = typeof input.language === "string" && languages.has(input.language) ? input.language : "plaintext";
    const visibility = input.visibility === "unlisted" ? "unlisted" : "public";
    const expiry = typeof input.expiry === "string" && Object.hasOwn(expiryMs, input.expiry) ? input.expiry : "7d";
    const byteLength = new TextEncoder().encode(content).byteLength;
    if (!content.trim()) return Response.json({ error: "Content is required." }, { status: 400 });
    if (byteLength > 200_000) return Response.json({ error: "A paste can be up to 200 KB." }, { status: 413 });

    const db = getDb();
    const address = env.LOCAL_NETWORK === "true"
      ? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"
      : request.headers.get("cf-connecting-ip") ?? "unknown";
    const ipHash = await sha256(address);
    const windowStart = Math.floor(Date.now() / 3_600_000);
    const [rateLimit] = await db.insert(pasteRateLimits).values({ ipHash, windowStart, requestCount: 1 }).onConflictDoUpdate({
      target: pasteRateLimits.ipHash,
      set: {
        windowStart,
        requestCount: sql`CASE WHEN ${pasteRateLimits.windowStart} = ${windowStart} THEN ${pasteRateLimits.requestCount} + 1 ELSE 1 END`,
      },
    }).returning({ requestCount: pasteRateLimits.requestCount });
    if (rateLimit.requestCount > 8) return Response.json({ error: "Rate limit reached. Try again in an hour." }, { status: 429 });

    const now = new Date();
    const ttl = expiryMs[expiry];
    const paste = {
      id: randomToken(12), title, content, language, visibility,
      createdAt: now.toISOString(),
      expiresAt: ttl === null ? null : new Date(now.getTime() + ttl).toISOString(),
      deleteTokenHash: "", ipHash,
    };
    const deleteToken = randomToken(32);
    paste.deleteTokenHash = await sha256(deleteToken);
    const [created] = await db.insert(pastes).values(paste).returning();
    return Response.json({ paste: publicPaste(created), deleteToken }, { status: 201 });
  } catch {
    return Response.json({ error: "The paste could not be saved." }, { status: 503 });
  }
}
