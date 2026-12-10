-- 알을 그리는 새 · 데이터베이스
--
-- 새로 만드는 데이터베이스에 통째로 넣는 설계다. 이미 돌아가는 데이터베이스를 고칠 때는 migrations/ 의 파일을 차례로 넣는다.
--
-- 표는 API에 드러나지 않는 al 스키마에 둔다. 바깥(브라우저)에서는 표를 직접 읽거나 쓸 수 없고,
-- public 스키마의 함수들만 부를 수 있다. 함수는 초대 주소에 든 열쇠(k)를 받아야 일한다.
-- 열쇠 없이 부를 수 있는 것은 둘뿐이다: 이름 없는 우주의 모양을 주는 peek()과, 깨워 두는 keepalive().
-- 열쇠는 32자리 무작위 값이라 짐작해서 맞힐 수 없다.

create schema if not exists al;
revoke all on schema al from public, anon, authenticated;

create table if not exists al.members (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique default replace(gen_random_uuid()::text, '-', ''),
  name        text not null check (char_length(name) between 1 and 12),
  parent_id   uuid references al.members(id) on delete restrict,   -- 한 사람을 지워도 그 아래로 이어진 사람들이 함께 지워지지 않게. 지우는 대신 숨긴다(hidden)
  rel         text check (rel in ('family', 'friend', 'teacher', 'student')),
  is_author   boolean not null default false,
  progress    real not null default 0 check (progress between 0 and 1),
  joined_at   timestamptz,               -- null이면 아직 열리지 않은 초대
  hidden      boolean not null default false,
  created_at  timestamptz not null default now(),
  constraint member_shape check (
    (is_author and parent_id is null and rel is null)
    or (not is_author and parent_id is not null and rel is not null)
  )
);
-- 읽던 자리(인쇄본 쪽 번호, 0부터)
alter table al.members add column if not exists place smallint not null default 0;
-- 행성 표시. 지은이가 데이터베이스에서 직접 붙인다(사이트에서는 바꿀 수 없다)
alter table al.members add column if not exists mark text check (mark is null or mark in ('heart'));
-- 머물러 읽은 쪽들(인쇄본 쪽 번호, 0부터). 차례와 상관없이 담는다. progress는 이 쪽 수를 책의 쪽 수로 나눈 것이다
alter table al.members add column if not exists pages smallint[] not null default '{}';
create unique index if not exists members_one_author on al.members (is_author) where is_author;
create index if not exists members_parent on al.members (parent_id);

create table if not exists al.reviews (
  member_id   uuid primary key references al.members(id) on delete cascade,
  body        text check (body is null or char_length(body) between 1 and 600),
  url         text check (url is null or (url ~ '^https?://' and char_length(url) <= 500)),
  is_public   boolean not null default true,
  updated_at  timestamptz not null default now(),
  constraint review_has_something check (body is not null or url is not null)
);

-- 갸웃한 자리: 읽다가 걸린 문단. 지은이와 남긴 사람만 본다.
create table if not exists al.marks (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references al.members(id) on delete cascade,
  k           int not null check (k between 0 and 5000),            -- 본문 블록 번호
  pg          smallint not null default 0,                          -- 인쇄본 쪽(0부터)
  quote       text not null check (char_length(quote) between 1 and 80),   -- 문단의 첫머리. 책을 고쳐 번호가 밀려도 알아볼 수 있게
  note        text check (note is null or char_length(note) between 1 and 300),
  ver         text,                                                 -- 남길 때의 책 판
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (member_id, k)
);

-- 책의 무기(프레임)를 써 본 기록. 한 사람이 무기 하나마다 하나. 무기의 이름과 설명은 사이트(js/data.js의 Al.FRAMES)에 있다.
create table if not exists al.uses (
  member_id   uuid not null references al.members(id) on delete cascade,
  frame       text not null check (frame ~ '^[a-z]{2,16}$'),
  body        text check (body is null or char_length(body) between 1 and 600),
  url         text check (url is null or (url ~ '^https?://' and char_length(url) <= 500)),
  is_public   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (member_id, frame),
  constraint use_has_something check (body is not null or url is not null)
);

-- 깨워 두기용 한 줄짜리 표. 이틀마다 바깥에서 한 번씩 쓴다.
create table if not exists al.heartbeat (
  id     int primary key default 1 check (id = 1),
  at     timestamptz not null default now(),
  beats  bigint not null default 0
);
insert into al.heartbeat default values on conflict do nothing;

alter table al.members   enable row level security;
alter table al.reviews   enable row level security;
alter table al.heartbeat enable row level security;
alter table al.marks     enable row level security;
alter table al.uses      enable row level security;
revoke all on all tables in schema al from public, anon, authenticated;

