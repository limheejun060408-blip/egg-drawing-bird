-- 2026-12-10: 읽은 쪽을 낱낱이 세기, 갸웃한 자리, 지은이 기록, 초대 없이 둘러보기
--
-- 이미 돌아가고 있는 데이터베이스에 한 번 넣는 고침이다. 새로 만드는 데이터베이스에는 schema.sql만 넣으면 된다.
-- 예전 화면(브라우저에 남아 있는 옛 파일)이 열려 있어도 계속 돌아가도록, 있던 함수의 이름과 꼴은 그대로 둔다.

-- 책의 생김새: 쪽 수와 1부의 마지막 쪽(인쇄본 쪽 번호, 0부터). 책을 다시 짜서 쪽이 바뀌면 여기만 고친다.
create or replace function al.book_pages() returns int
language sql immutable set search_path = pg_catalog, pg_temp as $$ select 219 $$;
create or replace function al.part1_last() returns int
language sql immutable set search_path = pg_catalog, pg_temp as $$ select 75 $$;
revoke all on function al.book_pages() from public, anon, authenticated;
revoke all on function al.part1_last() from public, anon, authenticated;

-- 읽은 쪽들. 차례와 상관없이 머물러 읽은 쪽을 모두 담는다.
alter table al.members add column if not exists pages smallint[] not null default '{}';

create or replace function al.merge_pages(a smallint[], b int[]) returns smallint[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(s.p::smallint order by s.p), '{}')
  from (select distinct u.p from unnest(coalesce(a, '{}')::int[] || coalesce(b, '{}')) as u(p)
         where u.p between 0 and al.book_pages() - 1) s
$$;
revoke all on function al.merge_pages(smallint[], int[]) from public, anon, authenticated;

-- 지금까지의 읽은 분량(앞에서부터 차례로 센 것)을 읽은 쪽들로 옮긴다
update al.members m
   set pages = al.merge_pages('{}', array(select generate_series(0, round(m.progress * al.book_pages())::int - 1)))
 where cardinality(m.pages) = 0 and m.progress > 0;

-- 예전 화면은 한 화면을 빨리 넘기면 그 뒤로는 아무리 읽어도 분량이 멈췄다. 그래서 읽던 자리가 센 분량보다 뒤에 있는 사람은
-- 읽던 자리 앞까지 읽은 것으로 쳐 준다. (읽던 자리의 쪽은 다시 펴서 머물면 세어진다.)
update al.members m
   set pages = al.merge_pages(m.pages, array(select generate_series(0, m.place - 1))),
       progress = least(1, greatest(m.progress,
                    cardinality(al.merge_pages(m.pages, array(select generate_series(0, m.place - 1))))::real / al.book_pages()))
 where m.joined_at is not null and m.place > cardinality(m.pages);

-- 한 사람을 지워도 그 아래로 이어진 사람들이 함께 지워지지 않게 한다(지우려면 숨기기를 쓴다)
alter table al.members drop constraint if exists members_parent_id_fkey;
alter table al.members add constraint members_parent_id_fkey
  foreign key (parent_id) references al.members(id) on delete restrict;

-- 갸웃한 자리: 읽다가 걸린 문단. 지은이와 남긴 사람만 본다.
create table if not exists al.marks (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references al.members(id) on delete cascade,
  k           int not null check (k between 0 and 5000),            -- 본문 블록 번호
  pg          smallint not null default 0,                          -- 인쇄본 쪽(0부터)
  quote       text not null check (char_length(quote) between 1 and 80),   -- 문단의 첫머리. 책을 고쳐 번호가 밀려도 찾을 수 있게
  note        text check (note is null or char_length(note) between 1 and 300),
  ver         text,                                                 -- 남길 때의 책 판
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (member_id, k)
);
alter table al.marks enable row level security;
revoke all on al.marks from public, anon, authenticated;

-- ── 들어오기 ─────────────────────────────────────────────────────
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

drop function if exists public.set_progress(text, real);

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
    'marks',   (select coalesce(jsonb_agg(to_jsonb(k) order by k.created_at), '[]'::jsonb) from al.marks k)
  );
end $$;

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
