-- 알을 그리는 새 · 데이터베이스
--
-- 표는 API에 드러나지 않는 al 스키마에 둔다. 바깥(브라우저)에서는 표를 직접 읽거나 쓸 수 없고,
-- public 스키마의 함수들만 부를 수 있다. 함수는 모두 초대 주소에 든 열쇠(k)를 받아야 일한다.
-- 열쇠는 32자리 무작위 값이라 짐작해서 맞힐 수 없다.

create schema if not exists al;
revoke all on schema al from public, anon, authenticated;

create table if not exists al.members (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique default replace(gen_random_uuid()::text, '-', ''),
  name        text not null check (char_length(name) between 1 and 12),
  parent_id   uuid references al.members(id) on delete cascade,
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
revoke all on all tables in schema al from public, anon, authenticated;

-- 이름 다듬기: 제어 문자를 빼고, 공백을 하나로 모은다
create or replace function al.clean_name(p text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[[:cntrl:]]', '', 'g'), '\s+', ' ', 'g'))
$$;
revoke all on function al.clean_name(text) from public, anon, authenticated;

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
                             'progress', me.progress, 'place', me.place, 'is_author', me.is_author),
    'inviter', case when inviter.id is null then null
                    else jsonb_build_object('id', inviter.id, 'name', inviter.name, 'is_author', inviter.is_author) end,
    'author_name', (select name from al.members where is_author),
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
               end
             ) order by m.created_at)
      from al.members m
      left join al.reviews r on r.member_id = m.id
      where not m.is_author and not m.hidden
        and (m.joined_at is not null or (me.joined_at is not null and m.parent_id = me.id))
    ), '[]'::jsonb)
  );
end $$;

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

-- ── 읽은 분량: 가장 멀리 읽은 자리만 남긴다 ────────────────────────────
create or replace function public.set_progress(p_key text, p_progress real) returns real
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
declare v real;
begin
  update al.members
     set progress = greatest(progress, least(1, greatest(0, coalesce(p_progress, 0))))
   where key = p_key and joined_at is not null and not hidden
  returning progress into v;
  if v is null then raise exception 'invalid_key'; end if;
  return v;
end $$;

-- ── 읽던 자리: 인쇄본 쪽 번호(0부터)로 남겨, 기기를 바꿔도 같은 자리에서 연다 ──
create or replace function public.save_place(p_key text, p_place int, p_progress real) returns real
language plpgsql security definer set search_path = al, pg_catalog, pg_temp as $$
declare v real;
begin
  update al.members
     set place = greatest(0, least(2000, coalesce(p_place, 0))),
         progress = greatest(progress, least(1, greatest(0, coalesce(p_progress, 0))))
   where key = p_key and joined_at is not null and not hidden
  returning progress into v;
  if v is null then raise exception 'invalid_key'; end if;
  return v;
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

-- ── 초대장 쓰기: 1부를 다 읽은 사람만, 이름 하나와 관계 하나 ──────────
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
  if not me.is_author and me.progress < 0.347 then raise exception 'not_yet'; end if;   -- 1부 끝(인쇄본 75쪽) = 76/219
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

-- ── 깨워 두기: 무료 요금제가 일주일 조용하면 멈추므로 이틀마다 한 줄을 쓴다 ──
create or replace function public.keepalive() returns timestamptz
language sql security definer set search_path = al, pg_catalog, pg_temp as $$
  update al.heartbeat set at = now(), beats = beats + 1 where id = 1 returning at
$$;

-- 바깥에서 부를 수 있는 것은 위의 함수들뿐이다
revoke all on function public.enter(text)                                from public;
revoke all on function public.join_universe(text, text)                  from public;
revoke all on function public.set_progress(text, real)                   from public;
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
grant execute on function public.set_progress(text, real)                to anon, authenticated;
grant execute on function public.create_invite(text, text, text)         to anon, authenticated;
grant execute on function public.revoke_invite(text, uuid)               to anon, authenticated;
grant execute on function public.save_review(text, text, text, boolean)  to anon, authenticated;
grant execute on function public.hide_member(text, uuid, boolean)        to anon, authenticated;
grant execute on function public.keepalive()                             to anon, authenticated;

-- 지은이 한 사람. 열쇠는 데이터베이스가 만들고, 이 파일에는 적히지 않는다.
insert into al.members (name, is_author, joined_at)
select '임희준', true, now()
where not exists (select 1 from al.members where is_author);
