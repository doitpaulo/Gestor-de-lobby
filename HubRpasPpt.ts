import PptxGenJS from 'pptxgenjs';
import type { Config, Data, hubGroups } from './HubRpas';

type Groups = ReturnType<typeof hubGroups>;
type Slide = ReturnType<PptxGenJS['addSlide']>;
const blue='0629F4', ink='090E37', grey='616D88', red='BE2344', green='14794F', pale='F1F3FA';
const short=(d:string)=>d ? d.slice(8,10)+'/'+d.slice(5,7) : '—';
const full=(d:string)=>d.split('-').reverse().join('/');
const pages=<T,>(items:T[],size:number)=>Array.from({length:Math.ceil(items.length/size)},(_,i)=>items.slice(i*size,(i+1)*size));
const tidy=(s:string)=>s.replace(/\s+/g,' ').trim();
const clipped=(s:string,n:number)=>tidy(s).length>n ? tidy(s).slice(0,n-1)+'…' : tidy(s);

export function buildHubPpt(data:Data,cfg:Config,groups:Groups) {
  const ppt=new PptxGenJS();
  ppt.layout='LAYOUT_WIDE';
  ppt.author='Nexus';
  ppt.title='HUB de RPAs • '+full(cfg.from)+' a '+full(cfg.to);
  const {active,deliveries,totals,counts}=data;
  const {coe,blocked,schedule,days,capacity,people}=groups;
  const extraction=new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
  const period=full(cfg.from)+' a '+full(cfg.to);
  const vp=[...new Set(active.map(r=>r.vp))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const txt=(s:Slide,value:string|number,x:number,y:number,w:number,h:number,size:number,color=ink,bold=false,align:'center'|'left'|'right'='left')=>{
    s.addText(tidy(String(value)),{x,y,w,h,fontFace:'Poppins',fontSize:size,color,bold,align,
      valign:'middle',margin:0,paraSpaceAfter:0,paraSpaceBefore:0,fit:'shrink',breakLine:false});
  };
  // Background bands, chart bars and the cutoff marker sit behind their labels.
  const bar=(s:Slide,x:number,y:number,w:number,h:number,color:string)=>{
    if(w>0) s.addShape(ppt.ShapeType.rect,{x,y,w,h,fill:{color},line:{transparency:100}});
  };
  let page=0;
  const start=(name:string,subtitle:string,i:number,n:number)=>{
    const s=ppt.addSlide();
    s.background={color:'FFFFFF'};
    txt(s,'PMO / HIPERAUTOMAÇÃO & IA',.47,.18,6,.22,8.5,blue,true);
    txt(s,'NEXUS  |  '+extraction+' BRT'+(n>1?'  •  '+(i+1)+'/'+n:''),8,.18,4.85,.22,8.4,grey,true,'right');
    txt(s,name,.46,.48,12.4,.56,27,blue,true);
    txt(s,subtitle,.47,1.10,12.35,.3,10.6,grey);
    txt(s,String(++page).padStart(2,'0'),12.41,7.09,.43,.21,9.5,blue,true,'right');
    return s;
  };
  const head=(s:Slide,y:number,widths:number[],labels:string[])=>{
    bar(s,.47,y,widths.reduce((a,b)=>a+b,0),.34,blue);
    let x=.47;
    widths.forEach((w,j)=>{txt(s,labels[j],x+.065,y,w-.13,.34,8.2,'FFFFFF',true);x+=w;});
  };
  const coeText=coe.length?'Comitê de Priorização • '+coe.length+' aguardando CoE | '+[...new Set(coe.map(r=>r.dev))].join(', '):'Comitê de Priorização • Nenhuma demanda aguardando CoE';
  const deliveryGroups=people.flatMap(dev=>{
    const list=deliveries.filter(r=>r.dev===dev);
    return pages(list,4).map((items,index)=>({dev,items,index,total:list.length}));
  });
  const portfolioPages=Math.max(1,Math.ceil(vp.length/4),Math.ceil(blocked.length/3),Math.ceil(deliveryGroups.length/4));
  for(let i=0;i<portfolioPages;i++){
    const s=start('Portfólio em uma página','Da preparação à execução, posição das demandas por fase da esteira.'+
      (totals[5]?' Fase a revisar em '+totals[5]+' demanda(s).':''),i,portfolioPages);
    ['Preparação BA','Fila DEV','Em execução','Bloqueados'].forEach((label,j)=>{
      const x=.47+3.14*j;
      txt(s,[totals[0]+totals[1],totals[2],totals[3],totals[4]][j],x,1.47,2.88,.58,33,j===3?red:blue,true);
      txt(s,label,x,2.07,2.9,.27,10,grey);
      bar(s,x,2.54,2.88,.015,'D8DDEB');
    });
    txt(s,'Esteiras por VP (fase do projeto)',.47,2.67,8.6,.35,15,ink,true);
    txt(s,'Ações para destravar',9.42,2.67,3.46,.35,15,ink,true);
    const widths=[2.04,1.27,1.34,1.39,1.18,1.36];
    head(s,3.12,widths,['VP','Assessment','Backlog BA','Backlog DEV','Execução','Bloqueados']);
    const notes:string[]=[];
    const vps=vp.slice(i*4,i*4+4);
    vps.forEach((name,j)=>{
      const y=3.46+j*.33;
      if(j%2===0)bar(s,.47,y,8.58,.33,pale);
      const c=counts(active.filter(r=>r.vp===name));
      let x=.47;
      [name,...c.slice(0,5)].forEach((v,k)=>{
        txt(s,v,x+.065,y,widths[k]-.13,.33,k?10:9.8,k===5&&c[4]?red:ink,k===0);
        x+=widths[k];
      });
    });
    if(!vps.length)txt(s,vp.length?'VPs nas páginas anteriores.':'Sem projetos ou melhorias em aberto.',.53,3.57,8,.3,10,grey);
    txt(s,clipped(coeText,101),.47,4.8,8.63,.31,11,blue,true);
    const locks=blocked.slice(i*3,i*3+3);
    if(!locks.length)txt(s,blocked.length?'Bloqueios nas páginas anteriores.':'Nenhum bloqueio registrado.',9.43,3.15,3.4,.4,10,grey);
    locks.forEach((r,j)=>{
      const y=3.1+j*.78,reason=r.t.blocker?.trim()||'Motivo não informado';
      txt(s,clipped(r.t.automationName||r.t.summary,43),9.43,y,3.4,.2,9.4,red,true);
      txt(s,clipped(reason,91),9.43,y+.2,3.4,.34,8.5);
      txt(s,clipped(r.dev,26)+' • Prazo a definir',9.43,y+.54,3.4,.18,7.5,grey);
      notes.push([r.t.id,r.t.summary,r.dev,reason].join(' | '));
    });
    txt(s,'Entregas da semana • '+deliveries.length+' concluídas',.47,5.13,6.43,.31,14,green,true);
    txt(s,period,6.97,5.15,2.03,.25,8.7,ink,true,'right');
    const groupsHere=deliveryGroups.slice(i*4,i*4+4);
    if(!groupsHere.length)txt(s,deliveries.length?'Entregas nas páginas anteriores.':'Nenhuma entrega registrada no período.',.47,5.78,10,.32,10,grey);
    groupsHere.forEach(({dev,items,index,total},j)=>{
      const x=.47+3.14*j;
      txt(s,dev,x,5.56,2.05,.22,10,ink,true);
      txt(s,index?'continuação':total+(total===1?' entrega':' entregas'),x+2.06,5.56,.92,.22,8.4,green,true,'right');
      bar(s,x,5.82,2.98,.015,green);
      items.forEach((r,k)=>{
        const y=5.85+k*.305;
        txt(s,clipped(r.t.summary,53),x,y,2.43,.30,7.7);
        txt(s,short(r.date)+(r.source==='Histórico'?'':'*'),x+2.45,y,.53,.30,7.7,green,true,'right');
        notes.push([r.dev,r.t.id,r.t.summary,full(r.date),r.source].join(' | '));
      });
    });
    if(deliveries.some(r=>r.source!=='Histórico'))txt(s,'* Data de fim cadastrada, sem confirmação no histórico.',.47,7.11,10,.18,7.4,grey);
    s.addNotes([coeText,...notes].join('\n'));
  }
  const timePages=Math.max(1,Math.ceil(schedule.length/9),Math.ceil(coe.length/2),Math.ceil(blocked.length/3));
  for(let i=0;i<timePages;i++){
    const s=start('Cronograma dos projetos e melhorias',schedule.length+' iniciativas em atendimento ou progresso, agrupadas por VP e ordenadas por Dev e data de início.',i,timePages);
    const gx=7.68,unit=5.16/31;
    head(s,1.64,[4.70,1.32,.59,.60,5.16],['Projeto / iniciativa','Dev','Início','Fim','']);
    days.forEach((date,j)=>{
      if(j%3===0&&j<30)txt(s,short(date),gx+j*unit,1.64,.48,.34,7.4,'FFFFFF',true,'center');
    });
    const list=schedule.slice(i*9,i*9+9), notes:string[]=[];
    if(!list.length)txt(s,schedule.length?'Cronograma nas páginas anteriores.':'Sem iniciativas em atendimento ou progresso.',.53,2.15,10,.3,11,grey);
    list.forEach((r,j)=>{
      const y=1.98+.367*j;
      if(j%2===0)bar(s,.47,y,12.37,.367,'F5F7FB');
      txt(s,clipped(r.t.summary,100),.535,y,4.56,.36,8.5,ink,true);
      txt(s,r.dev,5.235,y+.008,1.23,.18,8.1,ink,true);
      txt(s,r.vp,5.235,y+.185,1.23,.16,7.2,grey);
      txt(s,short(r.start),6.51,y,.55,.36,8.3);
      txt(s,short(r.end),7.1,y,.55,.36,8.3);
      const left=days.findIndex(date=>date>=r.start);
      const width=days.filter(date=>date>=r.start&&date<=r.end).length;
      if(!r.start||!r.end||r.start>r.end||!width){
        txt(s,!r.start||!r.end?'Datas incompletas':r.start>r.end?'Datas invertidas':'Fora da janela',gx+2,y,3,.36,8,grey);
      }else bar(s,gx+left*unit,y+.115,width*unit,.137,blue);
      notes.push([r.t.id,r.t.summary,r.dev,r.vp,full(r.start),full(r.end)].join(' | '));
    });
    const cut=gx+10.5*unit;
    if(list.length)bar(s,cut,1.98,.013,.367*list.length+.055,red);
    txt(s,'Corte '+short(cfg.to),cut-.62,5.33,1.24,.18,7.4,red,true,'center');
    txt(s,'Comitê de Priorização • '+coe.length+' aguardando CoE',.47,5.49,12.3,.25,11.4,blue,true);
    const committee=coe.slice(i*2,i*2+2).map(r=>[r.t.id,r.t.summary,r.dev].join(' • '));
    txt(s,committee.map(line=>clipped(line,110)).join('   |   ')||(coe.length?'Ver páginas anteriores.':'Sem pendências no comitê.'),.47,5.75,12.34,.39,8.8,grey);
    txt(s,'Bloqueios que afetam o portfólio',.47,6.26,12.3,.26,11.4,red,true);
    const issues=blocked.slice(i*3,i*3+3).map(r=>(r.t.automationName||r.t.summary)+' — '+(r.t.blocker||'Motivo não informado'));
    txt(s,issues.map(line=>clipped(line,87)).join('   |   ')||(blocked.length?'Ver páginas anteriores.':'Sem bloqueios registrados.'),.47,6.54,12.35,.39,8.7,grey);
    txt(s,'Fonte • Nexus, posição da extração. Janela de '+full(days[0])+' a '+full(days[30])+'.',.47,7.1,11,.2,7.5,grey);
    s.addNotes([...notes,...committee,...issues].join('\n')||'Sem iniciativas no recorte.');
  }

  const colors=[blue,'8692AA',red];
  const max=Math.max(1,...capacity.map(r=>r.execution+r.queue+r.blocks));
  const capPages=pages(capacity,8);
  capPages.forEach((group,i)=>{
    const s=start('Capacidade: distribuição da carga','Volume por Dev no Nexus, separado em execução, fila e bloqueios na data de extração.',i,capPages.length);
    ['Em execução','Fila DEV','Bloqueados'].forEach((label,j)=>{
      bar(s,.48+j*2.68,1.66,.13,.13,colors[j]);
      txt(s,label,.68+j*2.68,1.58,2.28,.27,9.8,grey);
    });
    const widths=[3.48,1.37,1.37,1.40,4.75];
    head(s,2.06,widths,['Responsável','Execução','Fila DEV','Bloqueios','Distribuição por quantidade de demandas']);
    const rh=Math.min(.45,3.16/group.length);
    group.forEach((r,j)=>{
      const y=2.4+rh*j;
      if(j%2===0)bar(s,.47,y,12.37,rh,pale);
      txt(s,r.name,.54,y,3.32,rh,10.8,ink,true);
      let left=8.16;
      [r.execution,r.queue,r.blocks].forEach((v,k)=>{
        txt(s,v,4.02+1.37*k,y,1.23,rh,11,k===2&&v?red:ink,true);
        const w=4.57*v/max;
        bar(s,left,y+(rh-.18)/2,w,.18,colors[k]);
        left+=w;
      });
    });
    txt(s,clipped(coeText,125),.47,5.86,12.33,.36,13.2,blue,true);
    const unassigned=capacity.find(r=>r.name==='DEV a alocar')?.queue||0;
    txt(s,'Fila sem DEV definido • '+unassigned+' demanda(s). Inclui itens sem responsável ou atribuídos aos BAs selecionados.',.47,6.43,12.3,.27,9.3,grey);
    txt(s,'A visão mede quantidade de demandas por fase, não horas ou disponibilidade.',.47,6.88,11.7,.24,9,grey);
    s.addNotes(coeText);
  });
  return ppt;
}
