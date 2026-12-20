-- App Vôlei 0.2 — execute em um projeto Supabase NOVO.
-- Acesso aberto deliberado: qualquer visitante pode ler e executar as operações permitidas.
begin;
create table public.players(id uuid primary key default gen_random_uuid(),name text not null check(length(trim(name)) between 1 and 120),active boolean not null default true);
create function public.canonical_name(n text) returns text language sql immutable set search_path='' as $$select translate(lower(regexp_replace(trim(n),'[[:space:]]+',' ','g')),'áàâãäéèêëíìîïóòôõöúùûüçñ','aaaaaeeeeiiiiooooouuuucn')$$;
create unique index players_name_unique on public.players(public.canonical_name(name));
create table public.venues(id uuid primary key default gen_random_uuid(),name text not null,address text not null default '',hour_cents integer not null check(hour_cents>=0),active boolean not null default true,notes text default '',map_url text default '');
create table public.events(id uuid primary key default gen_random_uuid(),venue_id uuid references public.venues(id),starts_at timestamptz not null,ends_at timestamptz not null,schedule_tbd boolean not null default false,hour_cents integer check(hour_cents>=0),min_players integer not null default 12,max_players integer not null default 18,status text not null default 'waiting' check(status in ('waiting','ready','confirmed','live','finished','cancelled')),notes text default '',pix text default '',payment_locked boolean not null default false,check(((schedule_tbd and ends_at=starts_at) or (not schedule_tbd and ends_at>starts_at)) and max_players>=min_players and min_players>0));
create table public.attendance(id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id),player_id uuid not null references public.players(id),status text not null check(status in ('present','wait','withdrawn','replaced','absent')),position integer not null check(position>0),liable boolean not null default false,notes text default '',paid boolean not null default false,unique(event_id,player_id));
create table public.teams(id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id),name text not null,color text not null check(color ~ '^#[0-9a-fA-F]{6}$'),archived boolean not null default false,members uuid[] not null check(cardinality(members)>0));
create table public.team_members(team_id uuid references public.teams(id) on delete cascade,player_id uuid references public.players(id),primary key(team_id,player_id));
create table public.matches(id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id),team_a uuid not null references public.teams(id),team_b uuid not null references public.teams(id),score_a integer not null default 0 check(score_a>=0),score_b integer not null default 0 check(score_b>=0),target integer not null default 21 check(target>0),difference integer not null default 2 check(difference>0),status text not null default 'live' check(status in ('live','finished','cancelled')),winner uuid references public.teams(id),players_a uuid[] not null,players_b uuid[] not null,created_at timestamptz not null default now(),server text check(server in ('a','b')),check(team_a<>team_b),check(winner is null or winner in (team_a,team_b)),check(status<>'finished' or winner is not null));
create unique index one_live_match on public.matches(event_id) where status='live';
create table public.match_players(match_id uuid references public.matches(id),player_id uuid references public.players(id),team_id uuid not null references public.teams(id),primary key(match_id,player_id));
create table public.score_events(id uuid primary key,match_id uuid not null references public.matches(id),kind text not null check(kind in ('point','undo','correct','reset')),side text check(side in ('a','b')),before_a integer not null,before_b integer not null,after_a integer not null,after_b integer not null,created_at timestamptz not null default now());
create table public.payments(id uuid primary key default gen_random_uuid(),attendance_id uuid not null unique references public.attendance(id),amount_cents integer not null check(amount_cents>=0),paid boolean not null default false,updated_at timestamptz not null default now());
create table public.rules(id uuid primary key default gen_random_uuid(),category text not null,body text not null);
create table public.audit_log(id bigint generated always as identity primary key,action text not null,subject text,created_at timestamptz default now());
-- RLS permite leitura pública, mas mutações passam apenas por funções validadas.
do $$declare t text;begin foreach t in array array['players','venues','events','attendance','teams','team_members','matches','match_players','score_events','payments','rules','audit_log'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 execute format('grant select on public.%I to anon,authenticated',t);
 execute format('create policy read_open on public.%I for select to anon,authenticated using(true)',t);
end loop;end$$;
create function public.resolve_player(p_name text) returns uuid language plpgsql security definer set search_path='' as $$declare pid uuid; clean text;begin
 clean:=regexp_replace(trim(p_name),'[[:space:]]+',' ','g');
 if clean is null or length(clean)<1 or length(clean)>120 then raise exception 'Informe um nome válido';end if;
 insert into public.players(name) values(clean) on conflict(public.canonical_name(name)) do update set active=true returning id into pid;
 return pid;
end$$;
create function public.update_ready(eid uuid) returns void language sql security definer set search_path='' as $$update public.events e set status=case when (select count(*) from public.attendance a where a.event_id=eid and a.status='present')>=e.min_players then 'ready' else 'waiting' end where id=eid and status in ('ready','waiting')$$;
create function public.change_attendance(eid uuid,pid uuid,op text) returns void language plpgsql security definer set search_path='' as $$declare e public.events; a public.attendance; n public.attendance; pos int; state text;begin
 select * into e from public.events where id=eid for update;
 if not found or e.status in ('finished','cancelled') or e.payment_locked then raise exception 'Evento encerrado ou pagamentos fechados';end if;
 if not exists(select 1 from public.players where id=pid and active) then raise exception 'Jogador inválido';end if;
 select * into a from public.attendance where event_id=eid and player_id=pid for update;
 if op in ('join','join_present','join_wait') then
  if a.status in ('present','wait') then raise exception 'Esse jogador já está na lista';end if;
  select coalesce(max(position),0)+1 into pos from public.attendance where event_id=eid;
  state:=case when op='join_wait' then 'wait' when (select count(*) from public.attendance where event_id=eid and status='present')<e.max_players then 'present' else 'wait' end;
  if op='join_present' and state<>'present' then raise exception 'Lista cheia. Selecione lista de espera';end if;
  if state='present' then
   select * into n from public.attendance where event_id=eid and status='withdrawn' and liable and player_id<>pid order by position,id limit 1 for update;
   if found then pos:=n.position;update public.attendance set status='replaced',liable=false where id=n.id;end if;
  end if;
  insert into public.attendance(event_id,player_id,status,position,liable) values(eid,pid,state,pos,state='present') on conflict(event_id,player_id) do update set status=excluded.status,position=excluded.position,liable=excluded.liable,paid=false;
 elsif op='leave' then
  if a.id is null or a.status not in ('present','wait') then return;end if;
  update public.attendance set status='withdrawn',liable=(a.status='present' and not e.schedule_tbd and now()>e.starts_at-interval '4 hours') where id=a.id;
  if a.status='present' then
   select * into n from public.attendance where event_id=eid and status='wait' order by position,id limit 1 for update;
   if found then update public.attendance set status='replaced',liable=false where id=a.id;update public.attendance set status='present',liable=true,position=a.position where id=n.id;end if;
  end if;
 elsif op='delete' then
  if a.id is null then return;end if;
  if a.status='present' then
   select * into n from public.attendance where event_id=eid and status='wait' order by position,id limit 1 for update;
   if found then update public.attendance set status='present',liable=true,position=a.position where id=n.id;end if;
  end if;
  delete from public.attendance where id=a.id;
 elsif op='absent' then update public.attendance set status='absent',liable=true where id=a.id and status='present';
 else raise exception 'Operação inválida';end if;
 perform public.update_ready(eid);
end$$;
create function public.score_action(mid uuid,request_id uuid,kind text,side text default null,new_a integer default null,new_b integer default null) returns void language plpgsql security definer set search_path='' as $$declare m public.matches; prev public.score_events; na integer; nb integer;begin
 select * into m from public.matches where id=mid for update;
 if not found then raise exception 'Partida inexistente';end if;
 if exists(select 1 from public.score_events where id=request_id and match_id=mid) then return;end if;
 if m.status<>'live' and not(kind='correct' and m.status='finished') then raise exception 'Partida encerrada';end if;
 na:=m.score_a;nb:=m.score_b;
 if kind='point' and side='a' then na:=na+1;elsif kind='point' and side='b' then nb:=nb+1;
 elsif kind='undo' then select * into prev from public.score_events where match_id=mid order by created_at desc,id desc limit 1;if not found or prev.kind='undo' then raise exception 'Não há ponto para desfazer';end if;na:=prev.before_a;nb:=prev.before_b;
 elsif kind='correct' then na:=new_a;nb:=new_b;
 elsif kind='reset' then na:=0;nb:=0;
 else raise exception 'Comando inválido';end if;
 if na is null or nb is null or least(na,nb)<0 or greatest(na,nb)>999 then raise exception 'Placar inválido';end if;
 if m.status='finished' and na=nb then raise exception 'Resultado final não pode ser empate';end if;
 insert into public.score_events values(request_id,mid,kind,side,m.score_a,m.score_b,na,nb,clock_timestamp());
 update public.matches set score_a=na,score_b=nb,winner=case when status='finished' then case when na>nb then team_a else team_b end else null end where id=mid;
end$$;
-- As mutações administrativas passam por uma RPC; nenhuma tabela tem permissão direta de escrita.
create function public.group_action(action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$declare eid uuid; tid uuid; pid uuid; item jsonb; person jsonb; team public.teams; ta public.teams; tb public.teams; m public.matches; e public.events; result jsonb:='{}'; pos int:=0; members uuid[]; allmembers uuid[]:='{}';begin
 case action
 when 'venue' then insert into public.venues(id,name,address,hour_cents,active,notes,map_url) values(coalesce((p->>'id')::uuid,gen_random_uuid()),p->>'name',coalesce(p->>'address',''),(p->>'hour_cents')::int,coalesce((p->>'active')::boolean,true),p->>'notes',p->>'map_url') on conflict(id) do update set name=excluded.name,address=excluded.address,hour_cents=excluded.hour_cents,active=excluded.active,notes=excluded.notes,map_url=excluded.map_url;
 when 'rule' then insert into public.rules(id,category,body) values(coalesce((p->>'id')::uuid,gen_random_uuid()),p->>'category',p->>'body') on conflict(id) do update set category=excluded.category,body=excluded.body;
 when 'delete_rule' then delete from public.rules where id=(p->>'id')::uuid;
 when 'attendance_add' then
  eid:=(p->>'eid')::uuid;pid:=public.resolve_player(p->>'name');
  if coalesce(p->>'status','') not in ('present','wait','auto') then raise exception 'Status inválido';end if;
  perform public.change_attendance(eid,pid,case p->>'status' when 'present' then 'join_present' when 'wait' then 'join_wait' else 'join' end);
 when 'event' then
  if exists(select 1 from public.events where id=(p->>'id')::uuid and payment_locked) then raise exception 'Pagamentos fechados';end if;
  eid:=coalesce((p->>'id')::uuid,gen_random_uuid());
  insert into public.events(id,venue_id,starts_at,ends_at,schedule_tbd,hour_cents,min_players,max_players,status,notes,pix) values(eid,(p->>'venue_id')::uuid,(p->>'starts_at')::timestamptz,(p->>'ends_at')::timestamptz,coalesce((p->>'schedule_tbd')::boolean,false),(p->>'hour_cents')::int,(p->>'min_players')::int,(p->>'max_players')::int,coalesce(p->>'status','waiting'),coalesce(p->>'notes',''),coalesce(p->>'pix','')) on conflict(id) do update set venue_id=excluded.venue_id,starts_at=excluded.starts_at,ends_at=excluded.ends_at,schedule_tbd=excluded.schedule_tbd,hour_cents=excluded.hour_cents,min_players=excluded.min_players,max_players=excluded.max_players,status=excluded.status,notes=excluded.notes,pix=excluded.pix where not events.payment_locked;
  if p ? 'people' then
   if exists(select 1 from public.attendance where event_id=eid) then raise exception 'Importe somente um novo evento';end if;
   for person in select * from jsonb_array_elements(p->'people') loop
    pid:=(person->>'player_id')::uuid;
    if pid is null then pid:=public.resolve_player(person->>'name');end if;
    pos:=pos+1;
    insert into public.attendance(event_id,player_id,status,position,liable,notes) values(eid,pid,person->>'status',pos,person->>'status'='present',coalesce(person->>'notes',''));
   end loop;
  end if;
  if (select count(*) from public.attendance where event_id=eid and status='present')>(p->>'max_players')::int then raise exception 'Limite de participantes excedido';end if;
  perform public.update_ready(eid);result:=jsonb_build_object('id',eid);
 when 'status' then
  eid:=(p->>'id')::uuid;perform 1 from public.events where id=eid for update;
  if p->>'status' in ('finished','cancelled') and exists(select 1 from public.matches where event_id=eid and status='live') then raise exception 'Finalize ou cancele a partida em andamento';end if;
  if p->>'status'='confirmed' and (select count(*) from public.attendance where event_id=eid and status='present')<(select min_players from public.events where id=eid) then raise exception 'Mínimo de jogadores não atingido';end if;
  update public.events set status=p->>'status' where id=eid;
 when 'teams' then
  eid:=(p->>'event_id')::uuid;perform 1 from public.events where id=eid for update;
  if exists(select 1 from public.matches where event_id=eid and status='live') then raise exception 'Finalize a partida antes de sortear novamente';end if;
  update public.teams set archived=true where event_id=eid and not archived;
  for item in select * from jsonb_array_elements(p->'teams') loop
   members:=array(select x::uuid from jsonb_array_elements_text(item->'members') x);
   if cardinality(members)=0 or members&&allmembers or cardinality(members)<>(select count(distinct x) from unnest(members) x) then raise exception 'Composição inválida';end if;
   allmembers:=allmembers||members;
   insert into public.teams(event_id,name,color,members) values(eid,item->>'name',item->>'color',members) returning id into tid;
   insert into public.team_members select tid,unnest(members);
  end loop;
 when 'match' then
  eid:=(p->>'event_id')::uuid;
  select * into e from public.events where id=eid for update;
  if not found or e.status in ('finished','cancelled') then raise exception 'Evento encerrado';end if;
  select * into ta from public.teams where id=(p->>'team_a')::uuid and event_id=eid and not archived;
  select * into tb from public.teams where id=(p->>'team_b')::uuid and event_id=eid and not archived;
  if ta.id is null or tb.id is null or ta.id=tb.id then raise exception 'Escolha dois times';end if;
  if p ? 'players_a' then ta.members:=array(select x::uuid from jsonb_array_elements_text(p->'players_a') x);end if;
  if p ? 'players_b' then tb.members:=array(select x::uuid from jsonb_array_elements_text(p->'players_b') x);end if;
  if cardinality(ta.members)=0 or cardinality(tb.members)=0 or ta.members&&tb.members or not (ta.members <@ (select t.members from public.teams t where t.id=ta.id)) or not (tb.members <@ (select t.members from public.teams t where t.id=tb.id)) then raise exception 'Escalação inválida';end if;
  insert into public.matches(event_id,team_a,team_b,target,difference,players_a,players_b) values(eid,ta.id,tb.id,(p->>'target')::int,(p->>'difference')::int,ta.members,tb.members) returning * into m;
  insert into public.match_players select m.id,unnest(ta.members),ta.id union all select m.id,unnest(tb.members),tb.id;
  update public.events set status='live' where id=eid;result:=to_jsonb(m);
 when 'wait_up' then
  eid:=(p->>'event_id')::uuid;perform 1 from public.events where id=eid for update;
  if exists(select 1 from public.events where id=eid and (payment_locked or status in ('finished','cancelled'))) then raise exception 'Evento encerrado';end if;
  with current_row as (select id,position from public.attendance where id=(p->>'id')::uuid and event_id=eid and status='wait'), previous_row as (select a.id,a.position from public.attendance a,current_row c where a.event_id=eid and a.status='wait' and (a.position,a.id)<(c.position,c.id) order by a.position desc,a.id desc limit 1)
  update public.attendance a set position=case when a.id=c.id then b.position else c.position end from current_row c,previous_row b where a.id in(c.id,b.id);
 when 'payment' then update public.attendance set paid=(p->>'paid')::boolean where id=(p->>'id')::uuid and liable;update public.payments set paid=(p->>'paid')::boolean,updated_at=now() where attendance_id=(p->>'id')::uuid;
 when 'unlock_payments' then
  eid:=(p->>'id')::uuid;perform 1 from public.events where id=eid for update;
  delete from public.payments where attendance_id in(select id from public.attendance where event_id=eid);
  update public.events set payment_locked=false where id=eid;
 when 'lock_payments' then
  eid:=(p->>'id')::uuid;select * into e from public.events where id=eid for update;
  if not found then raise exception 'Encontro inexistente';end if;
  if e.payment_locked then raise exception 'Valores já fechados';end if;
  if e.schedule_tbd or e.hour_cents is null then raise exception 'Defina horário e valor';end if;
  if not exists(select 1 from public.attendance where event_id=eid and liable) then raise exception 'Sem pagantes';end if;
  insert into public.payments(attendance_id,amount_cents,paid)
  select id,(total/n + case when rn<=total%n then 1 else 0 end)::int,paid from (select a.*,count(*) over() n,row_number() over(order by position,id) rn,round(e.hour_cents*extract(epoch from (e.ends_at-e.starts_at))/3600)::bigint total from public.attendance a where event_id=eid and liable) q;
  update public.events set payment_locked=true where id=eid;
 else raise exception 'Ação desconhecida';end case;
 insert into public.audit_log(action,subject) values(action,coalesce(p->>'id',p->>'event_id'));
 return result;
end$$;
create function public.finish_match(mid uuid,cancel boolean default false) returns void language plpgsql security definer set search_path='' as $$declare m public.matches;begin
 select * into m from public.matches where id=mid for update;
 if not found then raise exception 'Partida inexistente';end if;
 if m.status<>'live' then return;end if;
 if not cancel and m.score_a=m.score_b then raise exception 'Empate: ajuste o placar';end if;
 update public.matches set status=case when cancel then 'cancelled' else 'finished' end,winner=case when cancel then null when score_a>score_b then team_a else team_b end where id=mid;
end$$;
create function public.set_server(mid uuid,p_side text) returns void language plpgsql security definer set search_path='' as $$begin
 update public.matches set server=p_side where id=mid and status='live';
end$$;
revoke all on function public.canonical_name(text),public.resolve_player(text),public.update_ready(uuid),public.change_attendance(uuid,uuid,text),public.score_action(uuid,uuid,text,text,integer,integer),public.group_action(text,jsonb),public.finish_match(uuid,boolean),public.set_server(uuid,text) from public,anon,authenticated;
grant execute on function public.change_attendance(uuid,uuid,text),public.score_action(uuid,uuid,text,text,integer,integer),public.group_action(text,jsonb),public.finish_match(uuid,boolean),public.set_server(uuid,text) to anon,authenticated;
insert into public.venues(name,address,hour_cents) values('São Domingos','Colégio São Domingos',10000);
insert into public.rules(category,body) values
('Presença e desistência','A reserva da quadra somente será realizada quando houver pelo menos 12 pessoas confirmadas.'),
('Presença e desistência','As desistências deverão ser informadas com pelo menos quatro horas de antecedência.'),
('Pagamentos','Em caso de desistência após o prazo, sem substituto, o valor será cobrado normalmente.'),
('Pagamentos','Quando houver substituição, o novo participante assumirá a responsabilidade pelo pagamento.'),
('Presença e desistência','A lista de espera deverá respeitar a ordem de inscrição, salvo alteração manual.');
alter publication supabase_realtime add table public.players,public.venues,public.events,public.attendance,public.teams,public.matches,public.rules,public.payments;
commit;
