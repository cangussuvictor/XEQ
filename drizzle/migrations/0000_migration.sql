create table public.cirurgias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  codigo text not null,
  paciente text not null,
  convenio text not null default '',
  procedimento text not null,
  cirurgiao text not null default '',
  anestesista text not null default '',
  data date not null default current_date,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.cirurgias to authenticated;
grant all on public.cirurgias to service_role;
alter table public.cirurgias enable row level security;
create policy "dono le" on public.cirurgias for select to authenticated using (user_id = (select auth.uid()));
create policy "dono cria" on public.cirurgias for insert to authenticated with check (user_id = (select auth.uid()));
create policy "dono altera" on public.cirurgias for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dono apaga" on public.cirurgias for delete to authenticated using (user_id = (select auth.uid()));
create index on public.cirurgias (user_id, data desc);

create table public.registros (
  id uuid primary key default gen_random_uuid(),
  cirurgia_id uuid not null references public.cirurgias(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  descricao text not null,
  categoria text not null,
  preco_unit numeric not null default 0,
  esperado text[] not null default '{}',
  qtd jsonb not null default '{}'::jsonb,
  etiqueta_lote text,
  etiqueta_serie text,
  etiqueta_registro text,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.registros to authenticated;
grant all on public.registros to service_role;
alter table public.registros enable row level security;
create policy "dono le" on public.registros for select to authenticated using (user_id = (select auth.uid()));
create policy "dono cria" on public.registros for insert to authenticated with check (user_id = (select auth.uid()) and cirurgia_id in (select id from public.cirurgias where user_id = (select auth.uid())));
create policy "dono altera" on public.registros for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "dono apaga" on public.registros for delete to authenticated using (user_id = (select auth.uid()));
create index on public.registros (cirurgia_id);
create index on public.registros (user_id);

create table public.conferencias_etiqueta (
  id uuid primary key default gen_random_uuid(),
  registro_id uuid not null references public.registros(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  lote text not null default '',
  serie text not null default '',
  registro_anvisa text not null default '',
  confere boolean not null,
  created_at timestamptz not null default now()
);
grant select, insert, delete on public.conferencias_etiqueta to authenticated;
grant all on public.conferencias_etiqueta to service_role;
alter table public.conferencias_etiqueta enable row level security;
create policy "dono le" on public.conferencias_etiqueta for select to authenticated using (user_id = (select auth.uid()));
create policy "dono cria" on public.conferencias_etiqueta for insert to authenticated with check (user_id = (select auth.uid()) and registro_id in (select id from public.registros where user_id = (select auth.uid())));
create policy "dono apaga" on public.conferencias_etiqueta for delete to authenticated using (user_id = (select auth.uid()));
create index on public.conferencias_etiqueta (registro_id, created_at desc);
create index on public.conferencias_etiqueta (user_id);