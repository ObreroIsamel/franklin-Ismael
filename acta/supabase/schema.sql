-- ============================================================
-- ACTA · Esquema de base de datos (Supabase / Postgres)
-- Ejecutar completo en: Supabase → SQL Editor → New query → Run
-- ============================================================

-- ---------- PERFILES ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Cada usuario crea/edita su propio perfil; los nombres son visibles
-- para cualquier usuario autenticado (para mostrar autores en el equipo).
create policy "profiles_select" on public.profiles
  for select to authenticated using (true);
create policy "profiles_insert" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "profiles_update" on public.profiles
  for update to authenticated using (id = auth.uid());

-- Crear el perfil automáticamente al registrarse
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- EQUIPOS ----------
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique default upper(substr(md5(random()::text), 1, 8)),
  owner uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member',   -- 'owner' | 'member'
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

alter table public.teams enable row level security;
alter table public.team_members enable row level security;

create or replace function public.is_team_member(t uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members where team_id = t and user_id = auth.uid());
$$;

create policy "teams_select" on public.teams
  for select to authenticated
  using (owner = auth.uid() or public.is_team_member(id));
create policy "teams_insert" on public.teams
  for insert to authenticated with check (owner = auth.uid());
create policy "teams_update" on public.teams
  for update to authenticated using (owner = auth.uid());
create policy "teams_delete" on public.teams
  for delete to authenticated using (owner = auth.uid());

create policy "team_members_select" on public.team_members
  for select to authenticated using (public.is_team_member(team_id));
create policy "team_members_delete_self_or_owner" on public.team_members
  for delete to authenticated
  using (user_id = auth.uid()
         or exists (select 1 from teams t where t.id = team_id and t.owner = auth.uid()));
-- El alta de miembros se hace con la función join_team_with_code (security definer),
-- salvo el dueño que se agrega a sí mismo al crear el equipo.
create policy "team_members_insert_owner_self" on public.team_members
  for insert to authenticated
  with check (user_id = auth.uid()
              and exists (select 1 from teams t where t.id = team_id and t.owner = auth.uid()));

-- Unirse a un equipo con código de invitación (evita exponer códigos vía RLS)
create or replace function public.join_team_with_code(code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare t_id uuid;
begin
  select id into t_id from teams where invite_code = upper(trim(code));
  if t_id is null then
    raise exception 'Código de invitación no válido';
  end if;
  insert into team_members (team_id, user_id, role)
  values (t_id, auth.uid(), 'member')
  on conflict do nothing;
  return t_id;
end; $$;

-- ---------- REUNIONES ----------
create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users (id) on delete cascade default auth.uid(),
  team_id uuid references public.teams (id) on delete set null,
  shared boolean not null default false,     -- visible para el equipo
  title text not null default 'Reunión sin título',
  status text not null default 'planned',    -- planned | uploading | transcribing | summarizing | ready | error
  scheduled_at timestamptz,
  created_at timestamptz not null default now(),
  duration_secs integer,
  source text not null default 'recording',  -- recording | upload
  prep jsonb,        -- {objective, attendees:[], agenda:[], expected:[]}
  audio_path text,   -- ruta en el bucket "audios": <meeting_id>/audio.<ext>
  transcript_id text,        -- id del trabajo en AssemblyAI
  transcript jsonb,  -- {language, utterances:[{s,'t0',t1,text}]}
  speakers jsonb,    -- {"A":"Franklin","B":"Ricardo"}
  summary jsonb,     -- {resumen, acuerdos:[], tareas:[{texto,responsable,fecha}], pendientes:[], comparacion}
  error text
);

create index if not exists meetings_owner_idx on public.meetings (owner, created_at desc);
create index if not exists meetings_team_idx on public.meetings (team_id) where shared;

alter table public.meetings enable row level security;

create or replace function public.can_view_meeting(m_owner uuid, m_shared boolean, m_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select m_owner = auth.uid()
      or (m_shared and m_team is not null
          and exists (select 1 from team_members where team_id = m_team and user_id = auth.uid()));
$$;

create policy "meetings_select" on public.meetings
  for select to authenticated using (public.can_view_meeting(owner, shared, team_id));
create policy "meetings_insert" on public.meetings
  for insert to authenticated with check (owner = auth.uid());
create policy "meetings_update" on public.meetings
  for update to authenticated using (owner = auth.uid());
create policy "meetings_delete" on public.meetings
  for delete to authenticated using (owner = auth.uid());

-- ---------- CHAT ----------
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  role text not null,             -- 'user' | 'assistant'
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_meeting_idx on public.chat_messages (meeting_id, created_at);

alter table public.chat_messages enable row level security;

create policy "chat_select" on public.chat_messages
  for select to authenticated
  using (exists (select 1 from meetings m where m.id = meeting_id
                 and public.can_view_meeting(m.owner, m.shared, m.team_id)));
create policy "chat_insert" on public.chat_messages
  for insert to authenticated
  with check (user_id = auth.uid()
              and exists (select 1 from meetings m where m.id = meeting_id
                          and public.can_view_meeting(m.owner, m.shared, m.team_id)));

-- ---------- ALMACENAMIENTO (audios) ----------
insert into storage.buckets (id, name, public)
values ('audios', 'audios', false)
on conflict (id) do nothing;

-- Ruta esperada: <meeting_id>/audio.<ext>
create or replace function public.can_touch_audio(object_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from meetings m
    where m.id::text = (storage.foldername(object_name))[1]
      and public.can_view_meeting(m.owner, m.shared, m.team_id)
  );
$$;

create policy "audios_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'audios' and public.can_touch_audio(name));
create policy "audios_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'audios'
              and exists (select 1 from public.meetings m
                          where m.id::text = (storage.foldername(name))[1]
                            and m.owner = auth.uid()));
create policy "audios_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'audios'
         and exists (select 1 from public.meetings m
                     where m.id::text = (storage.foldername(name))[1]
                       and m.owner = auth.uid()));