-- 이름 다듬기: 제어 문자를 빼고, 공백을 하나로 모은다
create or replace function al.clean_name(p text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[[:cntrl:]]', '', 'g'), '\s+', ' ', 'g'))
$$;
revoke all on function al.clean_name(text) from public, anon, authenticated;

-- 책의 생김새: 쪽 수와 1부의 마지막 쪽(인쇄본 쪽 번호, 0부터). 책을 다시 짜서 쪽이 바뀌면 여기와 js/data.js를 함께 고친다.
create or replace function al.book_pages() returns int
language sql immutable set search_path = pg_catalog, pg_temp as $$ select 219 $$;
create or replace function al.part1_last() returns int
language sql immutable set search_path = pg_catalog, pg_temp as $$ select 75 $$;
revoke all on function al.book_pages() from public, anon, authenticated;
revoke all on function al.part1_last() from public, anon, authenticated;

-- 읽은 쪽들에 새로 읽은 쪽을 더한다(겹치는 것과 책 밖의 쪽은 버린다)
create or replace function al.merge_pages(a smallint[], b int[]) returns smallint[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(s.p::smallint order by s.p), '{}')
  from (select distinct u.p from unnest(coalesce(a, '{}')::int[] || coalesce(b, '{}')) as u(p)
         where u.p between 0 and al.book_pages() - 1) s
$$;
revoke all on function al.merge_pages(smallint[], int[]) from public, anon, authenticated;

-- 무기 이름표. 사이트의 Al.FRAMES와 같아야 한다. 무기를 더하면 여기와 data.js를 함께 고친다.
create or replace function al.frame_ids() returns text[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select array['window', 'meaning', 'distance', 'purpose', 'dimension', 'words', 'price', 'waypoint', 'mass']
$$;
revoke all on function al.frame_ids() from public, anon, authenticated;

-- 보는 사람에게 보여도 되는 꼴로 한 사람의 무기 기록들을 묶는다
create or replace function al.uses_for(p_member uuid, p_viewer uuid, p_viewer_author boolean) returns jsonb
language sql stable set search_path = al, pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(
           case when u.is_public or u.member_id = p_viewer or p_viewer_author
                then jsonb_build_object('f', u.frame, 'body', u.body, 'url', u.url, 'public', u.is_public)
                else jsonb_build_object('f', u.frame, 'public', false) end
           order by u.updated_at), '[]'::jsonb)
  from al.uses u where u.member_id = p_member
$$;
revoke all on function al.uses_for(uuid, uuid, boolean) from public, anon, authenticated;

-- ── 들어오기: 열쇠 하나로 지금의 우주를 받는다 ─────────────────────────
create or replace function public.enter(p_key text) returns jsonb
language plpgsql stable security definer set search_path = al, pg_catalog, pg_temp as $$
declare
  me al.members;
  inviter al.members;
  v_author uuid;
begin
  if p_key is null or char_length(p_key) <> 32 then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into me from al.members where key = p_key and not hidden;
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  select id into v_author from al.members where is_author;
  if me.parent_id is not null then
    select * into inviter from al.members where id = me.parent_id;
  end if;

  return jsonb_build_object(
    'status', case when me.joined_at is null then 'invited' else 'in' end,
    'author', v_author,
    'me', jsonb_build_object('id', me.id, 'name', me.name, 'rel', me.rel, 'parent', me.parent_id,
                             'progress', me.progress, 'place', me.place, 'is_author', me.is_author,
                             'pages', to_jsonb(me.pages),
                             'marks', coalesce((
                               select jsonb_agg(jsonb_build_object('k', k.k, 'pg', k.pg, 'quote', k.quote, 'note', k.note) order by k.k)
                               from al.marks k where k.member_id = me.id), '[]'::jsonb)),
    'inviter', case when inviter.id is null then null
                    else jsonb_build_object('id', inviter.id, 'name', inviter.name, 'is_author', inviter.is_author) end,
    'author_name', (select name from al.members where is_author),
    'author_uses', case when me.joined_at is null then '[]'::jsonb else al.uses_for(v_author, me.id, me.is_author) end,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'name', m.name, 'parent', m.parent_id, 'rel', m.rel, 'progress', m.progress,
               'pending', m.joined_at is null,
               'mark', m.mark,
               'review', case
                 when r.member_id is null then null
                 when r.is_public or m.id = me.id or me.is_author
                   then jsonb_build_object('body', r.body, 'url', r.url, 'public', r.is_public)
                 else jsonb_build_object('public', false)
               end,
               'uses', case when m.joined_at is null or me.joined_at is null then '[]'::jsonb
                            else al.uses_for(m.id, me.id, me.is_author) end
             ) order by m.created_at)
      from al.members m
      left join al.reviews r on r.member_id = m.id
      where not m.is_author and not m.hidden
        and (m.joined_at is not null or (me.joined_at is not null and m.parent_id = me.id))
    ), '[]'::jsonb)
  );
