// 알을 그리는 새 · 책 함수
//
// 책 파일(본문 자료, 인쇄본, 그림)은 공개되지 않는 보관함 'book'에 있다.
// 이 함수만 서비스 키로 그 보관함을 열 수 있다.
//
//   POST {key}                 → 이어진 사람이면 잠깐 쓸 수 있는 파일 주소들을 돌려준다
//   PUT ?path=...  x-al-key    → 지은이 열쇠일 때만 책 파일을 올린다(책을 고쳐 다시 올릴 때)
//
// 배포할 때 JWT 확인은 끈다(verify_jwt = false). 열쇠 확인은 이 함수가 직접 한다.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

const BUCKET = "book";
const KEY = /^[0-9a-f]{32}$/;
const PATH = /^(book\.json|book\.pdf|img\/[a-z0-9][a-z0-9-]{0,40}\.webp)$/;
const TYPES: Record<string, string> = { json: "application/json", pdf: "application/pdf", webp: "image/webp" };
const TTL = 60 * 60 * 24 * 7; // 주소는 일주일 동안 쓸 수 있다. 내용은 브라우저가 따로 보관한다.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, x-al-key, apikey, authorization, x-client-info",
  "Access-Control-Max-Age": "86400",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function roleOf(key: unknown): Promise<string | null> {
  if (typeof key !== "string" || !KEY.test(key)) return null;
  const { data, error } = await db.rpc("book_access", { p_key: key });
  if (error) throw error;
  return (data as string | null) ?? null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      if (!(await roleOf(body?.key))) return reply({ error: "invalid_key" }, 403);

      const { data: top, error: e1 } = await db.storage.from(BUCKET).list("", { limit: 100 });
      if (e1) throw e1;
      const manifest = top?.find((f) => f.name === "book.json");
      if (!manifest) return reply({ error: "no_book" }, 404);
      const { data: imgs, error: e2 } = await db.storage.from(BUCKET).list("img", { limit: 500 });
      if (e2) throw e2;

      const paths = ["book.json", "book.pdf", ...(imgs ?? []).filter((f) => f.name.endsWith(".webp")).map((f) => "img/" + f.name)];
      const { data: signed, error: e3 } = await db.storage.from(BUCKET).createSignedUrls(paths, TTL);
      if (e3) throw e3;
      const url: Record<string, string> = {};
      for (const s of signed ?? []) if (s.path && s.signedUrl) url[s.path] = s.signedUrl;
      // 판(版): 본문 자료를 마지막으로 올린 때. 바뀌면 브라우저가 보관한 책을 새로 받는다.
      const ver = String(manifest.updated_at ?? manifest.created_at ?? "1");
      return reply({ ver, url });
    }

    if (req.method === "PUT") {
      if ((await roleOf(req.headers.get("x-al-key"))) !== "author") return reply({ error: "not_author" }, 403);
      const path = new URL(req.url).searchParams.get("path") ?? "";
      if (!PATH.test(path)) return reply({ error: "bad_path" }, 400);
      const bytes = new Uint8Array(await req.arrayBuffer());
      if (!bytes.length) return reply({ error: "empty" }, 400);
      const { error } = await db.storage.from(BUCKET).upload(path, bytes, {
        upsert: true,
        contentType: TYPES[path.split(".").pop()!],
        cacheControl: "604800",
      });
      if (error) throw error;
      return reply({ ok: true, path, size: bytes.length });
    }

    return reply({ error: "method" }, 405);
  } catch (e) {
    console.error(e);
    return reply({ error: "server" }, 500);
  }
});
