import React, { useContext, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import type { Task, WorkflowPhase } from './types';
import { hubData } from './HubRpas';
import './NexusAppearance.css';

type Mode = 'classic' | 'light' | 'dark';
export function useAppearance(userId:string) {
  const key='nexus.appearance.v2.'+userId;
  const [preference,update]=useState<{key:string;mode:Mode;temporary:boolean}>(() => {
    try {
      const saved=localStorage.getItem(key);
      if(saved==='light'||saved==='dark') return {key,mode:saved,temporary:false};
    } catch {}
    return {key,mode:'classic',temporary:false};
  });
  const mode:Mode=preference.key===key ? preference.mode : 'classic';
  const change=(next:Mode)=>{
    let temporary=false;
    try {
      if(next==='classic') localStorage.removeItem(key);
      else localStorage.setItem(key,next);
    } catch { temporary=true; }
    update({key,mode:next,temporary});
  };
  return {mode,change,temporary:preference.temporary};
}
export const Appearance=React.createContext<ReturnType<typeof useAppearance>>({mode:'classic',change:()=>{},temporary:false});

export function AppearanceSettings(){
  const {mode,change,temporary}=useContext(Appearance);
  return <section className="nx-settings">
    <h3>Aparência</h3>
    <p>Teste a nova visão geral do Nexus. Sua preferência vale para esta conta neste navegador.</p>
    <div>{(['classic','light','dark'] as const).map(m=>
      <button type="button" key={m} aria-pressed={mode===m} onClick={()=>change(m)}>
        <i style={{background:m==='light'?'#f6f7fc':m==='dark'?'#242b46':'#0a0f1d'}}/>
        {m==='classic'?'Nexus Clássico':m==='light'?'Nexus 2.0 · Claro':'Nexus 2.0 · Escuro'}
      </button>)}</div>
    {temporary && <p role="status">O navegador não salvou a preferência. A mudança vale apenas nesta sessão.</p>}
  </section>;
}

export function ThemeTools(){
  const {mode,change}=useContext(Appearance);
  if(mode==='classic') return null;
  return <div className="nx-tools">
    <button title="Alternar tema" aria-label="Alternar tema" onClick={()=>change(mode==='dark'?'light':'dark')}>{mode==='light'?'☾':'☀'}</button>
    <button onClick={()=>change('classic')} title="Voltar ao Nexus Clássico">Clássico</button>
  </div>;
}

const groups=['Preparação BA','Fila DEV','Em execução','Bloqueados','Revisar fase','Concluídos'];
const colors=['#9877ed','#7199ff','#6656ef','#ea5874','#d99925','#10ac8a'];
const dateBR=(d:string)=>d ? d.slice(8,10)+'/'+d.slice(5,7) : '—';
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'});
const day=(s:string)=>{
  if(!s) return '';
  const match=/^(\d\d)\/(\d\d)\/(\d{4})/.exec(s);
  if(match) return match[3]+'-'+match[2]+'-'+match[1];
  const dt=new Date(s);
  return Number.isNaN(+dt)?'':s.length===10?s:fmt.format(dt);
};
const fold=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
type Props={tasks:Task[];phases:WorkflowPhase[];progress:(t:Task,p:WorkflowPhase[])=>number;
  edit:(t:Task)=>void; reports:boolean;children?:React.ReactNode};
export function DashboardChoice(props:Props){
  const {mode}=useContext(Appearance);
  const [details,setDetails]=useState(false);
  if(mode==='classic')return <>{props.children}</>;
  if(details)return <><button className="nx-return" onClick={()=>setDetails(false)}>← Voltar à visão geral</button>{props.children}</>;
  return <Overview {...props} showDetails={()=>setDetails(true)}/>;
}

function Overview({tasks,phases,progress,edit,reports,showDetails}:Props & {showDetails:()=>void}){
  const navigate=useNavigate();
  const [filter,select]=useState(-2);
  const [query,search]=useState('');
  const [limit,show]=useState(8);
  const today=fmt.format(new Date());
  const data=useMemo(()=>hubData(tasks,phases,{from:today.slice(0,7)+'-01',to:today,ba:[]}),[tasks,phases,today]);
  const {active,rows,deliveries,totals}=data;
  const phase=(stage:number)=>stage<0?5:Math.max(0,stage-1);
  const counts=[totals[0]+totals[1],...totals.slice(2)];
  const history=useMemo(()=>{
    const now=new Date(today+'T00:00:00Z');
    const monday=+now-((now.getUTCDay()+6)%7)*86400000;
    const weeks=Array.from({length:12},(_,i)=>{
      const start=new Date(monday-(12-i)*604800000).toISOString().slice(0,10);
      return {start,label:dateBR(start),Recebidas:0,Concluídas:0};
    });
    const index=(value:string)=>Math.floor((Date.parse(value)-Date.parse(weeks[0].start))/604800000);
    for(const r of rows){
      const incoming=weeks[index(day(r.t.createdAt))], done=weeks[index(r.date)];
      if(incoming)incoming.Recebidas++;
      if(r.done&&done)done.Concluídas++;
    }
    return weeks;
  },[rows,today]);
  const needle=fold(query.trim());
  const matching=(filter===5?deliveries:filter===-1?rows:active).filter(r=>
    (filter<0||phase(r.stage)===filter)&&fold([r.t.id,r.t.summary,r.t.automationName,r.dev,r.vp].join(' ')).includes(needle))
    .sort((a,b)=>filter===5?b.date.localeCompare(a.date):Number(b.stage===4)-Number(a.stage===4)||(a.end||'9999').localeCompare(b.end||'9999'));
  let angle=0;
  const stops=counts.map((n,i)=>{
    const start=angle; angle+=n*360/Math.max(1,active.length);
    return colors[i]+' '+start+'deg '+angle+'deg';
  });
  const pick=(id:number)=>{select(id);search('');show(8);document.getElementById('nx-results')?.scrollIntoView({block:'nearest'})};
  return <div className="nx-view">
    <div className="nx-line"><div><h1>Visão geral</h1><p>Projetos e melhorias · {new Date().toLocaleDateString('pt-BR',{dateStyle:'full',timeZone:'America/Sao_Paulo'})}</p></div>
      <div className="nx-actions"><button onClick={showDetails}>Painel detalhado</button>
      {reports&&<button className="nx-primary" onClick={()=>navigate('/reports')}>HUB de RPAs ↗</button>}</div>
    </div>
    <div className="nx-cards">{[
      {label:'Projetos em aberto',id:-2,n:active.length,sub:'Todas as fases',color:'#6255ef'},
      {label:'Em execução',id:2,n:counts[2],sub:'Desenvolvimento e validação',color:'#4086ef'},
      {label:'Bloqueados',id:3,n:counts[3],sub:'Precisam de atenção',color:'#e74f6c'},
      {label:'Concluídos no mês',id:5,n:deliveries.length,sub:'Até hoje',color:'#10ac8a'}
    ].map(k=><button key={k.id} aria-pressed={filter===k.id} onClick={()=>pick(k.id)}>
      <span><i style={{background:k.color}}/>{k.label}</span><strong>{k.n}</strong><small>{k.sub}</small>
      <svg viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="17" fill="none" stroke="currentColor" opacity=".09" strokeWidth="4"/><circle cx="21" cy="21" r="17" fill="none" stroke={k.color} strokeWidth="4" pathLength="100" strokeDasharray={100*k.n/Math.max(1,k.id===5?rows.length:active.length)+' 100'} transform="rotate(-90 21 21)"/></svg>
    </button>)}</div>
    <div className="nx-charts">
      <section><div className="nx-line"><h2>Movimentação de demandas</h2><small><i style={{background:colors[2]}}/>Recebidas　<i style={{background:colors[5]}}/>Concluídas</small></div>
        <p>Últimas 12 semanas completas</p>
        <div style={{height:206,marginTop:15}}><ResponsiveContainer width="100%" height="100%">
          <AreaChart data={history} margin={{top:8,left:-24,right:16,bottom:0}}>
            <CartesianGrid vertical={false} stroke="var(--nx-line)" strokeDasharray="4 4"/>
            <XAxis dataKey="label" stroke="var(--nx-muted)" fontSize={11} tickLine={false} axisLine={false} minTickGap={10}/>
            <YAxis allowDecimals={false} stroke="var(--nx-muted)" fontSize={11} tickLine={false} axisLine={false}/>
            <Tooltip contentStyle={{background:'var(--nx-card)',border:'1px solid var(--nx-line)',borderRadius:12}}/>
            {['Recebidas','Concluídas'].map((key,j)=><Area key={key} type="monotone" dataKey={key} stroke={j?colors[5]:colors[2]} strokeWidth={3} fill={j?colors[5]:colors[2]} fillOpacity={.07} dot={{r:3}}/>)}
          </AreaChart>
        </ResponsiveContainer></div>
      </section>
      <section><h2>Portfólio por fase</h2><p>Projetos e melhorias em aberto</p>
        <div className="nx-phases"><div className="nx-ring" style={{background:active.length?'conic-gradient('+stops.join(',')+')':'var(--nx-line)'}}><div><strong>{active.length}</strong><small>em aberto</small></div></div>
        <div>{counts.map((n,i)=>i===4&&!n?null:<button key={i} onClick={()=>pick(i)}><span><i style={{background:colors[i]}}/>{groups[i]}</span><b>{n}</b></button>)}</div></div>
      </section>
    </div>
    <section className="nx-table" id="nx-results"><div className="nx-line"><h2>{filter===-2?'Projetos em aberto':filter===-1?'Todos os projetos':groups[filter]+(filter===5?' no mês':'')} · {matching.length}</h2>
      <div className="nx-actions"><input type="search" aria-label="Pesquisar projetos" placeholder="Projeto, ID, área ou pessoa" value={query} onChange={e=>{search(e.target.value);show(8);if(filter===-2)select(-1)}}/><button onClick={()=>pick(-1)}>Ver todos</button></div>
    </div><div style={{overflowX:'auto'}}><table><thead><tr>{['Projeto','Gerência / Área','Responsável','Situação','Progresso','Fim'].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{matching.slice(0,limit).map(r=>{
        const idx=phase(r.stage), percent=r.done?100:progress(r.t,phases);
        return <tr key={r.t.id} onClick={()=>edit(r.t)}>
          <td><button onClick={e=>{e.stopPropagation();edit(r.t)}}>{r.t.summary}</button><small>{r.t.id}</small></td>
          <td>{r.vp}</td><td>{r.dev}</td><td><i style={{background:colors[idx]}}/>{groups[idx]}</td>
          <td><div className="nx-meter"><div><div style={{width:percent+'%',background:colors[idx]}}/></div>{percent}%</div></td>
          <td>{dateBR(r.done?r.date:r.end)}</td>
        </tr>
      })}</tbody></table></div>
      {!matching.length&&<p className="nx-foot">Nenhum projeto neste filtro.</p>}
      {limit<matching.length&&<button className="nx-foot" onClick={()=>show(n=>n+20)}>Mostrar mais projetos ↓</button>}
    </section>
    <p>As conclusões usam o histórico ou, quando indisponível, a data de fim cadastrada. Consulte o HUB de RPAs para conferir as datas.</p>
  </div>
}