end $$;

-- ── 초대 없이 둘러보기: 이름도 감상도 없이, 우주의 모양만 ───────────────
create or replace function public.peek() returns jsonb
language sql stable security definer set search_path = al, pg_catalog, pg_temp as $$
  select jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', 'p' || substr(md5(m.id::text), 1, 12),
               'parent', case when p.is_author then 'author' else 'p' || substr(md5(p.id::text), 1, 12) end,
               'rel', m.rel, 'progress', m.progress,
               'review', exists (select 1 from al.reviews r where r.member_id = m.id)
             ) order by m.created_at)
      from al.members m
      join al.members p on p.id = m.parent_id
      where not m.is_author and not m.hidden and m.joined_at is not null
    ), '[]'::jsonb)
  )
$$;

-- ── 이어지기: 초대장을 열고 이름을 적는다 ─────────────────────────────
create or replace function public.join_universe(p_key text, p_name text) returns jsonb
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
declare
  v_name text := al.clean_name(p_name);
  n int;
begin
  if char_length(v_name) not between 1 and 12 then raise exception 'bad_name'; end if;
  update al.members set name = v_name, joined_at = now()
   where key = p_key and joined_at is null and not hidden and not is_author;
  get diagnostics n = row_count;
  if n = 0 and not exists (select 1 from al.members where key = p_key and joined_at is not null and not hidden) then
    raise exception 'invalid_key';
  end if;
  return jsonb_build_object('status', 'in');
end $$;

-- ── 읽은 쪽과 읽던 자리 ─────────────────────────────────────────────
create or replace function public.save_read(p_key text, p_place int, p_pages int[]) returns real
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
declare v real;
begin
  if p_pages is not null and cardinality(p_pages) > 2000 then raise exception 'bad_pages'; end if;
  update al.members m
     set place = greatest(0, least(2000, coalesce(p_place, m.place))),
         pages = al.merge_pages(m.pages, p_pages),
         progress = least(1, greatest(m.progress, cardinality(al.merge_pages(m.pages, p_pages))::real / al.book_pages()))
   where m.key = p_key and m.joined_at is not null and not m.hidden
  returning m.progress into v;
  if v is null then raise exception 'invalid_key'; end if;
  return v;
end $$;

-- 예전 화면이 아직 열려 있을 때를 위해 남겨 둔다: 앞에서부터 그만큼 읽은 것으로 옮겨 적는다
create or replace function public.save_place(p_key text, p_place int, p_progress real) returns real
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
begin
  return public.save_read(p_key, p_place,
    array(select generate_series(0, round(least(1, greatest(0, coalesce(p_progress, 0))) * al.book_pages())::int - 1)));
end $$;

-- ── 책 파일을 내줄지: 책 함수(Edge Function)만 부른다. 브라우저는 부를 수 없다 ──
create or replace function public.book_access(p_key text) returns text
language sql stable security definer set search_path = al, pg_catalog, pg_temp as $$
  select case when is_author then 'author' else 'reader' end
    from al.members where key = p_key and joined_at is not null and not hidden
$$;

-- 책 파일은 공개되지 않는 보관함에 둔다. 정책이 없으니 책 함수(서비스 키)만 읽고 쓴다.
insert into storage.buckets (id, name, public, file_size_limit)
values ('book', 'book', false, 26214400)
on conflict (id) do nothing;

-- ── 초대장 쓰기: 1부의 쪽을 모두 읽은 사람만 ───────────────────────────
create or replace function public.create_invite(p_key text, p_name text, p_rel text) returns jsonb
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
declare
  me al.members;
  v_name text := al.clean_name(p_name);
  v_pending int;
  v_id uuid;
  v_new_key text;
