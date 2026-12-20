import {createClient} from '@supabase/supabase-js'
import {type Data,type EventRow,type Match,type Attendance,type Team,type Player,type Venue,type Rule,initialData,id,withdraw,norm,costsKnown} from './core'
const env=(import.meta as any).env
export const supabase=env.VITE_SUPABASE_URL&&env.VITE_SUPABASE_ANON_KEY?createClient(env.VITE_SUPABASE_URL,env.VITE_SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}):null
export const DEMO=!supabase
const keys=['players','venues','events','attendance','teams','matches','rules'] as const
export async function fetchData():Promise<Data>{if(!supabase)return initialData();const out=await Promise.all(keys.map(async k=>{const rows:any[]=[];for(let offset=0;;offset+=500){const {data,error}=await supabase!.from(k).select('*').order('id').range(offset,offset+499);if(error)throw Error(error.message);rows.push(...(data??[]));if(!data||data.length<500)break;}return rows}));return Object.fromEntries(keys.map((k,i)=>[k,out[i]])) as Data}
export async function rpc(name:string,p:Record<string,unknown>){if(!supabase)throw Error('Sem conexão configurada');const {data,error}=await supabase.rpc(name,p);if(error)throw Error(error.message);return data}
export type Action={kind:string;p:any}
export function demoMutation(data:Data,{kind,p}:Action):Data{
 const d=structuredClone(data)
 const upsert=<T extends {id:string}>(arr:T[],x:T)=>{const i=arr.findIndex(a=>a.id===x.id);if(i<0)arr.push(x);else arr[i]={...arr[i],...x}}
 const resolvePlayer=(name:string)=>{const clean=name.trim().replace(/\s+/g,' ');if(!clean||clean.length>120)throw Error('Informe um nome válido.');const old=d.players.find(x=>norm(x.name)===norm(clean));if(old){old.active=true;return old.id}const pid=id();d.players.push({id:pid,name:clean,active:true});return pid}
 const openEvent=(eid:string)=>{const e=d.events.find(e=>e.id===eid);if(!e||e.payment_locked||['finished','cancelled'].includes(e.status))throw Error('Encontro encerrado ou pagamentos fechados');return e}
 const add=(eid:string,pid:string,status?:string)=>{const e=openEvent(eid);const rows=d.attendance.filter(a=>a.event_id===eid);const old=rows.find(a=>a.player_id===pid);if(['present','wait'].includes(old?.status??''))throw Error('Esse jogador já está na lista.');const available=rows.filter(a=>a.status==='present').length<e.max_players;if(status==='present'&&!available)throw Error('Lista cheia. Selecione lista de espera.');const present=status==='present'||((!status||status==='auto')&&available);const replacement=present?rows.filter(a=>a.status==='withdrawn'&&a.liable&&a.player_id!==pid).sort((a,b)=>a.position-b.position)[0]:undefined;if(replacement){replacement.status='replaced';replacement.liable=false}upsert<Attendance>(d.attendance,{id:old?.id||id(),event_id:e.id,player_id:pid,status:present?'present':'wait',position:replacement?.position??Math.max(0,...rows.map(a=>a.position))+1,liable:present,paid:false})}
 if(kind==='venue')upsert<Venue>(d.venues,{...p,id:p.id||id()})
 else if(kind==='rule')upsert<Rule>(d.rules,{...p,id:p.id||id()})
 else if(kind==='delete_rule')d.rules=d.rules.filter(r=>r.id!==p.id)
 else if(kind==='event'){const {people,...e}=p;const event:EventRow={...e,id:p.id||id()};if(p.id&&d.events.find(e=>e.id===p.id)?.payment_locked)throw Error("Pagamentos fechados");upsert(d.events,event);if(people){if(d.attendance.some(a=>a.event_id===event.id))throw Error('Importe somente um novo encontro.');const ids=new Set<string>();people.forEach((person:any,i:number)=>{const pid=person.player_id||resolvePlayer(person.name);if(ids.has(pid))throw Error('Nome repetido na lista.');ids.add(pid);d.attendance.push({id:id(),event_id:event.id,player_id:pid,status:person.status,position:i+1,liable:person.status==='present',notes:person.notes})})}}
 else if(kind==='status'){const e=d.events.find(e=>e.id===p.id);if(e){if(['finished','cancelled'].includes(p.status)&&d.matches.some(m=>m.event_id===e.id&&m.status==='live'))throw Error('Finalize ou cancele a partida em andamento.');e.status=p.status}}
 else if(kind==='attendance_add'){openEvent(p.eid);add(p.eid,resolvePlayer(p.name),p.status)}
 else if(kind==='attendance'){
  const e=openEvent(p.eid);const old=d.attendance.find(a=>a.event_id===e.id&&a.player_id===p.pid)
  if(p.op==='leave')d.attendance=withdraw(d.attendance,e,p.pid)
  else if(p.op==='absent'&&old&&old.status==='present'){old.status='absent';old.liable=true}
  else if(p.op==='join')add(e.id,p.pid)
  else if(p.op==='delete'&&old){const next=old.status==='present'?d.attendance.filter(a=>a.event_id===e.id&&a.status==='wait').sort((a,b)=>a.position-b.position)[0]:undefined;if(next){next.status='present';next.position=old.position;next.liable=true;}d.attendance=d.attendance.filter(a=>a.id!==old.id)}
 }
 else if(kind==='teams'){if(d.matches.some(m=>m.event_id===p.event_id&&m.status==='live'))throw Error('Finalize a partida primeiro');d.teams.filter(t=>t.event_id===p.event_id).forEach(t=>t.archived=true);d.teams.push(...p.teams.map((t:Team)=>({...t,id:id(),event_id:p.event_id})))}
 else if(kind==='match'){const a=d.teams.find(t=>t.id===p.team_a)!,b=d.teams.find(t=>t.id===p.team_b)!;if(!a||!b||a.id===b.id)throw Error('Selecione dois times');if(d.matches.some(m=>m.event_id===p.event_id&&m.status==='live'))throw Error('Já existe partida em andamento.');const m:Match={...p,id:id(),score_a:0,score_b:0,status:'live',winner:null,players_a:p.players_a||a.members,players_b:p.players_b||b.members,created_at:new Date().toISOString()};d.matches.push(m);d.events.find(e=>e.id===p.event_id)!.status='live'}
 else if(kind==='score'){const m=d.matches.find(m=>m.id===p.mid)!;if(!m)throw Error('Partida inexistente');const h=m.demoHistory??=[];const before={a:m.score_a,b:m.score_b,kind:p.kind};if(p.kind==='point'){if(p.side==='a')m.score_a++;else m.score_b++}else if(p.kind==='correct'){m.score_a=p.new_a;m.score_b=p.new_b;if(m.status==='finished')m.winner=m.score_a>m.score_b?m.team_a:m.team_b}else if(p.kind==='undo'){const prev=h.at(-1);if(!prev||prev.kind==='undo')throw Error('Não há ponto para desfazer');m.score_a=prev.a;m.score_b=prev.b}else if(p.kind==='reset'){m.score_a=0;m.score_b=0};h.push(before)}
 else if(kind==='finish'){const m=d.matches.find(m=>m.id===p.mid)!;if(!p.cancel&&m.score_a===m.score_b)throw Error('Não finalize em empate');m.status=p.cancel?'cancelled':'finished';m.winner=p.cancel?null:m.score_a>m.score_b?m.team_a:m.team_b}
 else if(kind==='server'){d.matches.find(m=>m.id===p.mid)!.server=p.p_side}
 else if(kind==='wait_up'){const rows=d.attendance.filter(a=>a.event_id===p.event_id&&a.status==='wait').sort((a,b)=>a.position-b.position);const i=rows.findIndex(a=>a.id===p.id);if(i>0)[rows[i].position,rows[i-1].position]=[rows[i-1].position,rows[i].position]}
 else if(kind==='payment'){d.attendance.find(a=>a.id===p.id)!.paid=p.paid}
 else if(kind==='unlock_payments'){d.events.find(e=>e.id===p.id)!.payment_locked=false}
 else if(kind==='lock_payments'){const e=d.events.find(e=>e.id===p.id)!;if(!costsKnown(e))throw Error('Defina horário e valor antes de fechar os pagamentos.');e.payment_locked=true}
 else throw Error('Ação desconhecida')
 d.events.forEach(e=>{if(['waiting','ready'].includes(e.status))e.status=d.attendance.filter(a=>a.event_id===e.id&&a.status==='present').length>=e.min_players?'ready':'waiting'})
 return d
}
export async function send(action:Action){const {kind,p}=action;switch(kind){case 'attendance':return rpc('change_attendance',p);case 'score':{const {mid,request_id,kind,side,new_a,new_b}=p;return rpc('score_action',{mid,request_id,kind,side:kind==='point'?side:null,new_a:new_a??null,new_b:new_b??null})}case 'finish':return rpc('finish_match',p);case 'server':return rpc('set_server',p);default:return rpc('group_action',{action:kind,p})}}
