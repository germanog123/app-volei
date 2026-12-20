export type Player={id:string;name:string;active:boolean}
export type Venue={id:string;name:string;address:string;hour_cents:number;active:boolean;notes?:string;map_url?:string}
export type EventRow={id:string;venue_id:string|null;starts_at:string;ends_at:string;schedule_tbd?:boolean;hour_cents:number|null;min_players:number;max_players:number;status:string;notes:string;pix?:string;payment_locked?:boolean}
export type Attendance={id:string;event_id:string;player_id:string;status:string;position:number;liable:boolean;notes?:string;paid?:boolean}
export type Team={id:string;event_id:string;name:string;color:string;members:string[];archived?:boolean}
export type Match={id:string;event_id:string;team_a:string;team_b:string;score_a:number;score_b:number;target:number;difference:number;status:string;winner:string|null;players_a:string[];players_b:string[];created_at:string;server?:string;demoHistory?:{a:number;b:number;kind:string}[]}
export type Rule={id:string;category:string;body:string}
export type Data={players:Player[];venues:Venue[];events:EventRow[];attendance:Attendance[];teams:Team[];matches:Match[];rules:Rule[]}
export const id=()=>crypto.randomUUID()
export const norm=(s:string)=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim().replace(/\s+/g,' ')
export const money=(c:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(c/100)
export const localDate=(s:string)=>new Date(s).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo',weekday:'long',day:'numeric',month:'long'})
export const localTime=(s:string)=>new Date(s).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'})
export const dateInput=(s:string)=>new Date(s).toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'})
export const statusNames:Record<string,string>={waiting:'Aguardando participantes',ready:'Aguardando reserva',confirmed:'Confirmado',live:'Em andamento',finished:'Finalizado',cancelled:'Cancelado',present:'Confirmado',wait:'Lista de espera',withdrawn:'Desistiu',replaced:'Substituído',absent:'Ausente'}
export const colors=['#E49A12','#C44C16','#405FA8','#A74478','#6751A4','#687F36']
export const categories=['Regras de jogo','Formação de times','Presença e desistência','Pagamentos','Convivência']
export const initialRules:Rule[]=[
 {id:'r1',category:categories[2],body:'A reserva da quadra somente será realizada quando houver pelo menos 12 pessoas confirmadas.'},
 {id:'r2',category:categories[2],body:'As desistências deverão ser informadas com pelo menos quatro horas de antecedência.'},
 {id:'r3',category:categories[3],body:'Em caso de desistência após o prazo, sem substituto, o valor será cobrado normalmente.'},
 {id:'r4',category:categories[3],body:'Quando houver substituição, o novo participante assumirá a responsabilidade pelo pagamento.'},
 {id:'r5',category:categories[2],body:'A lista de espera deverá respeitar a ordem de inscrição, salvo alteração manual.'}]
export type ParsedPerson={name:string;status:'present'|'wait'|'withdrawn';notes:string;player_id?:string}
export type Parsed={date:string;start:string;end:string;venue:string;hour_cents:number|null;min_players:number|null;max_players:number|null;people:ParsedPerson[];yearMissing:boolean;notes:string}
export function parseList(raw:string,year=new Date().getFullYear()):Parsed {
 const text=raw.replace(/[\u200e\u200f\u2066-\u2069]/g,'')
 const t=norm(text);const d=t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);const h=t.match(/(\d{1,2}):([0-5]\d)\s*(?:as|a|ate|[-–—])\s*(\d{1,2}):([0-5]\d)/)
 const price=t.match(/valor\s*:?\s*(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)/);const minimum=t.match(/minimo\s*(?:de\s*)?(\d+)/)
 const lines=text.split(/\r?\n/);let section:'present'|'wait'='present';const people:ParsedPerson[]=[];let venue='',notes='';let after=false;let capacity=0;
 for(const line of lines){
  const n=norm(line);if(/local\s*:/.test(n)){venue=line.split(':').slice(1).join(':').trim();continue}
  if(!after&&/^[^a-z]*lista de presenca\s*:?$|^\W*confirmados\s*:?$/.test(n)){section='present';continue}
  if(!after&&(/^[^a-z]*lista de espera\s*:?$/.test(n)||/^[^a-z]*proxim(?:os|as)(?:\s+da\s+lista)?[^a-z]*$/.test(n)||/^[^a-z]*espera[^a-z]*$/.test(n))){section='wait';continue}
  if(/atencao|desistencias devem|caso nao consiga ir/.test(n)){after=true}
  if(after){notes+=(notes?'\n':'')+line;continue}
  const m=line.match(/^\s*(\d+)\s*[-–—.)]\s*(.*?)\s*$/u);if(!m)continue;
  if(section==='present')capacity=Math.max(capacity,+m[1]);
  if(!m[2]||/^[-–—_.\s]+$/.test(m[2]))continue;
  let name=m[2].trim(),obs='';
  const observation=name.match(/(?:n[aã]o\s+vou\s+conseguir\s+ir|n[aã]o\s+consigo\s+ir|desistiu|n[aã]o\s+vai)/iu);
  if(observation?.index!==undefined){obs=name.slice(observation.index).replace(/[)'”’".\s]+$/g,'');name=name.slice(0,observation.index).replace(/[\s(–—:'"“‘-]+$/g,'')}
  name=name.replace(/\s+/g,' ').trim();
  if(name)people.push({name,status:obs?'withdrawn':section,notes:obs})
 }
 if(!venue&&/sao domingos/.test(t))venue='Colégio São Domingos';
 const header=lines.find(s=>norm(s).includes('volei'))??''
 if(!h&&/\b(manha|tarde|noite)\b/.test(norm(header)))notes=['Período informado: '+header.trim(),notes].filter(Boolean).join('\n')
 const y=d?.[3]?(d[3].length===2?2000+Number(d[3]):Number(d[3])):year
 const validDate=d?new Date(Date.UTC(y,+d[2]-1,+d[1])):null
 const date=d&&validDate?.getUTCMonth()===+d[2]-1&&validDate.getUTCDate()===+d[1]?`${y}-${d[2].padStart(2,'0')}-${d[1].padStart(2,'0')}`:''
 const validTime=h&&+h[1]<24&&+h[3]<24
 return {date,start:validTime?`${h![1].padStart(2,'0')}:${h![2]}`:'',end:validTime?`${h![3].padStart(2,'0')}:${h![4]}`:'',venue,hour_cents:price?Math.round(Number(price[1].replace(',','.'))*100):null,min_players:minimum?Number(minimum[1]):null,max_players:capacity||null,people,yearMissing:!d?.[3],notes}
}
export function candidatePlayers(name:string,players:Player[]){const n=norm(name);return players.filter(p=>p.active&&(norm(p.name)===n||norm(p.name).includes(n)||n.includes(norm(p.name))))}
export function averageCost(e:EventRow,a:Attendance[]){const n=a.filter(x=>x.event_id===e.id&&x.liable).length;return n?Math.round(totalCost(e)/n):0}
export function costsKnown(e:EventRow){return !e.schedule_tbd&&e.hour_cents!==null}
export function totalCost(e:EventRow){if(!costsKnown(e))return 0;return Math.round((e.hour_cents??0)*(new Date(e.ends_at).getTime()-new Date(e.starts_at).getTime())/3600000)}
export function allocations(e:EventRow,a:Attendance[]){const rows=a.filter(x=>x.event_id===e.id&&x.liable).sort((x,y)=>x.position-y.position||x.id.localeCompare(y.id));const total=totalCost(e),base=rows.length?Math.floor(total/rows.length):0,extra=rows.length?total%rows.length:0;return rows.map((row,i)=>({...row,cents:base+(i<extra?1:0)}))}
export function draw(players:string[],count:number,ratings?:Record<string,number>){if(!Number.isInteger(count)||count<2||count>players.length)throw Error('Quantidade de times inválida.');const list=[...new Set(players)];if(list.length<count)throw Error('Jogadores insuficientes.');for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]]}if(ratings)list.sort((a,b)=>(ratings[b]??.5)-(ratings[a]??.5));const groups=Array.from({length:count},()=>[] as string[]);list.forEach((p,i)=>{let n=i%count;if(ratings&&Math.floor(i/count)%2)n=count-1-n;groups[n].push(p)});return groups}
export function ranking(matches:Match[],individual:boolean){const result:Record<string,{id:string;games:number;wins:number;losses:number;pf:number;pa:number;streak:number;best:number;events:Set<string>}>={};const get=(i:string)=>result[i]??=({id:i,games:0,wins:0,losses:0,pf:0,pa:0,streak:0,best:0,events:new Set()});for(const m of [...matches].sort((a,b)=>a.created_at.localeCompare(b.created_at))){if(m.status!=='finished'||!m.winner)continue;for(const side of ['a','b'] as const){const team=side==='a'?m.team_a:m.team_b;const won=m.winner===team;const ids=individual?(side==='a'?m.players_a:m.players_b):[team];for(const i of new Set(ids)){const r=get(i);r.games++;r.events.add(m.event_id);r.wins+=Number(won);r.losses+=Number(!won);r.pf+=side==='a'?m.score_a:m.score_b;r.pa+=side==='a'?m.score_b:m.score_a;r.streak=won?r.streak+1:0;r.best=Math.max(r.best,r.streak)}}};return Object.values(result).map(r=>({...r,rate:r.games?r.wins/r.games:0,eventCount:r.events.size})).sort((a,b)=>b.wins-a.wins||b.rate-a.rate||b.pf-b.pa-(a.pf-a.pa))}
export function withdraw(rows:Attendance[],event:EventRow,pid:string,now=Date.now()){const a=rows.map(r=>({...r}));const x=a.find(r=>r.player_id===pid&&r.event_id===event.id);if(!x)return a;const was=x.status==='present';x.status='withdrawn';x.liable=was&&!event.schedule_tbd&&new Date(event.starts_at).getTime()-now<14400000;if(was){const next=a.filter(r=>r.event_id===event.id&&r.status==='wait').sort((p,q)=>p.position-q.position)[0];if(next){x.status='replaced';x.liable=false;next.status='present';next.liable=true;next.position=x.position}}return a}
export function initialData():Data{return {players:[],venues:[{id:'local-venue',name:'São Domingos',address:'Colégio São Domingos',hour_cents:10000,active:true}],events:[],attendance:[],teams:[],matches:[],rules:initialRules}}
export function swapPlayers(teams:Team[],a:string,b:string){const ai=teams.findIndex(t=>t.members.includes(a)),bi=teams.findIndex(t=>t.members.includes(b));if(ai<0||bi<0||ai===bi)return teams;return teams.map((t,i)=>({...t,members:i===ai?t.members.map(p=>p===a?b:p):i===bi?t.members.map(p=>p===b?a:p):t.members}))}