begin
  select * into me from al.members where key = p_key and joined_at is not null and not hidden;
  if not found then raise exception 'invalid_key'; end if;
  if not me.is_author
     and (select count(*) from unnest(me.pages) as u(p) where u.p <= al.part1_last()) < al.part1_last() + 1
  then raise exception 'not_yet'; end if;
  if p_rel is null or p_rel not in ('family', 'friend', 'teacher', 'student') then raise exception 'bad_rel'; end if;
  if char_length(v_name) not between 1 and 12 then raise exception 'bad_name'; end if;
  select count(*) into v_pending from al.members where parent_id = me.id and joined_at is null;
  if v_pending >= (case when me.is_author then 200 else 10 end) then raise exception 'too_many'; end if;

  insert into al.members (name, parent_id, rel) values (v_name, me.id, p_rel)
  returning id, key into v_id, v_new_key;
  return jsonb_build_object('id', v_id, 'key', v_new_key);
end $$;

-- ── 초대 거두기: 아직 열리지 않은 내 초대만 ────────────────────────────
create or replace function public.revoke_invite(p_key text, p_id uuid) returns boolean
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
declare n int;
begin
  delete from al.members
   where id = p_id and joined_at is null
     and parent_id = (select id from al.members where key = p_key and joined_at is not null and not hidden);
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- ── 감상 남기기 ────────────────────────────────────────────────────
create or replace function public.save_review(p_key text, p_body text, p_url text, p_public boolean) returns jsonb
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
declare
  me al.members;
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
begin
  select * into me from al.members where key = p_key and joined_at is not null and not hidden;
  if not found then raise exception 'invalid_key'; end if;
  if v_body is null and v_url is null then raise exception 'empty'; end if;
  if v_url is not null and v_url !~ '^https?://' then raise exception 'bad_url'; end if;
  insert into al.reviews (member_id, body, url, is_public, updated_at)
  values (me.id, v_body, v_url, coalesce(p_public, true), now())
  on conflict (member_id) do update
    set body = excluded.body, url = excluded.url, is_public = excluded.is_public, updated_at = now();
  return jsonb_build_object('body', v_body, 'url', v_url, 'public', coalesce(p_public, true));
end $$;

-- ── 무기를 써 본 기록 남기기·지우기 ─────────────────────────────────────
create or replace function public.save_use(p_key text, p_frame text, p_body text, p_url text, p_public boolean) returns jsonb
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
declare
  me al.members;
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
begin
  select * into me from al.members where key = p_key and joined_at is not null and not hidden;
  if not found then raise exception 'invalid_key'; end if;
  if p_frame is null or not (p_frame = any (al.frame_ids())) then raise exception 'bad_frame'; end if;
  if v_body is null and v_url is null then raise exception 'empty_use'; end if;
  if v_body is not null and char_length(v_body) > 600 then raise exception 'long_use'; end if;
  if v_url is not null and (v_url !~ '^https?://' or char_length(v_url) > 500) then raise exception 'bad_url'; end if;
  insert into al.uses (member_id, frame, body, url, is_public)
  values (me.id, p_frame, v_body, v_url, coalesce(p_public, true))
  on conflict (member_id, frame) do update
    set body = excluded.body, url = excluded.url, is_public = excluded.is_public, updated_at = now();
  return jsonb_build_object('f', p_frame, 'body', v_body, 'url', v_url, 'public', coalesce(p_public, true));
end $$;

create or replace function public.remove_use(p_key text, p_frame text) returns boolean
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
declare n int;
begin
  delete from al.uses
   where frame = p_frame
     and member_id = (select id from al.members where key = p_key and joined_at is not null and not hidden);
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- ── 지은이만: 장난으로 들어온 이름 숨기기 ───────────────────────────────
create or replace function public.hide_member(p_key text, p_id uuid, p_hidden boolean) returns boolean
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
declare n int;
begin
  if not exists (select 1 from al.members where key = p_key and is_author) then raise exception 'not_author'; end if;
  update al.members set hidden = coalesce(p_hidden, true) where id = p_id and not is_author;
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- ── 갸웃한 자리 남기기·지우기 ─────────────────────────────────────────
create or replace function public.save_mark(p_key text, p_k int, p_pg int, p_quote text, p_note text, p_ver text) returns jsonb
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
declare
  me al.members;
  v_quote text := left(btrim(regexp_replace(coalesce(p_quote, ''), '\s+', ' ', 'g')), 80);
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  n int;
begin
  select * into me from al.members where key = p_key and joined_at is not null and not hidden;
  if not found then raise exception 'invalid_key'; end if;
  if p_k is null or p_k < 0 or p_k > 5000 or char_length(v_quote) < 1 then raise exception 'bad_mark'; end if;
  if v_note is not null and char_length(v_note) > 300 then raise exception 'long_note'; end if;
  select count(*) into n from al.marks where member_id = me.id and k <> p_k;
  if n >= 300 then raise exception 'many_marks'; end if;
  insert into al.marks (member_id, k, pg, quote, note, ver)
  values (me.id, p_k, greatest(0, least(al.book_pages() - 1, coalesce(p_pg, 0))), v_quote, v_note, left(p_ver, 60))
  on conflict (member_id, k) do update
    set pg = excluded.pg, quote = excluded.quote, note = excluded.note, ver = excluded.ver, updated_at = now();
  return jsonb_build_object('k', p_k, 'pg', coalesce(p_pg, 0), 'quote', v_quote, 'note', v_note);
