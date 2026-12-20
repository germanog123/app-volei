import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {FULL,SIMPLE} from './fixtures.mjs'
const db=new PGlite()
const q=(s,p=[])=>db.query(s,p)
const one=async(s,p=[]) => (await q(s,p)).rows[0]
await db.exec('create role anon;create role authenticated;create publication supabase_realtime;')
await db.exec(readFileSync(new URL('../supabase/schema.sql',import.meta.url),'utf8'))
await db.exec('set role anon')
const act=async(action,p)=>(await one('select group_action($1,$2::jsonb) as result',[action,JSON.stringify(p)])).result
assert.equal((await one('select count(*)::int n from players')).n,0)
assert.equal((await one('select count(*)::int n from venues')).n,1)
await assert.rejects(q("insert into players(name) values('Pessoa 14')"))
const v=(await one('select * from venues')).id
const eid=(await act('event',{venue_id:v,starts_at:new Date(Date.now()+3600000).toISOString(),ends_at:new Date(Date.now()+3*3600000).toISOString(),hour_cents:10000,min_players:2,max_players:2,people:[{name:'Pessoa 14',status:'present'},{name:'Pessoa 07',status:'present'},{name:'Pessoa 08',status:'wait'}]})).id
const p1=(await one("select id from players where name='Pessoa 14'")).id
const p2=(await one("select id from players where name='Pessoa 07'")).id
const p3=(await one("select id from players where name='Pessoa 08'")).id
await q("select change_attendance($1,$2,'leave')",[eid,p2])
assert.equal((await one('select status from attendance where player_id=$1',[p3])).status,'present')
assert.equal((await one('select liable from attendance where player_id=$1',[p2])).liable,false)
await act('attendance_add',{eid,name:'Pessôa 07',status:'wait'})
assert.equal((await one('select count(*)::int n from players')).n,3)
assert.equal((await one('select status from attendance where player_id=$1',[p2])).status,'wait')
await assert.rejects(act('attendance_add',{eid,name:'Pessoa 07',status:'wait'}))
await q("select change_attendance($1,$2,'delete')",[eid,p3])
assert.equal((await one('select count(*)::int n from attendance where event_id=$1 and player_id=$2',[eid,p3])).n,0)
assert.equal((await one('select status from attendance where player_id=$1',[p2])).status,'present')
await act('teams',{event_id:eid,teams:[{name:'Time A',color:'#E49A12',members:[p1]},{name:'Time B',color:'#C44C16',members:[p2]}]})
const ts=(await q('select * from teams where not archived order by name')).rows
const m=await act('match',{event_id:eid,team_a:ts[0].id,team_b:ts[1].id,target:21,difference:2})
const req=crypto.randomUUID()
await q("select score_action($1,$2,'point','a')",[m.id,req])
await q("select score_action($1,$2,'point','a')",[m.id,req])
assert.equal((await one('select score_a from matches')).score_a,1)
await q('select finish_match($1,false)',[m.id])
assert.equal((await one('select winner from matches')).winner,ts[0].id)
await q("select score_action($1,$2,'correct',null,1,2)",[m.id,crypto.randomUUID()])
assert.equal((await one('select winner from matches')).winner,ts[1].id)
await act('teams',{event_id:eid,teams:[{name:'Time A',color:'#E49A12',members:[p2]},{name:'Time B',color:'#C44C16',members:[p1]}]})
assert.equal((await one('select count(*)::int n from teams where archived')).n,2)
assert.deepEqual((await one('select players_a from matches where id=$1',[m.id])).players_a,[p1])
await act('lock_payments',{id:eid})
assert.equal((await one('select sum(amount_cents)::int n from payments')).n,20000)
await act('unlock_payments',{id:eid})
assert.equal((await one('select payment_locked from events where id=$1',[eid])).payment_locked,false)
await act('venue',{id:v,name:'São Domingos',address:'Colégio São Domingos',hour_cents:20000,active:true})
assert.equal((await one('select hour_cents from events where id=$1',[eid])).hour_cents,10000)
const simple=(await act('event',{venue_id:null,starts_at:'2026-12-20T00:00:00-03:00',ends_at:'2026-12-20T00:00:00-03:00',schedule_tbd:true,hour_cents:null,min_players:12,max_players:18,people:[{name:'pessoa 14',status:'present'},{name:'pessoa 07',status:'present'},{name:'Pessoa 04',status:'present'}]})).id
assert.equal((await one('select count(*)::int n from players')).n,4)
assert.equal((await one('select schedule_tbd from events where id=$1',[simple])).schedule_tbd,true)
await assert.rejects(act('lock_payments',{id:simple}))
await q("select change_attendance($1,$2,'leave')",[simple,p1])
assert.equal((await one('select liable from attendance where event_id=$1 and player_id=$2',[simple,p1])).liable,false)
console.log('Banco: acesso anon sem login, RLS, mutações validadas, nomes reutilizados, inclusão/exclusão, substituição, troca, placar, idempotência, ranking e custos pendentes OK.')
await db.close()
