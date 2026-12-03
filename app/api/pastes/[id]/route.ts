import { and, eq, gt, or, isNull } from "drizzle-orm";
import { getDb } from "../../../../db";
import { pastes } from "../../../../db/schema";

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const [paste] = await getDb().select({ id: pastes.id, title: pastes.title, content: pastes.content, language: pastes.language, visibility: pastes.visibility, createdAt: pastes.createdAt, expiresAt: pastes.expiresAt }).from(pastes).where(and(eq(pastes.id, id), or(isNull(pastes.expiresAt), gt(pastes.expiresAt, new Date().toISOString())))).limit(1);
    if (!paste) return Response.json({ error: "Paste not found or expired." }, { status: 404 });
    return Response.json({ paste });
  } catch {
    return Response.json({ error: "The paste service is temporarily unavailable." }, { status: 503 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const token = request.headers.get("X-Delete-Token");
    if (!token) return Response.json({ error: "X-Delete-Token is required." }, { status: 401 });
    const tokenHash = await sha256(token);
    const result = await getDb().delete(pastes).where(and(eq(pastes.id, id), eq(pastes.deleteTokenHash, tokenHash))).run();
    if (result.meta.changes === 0) return Response.json({ error: "Paste not found or token is invalid." }, { status: 404 });
    return Response.json({ deleted: true });
  } catch {
    return Response.json({ error: "The paste could not be deleted." }, { status: 503 });
  }
}
