import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Task, WorkflowPhase, Developer, isCancelledStatus, isDeliveredStatus, normalizeTaskHistory } from './types';

const fold = (s = '') => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const local = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(d);
const day = (s?: string) => {
  if (!s) return '';
  const br = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(s);
  const iso = br ? br[3]+'-'+br[2]+'-'+br[1] : s.slice(0,10);
  const date = new Date(iso+'T00:00:00Z');
  return !isNaN(+date) && date.toISOString().slice(0,10) === iso ? iso : '';
};
const shift = (d:string, n:number) => new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const br = (d:string) => d ? d.split('-').reverse().join('/') : '';
const cmp = (a:string,b:string) => a.localeCompare(b,'pt-BR',{numeric:true});
const area = (t:Task) => t.managementArea?.trim() || 'Sem área';
const owner = (t:Task) => t.assignee?.trim() || 'Sem responsável';
const unique = (values:string[]) => [...new Set(values)].sort(cmp);
const isProject = (t:Task) => t.type === 'Nova Automação' || t.type === 'Melhoria';
const stages = ['Assessment','Backlog BA','Backlog DEV','Execução','Bloqueados','Revisar fase'];
export type Config = { from:string; to:string; ba:string[] };

function delivered(t:Task) {
  const dates = normalizeTaskHistory(t.history).flatMap(h => {
    const match = /status.*?\bpara\s+['"]?([^'";\n]+)/i.exec(h.action);
    if (!match || !isDeliveredStatus(match[1].trim()) || !h.date) return [];
    const previous = /status de ['"]([^'"]+)/i.exec(h.action);
    if (previous && isDeliveredStatus(previous[1])) return [];
    const d = new Date(h.date);
    const stamp = /^\d{4}-\d\d-\d\dT/.test(h.date) && !isNaN(+d) ? local(d) : day(h.date);
    return stamp ? [stamp] : [];
  }).sort();
  return dates.length ? {date:dates[dates.length-1],source:'Histórico'} :
    {date:day(t.endDate),source:day(t.endDate) ? 'Fim cadastrado • conferir' : 'Sem data'};
}

export function hubData(tasks:Task[], phases:WorkflowPhase[], cfg:Config) {
  const projects = tasks.filter(t=>isProject(t) && !isCancelledStatus(t.status));
  const rows = projects.map(t=>{
    const key = t.projectData?.currentPhaseId;
    const phase = phases.find(p=>p.id===key)?.name || '';
    const step = t.projectData?.phaseStatus || '';
    const status = fold(t.status);
    const p = fold(phase);
    const coe = /aguard|pendent|aprovacao/.test(fold(step)) && /coe|comite/.test(fold(step)) && !/desprioriz|cancel/.test(fold(step));
    const done = isDeliveredStatus(t.status);
    const blocked = !!t.blocker?.trim() || ['pendente','aguardando','bloqueado'].includes(status);
    const running = ['em atendimento','em progresso'].includes(status);
    const stage = done ? -1 : blocked ? 4 : /assessment/.test(p) || coe ? 0 :
      /backlog ba|fluxograma|especificacao|analise de negocio/.test(p) ? 1 :
      /backlog|fila dev/.test(p) || status==='backlog' ? 2 :
      running || /desenvolvimento|execucao|homologa|\bqa\b|producao/.test(p) ? 3 : 5;
    const dev = owner(t);
    const assigned = !t.assignee?.trim() || (stage===2 && cfg.ba.includes(dev)) ? 'DEV a alocar' : dev;
    const vp = area(t);
    const start = day(t.startDate), end = day(t.endDate);
    return {t,phase,step,coe,done,running,stage,dev,assigned,vp,start,end,...(done ? delivered(t) : {date:'',source:''})};
  });
  const active = rows.filter(r=>!r.done);
  const deliveries = rows.filter(r=>r.done && r.date && r.date>=cfg.from && r.date<=cfg.to)
    .sort((a,b)=>cmp(a.dev,b.dev)||cmp(a.date,b.date));
  const counts = (list:typeof rows) => stages.map((_,i)=>list.filter(r=>r.stage===i).length);
  return {active,deliveries,rows,counts,totals:counts(active)};
}
export type Data = ReturnType<typeof hubData>;
export function hubGroups(data:Data,cfg:Config,devs:Developer[]) {
  const {active,deliveries,counts}=data;
  const coe=active.filter(r=>r.coe), blocked=active.filter(r=>r.stage===4);
  const schedule=active.filter(r=>r.running).sort((a,b)=>cmp(a.vp,b.vp)||cmp(a.dev,b.dev)||cmp(a.start,b.start)||cmp(a.t.id,b.t.id));
  const days=Array.from({length:31},(_,i)=>shift(cfg.to,i-10));
  const people=unique(deliveries.map(r=>r.dev));
  const names=unique([...devs.map(d=>d.name.trim()),...active.filter(r=>[2,3,4].includes(r.stage)).map(r=>r.assigned)])
    .filter(n=>n&&n!=='DEV a alocar'&&(!cfg.ba.includes(n)||active.some(r=>r.assigned===n&&[3,4].includes(r.stage))));
  const capacity=[...names,'DEV a alocar'].map(name=>{
    const c=counts(active.filter(r=>r.assigned===name));
    return {name,execution:c[3],queue:c[2],blocks:c[4]};
  });
  return {coe,blocked,schedule,people,days,capacity};
}
type Cell = string | number;
export function hubWorkbook(data:Data,cfg:Config,devs:Developer[]) {
  const book = XLSX.utils.book_new();
  const {active,deliveries,rows,counts,totals} = data;
  const sheet = (name:string, headers:string[], body:Cell[][], widths:number[],filter=true) => {
    const ws = XLSX.utils.aoa_to_sheet([headers,...body]);
    ws['!cols']=headers.map((_,i)=>({wch:widths[i] || 9}));
    if (filter && body.length) ws['!autofilter']={ref:ws['!ref']!};
    ws['!rows']=[{hpt:24}];
    XLSX.utils.book_append_sheet(book,ws,name);
  };
  const {coe,blocked,schedule,people,days,capacity}=hubGroups(data,cfg,devs);
  const period=br(cfg.from)+' a '+br(cfg.to);
  const stamp=new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
  sheet('Portfólio',['HUB de RPAs','Quantidade','Referência'],[
    ['Preparação BA',totals[0]+totals[1],'Assessment + Backlog BA'],
    ['Fila DEV',totals[2],'Inclui demandas sem desenvolvedor alocado'],
    ['Em execução',totals[3],'Fase de execução, sem bloqueios'],
    ['Bloqueados',totals[4],'Ver aba Bloqueios'],
    ['Revisar fase',totals[5],'Sem classificação automática'],
    ['Total em aberto',active.length,'Posição atual em '+stamp+' (Brasília)'],
    ['Aguardando CoE',coe.length,'Recorte das abertas, sem somar novamente'],
    ['Cronograma',schedule.length,'Status Em Atendimento ou Em Progresso'],
    ['Entregas da semana',deliveries.length,period],
    ...people.map(person=>[person,deliveries.filter(r=>r.dev===person).length,'Entregas por responsável']),
    ['Concluídas sem data',rows.filter(r=>r.done&&!r.date).length,'Fora do total semanal • ver Base'],
    ['Datas a conferir',deliveries.filter(r=>r.source!=='Histórico').length,'Entregas contabilizadas pelo fim cadastrado']
  ],[38,18,64],false);
  sheet('Esteiras por VP',['VP',...stages,'Total'],unique(active.map(r=>r.vp)).map(v=>{
    const group=active.filter(r=>r.vp===v);return [v,...counts(group),group.length];
  }).concat([['Total',...totals,active.length]]),[35,18,18,19,16,18,19,12],false);
  const title=(r:typeof rows[number])=>[r.t.id,r.t.summary,r.t.automationName||'',r.vp,r.dev];
  const head=['Chamado','Projeto / iniciativa','RPA','VP','Responsável'];
  const widths=[19,65,36,26,32];
  sheet('Bloqueios',[...head,'Motivo registrado','Ação para destravar','Prazo de desbloqueio','Status','Fim previsto'],
    blocked.map(r=>[...title(r),r.t.blocker||'Sem motivo registrado','','',r.t.status,br(r.end)]),[...widths,65,45,26,20,19]);
  sheet('Comitê CoE',[...head,'Fase','Situação','Solicitante'],coe.map(r=>[...title(r),r.phase,r.step,r.t.requester||'']),[...widths,35,38,30]);
  sheet('Entregas',['Responsável','Total por responsável','Entrega','Chamado','Projeto / melhoria','Tipo','VP','Fonte da data','RPA'],
    deliveries.map(r=>[r.dev,deliveries.filter(x=>x.dev===r.dev).length,br(r.date),r.t.id,r.t.summary,r.t.type,r.vp,r.source,r.t.automationName||'']),[32,25,17,18,68,23,28,32,36]);
  sheet('Cronograma',['VP','Dev','Projeto / iniciativa','Chamado','Início','Fim','Status','Datas',...days.map(d=>(d===cfg.to?'▼ ':'')+br(d).slice(0,5))],
    schedule.map(r=>[r.vp,r.dev,r.t.summary,r.t.id,br(r.start),br(r.end),r.t.status,
      !r.start||!r.end?'Incompletas':r.start>r.end?'Invertidas':r.end<days[0]||r.start>days[30]?'Fora da janela':'OK',
      ...days.map(d=>r.start&&r.end&&r.start<=d&&d<=r.end?'████':'')]),[26,30,60,18,15,15,22,21]);
  sheet('Capacidade',['Responsável','Execução','Fila DEV','Bloqueios','Total','Execução | fila | bloqueios'],
    capacity.map(({name,execution,queue,blocks})=>{
      return [name,execution,queue,blocks,execution+queue+blocks,['█','░','▓'].map((symbol,i)=>symbol.repeat(Math.min(50,[execution,queue,blocks][i]))).join('')];
    }),[35,16,16,16,13,58]);
  sheet('Base',[...head,'Gerência / Área','Tipo','Status','Fase','Situação da fase','Grupo','Alocação','Início','Fim','Entrega','Fonte da data','Bloqueio','Descrição'],
    rows.map(r=>[...title(r),area(r.t),r.t.type,r.t.status,r.phase,r.step,r.done?'Entregue':stages[r.stage],r.assigned,br(r.start),br(r.end),br(r.date),r.source,r.t.blocker||'',r.t.description||'']),
    [...widths,30,23,22,35,38,22,30,15,15,15,30,55,78]);
  sheet('Critérios',['HUB de RPAs','Como interpretar'],[
    ['Fonte','Nexus • demandas visíveis em '+stamp+' (Brasília). Nova Automação e Melhoria, exceto canceladas.'],
    ['Período',period+' • filtra entregas. As demais abas mostram a posição atual, sem reconstrução histórica.'],
    ['VP','Campo Gerência / Área do Nexus. Valores vazios aparecem como Sem área.'],
    ['Preparação BA','Assessment e espera pelo CoE, mais Backlog BA, fluxograma e especificação.'],
    ['Fila DEV','Backlog ou fila DEV. BA na fila e demandas sem responsável aparecem como DEV a alocar.'],
    ['Execução','Desenvolvimento, QA, homologação ou produção. Status em andamento também classifica fases desconhecidas.'],
    ['Bloqueios','Motivo preenchido, Pendente ou Aguardando prevalece sobre as fases. Ação e prazo são campos manuais.'],
    ['Cronograma','Em Atendimento e Em Progresso, inclusive bloqueados. ▼ marca o fim do período. Datas fora da janela continuam na lista.'],
    ['Capacidade','Quantidade de demandas, não horas. █ execução, ░ fila, ▓ bloqueios. Barras limitadas a 50 por grupo.'],
    ['Entregas','Última mudança para status entregue. Sem histórico, usa fim cadastrado e sinaliza para conferência.'],
    ['BA selecionados',cfg.ba.join(', ')||'Nenhum']
  ],[30,135],false);
  return book;
}
type Props = {tasks:Task[]; phases:WorkflowPhase[]; devs:Developer[]};
export function HubRpas({tasks,phases,devs}:Props) {
  const today=local(new Date());
  const monday=shift(today,-((new Date(today+'T00:00:00Z').getUTCDay()+6)%7));
  const [cfg,set]=useState<Config>({from:monday,to:shift(monday,4),ba:[]});
  const [error,setError]=useState('');
  const data=useMemo(()=>hubData(tasks,phases,cfg),[tasks,phases,cfg]);
  const valid=cfg.from && cfg.to && cfg.from<=cfg.to && cfg.from>='1900-01-01' && cfg.to<='9999-12-01';
  const names=unique([...devs.map(d=>d.name.trim()),...data.active.map(r=>r.dev)]).filter(n=>n&&n!=='Sem responsável');
  const changeWeek=(offset:number)=>set({...cfg,from:shift(monday,offset),to:shift(monday,offset+4)});
  const field='block mt-1 w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950 p-2 text-sm text-white';
  const [creating,setCreating]=useState(false);
  const downloadPpt=async()=>{
    if (!valid || creating) return;
    setCreating(true);
    setError('');
    try {
      const {buildHubPpt}=await import('./HubRpasPpt');
      const deck=buildHubPpt(data,cfg,hubGroups(data,cfg,devs));
      await deck.writeFile({fileName:'HUB_RPAs_'+cfg.from+'_'+cfg.to+'.pptx',compression:true});
    } catch (err) {
      console.error('HUB de RPAs • PowerPoint',err);
      setError('Falha ao gerar o PowerPoint. Confira o período e tente novamente.');
    } finally { setCreating(false); }
  };
  const download=()=>{
    if (!valid) return;
    setError('');
    try {
      XLSX.writeFile(hubWorkbook(data,cfg,devs),'HUB_RPAs_'+cfg.from+'_'+cfg.to+'.xlsx',{compression:true});
    } catch { setError('Falha ao gerar o Excel. Confira o período e tente novamente.'); }
  };
  return <section className="rounded-2xl border border-indigo-500/40 bg-slate-800 p-5 space-y-4">
    <div className="flex flex-wrap justify-between items-center gap-3">
      <div><h3 className="text-lg font-bold text-white">HUB de RPAs</h3>
        <p className="text-xs text-slate-300">Portfólio, cronograma, capacidade e entregas. A VP corresponde ao campo Gerência / Área.</p></div>
      <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!valid||creating} onClick={downloadPpt} className="bg-orange-700 hover:bg-orange-600 rounded-lg px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{creating?'Gerando PowerPoint…':'Baixar PowerPoint (.pptx)'}</button>
      <button type="button" disabled={!valid} onClick={download} className="bg-emerald-700 hover:bg-emerald-600 rounded-lg px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Baixar Excel · 9 abas</button>
      </div>
    </div>
    <div className="flex flex-wrap gap-3 items-end text-xs text-slate-300">
      <label>Entregas de<input type="date" className={field} value={cfg.from} onChange={e=>set({...cfg,from:e.target.value})}/></label>
      <label>Até<input type="date" className={field} value={cfg.to} onChange={e=>set({...cfg,to:e.target.value})}/></label>
      <button type="button" onClick={()=>changeWeek(-7)} className="rounded-lg bg-slate-700 px-3 py-3">Semana anterior</button>
      <button type="button" onClick={()=>changeWeek(0)} className="rounded-lg bg-slate-700 px-3 py-3">Semana atual</button>
    </div>
    {(!valid || error) && <p role="alert" className="text-rose-300 text-sm">{!valid?'Informe um período válido para as entregas.':error}</p>}
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
      {['Preparação BA','Fila DEV','Em execução','Bloqueados','Entregas no período'].map((label,i)=>
        <div key={label} className="rounded-lg bg-slate-950/50 px-3 py-2"><div className="text-xs text-slate-300">{label}</div>
        <strong className={i===3?'text-rose-300 text-xl':i===4?'text-emerald-300 text-xl':'text-indigo-300 text-xl'}>
          {[data.totals[0]+data.totals[1],data.totals[2],data.totals[3],data.totals[4],data.deliveries.length][i]}
        </strong></div>)}
    </div>
    {data.totals[5]>0 && <p className="text-xs text-amber-300">Demandas com fase a revisar na aba Base: {data.totals[5]}</p>}
    <details className="text-sm text-slate-200"><summary className="cursor-pointer text-indigo-300">Configurar responsáveis BA</summary>
      <p className="text-xs my-3">Selecione quem atua como BA. As demandas dessas pessoas na fila DEV entram em “DEV a alocar”.</p>
      <div className="flex flex-wrap gap-3">{names.map(n=><label key={n} className="text-xs flex gap-2 items-center">
        <input type="checkbox" checked={cfg.ba.includes(n)} onChange={e=>set({...cfg,ba:e.target.checked?[...cfg.ba,n]:cfg.ba.filter(x=>x!==n)})}/>{n}</label>)}</div>
    </details>
  </section>;
}
