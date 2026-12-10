-- 2026-12-11: 책의 무기(프레임)를 써 본 기록
--
-- 20261210_read_pages_marks_guest.sql 다음에 넣는다. 새로 만드는 데이터베이스에는 schema.sql만 넣으면 된다.
-- 무기의 이름과 설명은 사이트(js/data.js의 Al.FRAMES)에 있고, 여기에는 무기의 이름표(영문 id)만 둔다.

-- 무기 이름표. 사이트의 Al.FRAMES와 같아야 한다. 무기를 더하면 여기와 data.js를 함께 고친다.
create or replace function al.frame_ids() returns text[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select array['window', 'meaning', 'distance', 'purpose', 'dimension', 'words', 'price', 'waypoint', 'mass']
$$;
revoke all on function al.frame_ids() from public, anon, authenticated;

-- 한 사람이 무기 하나마다 기록 하나. 감상처럼 글이나 다른 곳에 쓴 글의 주소를 남기고, 누가 읽을지 고른다.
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
alter table al.uses enable row level security;
revoke all on al.uses from public, anon, authenticated;

-- 보는 사람(me)에게 보여도 되는 꼴로 한 사람의 기록들을 묶는다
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

-- ── 들어오기: 사람마다 무기 기록(uses)을, 지은이가 남긴 것은 author_uses로 함께 준다 ──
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

-- ── 지은이만: 기록 전체에 무기 기록도 담는다 ─────────────────────────────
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

revoke all on function public.save_use(text, text, text, text, boolean)   from public;
revoke all on function public.remove_use(text, text)                      from public;
grant execute on function public.save_use(text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.remove_use(text, text)                    to anon, authenticated;
