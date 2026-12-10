// 알을 그리는 새 · 책 함수
//
// 책 파일(본문 자료, 인쇄본, 그림)은 공개되지 않는 보관함 'book'에 있다.
// 이 함수만 서비스 키로 그 보관함을 열 수 있다.
//
//   POST {key}                 → 이어진 사람이면 잠깐 쓸 수 있는 파일 주소들(본문 자료와 그림)을 돌려준다
//   POST {}                    → 열쇠 없이 온 사람에게는 프롤로그까지만 추린 본문과, 거기 쓰인 그림의 주소만 돌려준다
//   PUT ?path=...  x-al-key    → 지은이 열쇠일 때만 책 파일을 올린다(책을 고쳐 다시 올릴 때)
//
// 인쇄본(book.pdf)의 주소는 누구에게도 내주지 않는다. 사이트는 본문 자료를 다시 흘려 보여 주므로 인쇄본을 쓰지 않는데,
// 주소를 내주면 책 한 권이 파일 하나로 통째로 나갈 수 있다. (사이트에서 인쇄본 보기를 다시 켜려면 여기서 함께 내주어야 한다.)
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
const IMG = /^[a-z0-9][a-z0-9-]{0,40}\.webp$/;
const TYPES: Record<string, string> = { json: "application/json", pdf: "application/pdf", webp: "image/webp" };
const TTL = 60 * 60 * 24 * 7; // 주소는 일주일 동안 쓸 수 있다. 내용은 브라우저가 따로 보관한다.
const TTL_PREVIEW = 60 * 60 * 24; // 둘러보는 사람에게 주는 그림 주소는 하루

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

// ── 프롤로그까지만 추린 책 ─────────────────────────────────────────────
// 차례에서 '프롤로그' 다음에 오는 첫 큰 마디(1부)의 쪽이 문턱이다. 그 앞의 본문만 남기고, 차례는 제목만 남긴다.
// 책을 다시 올려 판이 바뀔 때까지는 한 번 만든 것을 다시 쓴다.
type Block = { t: string; pg: number; src?: string };
type Toc = { pg: number; lv: number; x: string };
let previewOf: { ver: string; book: unknown; imgs: string[] } | null = null;

async function preview(ver: string) {
  if (previewOf?.ver === ver) return previewOf;
  const { data, error } = await db.storage.from(BUCKET).download("book.json");
  if (error) throw error;
  const full = JSON.parse(await data.text());
  const toc: Toc[] = Array.isArray(full.toc) ? full.toc : [];
  const at = toc.findIndex((t) => t.lv === 0 && String(t.x).startsWith("프롤로그"));
  const next = at < 0 ? undefined : toc.slice(at + 1).find((t) => t.lv === 0);
  const cut = next ? Number(next.pg) : 0;
  if (!(cut > 0)) return null;
  const blocks: Block[] = (full.blocks as Block[]).filter((b) => b.pg < cut && b.t !== "back");
  const imgs = [...new Set(blocks.map((b) => b.src).filter((s): s is string => typeof s === "string" && IMG.test(s)))];
  previewOf = {
    ver,
    imgs: imgs.map((s) => "img/" + s),
    book: {
      v: full.v, title: full.title, pages: full.pages, preview: cut,
      cover: { front: full.cover?.front ?? null },
      blocks,
      toc: toc.map((t) => ({ pg: t.pg, lv: t.lv, x: t.x })),
    },
  };
  return previewOf;
}

async function sign(paths: string[], ttl: number) {
  const url: Record<string, string> = {};
  if (!paths.length) return url;
  const { data: signed, error } = await db.storage.from(BUCKET).createSignedUrls(paths, ttl);
  if (error) throw error;
  for (const s of signed ?? []) if (s.path && s.signedUrl) url[s.path] = s.signedUrl;
  return url;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const asked = body?.key != null && body.key !== "";
      const role = asked ? await roleOf(body.key) : null;
      if (asked && !role) return reply({ error: "invalid_key" }, 403);

      const { data: top, error: e1 } = await db.storage.from(BUCKET).list("", { limit: 100 });
      if (e1) throw e1;
      const manifest = top?.find((f) => f.name === "book.json");
      if (!manifest) return reply({ error: "no_book" }, 404);
      // 판(版): 본문 자료를 마지막으로 올린 때. 바뀌면 브라우저가 보관한 책을 새로 받는다.
      const ver = String(manifest.updated_at ?? manifest.created_at ?? "1");

      if (!role) {
        const p = await preview(ver);
        if (!p) return reply({ error: "no_preview" }, 404);
        return reply({ ver: ver + "~p", preview: true, book: p.book, url: await sign(p.imgs, TTL_PREVIEW) });
      }

      const { data: imgs, error: e2 } = await db.storage.from(BUCKET).list("img", { limit: 500 });
      if (e2) throw e2;
      const paths = ["book.json", ...(imgs ?? []).filter((f) => f.name.endsWith(".webp")).map((f) => "img/" + f.name)];
      return reply({ ver, url: await sign(paths, TTL) });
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