end $$;

create or replace function public.remove_mark(p_key text, p_k int) returns boolean
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
declare n int;
begin
  delete from al.marks
   where k = p_k
     and member_id = (select id from al.members where key = p_key and joined_at is not null and not hidden);
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- ── 지은이만: 기록 전체(초대 주소의 열쇠 포함). 내려받아 보관하고, 주소를 잃은 사람에게 다시 찾아 준다 ──
create or replace function public.author_export(p_key text) returns jsonb
language plpgsql stable security definer set search_path = al, pg_catalog, pg_temp as $$
begin
  if p_key is null or not exists (select 1 from al.members where key = p_key and is_author) then
    raise exception 'not_author';
  end if;
  return jsonb_build_object(
    'at', now(), 'book_pages', al.book_pages(), 'part1_last', al.part1_last(),
    'members', (select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at), '[]'::jsonb) from al.members m),
    'reviews', (select coalesce(jsonb_agg(to_jsonb(r) order by r.updated_at), '[]'::jsonb) from al.reviews r),
    'marks',   (select coalesce(jsonb_agg(to_jsonb(k) order by k.created_at), '[]'::jsonb) from al.marks k),
    'uses',    (select coalesce(jsonb_agg(to_jsonb(u) order by u.updated_at), '[]'::jsonb) from al.uses u)
  );
end $$;

-- ── 깨워 두기: 무료 요금제가 일주일 조용하면 멈추므로 이틀마다 한 줄을 쓴다 ──
create or replace function public.keepalive() returns timestamptz
language sql security definer set search_path = al, pg_catalog, pg_temp as $$
  update al.heartbeat set at = now(), beats = beats + 1 where id = 1 returning at
$$;

-- 바깥에서 부를 수 있는 것은 위의 함수들뿐이다
revoke all on function public.enter(text)                                from public;
revoke all on function public.join_universe(text, text)                  from public;
revoke all on function public.create_invite(text, text, text)            from public;
revoke all on function public.revoke_invite(text, uuid)                  from public;
revoke all on function public.save_review(text, text, text, boolean)     from public;
revoke all on function public.hide_member(text, uuid, boolean)           from public;
revoke all on function public.keepalive()                                from public;
revoke all on function public.save_place(text, int, real)                from public;
revoke all on function public.book_access(text)                          from public, anon, authenticated;
grant execute on function public.save_place(text, int, real)             to anon, authenticated;
grant execute on function public.book_access(text)                       to service_role;
grant execute on function public.enter(text)                             to anon, authenticated;
grant execute on function public.join_universe(text, text)               to anon, authenticated;
grant execute on function public.create_invite(text, text, text)         to anon, authenticated;
grant execute on function public.revoke_invite(text, uuid)               to anon, authenticated;
grant execute on function public.save_review(text, text, text, boolean)  to anon, authenticated;
grant execute on function public.hide_member(text, uuid, boolean)        to anon, authenticated;
grant execute on function public.keepalive()                             to anon, authenticated;

revoke all on function public.peek()                                           from public;
revoke all on function public.save_read(text, int, int[])                      from public;
revoke all on function public.save_mark(text, int, int, text, text, text)      from public;
revoke all on function public.remove_mark(text, int)                           from public;
revoke all on function public.author_export(text)                              from public;
grant execute on function public.peek()                                        to anon, authenticated;
grant execute on function public.save_read(text, int, int[])                   to anon, authenticated;
grant execute on function public.save_mark(text, int, int, text, text, text)   to anon, authenticated;
grant execute on function public.remove_mark(text, int)                        to anon, authenticated;
grant execute on function public.author_export(text)                           to anon, authenticated;

revoke all on function public.save_use(text, text, text, text, boolean)        from public;
revoke all on function public.remove_use(text, text)                           from public;
grant execute on function public.save_use(text, text, text, text, boolean)     to anon, authenticated;
grant execute on function public.remove_use(text, text)                        to anon, authenticated;

-- 지은이 한 사람. 열쇠는 데이터베이스가 만들고, 이 파일에는 적히지 않는다.
insert into al.members (name, is_author, joined_at)
select '임희준', true, now()
where not exists (select 1 from al.members where is_author);
