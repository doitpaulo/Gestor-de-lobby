import { Appearance, AppearanceSettings, DashboardChoice, ThemeTools, useAppearance } from './NexusAppearance';
import { HubRpas } from './HubRpas';

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { HashRouter, Routes, Route, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, 
  PieChart, Pie, Cell, LabelList, ComposedChart, Line, AreaChart, Area, LineChart 
} from 'recharts';
import * as XLSX from 'xlsx';
import pptxgen from 'pptxgenjs';
import { StorageService } from './services/storageService';
import { ExcelService } from './services/excelService';
import { BackupService } from './services/backupService';
import { FirebaseService, auth } from './services/firebase';
import { BackupManagementSection } from './components/BackupManagementSection';
import { DeveloperManagementModal } from './components/DeveloperManagementModal';
import { NotificationCenter } from './components/NotificationCenter';
import { TodayNotificationBanner } from './components/TodayNotificationBanner';
import { AIAgentApiModal } from './components/AIAgentApiModal';
import { AdminUserManagementView } from './components/AdminUserManagementView';
import { PendingAccessScreen } from './components/PendingAccessScreen';
import { ForcePasswordChangeScreen } from './components/ForcePasswordChangeScreen';
import { AccountHelpModal } from './components/AccountHelpModal';
import { NotificationService } from './services/notificationService';
import { OWNER_EMAIL, isUserAdmin, isOwnerUser, isTaskAuthorized, getUserPermissions } from './services/storageService';
import { normalizeTaskHistory, NEXUS_OWNER_UID, Task, SubTask, Developer, User, WorkspaceMember, UserRole, UserStatus, UserPermissions, TaskType, Priority, HistoryEntry, WorkflowPhase, Robot, DocumentConfig, Sprint, SprintTask, DevOpsConfig, isCompletedStatus, isCancelledStatus, isTerminalStatus, normalizeStatus, normalizeTaskType, formatCivilDate, parseCivilDate, getTodayCivilString, isValidDurationString, parseDuration, getTaskSprintId, getTaskSprint } from './types';
import { IconHome, IconKanban, IconList, IconUpload, IconDownload, IconUsers, IconClock, IconChevronLeft, IconPlus, IconProject, IconCheck, IconChartBar, IconRobot, IconDocument, IconSprint, IconSearch, IconCalendar, IconTerminal, IconShieldCheck, IconMenu, IconX, IconPencil, IconBell, IconAlertCircle, IconBot, IconCode, IconKey } from './components/Icons';
import { DEFAULT_PLANNING_CONFIG, PlanningDriver, addCalendarDaysIso, applyPlanningFieldChange, calculateBusinessHoursBetween, calculateEndDateFromHours, formatHoursAsDuration, getTaskPlanningMetrics, roundPlanningHours } from './services/planningUtils';
import { collectRegisteredIterationPaths, deriveDatesFromDevOpsSprintName, extractDevOpsProjectPrefix, formatDevOpsSprintName, normalizeIterationPath } from './services/sprintUtils';

// --- Constants ---
const TASK_TYPES = ['Incidente', 'Melhoria', 'Nova Automação', 'Agendamento de Execução', 'Demanda Interna'];
const PRIORITIES = ['1 - Crítica', '2 - Alta', '3 - Moderada', '4 - Baixa'];
const STATUSES = ['Novo', 'Pendente', 'Em Atendimento', 'Em Progresso', 'Resolvido', 'Fechado', 'Aguardando', 'Concluído', 'Backlog', 'Cancelado'];

const DEFAULT_DOCS: DocumentConfig[] = [
    { id: 'doc1', label: 'Planilha BC', active: true },
    { id: 'doc2', label: 'Desenho Macro', active: true },
    { id: 'doc3', label: 'Requisito Funcional e Técnico', active: true },
    { id: 'doc4', label: 'Estudo de Viabilidade / Comitê', active: true },
    { id: 'doc5', label: 'Informativo de Kick Off', active: true },
    { id: 'doc6', label: 'Desenho AS-IS', active: true },
    { id: 'doc7', label: 'Template DOR', active: true },
    { id: 'doc8', label: 'Desenho TO-BE', active: true },
    { id: 'doc9', label: 'PDD', active: true },
    { id: 'doc10', label: 'SDD', active: true },
    { id: 'doc11', label: 'Plano de Teste Homologação (QA)', active: true },
    { id: 'doc12', label: 'Plano de Teste Produção (QA)', active: true },
    { id: 'doc13', label: 'DoD', active: true },
    { id: 'doc14', label: 'Informativo Go Live', active: true },
];

const DEFAULT_WORKFLOW: WorkflowPhase[] = [
    {
        id: '1',
        name: 'Assessment',
        statuses: [
            'Não iniciado', 
            'Concluído', 
            'Aguardando Aprovação CoE', 
            'Em andamento', 
            'Despriorizado CoE', 
            'Cancelado',
            'Validar Business Case',
            'Elaborar Business Case'
        ],
        activities: ['Validar Business Case', 'Elaborar Business Case']
    },
    {
        id: 'phase_backlog',
        name: 'Backlog',
        statuses: [
            'Não iniciado',
            'Backlog',
            'Priorizado',
            'Em Refinamento',
            'Concluído'
        ],
        activities: ['Priorização', 'Refinamento Técnico', 'Estimativa Macro']
    },
    {
        id: '2',
        name: 'Fluxograma do Processo',
        statuses: [
            'Não iniciado', 
            'Concluído', 
            'Em andamento',
            'Elaborar desenho AS-IS',
            'Validar desenho AS-IS',
            'Elaborar desenho TO-BE',
            'Validar desenho TO-BE'
        ],
        activities: ['Elaborar desenho AS-IS', 'Validar desenho AS-IS', 'Elaborar desenho TO-BE', 'Validar desenho TO-BE']
    },
    {
        id: '3',
        name: 'Especificação do Processo',
        statuses: [
            'Não iniciado', 
            'Concluído',
            'Elaborar PDD/BA',
            'Validar PDD/BA + DEV',
            'Elaborar DoR/BA',
            'Validar DoR/BA + DEV',
            'Elaborar SDD/DEV',
            'Validar SDD/DEV'
        ],
        activities: ['Elaborar PDD/BA', 'Validar PDD/BA + DEV', 'Elaborar DoR/BA', 'Validar DoR/BA + DEV', 'Elaborar SDD/DEV', 'Validar SDD/DEV']
    },
    {
        id: '4',
        name: 'Desenvolvimento',
        statuses: [
            'Não iniciado', 
            'Concluído', 
            'Elaborar DoD – BA',
            'Validar DoD – BA / DEV / DEV SR',
            'Elaborar Plano de Teste QA/DEV'
        ],
        activities: ['Elaborar DoD – BA', 'Validar DoD – BA / DEV / DEV SR', 'Elaborar Plano de Teste QA/DEV']
    },
    {
        id: '5',
        name: 'QA | Homologação | Prod',
        statuses: [
            'Não iniciado', 
            'Concluído', 
            'Executar QA',
            'Executar Homologação',
            'Executar Produção',
            'Acompanhar Primeiras Execuções',
            'Validar QA / Homologação / Produção'
        ],
        activities: ['Executar QA', 'Executar Homologação', 'Executar Produção', 'Acompanhar Primeiras Execuções', 'Validar QA / Homologação / Produção']
    }
];

// --- Widget Interface ---

interface Widget {
    id: string;
    type: string;
    title: string;
    size: 'half' | 'full';
    visible: boolean;
    visualStyle?: 'bar' | 'pie' | 'line' | 'area';
}

const DEFAULT_WIDGETS: Widget[] = [
    { id: 'w1', type: 'cards', title: 'Visão Geral', size: 'full', visible: true },
    { id: 'w2', type: 'priority', title: 'Demandas por Prioridade', size: 'half', visible: true, visualStyle: 'bar' },
    { id: 'w3', type: 'status', title: 'Status por Tipo', size: 'half', visible: true },
    { id: 'w4', type: 'devType', title: 'Volume por Desenvolvedor', size: 'full', visible: true },
    { id: 'w5', type: 'capacity', title: 'Capacidade & Sugestões', size: 'full', visible: true },
    { id: 'w6', type: 'incidentByAuto', title: 'Top Incidentes por Sistema', size: 'half', visible: true, visualStyle: 'bar' },
    { id: 'w7', type: 'automationsByManager', title: 'Automações por Gerência', size: 'half', visible: true },
    { id: 'w8', type: 'completedKPIs', title: 'KPIs de Entrega (Concluídos)', size: 'full', visible: true },
    { id: 'w9', type: 'fteByManager', title: 'Valor FTE por Área', size: 'full', visible: true, visualStyle: 'bar' },
    { id: 'w10', type: 'hoursByProject', title: 'Horas por Projeto (Subtarefas)', size: 'full', visible: true, visualStyle: 'bar' },
    { id: 'w11', type: 'hoursByDev', title: 'Horas por Desenvolvedor (Subtarefas)', size: 'half', visible: true, visualStyle: 'bar' },
    { id: 'w12', type: 'estVsAct', title: 'Estimado vs Realizado (Total)', size: 'half', visible: true, visualStyle: 'bar' },
    { id: 'w13', type: 'portfolioForecast', title: 'Previsão de Conclusão do Portfólio', size: 'full', visible: true },
];

const calculateTaskProgress = (task: Task, workflowConfig: WorkflowPhase[]): number => {
    if (['Concluído', 'Resolvido', 'Fechado'].includes(task.status)) return 100;
    if (!task.projectData) return 0;
    
    const currentId = task.projectData.currentPhaseId;
    let index = workflowConfig.findIndex((w: any) => w.id === currentId);
    if (index === -1) index = 0;
    
    const status = task.projectData.phaseStatus?.toLowerCase() || '';
    const isCompleted = status.includes('concluído') || status.includes('concluido') || status.includes('finalizado');
    
    const completedPhases = index + (isCompleted ? 1 : 0);
    return Math.min(100, Math.round((completedPhases / workflowConfig.length) * 100));
};

const formatDuration = (hours: number): string => {
    if (hours === 0) return "0h";
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
};

const getSprintNameFromDate = (dateStr: string | undefined): string => {
    if (!dateStr) return "";
    let devOpsCtx: Partial<DevOpsConfig> | undefined;
    try {
        devOpsCtx = StorageService.getDevOpsConfig();
    } catch {}
    return formatDevOpsSprintName(dateStr, devOpsCtx);
};

const getDevWorkload = (devName: string, tasks: Task[], excludeTaskId?: string): number => {
    if (!devName) return 0;
    return tasks
        .filter(t => 
            t.assignee === devName && 
            t.id !== excludeTaskId && 
            !['Concluído', 'Resolvido', 'Fechado'].includes(t.status)
        )
        .reduce((acc, t) => acc + parseDuration(t.estimatedTime), 0);
};

// --- Consolidated Report Logic ---

const ConsolidatedReportService = {
  exportExcel: (tasks: Task[], robots: Robot[], workflowConfig: WorkflowPhase[], docsConfig: DocumentConfig[], devs: Developer[]) => {
    const wb = XLSX.utils.book_new();

    // 1. Dashboard Summary
    const activeTasks = tasks.filter(t => !['Concluído', 'Resolvido', 'Fechado'].includes(t.status));
    const dashData = [
      { Métrica: 'Total de Demandas Ativas', Valor: activeTasks.length },
      { Métrica: 'Incidentes Ativos', Valor: activeTasks.filter(t => t.type === 'Incidente').length },
      { Métrica: 'Melhorias Ativas', Valor: activeTasks.filter(t => t.type === 'Melhoria').length },
      { Métrica: 'Novas Automações Ativas', Valor: activeTasks.filter(t => t.type === 'Nova Automação').length },
      { Métrica: 'Agendamentos de Execução Ativos', Valor: activeTasks.filter(t => t.type === 'Agendamento de Execução').length },
      { Métrica: 'Demandas Internas Ativas', Valor: activeTasks.filter(t => t.type === 'Demanda Interna').length },
      { Métrica: 'Total de Robôs Cadastrados', Valor: robots.length },
      { Métrica: 'Robôs Ativos', Valor: robots.filter(r => r.status === 'ATIVO').length }
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dashData), "Resumo Dashboard");

    // 2. Projetos & Status Global
    const projectsData = tasks.map(t => ({
      'ID': t.id,
      'Tipo': t.type,
      'Resumo': t.summary,
      'Status Global': t.status,
      'Prioridade': t.priority,
      'Responsável': t.assignee || 'Não Atribuído',
      'Solicitante': t.requester || 'N/A',
      'Data Início': t.startDate || '-',
      'Data Fim Prevista': t.endDate || '-',
      'Gerência': t.managementArea || 'N/A',
      'FTE': t.fteValue || 0,
      'Bloqueio': t.blocker || '-'
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(projectsData), "Base de Projetos");

    // 3. Esteira Documental
    const activeDocs = docsConfig.filter(d => d.active);
    const docPipelineData = tasks.filter(t => t.type === 'Melhoria' || t.type === 'Nova Automação').map(t => {
      const row: any = { 'Projeto': t.summary, 'Responsável': t.assignee || '-' };
      activeDocs.forEach(d => {
        row[d.label] = (t.docStatuses || {})[d.id] || 'Pendente';
      });
      return row;
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(docPipelineData), "Esteira Documental");

    // 4. Fluxo de Fases (Workflow)
    const flowData = tasks.filter(t => t.type === 'Melhoria' || t.type === 'Nova Automação').map(t => {
      const row: any = { 'Projeto': t.summary };
      workflowConfig.forEach(phase => {
        const isCurrent = t.projectData?.currentPhaseId === phase.id;
        row[phase.name] = isCurrent ? (t.projectData?.phaseStatus || 'Não Iniciado') : 'Aguardando/Concluído';
      });
      return row;
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(flowData), "Fluxo de Fases");

    // 5. Inventário de Robôs
    const robotData = robots.map(r => ({
      'Robô': r.name,
      'Status': r.status,
      'Área': r.area,
      'Desenvolvedor': r.developer,
      'FTE Gerado': r.fte || 0,
      'Ticket Origem': r.ticketNumber || '-',
      'Pasta': r.folder
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(robotData), "Inventário RPA");

    // 6. Demandas de Envio & Custos (Agendamentos de Execução)
    const schedTasks = tasks.filter(t => t.type === 'Agendamento de Execução' || t.hasCost !== undefined);
    if (schedTasks.length > 0) {
      const enviosCustosData = schedTasks.map(t => {
        const dispatch = Number(t.dispatchCount) || 0;
        const cost = Number(t.costValue) || 0;
        const unitCost = dispatch > 0 && cost > 0 ? (cost / dispatch).toFixed(4) : '-';
        return {
          'ID / Chamado': t.id,
          'Demanda / Resumo': t.summary,
          'Automação / Robô': t.automationName || t.category || '-',
          'Houve Custo?': t.hasCost ? 'Sim' : 'Não',
          'Quantidade de Envios': dispatch > 0 ? dispatch : 0,
          'Valor do Custo (R$)': cost > 0 ? cost : 0,
          'Custo Unitário (R$/envio)': unitCost,
          'Responsável': t.assignee || 'Não Atribuído',
          'Status': t.status,
          'Prioridade': t.priority,
          'Solicitante': t.requester || '-',
          'Data Registro': t.createdAt ? new Date(t.createdAt).toLocaleDateString('pt-BR') : '-'
        };
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(enviosCustosData), "Envios e Custos");
    }

    XLSX.writeFile(wb, `Nexus_Consolidado_${new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')}.xlsx`);
  },

  exportPPT: async (tasks: Task[], robots: Robot[], workflowConfig: WorkflowPhase[], docsConfig: DocumentConfig[], devs: Developer[]) => {
    const pres = new pptxgen();
    pres.layout = 'LAYOUT_WIDE';
    
    // Theme colors
    const BG_COLOR = '0f172a';
    const ACCENT_COLOR = '6366f1';
    const TEXT_COLOR = 'FFFFFF';
    const SUBTEXT_COLOR = '94a3b8';

    // Slide 1: Cover
    let slide = pres.addSlide();
    slide.background = { color: BG_COLOR };
    slide.addText("Nexus Project", { x: 0.5, y: 2.5, w: '90%', fontSize: 44, color: TEXT_COLOR, bold: true, align: 'center' });
    slide.addText("Relatório Consolidado de Gestão Semanal", { x: 0.5, y: 3.5, w: '90%', fontSize: 24, color: ACCENT_COLOR, align: 'center' });
    slide.addText(`Gerado em: ${new Date().toLocaleDateString('pt-BR')}`, { x: 0.5, y: 4.5, w: '90%', fontSize: 14, color: SUBTEXT_COLOR, align: 'center' });

    // Slide 2: Executive Dashboard
    const activeTasks = tasks.filter(t => !['Concluído', 'Resolvido', 'Fechado'].includes(t.status));
    slide = pres.addSlide();
    slide.background = { color: BG_COLOR };
    slide.addText("Visão Executiva do Portfólio", { x: 0.5, y: 0.5, fontSize: 24, color: TEXT_COLOR, bold: true });
    
    const drawKPI = (x: number, y: number, label: string, val: string, color: string) => {
      slide.addShape(pres.ShapeType.roundRect, { x, y, w: 1.95, h: 1.5, fill: { color: '1e293b' }, line: { color, width: 2 } });
      slide.addText(label, { x, y: y + 0.2, w: 1.95, fontSize: 10, color: SUBTEXT_COLOR, align: 'center' });
      slide.addText(val, { x, y: y + 0.6, w: 1.95, fontSize: 28, color: TEXT_COLOR, bold: true, align: 'center' });
    };

    drawKPI(0.35, 1.5, "Total Ativos", activeTasks.length.toString(), ACCENT_COLOR);
    drawKPI(2.45, 1.5, "Incidentes", activeTasks.filter(t => t.type === 'Incidente').length.toString(), 'e11d48');
    drawKPI(4.55, 1.5, "Melhorias", activeTasks.filter(t => t.type === 'Melhoria').length.toString(), '10b981');
    drawKPI(6.65, 1.5, "Novas Auto.", activeTasks.filter(t => t.type === 'Nova Automação').length.toString(), '8b5cf6');
    drawKPI(8.75, 1.5, "Agendamentos", activeTasks.filter(t => t.type === 'Agendamento de Execução').length.toString(), 'f59e0b');
    drawKPI(10.85, 1.5, "Dem. Internas", activeTasks.filter(t => t.type === 'Demanda Interna').length.toString(), '06b6d4');

    // Slide 3: Status da Esteira Documental (Top 10 Projetos)
    slide = pres.addSlide();
    slide.background = { color: BG_COLOR };
    slide.addText("Status da Esteira Documental (Projetos em Andamento)", { x: 0.5, y: 0.5, fontSize: 20, color: TEXT_COLOR, bold: true });
    
    const projectDocs = tasks.filter(t => (t.type === 'Melhoria' || t.type === 'Nova Automação') && !['Concluído', 'Resolvido', 'Fechado'].includes(t.status)).slice(0, 10);
    const activeDocs = docsConfig.filter(d => d.active).slice(0, 5); // Limit columns for PPT visibility
    
    const docTableHeader = ['Projeto', ...activeDocs.map(d => d.label)];
    const docTableRows = projectDocs.map(p => [
      p.summary.substring(0, 30),
      ...activeDocs.map(d => (p.docStatuses || {})[d.id] || 'Pendente')
    ]);

    slide.addTable([docTableHeader, ...docTableRows] as any, { 
      x: 0.5, y: 1.2, w: 12, 
      color: 'cbd5e1', fill: { color: '1e293b' }, fontSize: 10, 
      border: { type: 'solid', color: '334155', pt: 0.5 } 
    });

    // Slide 4: Fluxo de Projetos (Gantt Simplificado)
    slide = pres.addSlide();
    slide.background = { color: BG_COLOR };
    slide.addText("Cronograma e Marcos de Entrega", { x: 0.5, y: 0.5, fontSize: 20, color: TEXT_COLOR, bold: true });
    
    const ganttData = tasks.filter(t => t.startDate && t.endDate && !['Concluído', 'Resolvido', 'Fechado'].includes(t.status)).slice(0, 12);
    if (ganttData.length > 0) {
      const tableData = [['ID', 'Projeto', 'Início', 'Fim', 'Status'], ...ganttData.map(t => [t.id, t.summary, t.startDate, t.endDate, t.status])];
      slide.addTable(tableData as any, { x: 0.5, y: 1.2, w: 12, fontSize: 10, color: 'cbd5e1', fill: { color: '1e293b' } });
    }

    // Slide 5: Inventário RPA
    slide = pres.addSlide();
    slide.background = { color: BG_COLOR };
    slide.addText("Inventário de Robôs e Geração de Valor", { x: 0.5, y: 0.5, fontSize: 20, color: TEXT_COLOR, bold: true });
    const rpaSummary = [
      ['Robô', 'Área', 'Status', 'FTE'],
      ...robots.slice(0, 15).map(r => [r.name, r.area, r.status, (r.fte || 0).toString()])
    ];
    slide.addTable(rpaSummary as any, { x: 0.5, y: 1.2, w: 12, fontSize: 10, color: 'cbd5e1', fill: { color: '1e293b' } });

    pres.writeFile({ fileName: `Nexus_Report_Consolidado_${new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')}.pptx` });
  }
};

// --- Components Helpers ---

const Button = ({ children, onClick, variant = 'primary', className = '', disabled = false, type = 'button', title = '' }: any) => {
  const hasPx = /\b(px-\d|p-\d)\b/.test(className);
  const hasPy = /\b(py-\d|p-\d|h-\d)\b/.test(className);
  const hasTextSize = /\btext-(xs|sm|base|lg)\b/.test(className);
  const hasRounded = /\brounded(-[a-z0-9]+)?\b/.test(className);

  const basePadding = `${hasPx ? '' : 'px-3.5'} ${hasPy ? '' : 'py-2'}`.trim();
  const baseSize = hasTextSize ? '' : 'text-sm';
  const baseRounded = hasRounded ? '' : 'rounded-xl';

  const variants: Record<string, string> = {
    primary: "bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-semibold border border-indigo-400/30 shadow-md shadow-indigo-950/50",
    secondary: "bg-dark-800/90 hover:bg-dark-750 active:bg-dark-700 text-slate-200 hover:text-white border border-slate-700/80 shadow-sm",
    danger: "bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white font-semibold border border-rose-400/30 shadow-md shadow-rose-950/50",
    success: "bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-semibold border border-emerald-400/30 shadow-md shadow-emerald-950/50",
    warning: "bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-bold border border-amber-300/40 shadow-sm",
    ghost: "bg-transparent hover:bg-slate-800/60 active:bg-slate-800 text-slate-300 hover:text-white border border-transparent",
    outline: "bg-transparent hover:bg-slate-800/80 active:bg-slate-800 text-slate-200 border border-slate-700/80"
  };

  const selectedVariant = variants[variant] || variants.primary;

  return (
    <button 
      type={type} 
      onClick={onClick} 
      disabled={disabled} 
      title={title} 
      className={`inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 active:scale-95 cursor-pointer select-none ${basePadding} ${baseSize} ${baseRounded} ${selectedVariant} ${className}`.trim()}
    >
      {children}
    </button>
  );
};

const Card = ({ children, className = '', ...props }: any) => (
  <div className={`bg-dark-850/90 backdrop-blur-md border border-slate-800/90 hover:border-slate-750/90 rounded-2xl p-5 sm:p-6 shadow-xl shadow-black/25 transition-all duration-300 ${className}`} {...props}>
    {children}
  </div>
);

const Badge = ({ type, className='' }: { type: string, className?: string }) => {
  let color = "bg-slate-800/80 text-slate-300 border-slate-700/80";
  if (type === 'Incidente') color = "bg-rose-950/60 text-rose-300 border-rose-800/60";
  if (type === 'Melhoria') color = "bg-emerald-950/60 text-emerald-300 border-emerald-800/60";
  if (type === 'Nova Automação') color = "bg-indigo-950/60 text-indigo-300 border-indigo-800/60";
  if (type === 'Agendamento de Execução') color = "bg-amber-950/60 text-amber-300 border-amber-800/60 font-semibold";
  if (type === 'Demanda Interna') color = "bg-cyan-950/60 text-cyan-300 border-cyan-800/60 font-semibold";
  if (type === '1 - Crítica') color = "bg-red-950/90 text-red-200 border-red-700 font-bold";
  if (type === '2 - Alta') color = "bg-orange-950/90 text-orange-200 border-orange-700/80 font-medium";
  if (type === '3 - Moderada') color = "bg-amber-950/80 text-amber-200 border-amber-700/70";
  if (type === '4 - Baixa') color = "bg-sky-950/80 text-sky-200 border-sky-700/70";
  
  return <span className={`text-[10px] px-2.5 py-0.5 rounded-md font-medium tracking-wide border font-mono ${color} ${className}`}>{type}</span>;
};

const MultiSelect = ({ label, options, selected, onChange, placeholder, alignRight = false }: { label?: string, options: string[], selected: string[], onChange: (val: string[]) => void, placeholder: string, alignRight?: boolean }) => {
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, []);

    const toggleOption = (option: string) => {
        if (selected.includes(option)) {
            onChange(selected.filter(s => s !== option));
        } else {
            onChange([...selected, option]);
        }
    };

    const toggleAll = () => {
        if (selected.length === options.length) {
            onChange([]);
        } else {
            onChange([...options]);
        }
    };

    const clearAll = (e: React.MouseEvent) => {
        e.stopPropagation();
        onChange([]);
    };

    // Clean display title
    let displayTitle = placeholder;
    let badgeText: string | null = null;
    if (selected.length === 0) {
        displayTitle = placeholder;
        badgeText = 'Todos';
    } else if (selected.length === options.length) {
        displayTitle = placeholder.replace(': Todos', '').trim();
        badgeText = `Todos (${options.length})`;
    } else if (selected.length === 1) {
        displayTitle = selected[0];
        badgeText = '1';
    } else {
        displayTitle = placeholder.replace(': Todos', '').trim();
        badgeText = `${selected.length}`;
    }

    return (
        <div className={`relative w-full md:w-auto min-w-[170px] ${isOpen ? 'z-[90]' : 'z-10'}`} ref={containerRef}>
            {label && <label className="block text-xs font-semibold text-slate-300 mb-1">{label}</label>}
            <div 
                onClick={() => setIsOpen(!isOpen)} 
                className={`bg-slate-900 border rounded-xl px-3 py-1.5 h-9 text-xs cursor-pointer flex justify-between items-center transition-all shadow-sm select-none ${
                    isOpen 
                        ? 'border-indigo-500 ring-2 ring-indigo-500/20 text-white bg-slate-850' 
                        : selected.length > 0 
                            ? 'border-indigo-500/70 text-slate-100 hover:border-indigo-400 bg-indigo-950/20' 
                            : 'border-slate-700/90 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
            >
                <div className="flex items-center gap-1.5 overflow-hidden pr-1">
                    <span className="truncate max-w-[130px] font-medium" title={displayTitle}>
                        {displayTitle}
                    </span>
                    {badgeText && (
                        <span className={`text-[10px] px-1.5 py-0.2 rounded-md font-bold shrink-0 ${
                            selected.length > 0 && selected.length < options.length
                                ? 'bg-indigo-600 text-white' 
                                : 'bg-slate-800 text-slate-400 border border-slate-700'
                        }`}>
                            {badgeText}
                        </span>
                    )}
                </div>
                
                <div className="flex items-center gap-1 shrink-0 ml-1">
                    {selected.length > 0 && (
                        <button
                            type="button"
                            onClick={clearAll}
                            className="p-0.5 hover:bg-slate-700 text-slate-400 hover:text-white rounded transition-colors"
                            title="Limpar seleção"
                        >
                            ✕
                        </button>
                    )}
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180 text-indigo-400' : ''}`}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                    </svg>
                </div>
            </div>

            {isOpen && (
                <div className={`absolute top-full ${alignRight ? 'right-0' : 'left-0'} mt-1.5 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl shadow-black/80 z-[100] min-w-[220px] max-w-xs p-2 ring-1 ring-white/10 animate-fade-in-subtle`}>
                    {/* Header Controls */}
                    <div className="flex items-center justify-between gap-2 px-2 py-1.5 border-b border-slate-800 mb-1 pb-2">
                        <button
                            type="button"
                            onClick={toggleAll}
                            className="flex items-center gap-1.5 text-xs font-bold text-indigo-300 hover:text-indigo-200 cursor-pointer"
                        >
                            <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${selected.length === options.length ? 'bg-indigo-600 border-indigo-500' : 'border-slate-500 bg-slate-800'}`}>
                                {selected.length === options.length && <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
                            </div>
                            <span>{selected.length === options.length ? 'Desmarcar Todos' : 'Selecionar Todos'}</span>
                        </button>

                        {selected.length > 0 && (
                            <button
                                type="button"
                                onClick={() => onChange([])}
                                className="text-[11px] text-slate-400 hover:text-rose-300 px-1.5 py-0.5 rounded hover:bg-slate-800 transition-colors"
                            >
                                Limpar
                            </button>
                        )}
                    </div>

                    {/* Options List */}
                    <div className="max-h-60 overflow-y-auto custom-scrollbar space-y-1 pr-1">
                        {options.map(opt => {
                            const isChecked = selected.includes(opt);
                            return (
                                <div 
                                    key={opt} 
                                    onClick={() => toggleOption(opt)}
                                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${
                                        isChecked 
                                            ? 'bg-indigo-950/50 text-white font-medium' 
                                            : 'hover:bg-slate-800/80 text-slate-300 hover:text-white'
                                    }`}
                                >
                                    <div className="flex items-center gap-2 min-w-0">
                                        <div className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                            isChecked 
                                                ? 'bg-indigo-600 border-indigo-500 shadow-sm' 
                                                : 'border-slate-500 bg-slate-800/80 hover:border-slate-400'
                                        }`}>
                                            {isChecked && <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
                                        </div>
                                        <span className="text-xs truncate">{opt}</span>
                                    </div>
                                    {isChecked && (
                                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0"></span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
};

const FilterBar = ({ filters, setFilters, devs, sprints, extraActions, className = '' }: { filters: any, setFilters: any, devs?: Developer[], sprints?: Sprint[], extraActions?: React.ReactNode, className?: string }) => {
  const handleChange = (key: string, value: any) => {
    setFilters((prev: any) => ({ ...prev, [key]: value }));
  };

  return (
    <div className={`relative z-30 flex flex-col xl:flex-row gap-3 bg-dark-850/90 backdrop-blur-md p-3.5 rounded-2xl border border-slate-800 shadow-lg shadow-black/20 mb-4 items-start xl:items-center justify-between ${className}`}>
       <div className="flex-1 w-full xl:w-auto relative">
          <label htmlFor="filter-search-input" className="sr-only">Buscar demandas por ID, resumo ou solicitante</label>
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
          <input 
            id="filter-search-input"
            name="filter-search"
            type="text" 
            aria-label="Buscar demandas por ID, resumo ou solicitante"
            placeholder="Buscar (ID, Resumo, Solicitante)..." 
            className="w-full bg-dark-950/80 border border-slate-700/80 hover:border-slate-600 rounded-xl pl-9 pr-3 py-1.5 h-9 text-xs text-slate-200 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 outline-none transition-all shadow-inner"
            value={filters.search}
            onChange={(e) => handleChange('search', e.target.value)}
          />
       </div>
       
       <div className="flex flex-wrap gap-2 w-full xl:w-auto items-center">
           <MultiSelect 
               placeholder="Tipos"
               options={TASK_TYPES}
               selected={filters.type}
               onChange={(val) => handleChange('type', val)}
           />
           
           <MultiSelect 
               placeholder="Prioridades"
               options={PRIORITIES}
               selected={filters.priority}
               onChange={(val) => handleChange('priority', val)}
           />

           {filters.status !== undefined && (
               <MultiSelect 
                   placeholder="Status"
                   options={STATUSES}
                   selected={filters.status}
                   onChange={(val) => handleChange('status', val)}
               />
           )}
           
           {devs && (
               <MultiSelect 
                   placeholder="Desenvolvedores"
                   options={['Não Atribuído', ...devs.map(d => d.name)]}
                   selected={filters.assignee}
                   onChange={(val) => handleChange('assignee', val)}
               />
           )}

           {sprints && filters.sprint !== undefined && (
               <MultiSelect 
                   placeholder="Sprints"
                   options={['Sem sprint', ...sprints.map(s => s.name)]}
                   selected={filters.sprint}
                   onChange={(val) => handleChange('sprint', val)}
               />
           )}

           {extraActions}
       </div>
    </div>
  )
};

const detectChanges = (original: Task, updated: Task, user: User): HistoryEntry[] => {
    const changes: HistoryEntry[] = [];
    const timestamp = new Date().toISOString();

    if (original.status !== updated.status) {
        changes.push({
            id: Math.random().toString(36).substr(2, 9),
            date: timestamp,
            user: user.name,
            action: `Alterou Status de '${original.status}' para '${updated.status}'`
        });
    }

    if (original.priority !== updated.priority) {
        changes.push({
            id: Math.random().toString(36).substr(2, 9),
            date: timestamp,
            user: user.name,
            action: `Alterou Prioridade de '${original.priority}' para '${updated.priority}'`
        });
    }

    if (original.assignee !== updated.assignee) {
        const oldAssignee = original.assignee || 'Sem atribuição';
        const newAssignee = updated.assignee || 'Sem atribuição';
        changes.push({
            id: Math.random().toString(36).substr(2, 9),
            date: timestamp,
            user: user.name,
            action: `Alterou Responsável de '${oldAssignee}' para '${newAssignee}'`
        });
    }
    
    if (original.projectData?.currentPhaseId !== updated.projectData?.currentPhaseId) {
         changes.push({
            id: Math.random().toString(36).substr(2, 9),
            date: timestamp,
            user: user.name,
            action: `Alterou fase do projeto`
        });
    }

    if (original.blocker !== updated.blocker) {
         changes.push({
            id: Math.random().toString(36).substr(2, 9),
            date: timestamp,
            user: user.name,
            action: `Atualizou motivo de bloqueio`
        });
    }
    
    const textFields = ['summary', 'requester', 'estimatedTime', 'actualTime', 'startDate', 'endDate', 'category', 'subcategory', 'type', 'projectPath', 'automationName', 'managementArea', 'fteValue'];
    const hasTextChanged = textFields.some(field => (original as any)[field] !== (updated as any)[field]);
    
    if (hasTextChanged && changes.length === 0) { 
         changes.push({
            id: Math.random().toString(36).substr(2, 9),
            date: timestamp,
            user: user.name,
            action: `Editou detalhes da tarefa`
        });
    }

    return changes;
};

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-dark-900/95 backdrop-blur-md border border-slate-700/80 p-3 rounded-xl shadow-2xl text-xs z-50 min-w-[140px]">
        <p className="font-semibold text-slate-100 mb-2 border-b border-slate-800 pb-1.5">{label}</p>
        {payload.map((p: any, idx: number) => (
          <div key={idx} className="flex items-center justify-between gap-3 mb-1">
            <div className="flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color || p.fill }}></div>
              <span className="text-slate-400 capitalize">{p.name}:</span>
            </div>
            <span className="text-slate-100 font-mono font-bold tabular-nums">{
                typeof p.value === 'number' ? (Number.isInteger(p.value) ? p.value : p.value.toFixed(2)) : p.value
            }</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

const renderCustomBarLabel = (props: any) => {
  const { x, y, width, height, value } = props;
  if (!value || value === 0) return null;
  return (
    <text x={x + width / 2} y={y + height / 2} fill="#fff" textAnchor="middle" dominantBaseline="middle" fontSize={10} fontWeight="bold" style={{ pointerEvents: 'none' }}>
      {value}
    </text>
  );
};

// --- NEW SESSION: DocumentPipelineView ---
const DocumentPipelineView = ({ tasks, setTasks, devs, documentsConfig, setDocumentsConfig, user }: any) => {
    const [filters, setFilters] = useState<{search: string, assignee: string[]}>({ search: '', assignee: [] });
    const [isAddDocOpen, setIsAddDocOpen] = useState(false);
    const [newDocLabel, setNewDocLabel] = useState('');

    const activeDocs = useMemo(() => documentsConfig.filter((d: any) => d.active), [documentsConfig]);

    const filteredProjects = useMemo(() => {
        return tasks.filter((t: Task) => {
            const isProjectType = t.type === 'Melhoria' || t.type === 'Nova Automação';
            if (!isProjectType) return false;
            const matchesSearch = t.summary.toLowerCase().includes(filters.search.toLowerCase()) || t.id.toLowerCase().includes(filters.search.toLowerCase());
            const matchesAssignee = filters.assignee.length === 0 || (t.assignee && filters.assignee.includes(t.assignee));
            return matchesSearch && matchesAssignee;
        });
    }, [tasks, filters]);

    const toggleDocStatus = (taskId: string, docId: string) => {
        const statuses: ('Pendente' | 'Em andamento' | 'Concluído')[] = ['Pendente', 'Em andamento', 'Concluído'];
        const updatedTasks = tasks.map((t: Task) => {
            if (t.id === taskId) {
                const currentStatuses = t.docStatuses || {};
                const current = currentStatuses[docId] || 'Pendente';
                const next = statuses[(statuses.indexOf(current) + 1) % statuses.length];
                return { ...t, docStatuses: { ...currentStatuses, [docId]: next } };
            }
            return t;
        });
        setTasks(updatedTasks);
        StorageService.saveTasks(updatedTasks);
    };

    const handleAddDocument = () => {
        if (!newDocLabel) return;
        const newDoc: DocumentConfig = {
            id: `custom-doc-${Date.now()}`,
            label: newDocLabel,
            active: true
        };
        const updatedConfig = [...documentsConfig, newDoc];
        setDocumentsConfig(updatedConfig);
        StorageService.saveDocumentsConfig(updatedConfig);
        setNewDocLabel('');
        setIsAddDocOpen(false);
    };

    const handleDeleteDocument = (docId: string) => {
        if (window.confirm('Tem certeza que deseja remover este documento da esteira?')) {
            const updatedConfig = documentsConfig.map((d: any) => d.id === docId ? { ...d, active: false } : d);
            setDocumentsConfig(updatedConfig);
            StorageService.saveDocumentsConfig(updatedConfig);
        }
    };

    const handleExportExcel = () => {
        const exportData = filteredProjects.map((t: Task) => {
            const row: any = {
                'ID': t.id,
                'Projeto': t.summary,
                'Tipo': t.type,
                'Responsável': t.assignee || 'Não Atribuído'
            };
            activeDocs.forEach((doc: any) => {
                row[doc.label] = (t.docStatuses || {})[doc.id] || 'Pendente';
            });
            return row;
        });
        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Esteira Documental");
        XLSX.writeFile(wb, "Nexus_Esteira_Documental.xlsx");
    };

    const getStatusStyle = (status: string) => {
        if (status === 'Concluído') return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
        if (status === 'Em andamento') return 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30';
        return 'bg-amber-500/20 text-amber-400 border-amber-500/30'; // Pendente
    };

    return (
        <div className="h-full flex flex-col space-y-4 animate-fade-in">
            <div className="flex justify-between items-center bg-slate-800 p-4 rounded-xl border border-slate-700">
                <div>
                    <h2 className="text-xl font-bold text-white">Esteira Documental</h2>
                    <p className="text-sm text-slate-400">Controle dinâmico de entregáveis por projeto</p>
                </div>
                <div className="flex gap-2">
                    <Button onClick={handleExportExcel} variant="success"><IconDownload className="w-4 h-4" /> Exportar</Button>
                    <Button onClick={() => setIsAddDocOpen(true)} variant="primary"><IconPlus className="w-4 h-4" /> Adicionar Documento</Button>
                </div>
            </div>

            <div className="flex gap-4 bg-slate-800 p-3 rounded-xl border border-slate-700 items-center">
                <div className="flex-1 relative">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                    </svg>
                    <input 
                        type="text" 
                        placeholder="Buscar projeto..." 
                        className="w-full bg-slate-900 border border-slate-600 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-200 outline-none"
                        value={filters.search}
                        onChange={(e) => setFilters(prev => ({ ...prev, search: e.target.value }))}
                    />
                </div>
                <MultiSelect 
                    placeholder="Desenvolvedores"
                    options={devs.map((d: any) => d.name)}
                    selected={filters.assignee}
                    onChange={(val) => setFilters(prev => ({ ...prev, assignee: val }))}
                />
            </div>

            <div className="flex-1 overflow-x-auto bg-slate-900/50 rounded-xl border border-slate-700 custom-scrollbar">
                <table className="w-full text-left text-xs border-collapse min-w-max">
                    <thead className="bg-slate-800 sticky top-0 z-20 shadow-md">
                        <tr>
                            <th className="p-4 border-b border-slate-700 sticky left-0 bg-slate-800 z-30 min-w-[250px]">Projeto</th>
                            {activeDocs.map((doc: any) => (
                                <th key={doc.id} className="p-4 border-b border-slate-700 text-center min-w-[150px] group relative">
                                    <div className="flex items-center justify-center gap-2">
                                        <span>{doc.label}</span>
                                        <button onClick={() => handleDeleteDocument(doc.id)} className="opacity-0 group-hover:opacity-100 text-rose-500 hover:text-rose-400 p-1" title="Excluir documento">🗑️</button>
                                    </div>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {filteredProjects.map((p: Task) => (
                            <tr key={p.id} className="hover:bg-slate-800/40 border-b border-slate-800/50 transition-colors">
                                <td className="p-4 sticky left-0 bg-slate-900/95 z-10 border-r border-slate-800">
                                    <div className="flex flex-col">
                                        <span className="font-bold text-slate-200 truncate max-w-[200px]" title={p.summary}>{p.summary}</span>
                                        <div className="flex gap-2 items-center mt-1">
                                            <span className="text-[10px] font-mono text-slate-500">{p.id}</span>
                                            <span className="text-[10px] text-indigo-400 font-medium">{p.assignee || 'Sem Dev'}</span>
                                        </div>
                                    </div>
                                </td>
                                {activeDocs.map((doc: any) => {
                                    const status = (p.docStatuses || {})[doc.id] || 'Pendente';
                                    return (
                                        <td key={doc.id} className="p-2 text-center">
                                            <button 
                                                onClick={() => toggleDocStatus(p.id, doc.id)}
                                                className={`w-full py-2 px-3 rounded-lg border text-[10px] font-bold uppercase transition-all hover:brightness-125 ${getStatusStyle(status)}`}
                                            >
                                                {status}
                                            </button>
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
                {filteredProjects.length === 0 && (
                    <div className="p-20 text-center text-slate-500 flex flex-col items-center gap-4">
                        <IconProject className="w-12 h-12 opacity-20" />
                        <p>Nenhum projeto encontrado para os filtros selecionados.</p>
                    </div>
                )}
            </div>

            {isAddDocOpen && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-slate-800 rounded-2xl border border-slate-700 w-full max-w-md shadow-2xl">
                        <div className="p-6 border-b border-slate-700"><h3 className="text-xl font-bold text-white">Novo Documento</h3></div>
                        <div className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs text-slate-400 mb-1">Nome do Documento</label>
                                <input 
                                    className="w-full bg-slate-900 border border-slate-600 rounded p-3 text-white outline-none focus:border-indigo-500"
                                    value={newDocLabel}
                                    onChange={e => setNewDocLabel(e.target.value)}
                                    placeholder="Ex: PDD V2, Evidências..."
                                    autoFocus
                                />
                            </div>
                            <div className="flex justify-end gap-3 pt-4">
                                <Button variant="secondary" onClick={() => setIsAddDocOpen(false)}>Cancelar</Button>
                                <Button onClick={handleAddDocument} disabled={!newDocLabel}>Adicionar</Button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

// --- NEW SESSION: SprintsView ---
const SprintsView = ({ tasks, setTasks, sprints, setSprints, devs, user, onEditTask, showToast }: any) => {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingSprint, setEditingSprint] = useState<Sprint | null>(null);
    const [selectedSprint, setSelectedSprint] = useState<Sprint | null>(null);
    const [isAddTaskModalOpen, setIsAddTaskModalOpen] = useState(false);
    const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);

    // Sprint Create/Edit Form Drafts
    const [sprintNameDraft, setSprintNameDraft] = useState('');
    const [sprintStartDraft, setSprintStartDraft] = useState('');
    const [sprintEndDraft, setSprintEndDraft] = useState('');
    const [sprintStatusDraft, setSprintStatusDraft] = useState<Sprint['status']>('Planejada');
    const [sprintGoalsDraft, setSprintGoalsDraft] = useState('');
    const [sprintNotesDraft, setSprintNotesDraft] = useState('');
    const [isSprintNameCustom, setIsSprintNameCustom] = useState(false);

    // Mass Add / Apply Sprint Modal State
    const [bulkTaskSearch, setBulkTaskSearch] = useState('');
    const [bulkOnlyOpenTasks, setBulkOnlyOpenTasks] = useState(true);
    const [bulkDevFilter, setBulkDevFilter] = useState('Todos');
    const [bulkSelectedIds, setBulkSelectedIds] = useState<Set<string>>(new Set());
    const [bulkAllowConcluded, setBulkAllowConcluded] = useState(false);
    const [isApplyingBulkAdd, setIsApplyingBulkAdd] = useState(false);
    const [bulkAddError, setBulkAddError] = useState<string | null>(null);
    const [isAligningDevOps, setIsAligningDevOps] = useState(false);
    
    // Filters
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('Todos');
    const [dateFilter, setDateFilter] = useState('');
    const [taskDevFilter, setTaskDevFilter] = useState('Todos');

    const userPerms = getUserPermissions(user);
    const canManageSprintTasks = isUserAdmin(user) || (Boolean(userPerms?.canManageSprints) && Boolean(userPerms?.actions?.edit));

    // Keep selectedSprint synchronized with sprints updates and auto-select on load
    useEffect(() => {
        if (sprints.length === 0) {
            if (selectedSprint) setSelectedSprint(null);
            return;
        }
        if (selectedSprint) {
            const refreshed = sprints.find((s: Sprint) => s.id === selectedSprint.id);
            if (refreshed && refreshed !== selectedSprint) {
                setSelectedSprint(refreshed);
            } else if (!refreshed) {
                setSelectedSprint(null);
            }
            return;
        }
        const current = sprints.find((s: Sprint) => s.status === 'Em Execução');
        if (current) {
            setSelectedSprint(current);
        } else {
            const sorted = [...sprints].sort((a: Sprint, b: Sprint) => (b.endDate || '').localeCompare(a.endDate || ''));
            setSelectedSprint(sorted[0]);
        }
    }, [sprints, selectedSprint]);

    const openSprintModal = (sprint: Sprint | null) => {
        setEditingSprint(sprint);
        if (sprint) {
            setSprintNameDraft(sprint.iterationPath || sprint.name || '');
            setSprintStartDraft(sprint.startDate || '');
            setSprintEndDraft(sprint.endDate || '');
            setSprintStatusDraft(sprint.status || 'Planejada');
            setSprintGoalsDraft(sprint.goals || '');
            setSprintNotesDraft(sprint.notes || '');
            setIsSprintNameCustom(true);
        } else {
            const todayIso = getTodayCivilString();
            const suggested = getSprintNameFromDate(todayIso);
            const derived = deriveDatesFromDevOpsSprintName(suggested, todayIso);
            setSprintNameDraft(suggested);
            setSprintStartDraft(derived.startDate);
            setSprintEndDraft(derived.endDate);
            setSprintStatusDraft('Em Execução');
            setSprintGoalsDraft('');
            setSprintNotesDraft('');
            setIsSprintNameCustom(false);
        }
        setIsModalOpen(true);
    };

    const filteredSprints = useMemo(() => {
        const filtered = sprints.filter((s: Sprint) => {
            const matchesSearch = s.name.toLowerCase().includes(searchTerm.toLowerCase());
            const matchesStatus = statusFilter === 'Todos' || 
                                 (statusFilter === 'Abertas' && (s.status === 'Planejada' || s.status === 'Em Execução')) ||
                                 (statusFilter === 'Fechadas' && s.status === 'Concluída') ||
                                 s.status === statusFilter;
            const matchesDate = !dateFilter || (s.startDate <= dateFilter && s.endDate >= dateFilter);
            return matchesSearch && matchesStatus && matchesDate;
        });

        // Sort: "Em Execução" first, then by date descending
        return [...filtered].sort((a, b) => {
            if (a.status === 'Em Execução' && b.status !== 'Em Execução') return -1;
            if (a.status !== 'Em Execução' && b.status === 'Em Execução') return 1;
            return (b.endDate || '').localeCompare(a.endDate || '');
        });
    }, [sprints, searchTerm, statusFilter, dateFilter]);

    const handleSaveSprint = (e: React.FormEvent) => {
        e.preventDefault();
        const startDate = sprintStartDraft;
        const endDate = sprintEndDraft;

        if (startDate && endDate && endDate < startDate) {
            alert('A data de término da Sprint não pode ser anterior à data de início.');
            return;
        }

        const cleanName = normalizeIterationPath(sprintNameDraft) || getSprintNameFromDate(endDate);
        if (!cleanName) {
            alert('Informe o nome / Iteration Path da Sprint.');
            return;
        }

        const sprintData: Sprint = {
            id: editingSprint?.id || `sprint-${Date.now()}`,
            name: cleanName,
            iterationPath: cleanName,
            startDate: startDate,
            endDate: endDate,
            status: sprintStatusDraft,
            goals: sprintGoalsDraft,
            notes: sprintNotesDraft,
            tasks: editingSprint?.tasks || []
        };

        let updatedSprints;
        if (editingSprint) {
            updatedSprints = sprints.map((s: Sprint) => s.id === editingSprint.id ? sprintData : s);
        } else {
            updatedSprints = [...sprints, sprintData];
        }

        setSprints(updatedSprints);
        StorageService.saveSprints(updatedSprints);
        setSelectedSprint(sprintData);

        // Keep open tasks linked to this sprint aligned with the updated DevOps Iteration Path
        if (setTasks && Array.isArray(tasks)) {
            let tasksChanged = false;
            const updatedTasks = tasks.map((t: Task) => {
                if (!isTerminalStatus(t.status) && t.sprintId === sprintData.id && t.iterationPath !== cleanName) {
                    tasksChanged = true;
                    return { ...t, iterationPath: cleanName };
                }
                return t;
            });
            if (tasksChanged) {
                setTasks(updatedTasks);
                StorageService.saveTasks(updatedTasks);
            }
        }

        setIsModalOpen(false);
        setEditingSprint(null);
    };

    const handleDeleteSprint = (id: string) => {
        if (window.confirm('Tem certeza que deseja excluir esta Sprint?')) {
            const updated = sprints.filter((s: Sprint) => s.id !== id);
            setSprints(updated);
            StorageService.saveSprints(updated);
            if (selectedSprint?.id === id) setSelectedSprint(null);
        }
    };

    const handleAlignAllToDevOpsFormat = async () => {
        if (!user) return;
        setIsAligningDevOps(true);
        try {
            const res = await StorageService.alignOpenDemandsAndSprintsToDevOps(user);
            setSprints(res.updatedSprints);
            if (setTasks) setTasks(res.updatedTasks);
            if (showToast) {
                showToast(
                    'success',
                    `${res.alignedSprintsCount} sprint(s) e ${res.alignedTasksCount} demanda(s) em aberto alinhadas ao formato Azure DevOps.`,
                    'Padronização DevOps'
                );
            }
        } catch (err: any) {
            if (showToast) {
                showToast('error', err?.message || 'Erro ao padronizar sprints para formato DevOps.');
            }
        } finally {
            setIsAligningDevOps(false);
        }
    };

    const eligibleTasksForAddModal = useMemo(() => {
        if (!selectedSprint) return [];
        const existingIds = new Set((selectedSprint.tasks || []).map(st => st.taskId));
        return (tasks || []).filter((t: Task) => {
            if (existingIds.has(t.id) && getTaskSprintId(t, sprints) === selectedSprint.id) return false;
            if (!isTaskAuthorized(t, user)) return false;
            if (bulkOnlyOpenTasks && isTerminalStatus(t.status)) return false;
            if (bulkDevFilter !== 'Todos') {
                if (bulkDevFilter === 'Sem Dev' && t.assignee) return false;
                if (bulkDevFilter !== 'Sem Dev' && t.assignee !== bulkDevFilter) return false;
            }
            if (bulkTaskSearch.trim()) {
                const q = bulkTaskSearch.toLowerCase();
                const hit =
                    (t.summary || '').toLowerCase().includes(q) ||
                    (t.id || '').toLowerCase().includes(q) ||
                    (t.assignee || '').toLowerCase().includes(q) ||
                    (t.iterationPath || '').toLowerCase().includes(q);
                if (!hit) return false;
            }
            return true;
        });
    }, [tasks, sprints, selectedSprint, user, bulkOnlyOpenTasks, bulkDevFilter, bulkTaskSearch]);

    const handleApplyBulkTasksToSprint = async () => {
        if (!selectedSprint || bulkSelectedIds.size === 0) return;
        setIsApplyingBulkAdd(true);
        setBulkAddError(null);
        try {
            const targetIds = Array.from(bulkSelectedIds) as string[];
            const res = await StorageService.updateTasksSprint(
                targetIds,
                selectedSprint.id,
                user,
                { allowConcludedSprint: bulkAllowConcluded }
            );
            if (setTasks) setTasks(res.updatedTasks);
            setSprints(res.updatedSprints);
            const nextSelected = res.updatedSprints.find((s: Sprint) => s.id === selectedSprint.id) || selectedSprint;
            setSelectedSprint(nextSelected);
            if (showToast) {
                const devopsSuffix = res.devopsSyncedCount ? ` (${res.devopsSyncedCount} sincronizada(s) no Azure DevOps)` : '';
                showToast('success', `Sprint "${selectedSprint.name}" aplicada em ${targetIds.length} demanda(s)${devopsSuffix}.`, 'Sprint Aplicada em Massa');
            }
            setBulkSelectedIds(new Set());
            setBulkAllowConcluded(false);
            setIsAddTaskModalOpen(false);
        } catch (err: any) {
            setBulkAddError(err?.message || 'Erro ao aplicar sprint em massa.');
        } finally {
            setIsApplyingBulkAdd(false);
        }
    };

    const handleUpdateSprintTask = (taskId: string, field: string, value: any) => {
        if (!selectedSprint) return;
        const updatedTasks = selectedSprint.tasks.map((t: SprintTask) => 
            t.taskId === taskId ? { ...t, [field]: value } : t
        );
        const updatedSprint = { ...selectedSprint, tasks: updatedTasks };
        const updatedSprints = sprints.map((s: Sprint) => s.id === selectedSprint.id ? updatedSprint : s);
        setSprints(updatedSprints);
        StorageService.saveSprints(updatedSprints);
        setSelectedSprint(updatedSprint);
    };

    const handleRemoveTaskFromSprint = async (taskId: string) => {
        if (!selectedSprint) return;
        if (canManageSprintTasks && setTasks) {
            try {
                const res = await StorageService.updateTasksSprint([taskId], null, user, { syncDevOps: false });
                setTasks(res.updatedTasks);
                setSprints(res.updatedSprints);
                const nextSelected = res.updatedSprints.find((s: Sprint) => s.id === selectedSprint.id);
                if (nextSelected) setSelectedSprint(nextSelected);
                return;
            } catch {}
        }
        const updatedTasks = selectedSprint.tasks.filter((t: SprintTask) => t.taskId !== taskId);
        const updatedSprint = { ...selectedSprint, tasks: updatedTasks };
        const updatedSprints = sprints.map((s: Sprint) => s.id === selectedSprint.id ? updatedSprint : s);
        setSprints(updatedSprints);
        StorageService.saveSprints(updatedSprints);
        setSelectedSprint(updatedSprint);
    };

    const handleExportSprintData = () => {
        const exportData = (sprints || []).flatMap(s => (s && s.tasks || []).map(st => {
            const task = tasks.find((t: any) => t.id === st.taskId);
            return {
                'Sprint': s.name,
                'Sprint Status': s.status,
                'Sprint Início': s.startDate,
                'Sprint Fim': s.endDate,
                'ID Tarefa': st.taskId,
                'Resumo': task?.summary || 'N/A',
                'Tipo': task?.type || 'N/A',
                'Prioridade': task?.priority || 'N/A',
                'Responsável': task?.assignee || 'N/A',
                'Horas Planejadas': st.plannedHours,
                'Horas Reais': st.actualHours,
                'Status Tarefa na Sprint': st.status,
                'Status Atual': task?.status || 'N/A'
            };
        }));

        if (exportData.length === 0) {
            alert('Não há dados de sprint para exportar.');
            return;
        }

        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Dados Sprints");
        XLSX.writeFile(wb, `Nexus_Dados_Sprints_${Date.now()}.xlsx`);
    };

    const exportSprintPPT = (type: 'opening' | 'closing') => {
        if (!selectedSprint) return;
        const pres = new pptxgen();
        pres.layout = 'LAYOUT_WIDE';
        const BG_COLOR = '0f172a';
        const ACCENT_COLOR = '6366f1';
        const TEXT_COLOR = 'FFFFFF';

        // Cover
        let slide = pres.addSlide();
        slide.background = { color: BG_COLOR };
        slide.addText(type === 'opening' ? "Abertura de Sprint CoE" : "Fechamento de Sprint CoE", { x: 0.5, y: 2, w: '90%', fontSize: 44, color: TEXT_COLOR, bold: true, align: 'center' });
        slide.addText(selectedSprint.name, { x: 0.5, y: 3, w: '90%', fontSize: 32, color: ACCENT_COLOR, align: 'center' });
        slide.addText(`${selectedSprint.startDate} até ${selectedSprint.endDate}`, { x: 0.5, y: 4, w: '90%', fontSize: 18, color: '94a3b8', align: 'center' });

        // Goals
        slide = pres.addSlide();
        slide.background = { color: BG_COLOR };
        slide.addText("Objetivos da Sprint", { x: 0.5, y: 0.5, fontSize: 24, color: TEXT_COLOR, bold: true });
        slide.addText(selectedSprint.goals || "Nenhum objetivo definido", { x: 0.5, y: 1.2, w: 12, fontSize: 18, color: 'cbd5e1' });

        // Tasks Table
        slide = pres.addSlide();
        slide.background = { color: BG_COLOR };
        slide.addText(type === 'opening' ? "Planejamento de Atividades" : "Resultado de Atividades", { x: 0.5, y: 0.5, fontSize: 24, color: TEXT_COLOR, bold: true });
        
        const tableHeader = ['ID', 'Tarefa', 'Responsável', 'Horas Planejadas'];
        if (type === 'closing') tableHeader.push('Horas Reais', 'Status');

        const tableRows = selectedSprint.tasks.map(st => {
            const task = tasks.find((t: any) => t.id === st.taskId);
            const row = [
                st.taskId,
                task?.summary || 'N/A',
                task?.assignee || 'N/A',
                st.plannedHours.toString()
            ];
            if (type === 'closing') {
                row.push(st.actualHours.toString(), st.status);
            }
            return row;
        });

        slide.addTable([tableHeader, ...tableRows] as any, { 
            x: 0.5, y: 1.2, w: 12, 
            fontSize: 10, color: 'cbd5e1', fill: { color: '1e293b' },
            border: { type: 'solid', color: '334155', pt: 0.5 }
        });

        // Summary Slide
        slide = pres.addSlide();
        slide.background = { color: BG_COLOR };
        slide.addText("Resumo da Sprint", { x: 0.5, y: 0.5, fontSize: 24, color: TEXT_COLOR, bold: true });
        
        const totalPlanned = selectedSprint.tasks.reduce((acc, t) => acc + t.plannedHours, 0);
        const totalActual = selectedSprint.tasks.reduce((acc, t) => acc + t.actualHours, 0);
        const completedCount = selectedSprint.tasks.filter(t => t.status === 'Concluído').length;

        const summaryData = [
            ["Métrica", "Valor"],
            ["Total de Tarefas", selectedSprint.tasks.length.toString()],
            ["Total de Horas Planejadas", `${totalPlanned}h`],
        ];
        if (type === 'closing') {
            summaryData.push(["Total de Horas Reais", `${totalActual}h`]);
            summaryData.push(["Tarefas Concluídas", completedCount.toString()]);
            summaryData.push(["Produtividade", `${((totalActual / totalPlanned) * 100 || 0).toFixed(1)}%`]);
        }

        slide.addTable(summaryData as any, { x: 0.5, y: 1.2, w: 6, fontSize: 14, color: 'cbd5e1', fill: { color: '1e293b' } });

        if (type === 'closing' && selectedSprint.notes) {
            slide.addText("Observações / Lições Aprendidas", { x: 7, y: 0.5, fontSize: 20, color: TEXT_COLOR, bold: true });
            slide.addText(selectedSprint.notes, { x: 7, y: 1.2, w: 5.5, fontSize: 12, color: 'cbd5e1' });
        }

        pres.writeFile({ fileName: `Sprint_${selectedSprint.name.replace(/\s/g, '_')}_${type}.pptx` });
    };

    return (
        <div className="h-full flex flex-col space-y-4 animate-fade-in">
            <div className="flex justify-between items-center bg-slate-800 p-4 rounded-xl border border-slate-700">
                <div>
                    <h2 className="text-xl font-bold text-white">Gestão de Sprints</h2>
                    <p className="text-sm text-slate-400">Planejamento e acompanhamento de ciclos CoE</p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                    {canManageSprintTasks && (
                        <Button onClick={handleAlignAllToDevOpsFormat} disabled={isAligningDevOps} variant="secondary" title="Converte sprints abertas e demandas em aberto para o formato Hyperautomation\Sprint Semana X e Y - Mmm-AAAA">
                            <IconTerminal className="w-4 h-4 text-sky-400" /> {isAligningDevOps ? "Padronizando..." : "Padronizar DevOps"}
                        </Button>
                    )}
                    <Button onClick={() => setIsAnalyticsOpen(!isAnalyticsOpen)} variant={isAnalyticsOpen ? "secondary" : "primary"}>
                        <IconChartBar className="w-4 h-4" /> {isAnalyticsOpen ? "Ver Sprints" : "Analytics"}
                    </Button>
                    <Button onClick={handleExportSprintData} variant="success">
                        <IconDownload className="w-4 h-4" /> Exportar Dados
                    </Button>
                    <Button onClick={() => openSprintModal(null)} variant="primary">
                        <IconPlus className="w-4 h-4" /> Nova Sprint
                    </Button>
                </div>
            </div>

            {isAnalyticsOpen ? (
                <div className="flex-1 overflow-y-auto space-y-6 animate-fade-in pr-2 custom-scrollbar">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <Card className="bg-indigo-900/10 border-indigo-500/30">
                            <p className="text-xs text-slate-500 uppercase font-bold mb-1">Total de Sprints</p>
                            <p className="text-2xl font-bold text-white">{sprints.length}</p>
                        </Card>
                        <Card className="bg-emerald-900/10 border-emerald-500/30">
                            <p className="text-xs text-slate-500 uppercase font-bold mb-1">Taxa de Conclusão Média</p>
                            <p className="text-2xl font-bold text-white">
                                {sprints.length > 0 ? Math.round(sprints.reduce((acc, s) => {
                                    const completed = s.tasks.filter(t => t.status === 'Concluído').length;
                                    return acc + (s.tasks.length > 0 ? (completed / s.tasks.length) : 0);
                                }, 0) / sprints.length * 100) : 0}%
                            </p>
                        </Card>
                        <Card className="bg-amber-900/10 border-amber-500/30">
                            <p className="text-xs text-slate-500 uppercase font-bold mb-1">Horas Planejadas (Total)</p>
                            <p className="text-2xl font-bold text-white">
                                {sprints.reduce((acc, s) => acc + s.tasks.reduce((tAcc, t) => tAcc + t.plannedHours, 0), 0)}h
                            </p>
                        </Card>
                        <Card className="bg-rose-900/10 border-rose-500/30">
                            <p className="text-xs text-slate-500 uppercase font-bold mb-1">Horas Reais (Total)</p>
                            <p className="text-2xl font-bold text-white">
                                {sprints.reduce((acc, s) => acc + s.tasks.reduce((tAcc, t) => tAcc + t.actualHours, 0), 0)}h
                            </p>
                        </Card>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <Card>
                            <h4 className="text-sm font-bold text-white mb-4">Velocidade da Sprint (Horas)</h4>
                            <div className="h-64">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={sprints.slice(-5).map(s => ({
                                        name: s.name.split('Semana ')[1]?.split(' /')[0] || s.name,
                                        planejado: s.tasks.reduce((acc, t) => acc + t.plannedHours, 0),
                                        real: s.tasks.reduce((acc, t) => acc + t.actualHours, 0)
                                    }))}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                                        <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} />
                                        <YAxis stroke="#94a3b8" fontSize={10} />
                                        <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '8px', color: '#fff' }} />
                                        <Legend />
                                        <Bar dataKey="planejado" fill="#6366f1" name="Planejado" />
                                        <Bar dataKey="real" fill="#10b981" name="Real" />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </Card>

                        <Card>
                            <h4 className="text-sm font-bold text-white mb-4">Eficiência de Entrega (%)</h4>
                            <div className="h-64">
                                <ResponsiveContainer width="100%" height="100%">
                                    <LineChart data={sprints.slice(-5).map(s => ({
                                        name: s.name.split('Semana ')[1]?.split(' /')[0] || s.name,
                                        eficiencia: s.tasks.length > 0 ? Math.round((s.tasks.filter(t => t.status === 'Concluído').length / s.tasks.length) * 100) : 0
                                    }))}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                                        <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} />
                                        <YAxis stroke="#94a3b8" fontSize={10} unit="%" />
                                        <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '8px', color: '#fff' }} />
                                        <Line type="monotone" dataKey="eficiencia" stroke="#8b5cf6" strokeWidth={3} name="Conclusão %" dot={{ fill: '#8b5cf6', r: 4 }} />
                                    </LineChart>
                                </ResponsiveContainer>
                            </div>
                        </Card>
                    </div>

                    <Card>
                        <h4 className="text-sm font-bold text-white mb-4">Desempenho por Desenvolvedor (Últimas Sprints)</h4>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="bg-slate-900">
                                    <tr>
                                        <th className="p-3 border-b border-slate-700">Desenvolvedor</th>
                                        <th className="p-3 border-b border-slate-700 text-center">Tarefas</th>
                                        <th className="p-3 border-b border-slate-700 text-center">Concluídas</th>
                                        <th className="p-3 border-b border-slate-700 text-center">Horas Planejadas</th>
                                        <th className="p-3 border-b border-slate-700 text-center">Horas Reais</th>
                                        <th className="p-3 border-b border-slate-700 text-center">Produtividade</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {devs.map((d: any) => {
                                        let totalTasks = 0;
                                        let completedTasks = 0;
                                        let planned = 0;
                                        let actual = 0;

                                        sprints.forEach(s => {
                                            s.tasks.forEach(st => {
                                                const task = tasks.find((t: any) => t.id === st.taskId);
                                                if (task?.assignee === d.name) {
                                                    totalTasks++;
                                                    if (st.status === 'Concluído') completedTasks++;
                                                    planned += st.plannedHours;
                                                    actual += st.actualHours;
                                                }
                                            });
                                        });

                                        if (totalTasks === 0) return null;

                                        return (
                                            <tr key={d.id} className="border-b border-slate-800 hover:bg-slate-800/30">
                                                <td className="p-3 font-medium text-slate-200">{d.name}</td>
                                                <td className="p-3 text-center">{totalTasks}</td>
                                                <td className="p-3 text-center text-emerald-400">{completedTasks}</td>
                                                <td className="p-3 text-center">{planned}h</td>
                                                <td className="p-3 text-center">{actual}h</td>
                                                <td className="p-3 text-center">
                                                    <span className={`px-2 py-0.5 rounded-full font-bold ${actual >= planned ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'}`}>
                                                        {planned > 0 ? ((actual / planned) * 100).toFixed(1) : 0}%
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                </div>
            ) : (
                <>
                    {/* Filters */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-900/50 p-4 rounded-xl border border-slate-800">
                <div className="relative">
                    <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                    <input 
                        type="text" 
                        placeholder="Pesquisar sprint..." 
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg py-2 pl-10 pr-4 text-sm text-white focus:border-indigo-500 outline-none"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                <div className="flex gap-2">
                    <select 
                        className="flex-1 bg-slate-800 border border-slate-700 rounded-lg py-2 px-3 text-sm text-white focus:border-indigo-500 outline-none"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                    >
                        <option value="Todos">Todos os Status</option>
                        <option value="Abertas">Abertas (Planejada/Execução)</option>
                        <option value="Fechadas">Fechadas (Concluída)</option>
                        <option value="Planejada">Planejada</option>
                        <option value="Em Execução">Em Execução</option>
                        <option value="Concluída">Concluída</option>
                    </select>
                </div>
                <div className="relative">
                    <IconCalendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                    <input 
                        type="date" 
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg py-2 pl-10 pr-4 text-sm text-white focus:border-indigo-500 outline-none"
                        value={dateFilter}
                        onChange={(e) => setDateFilter(e.target.value)}
                    />
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1 overflow-hidden">
                {/* Sprint List */}
                <Card className="lg:col-span-1 flex flex-col h-full overflow-hidden">
                    <div className="flex justify-between items-center mb-4">
                        <h3 className="text-lg font-bold text-white">Sprints</h3>
                        <span className="text-xs text-slate-500">{filteredSprints.length} encontradas</span>
                    </div>
                    <div className="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar">
                        {filteredSprints.length === 0 ? (
                            <div className="text-center py-10 text-slate-500">Nenhuma sprint encontrada com os filtros.</div>
                        ) : (
                            (() => {
                                let lastMonth = '';
                                return filteredSprints.map((s: Sprint) => {
                                    const date = new Date(s.endDate + 'T12:00:00');
                                    const monthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
                                    const currentMonth = `${monthNames[date.getMonth()]} ${date.getFullYear()}`;
                                    const showHeader = currentMonth !== lastMonth;
                                    lastMonth = currentMonth;

                                    return (
                                        <React.Fragment key={s.id}>
                                            {showHeader && (
                                                <div className="pt-4 pb-2 first:pt-0">
                                                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">{currentMonth}</span>
                                                    <div className="h-px bg-slate-800 mt-1"></div>
                                                </div>
                                            )}
                                            <div 
                                                onClick={() => setSelectedSprint(s)}
                                                className={`p-4 rounded-xl border cursor-pointer transition-all ${selectedSprint?.id === s.id ? 'bg-indigo-600/20 border-indigo-500 shadow-lg shadow-indigo-500/10' : 'bg-slate-900/50 border-slate-700 hover:border-slate-500'}`}
                                            >
                                                <div className="flex justify-between items-start gap-2 mb-2">
                                                    <div className="flex items-start gap-2 min-w-0">
                                                        <h4 className="font-bold text-white text-sm break-words font-mono">{s.name}</h4>
                                                        {s.status === 'Em Execução' && (
                                                            <span className="text-[8px] bg-indigo-500 text-white px-1 rounded font-bold animate-pulse shrink-0 mt-0.5">ATUAL</span>
                                                        )}
                                                    </div>
                                                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold shrink-0 ${s.status === 'Concluída' ? 'bg-emerald-500/20 text-emerald-400' : s.status === 'Em Execução' ? 'bg-indigo-500/20 text-indigo-400' : 'bg-amber-500/20 text-amber-400'}`}>
                                                        {s.status}
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-2 text-xs text-slate-400 mb-3">
                                                    <IconClock className="w-3 h-3" />
                                                    <span>{s.startDate} - {s.endDate}</span>
                                                </div>
                                                <div className="flex justify-between items-center">
                                                    <span className="text-xs text-slate-500">{s.tasks.length} tarefas</span>
                                                    <div className="flex gap-2">
                                                        <button onClick={(e) => { e.stopPropagation(); openSprintModal(s); }} aria-label={`Editar sprint ${s.name}`} title={`Editar sprint ${s.name}`} className="text-slate-400 hover:text-white p-1">✏️</button>
                                                        <button onClick={(e) => { e.stopPropagation(); handleDeleteSprint(s.id); }} aria-label={`Excluir sprint ${s.name}`} title={`Excluir sprint ${s.name}`} className="text-rose-500 hover:text-rose-400 p-1">🗑️</button>
                                                    </div>
                                                </div>
                                            </div>
                                        </React.Fragment>
                                    );
                                });
                            })()
                        )}
                    </div>
                </Card>

                {/* Sprint Detail */}
                <Card className="lg:col-span-2 flex flex-col h-full overflow-hidden">
                    {selectedSprint ? (
                        <div className="flex flex-col h-full">
                            <div className="flex flex-wrap justify-between items-start gap-3 border-b border-slate-700 pb-4 mb-4">
                                <div className="min-w-0">
                                    <h3 className="text-xl font-bold text-white font-mono break-words">{selectedSprint.name}</h3>
                                    <p className="text-sm text-slate-400 mt-0.5">{selectedSprint.startDate} até {selectedSprint.endDate}</p>
                                </div>
                                <div className="flex gap-2 shrink-0">
                                    <Button onClick={() => exportSprintPPT('opening')} variant="secondary" className="text-xs">
                                        <IconDownload className="w-3 h-3" /> PPT Abertura
                                    </Button>
                                    <Button onClick={() => exportSprintPPT('closing')} variant="primary" className="text-xs">
                                        <IconDownload className="w-3 h-3" /> PPT Fechamento
                                    </Button>
                                </div>
                            </div>

                            <div className="grid grid-cols-3 gap-4 mb-6">
                                <div className="bg-slate-900/50 p-3 rounded-lg border border-slate-700">
                                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Horas Planejadas</p>
                                    <p className="text-xl font-bold text-indigo-400">{selectedSprint.tasks.reduce((acc, t) => acc + t.plannedHours, 0)}h</p>
                                </div>
                                <div className="bg-slate-900/50 p-3 rounded-lg border border-slate-700">
                                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Horas Reais</p>
                                    <p className="text-xl font-bold text-emerald-400">{selectedSprint.tasks.reduce((acc, t) => acc + t.actualHours, 0)}h</p>
                                </div>
                                <div className="bg-slate-900/50 p-3 rounded-lg border border-slate-700">
                                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Conclusão</p>
                                    <p className="text-xl font-bold text-white">
                                        {selectedSprint.tasks.length > 0 ? Math.round((selectedSprint.tasks.filter(t => t.status === 'Concluído').length / selectedSprint.tasks.length) * 100) : 0}%
                                    </p>
                                </div>
                            </div>

                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
                                <h4 className="font-bold text-white">Tarefas da Sprint</h4>
                                <div className="flex items-center gap-3 w-full md:w-auto flex-wrap">
                                    <div className="flex items-center gap-2">
                                        <select 
                                            className="bg-slate-900/90 border border-slate-700 hover:border-indigo-500 text-xs font-medium text-white rounded-xl px-3 py-2 outline-none cursor-pointer transition-colors shadow-sm"
                                            value={taskDevFilter}
                                            onChange={(e) => setTaskDevFilter(e.target.value)}
                                        >
                                            <option value="Todos" className="bg-slate-900 text-white">Todos os Devs</option>
                                            {devs.map((d: any) => (
                                                <option key={d.id} value={d.name} className="bg-slate-900 text-white">{d.name}</option>
                                            ))}
                                            <option value="Sem Dev" className="bg-slate-900 text-white">Sem Dev</option>
                                        </select>
                                    </div>
                                    <Button 
                                        onClick={() => {
                                            setBulkTaskSearch('');
                                            setBulkOnlyOpenTasks(true);
                                            setBulkDevFilter('Todos');
                                            setBulkSelectedIds(new Set());
                                            setBulkAllowConcluded(false);
                                            setBulkAddError(null);
                                            setIsAddTaskModalOpen(true);
                                        }} 
                                        variant="success" 
                                        className="text-xs py-2"
                                    >
                                        <IconPlus className="w-3 h-3" /> Aplicar Sprint em Massa
                                    </Button>
                                </div>
                            </div>

                            <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-slate-900 sticky top-0 z-10">
                                        <tr>
                                            <th className="p-3 border-b border-slate-700">Tarefa</th>
                                            <th className="p-3 border-b border-slate-700 w-24 text-center">Planejado</th>
                                            <th className="p-3 border-b border-slate-700 w-24 text-center">Real</th>
                                            <th className="p-3 border-b border-slate-700 w-32">Status</th>
                                            <th className="p-3 border-b border-slate-700 w-10"></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {selectedSprint.tasks
                                            .filter(st => {
                                                if (taskDevFilter === 'Todos') return true;
                                                const task = tasks.find((t: any) => t.id === st.taskId);
                                                if (taskDevFilter === 'Sem Dev') return !task?.assignee;
                                                return task?.assignee === taskDevFilter;
                                            })
                                            .map(st => {
                                                const task = tasks.find((t: any) => t.id === st.taskId);
                                            return (
                                                <tr key={st.taskId} className="border-b border-slate-800 hover:bg-slate-800/30">
                                                    <td className="p-3">
                                                        <div 
                                                            className="flex flex-col cursor-pointer hover:bg-indigo-500/10 p-1 rounded transition-colors"
                                                            onClick={() => onEditTask(task)}
                                                        >
                                                            <span className="font-bold text-slate-200">{task?.summary || 'Tarefa não encontrada'}</span>
                                                            <span className="text-[10px] text-slate-500">{st.taskId} | {task?.assignee || 'Sem Dev'}</span>
                                                        </div>
                                                    </td>
                                                    <td className="p-3">
                                                        <input 
                                                            type="number" 
                                                            className="w-full bg-slate-900 border border-slate-700 rounded p-1 text-center text-white"
                                                            value={st.plannedHours}
                                                            onChange={(e) => handleUpdateSprintTask(st.taskId, 'plannedHours', parseFloat(e.target.value) || 0)}
                                                        />
                                                    </td>
                                                    <td className="p-3">
                                                        <input 
                                                            type="number" 
                                                            className="w-full bg-slate-900 border border-slate-700 rounded p-1 text-center text-white"
                                                            value={st.actualHours}
                                                            onChange={(e) => handleUpdateSprintTask(st.taskId, 'actualHours', parseFloat(e.target.value) || 0)}
                                                        />
                                                    </td>
                                                    <td className="p-3">
                                                        <select 
                                                            className="w-full bg-slate-900 border border-slate-700 rounded p-1 text-white"
                                                            value={st.status}
                                                            onChange={(e) => handleUpdateSprintTask(st.taskId, 'status', e.target.value)}
                                                        >
                                                            <option value="Pendente" className="bg-slate-800 text-slate-100">Pendente</option>
                                                            <option value="Em Progresso" className="bg-slate-800 text-slate-100">Em Progresso</option>
                                                            <option value="Concluído" className="bg-slate-800 text-slate-100">Concluído</option>
                                                            <option value="Cancelado" className="bg-slate-800 text-slate-100">Cancelado</option>
                                                        </select>
                                                    </td>
                                                    <td className="p-3">
                                                        <button onClick={() => handleRemoveTaskFromSprint(st.taskId)} className="text-rose-500 hover:text-rose-400">✕</button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                                {selectedSprint.tasks.length === 0 && (
                                    <div className="text-center py-20 text-slate-600">Nenhuma tarefa adicionada a esta sprint.</div>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="h-full flex flex-col items-center justify-center text-slate-500 space-y-4">
                            <IconSprint className="w-16 h-16 opacity-10" />
                            <p>Selecione uma sprint para ver os detalhes</p>
                        </div>
                    )}
                </Card>
            </div>
            </>
            )}

            {/* Sprint Modal */}
            {isModalOpen && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <form onSubmit={handleSaveSprint} className="bg-slate-800 rounded-2xl border border-slate-700 w-full max-w-lg shadow-2xl">
                        <div className="p-6 border-b border-slate-700"><h3 className="text-xl font-bold text-white">{editingSprint ? 'Editar Sprint' : 'Nova Sprint'}</h3></div>
                        <div className="p-6 space-y-4">
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label htmlFor="sprint-name" className="block text-xs text-slate-400">Nome / Iteration Path da Sprint (Padrão DevOps)</label>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const suggested = getSprintNameFromDate(sprintEndDraft || sprintStartDraft || getTodayCivilString());
                                            if (suggested) {
                                                setSprintNameDraft(suggested);
                                                setIsSprintNameCustom(false);
                                            }
                                        }}
                                        className="text-[11px] text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                                    >
                                        Usar padrão DevOps da Data Fim
                                    </button>
                                </div>
                                <input 
                                    id="sprint-name" 
                                    name="name" 
                                    value={sprintNameDraft}
                                    onChange={(e) => {
                                        setSprintNameDraft(e.target.value);
                                        setIsSprintNameCustom(true);
                                    }}
                                    required
                                    className="w-full bg-slate-900 border border-slate-600 rounded p-3 text-white font-mono text-sm outline-none focus:border-indigo-500" 
                                    placeholder="ex: Hyperautomation\Sprint Semana 3 e 4 - Nov-2026" 
                                />
                                <p className="text-[10px] text-slate-500 mt-1 italic">Formato Azure DevOps: <code className="text-sky-300">Hyperautomation\Sprint Semana 3 e 4 - Nov-2026</code></p>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="sprint-start-date" className="block text-xs text-slate-400 mb-1">Data Início</label>
                                    <input 
                                        id="sprint-start-date" 
                                        type="date" 
                                        name="startDate" 
                                        value={sprintStartDraft} 
                                        onChange={(e) => setSprintStartDraft(e.target.value)}
                                        required 
                                        className="w-full bg-slate-900 border border-slate-600 rounded p-3 text-white outline-none focus:border-indigo-500" 
                                    />
                                </div>
                                <div>
                                    <label htmlFor="sprint-end-date" className="block text-xs text-slate-400 mb-1">Data Fim</label>
                                    <input 
                                        id="sprint-end-date" 
                                        type="date" 
                                        name="endDate" 
                                        value={sprintEndDraft}
                                        onChange={(e) => {
                                            const nextEnd = e.target.value;
                                            setSprintEndDraft(nextEnd);
                                            if (!isSprintNameCustom && !editingSprint && nextEnd) {
                                                const suggested = getSprintNameFromDate(nextEnd);
                                                if (suggested) setSprintNameDraft(suggested);
                                            }
                                        }}
                                        required 
                                        className="w-full bg-slate-900 border border-slate-600 rounded p-3 text-white outline-none focus:border-indigo-500" 
                                    />
                                </div>
                            </div>
                            <div>
                                <label htmlFor="sprint-status" className="block text-xs text-slate-400 mb-1">Status</label>
                                <select id="sprint-status" name="status" value={sprintStatusDraft} onChange={(e) => setSprintStatusDraft(e.target.value as Sprint['status'])} className="w-full bg-slate-900 border border-slate-600 rounded p-3 text-white outline-none focus:border-indigo-500">
                                    <option value="Planejada" className="bg-slate-800 text-slate-100">Planejada</option>
                                    <option value="Em Execução" className="bg-slate-800 text-slate-100">Em Execução</option>
                                    <option value="Concluída" className="bg-slate-800 text-slate-100">Concluída</option>
                                </select>
                            </div>
                            <div>
                                <label htmlFor="sprint-goals" className="block text-xs text-slate-400 mb-1">Objetivos</label>
                                <textarea id="sprint-goals" name="goals" value={sprintGoalsDraft} onChange={(e) => setSprintGoalsDraft(e.target.value)} rows={3} className="w-full bg-slate-900 border border-slate-600 rounded p-3 text-white outline-none focus:border-indigo-500 resize-none" placeholder="O que pretendemos entregar nesta sprint?" />
                            </div>
                            <div>
                                <label htmlFor="sprint-notes" className="block text-xs text-slate-400 mb-1">Observações (Fechamento)</label>
                                <textarea id="sprint-notes" name="notes" value={sprintNotesDraft} onChange={(e) => setSprintNotesDraft(e.target.value)} rows={2} className="w-full bg-slate-900 border border-slate-600 rounded p-3 text-white outline-none focus:border-indigo-500 resize-none" placeholder="Lições aprendidas, motivos de atraso, etc." />
                            </div>
                        </div>
                        <div className="p-6 border-t border-slate-700 flex justify-end gap-3">
                            <Button variant="secondary" onClick={() => setIsModalOpen(false)}>Cancelar</Button>
                            <Button type="submit">Salvar Sprint</Button>
                        </div>
                    </form>
                </div>
            )}

            {/* Mass Apply Sprint to Tasks Modal */}
            {isAddTaskModalOpen && selectedSprint && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-slate-800 rounded-2xl border border-slate-700 w-full max-w-3xl shadow-2xl flex flex-col max-h-[85vh]">
                        <div className="p-5 border-b border-slate-700 flex justify-between items-start gap-3">
                            <div>
                                <h3 className="text-lg font-bold text-white">Aplicar Sprint em Massa nas Demandas</h3>
                                <p className="text-xs text-sky-300 font-mono mt-0.5 break-all">{selectedSprint.name}</p>
                            </div>
                            <button onClick={() => setIsAddTaskModalOpen(false)} className="text-slate-400 hover:text-white p-1">✕</button>
                        </div>
                        <div className="p-4 bg-slate-900/50 border-b border-slate-700 space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                <input 
                                    type="text" 
                                    value={bulkTaskSearch}
                                    onChange={(e) => setBulkTaskSearch(e.target.value)}
                                    placeholder="Filtrar por ID, título, dev ou iteration..." 
                                    className="md:col-span-2 bg-slate-900 border border-slate-600 rounded-lg p-2 text-xs text-white outline-none focus:border-indigo-500"
                                />
                                <select
                                    value={bulkDevFilter}
                                    onChange={(e) => setBulkDevFilter(e.target.value)}
                                    className="bg-slate-900 border border-slate-600 rounded-lg p-2 text-xs text-white outline-none focus:border-indigo-500"
                                >
                                    <option value="Todos">Todos os Devs</option>
                                    {devs.map((d: Developer) => (
                                        <option key={d.id} value={d.name}>{d.name}</option>
                                    ))}
                                    <option value="Sem Dev">Sem Dev</option>
                                </select>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <label className="flex items-center gap-2 text-slate-300 cursor-pointer select-none">
                                    <input 
                                        type="checkbox" 
                                        checked={bulkOnlyOpenTasks} 
                                        onChange={(e) => setBulkOnlyOpenTasks(e.target.checked)}
                                        className="rounded accent-indigo-500 cursor-pointer"
                                    />
                                    Mostrar somente demandas em aberto
                                </label>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setBulkSelectedIds(new Set(eligibleTasksForAddModal.map((t: Task) => t.id)))}
                                        disabled={eligibleTasksForAddModal.length === 0}
                                        className="text-xs px-2.5 py-1 rounded bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 font-semibold disabled:opacity-40 cursor-pointer"
                                    >
                                        Selecionar todas filtradas ({eligibleTasksForAddModal.length})
                                    </button>
                                    {bulkSelectedIds.size > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setBulkSelectedIds(new Set())}
                                            className="text-xs px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 cursor-pointer"
                                        >
                                            Limpar ({bulkSelectedIds.size})
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto p-4 space-y-2 custom-scrollbar">
                            {eligibleTasksForAddModal.length === 0 ? (
                                <div className="text-center py-10 text-slate-500 text-xs">
                                    Nenhuma demanda elegível encontrada com os filtros atuais.
                                </div>
                            ) : (
                                eligibleTasksForAddModal.map((t: Task) => {
                                    const isChecked = bulkSelectedIds.has(t.id);
                                    const currentSp = getTaskSprint(t, sprints);
                                    return (
                                        <label
                                            key={t.id}
                                            className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-3 transition-all ${
                                                isChecked ? 'bg-indigo-950/50 border-indigo-500/70' : 'bg-slate-900 border-slate-700 hover:border-slate-500'
                                            }`}
                                        >
                                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                                <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={() => {
                                                        const next = new Set(bulkSelectedIds);
                                                        if (next.has(t.id)) next.delete(t.id);
                                                        else next.add(t.id);
                                                        setBulkSelectedIds(next);
                                                    }}
                                                    className="rounded accent-indigo-500 cursor-pointer shrink-0"
                                                />
                                                <div className="min-w-0">
                                                    <p className="text-sm font-bold text-white truncate">{t.summary}</p>
                                                    <p className="text-[11px] text-slate-400 font-mono truncate">
                                                        {t.id} | {t.assignee || 'Sem Dev'} | {t.status}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
                                                    {currentSp ? currentSp.name : (t.iterationPath || 'Sem sprint')}
                                                </span>
                                            </div>
                                        </label>
                                    );
                                })
                            )}
                        </div>

                        {selectedSprint.status === 'Concluída' && (
                            <div className="mx-4 mb-2 p-3 bg-amber-950/40 border border-amber-500/40 rounded-xl text-xs text-amber-200 space-y-1.5">
                                <p>Esta sprint está com status <strong>Concluída</strong>.</p>
                                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={bulkAllowConcluded}
                                        onChange={(e) => setBulkAllowConcluded(e.target.checked)}
                                        className="rounded accent-amber-500 cursor-pointer"
                                    />
                                    Confirmar aplicação mesmo em sprint concluída
                                </label>
                            </div>
                        )}

                        {bulkAddError && (
                            <div className="mx-4 mb-2 p-2.5 bg-rose-950/50 border border-rose-500/50 rounded-xl text-xs text-rose-200">
                                {bulkAddError}
                            </div>
                        )}

                        <div className="p-4 border-t border-slate-700 flex justify-between items-center gap-3">
                            <span className="text-xs text-slate-400 font-mono">
                                {bulkSelectedIds.size} demanda(s) selecionada(s)
                            </span>
                            <div className="flex gap-2">
                                <Button variant="secondary" disabled={isApplyingBulkAdd} onClick={() => setIsAddTaskModalOpen(false)}>Fechar</Button>
                                <Button 
                                    variant="primary" 
                                    disabled={isApplyingBulkAdd || bulkSelectedIds.size === 0 || (selectedSprint.status === 'Concluída' && !bulkAllowConcluded)}
                                    onClick={handleApplyBulkTasksToSprint}
                                >
                                    {isApplyingBulkAdd ? 'Aplicando...' : `Aplicar Sprint em Massa (${bulkSelectedIds.size})`}
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

const KanbanView = ({ tasks, setTasks, devs, onEditTask, user }: { tasks: Task[], setTasks: any, devs: Developer[], onEditTask: (task: Task) => void, user: User }) => {
  const [filters, setFilters] = useState<{search: string, type: string[], priority: string[], assignee: string[]}>({ search: '', type: [], priority: [], assignee: [] });
  const [kanbanMode, setKanbanMode] = useState<'assignee' | 'status'>('assignee');
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);
  const [mobileSelectedCol, setMobileSelectedCol] = useState<string>('all');
  
  const kanbanFilterKey = useMemo(() => {
    return `${filters.search}_${filters.type.join(',')}_${filters.priority.join(',')}_${filters.assignee.join(',')}_${kanbanMode}_${mobileSelectedCol}`;
  }, [filters, kanbanMode, mobileSelectedCol]);

  const columns = useMemo(() => {
      if (kanbanMode === 'assignee') {
        let cols = [ 
          { id: 'unassigned', title: 'Não Atribuídos', type: 'unassigned' }, 
          ...devs.map(d => ({ id: d.name, title: d.name, type: 'dev' })), 
          { id: 'completed', title: 'Concluídos', type: 'completed' },
          { id: 'cancelled', title: 'Cancelados', type: 'cancelled' }
        ];
        if (filters.assignee.length > 0) {
             const showUnassigned = filters.assignee.includes('Não Atribuído');
             cols = cols.filter(c => {
                 if (c.type === 'completed' || c.type === 'cancelled') return true;
                 if (c.type === 'unassigned') return showUnassigned;
                 return filters.assignee.includes(c.id);
             });
        }
        return cols;
      } else {
        return [
            { id: 'col-backlog', title: 'Backlog / Prioridades', type: 'status_group', statuses: ['Novo', 'Backlog', 'Pendente'], targetStatus: 'Backlog' },
            { id: 'col-doing', title: 'Em Produção', type: 'status_group', statuses: ['Em Atendimento', 'Em Progresso'], targetStatus: 'Em Progresso' },
            { id: 'col-blocked', title: 'Com Bloqueio', type: 'status_group', statuses: ['Aguardando'], targetStatus: 'Aguardando' },
            { id: 'col-done', title: 'Concluído', type: 'status_group', statuses: ['Resolvido', 'Fechado', 'Concluído'], targetStatus: 'Concluído' },
            { id: 'col-cancelled', title: 'Canceladas', type: 'status_group', statuses: ['Cancelado', 'Cancelada'], targetStatus: 'Cancelado' }
        ];
      }
  }, [devs, filters.assignee, kanbanMode]);

  const onDragStart = (e: React.DragEvent, taskId: string) => { 
      e.dataTransfer.setData("taskId", taskId); 
  };
  
  const onDrop = (e: React.DragEvent, colId: string, colType: string, targetStatus?: string, dropOnTaskId?: string) => {
    e.preventDefault(); 
    e.stopPropagation();
    setDragOverTaskId(null);
    const taskId = e.dataTransfer.getData("taskId");
    const updatedTasks = [...tasks];
    const taskIndex = updatedTasks.findIndex(t => t.id === taskId);
    if (taskIndex === -1) return;
    
    const task = { ...updatedTasks[taskIndex] };
    let historyAction = '';
    
    // 1. Handle Logic for Modifying Task State (Assignee/Status)
    if (kanbanMode === 'assignee') {
        if (colType === 'unassigned') {
            if (task.assignee) { historyAction = `Removeu atribuição (Estava com ${task.assignee})`; task.assignee = null; }
            if (['Concluído', 'Resolvido', 'Fechado', 'Cancelado'].includes(task.status)) { task.status = 'Pendente'; historyAction += (historyAction ? '. ' : '') + "Reabriu tarefa (Status: Pendente)"; }
        } 
        else if (colType === 'dev') {
            const targetDev = colId;
            const currentWorkload = getDevWorkload(targetDev, tasks, task.id);
            if (currentWorkload > 40) { if(!window.confirm(`ALERTA: ${targetDev} já tem ${formatDuration(currentWorkload)} de carga. Deseja atribuir mesmo assim?`)) { return; } }
            if (task.assignee !== targetDev) { historyAction = `Atribuiu para ${targetDev}`; task.assignee = targetDev; }
            if (isCompletedStatus(task.status) || isCancelledStatus(task.status)) { task.status = 'Em Progresso'; historyAction += (historyAction ? '. ' : '') + "Reabriu tarefa (Status: Em Progresso)"; } 
            else if (task.status === 'Novo' || task.status === 'Backlog') { task.status = 'Em Atendimento'; }
        }
        else if (colType === 'completed') {
            if (!isCompletedStatus(task.status)) { task.status = 'Concluído'; historyAction = `Concluiu tarefa`; }
        }
        else if (colType === 'cancelled') {
            if (!isCancelledStatus(task.status)) { task.status = 'Cancelado'; historyAction = `Cancelou tarefa`; }
        }
    } else {
        if (targetStatus && task.status !== targetStatus) {
            historyAction = `Alterou status para ${targetStatus}`;
            task.status = targetStatus;
        }
    }

    if (historyAction) {
        const entry: HistoryEntry = { id: Math.random().toString(36).substr(2, 9), date: new Date().toISOString(), user: user.name, action: historyAction };
        task.history = [...normalizeTaskHistory(task.history), entry];
    }

    // 2. Handle Logic for Reordering within the Column
    updatedTasks[taskIndex] = task;

    // Filter tasks that belong to the SAME column after state update
    const columnTasks = updatedTasks.filter(t => {
        if (kanbanMode === 'assignee') {
            const isCompleted = isCompletedStatus(t.status);
            const isCancelled = isCancelledStatus(t.status);
            if (colType === 'completed') return isCompleted;
            if (colType === 'cancelled') return isCancelled;
            if (isCompleted || isCancelled) return false;
            if (colType === 'unassigned') return !t.assignee;
            if (colType === 'dev') return t.assignee === colId;
            return false;
        } else {
            const col = columns.find(c => c.id === colId);
            return col && col.statuses.includes(t.status);
        }
    }).sort((a, b) => (a.boardPosition || 0) - (b.boardPosition || 0));

    // Remove the dragged task from the current list to re-insert it
    const others = columnTasks.filter(t => t.id !== task.id);
    
    let targetIdx = others.length; // Default to end
    if (dropOnTaskId) {
        targetIdx = others.findIndex(t => t.id === dropOnTaskId);
        if (targetIdx === -1) targetIdx = others.length;
    }

    // Splice in the dragged task
    others.splice(targetIdx, 0, task);

    // Re-assign board positions AND Update priority based on rank
    others.forEach((t, i) => {
        const originalTask = updatedTasks.find(ot => ot.id === t.id);
        if (originalTask) {
            originalTask.boardPosition = i;
            
            // AUTOMATIC PRIORITY BASED ON RANK
            let autoPriority: Priority = '4 - Baixa';
            if (i === 0) autoPriority = '1 - Crítica';
            else if (i === 1) autoPriority = '2 - Alta';
            else if (i === 2) autoPriority = '3 - Moderada';
            
            if (originalTask.priority !== autoPriority) {
                const rankEntry: HistoryEntry = {
                    id: Math.random().toString(36).substr(2, 9),
                    date: new Date().toISOString(),
                    user: 'Sistema',
                    action: `Prioridade ajustada para '${autoPriority}' devido à posição na lista`
                };
                originalTask.priority = autoPriority;
                originalTask.history = [...normalizeTaskHistory(originalTask.history), rankEntry];
            }
        }
    });

    setTasks(updatedTasks);
    StorageService.saveTasks(updatedTasks);
  };
  
  const filteredTasks = useMemo(() => {
    return tasks.filter(t => {
        const matchesSearch = t.summary.toLowerCase().includes(filters.search.toLowerCase()) || t.id.toLowerCase().includes(filters.search.toLowerCase()) || (t.requester && t.requester.toLowerCase().includes(filters.search.toLowerCase()));
        const matchesType = filters.type.length === 0 || filters.type.includes(t.type);
        const matchesPriority = filters.priority.length === 0 || filters.priority.includes(t.priority);
        let matchesAssignee = true;
        if (filters.assignee.length > 0) {
            const hasUnassigned = filters.assignee.includes('Não Atribuído');
            if (hasUnassigned) { matchesAssignee = !t.assignee || filters.assignee.includes(t.assignee); } 
            else { matchesAssignee = !!t.assignee && filters.assignee.includes(t.assignee); }
        }
        return matchesSearch && matchesType && matchesPriority && matchesAssignee;
    });
  }, [tasks, filters]);

  const getTasksForColumn = (col: any) => {
      return filteredTasks.filter(t => {
          if (kanbanMode === 'assignee') {
            const isCompleted = isCompletedStatus(t.status);
            const isCancelled = isCancelledStatus(t.status);
            if (col.type === 'completed') return isCompleted;
            if (col.type === 'cancelled') return isCancelled;
            if (isCompleted || isCancelled) return false;
            if (col.type === 'unassigned') return !t.assignee;
            if (col.type === 'dev') return t.assignee === col.id;
            return false;
          } else {
            return col.statuses.includes(t.status);
          }
      }).sort((a, b) => (a.boardPosition || 0) - (b.boardPosition || 0));
  };

  const getDeadlineInfo = (task: Task) => {
      if (!task.endDate) return null;
      try {
          // Format start and end safely using civil date formatting (QA-03 fix)
          const start = task.startDate ? formatCivilDate(task.startDate) : 'Inicio?';
          const endFormatted = formatCivilDate(task.endDate);
          
          const cleanEnd = String(task.endDate).split('T')[0].trim();
          const parts = cleanEnd.split('-').map(Number);
          const endDate = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);
          const today = new Date();
          const diffTime = endDate.getTime() - today.getTime();
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          const isDone = isCompletedStatus(task.status);
          const isCancelled = isCancelledStatus(task.status);

          let statusColor = "bg-slate-800/50 text-slate-400 border-slate-700";
          let label = "No Prazo";
          if (isCancelled) {
              statusColor = "bg-slate-700/40 text-slate-400 border-slate-600/40";
              label = "Cancelado";
          } else if (isDone) {
              statusColor = "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
              label = "Entregue";
          } else if (diffDays < 0) {
              statusColor = "bg-rose-500/10 text-rose-400 border-rose-500/30";
              label = `${Math.abs(diffDays)}d Atraso`;
          } else if (diffDays <= 3) {
              statusColor = "bg-orange-500/10 text-orange-400 border-orange-500/30";
              label = `${diffDays}d Restantes`;
          }
          return { range: `${start} - ${endFormatted}`, statusColor, label };
      } catch {
          return null;
      }
  };

  return (
    <div className="h-full flex flex-col">
      <FilterBar 
        filters={filters} 
        setFilters={setFilters} 
        devs={devs} 
        extraActions={
          <div className="flex bg-slate-900/80 p-0.5 rounded-xl border border-slate-700/80 shrink-0 h-9 items-center">
            <button 
              type="button"
              onClick={() => setKanbanMode('assignee')} 
              className={`h-full px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${kanbanMode === 'assignee' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}
            >
              Por Responsável
            </button>
            <button 
              type="button"
              onClick={() => setKanbanMode('status')} 
              className={`h-full px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${kanbanMode === 'status' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}
            >
              Por Status
            </button>
          </div>
        }
      />
      {/* Mobile Column Switcher (Pill Selector) */}
      <div className="md:hidden flex items-center gap-1.5 overflow-x-auto pb-2 mb-2 custom-scrollbar">
        <button
          onClick={() => setMobileSelectedCol('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
            mobileSelectedCol === 'all'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-slate-800/80 text-slate-400 border border-slate-700 hover:text-white'
          }`}
        >
          Todas ({columns.length})
        </button>
        {columns.map((col: any) => {
          const count = getTasksForColumn(col).length;
          const isSelected = mobileSelectedCol === col.id;
          return (
            <button
              key={col.id}
              onClick={() => setMobileSelectedCol(col.id)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap flex items-center gap-1.5 transition-all ${
                isSelected
                  ? 'bg-indigo-600 text-white shadow-sm font-bold'
                  : 'bg-slate-800/80 text-slate-300 border border-slate-700 hover:text-white'
              }`}
            >
              <span className="truncate max-w-[110px]">{col.title}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${isSelected ? 'bg-indigo-900 text-white' : 'bg-slate-900 text-slate-400'}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div 
        key={kanbanFilterKey} 
        className="flex-1 overflow-x-auto pb-4 custom-scrollbar animate-fade-in"
      >
        <div className={`flex gap-4 h-full px-1 items-start ${mobileSelectedCol === 'all' ? 'min-w-max' : 'w-full'}`}>
          {columns.filter((col: any) => mobileSelectedCol === 'all' || col.id === mobileSelectedCol).map((col: any, colIdx: number) => {
            const colTasks = getTasksForColumn(col);
            const isCompletedCol = col.type === 'completed' || (col.type === 'status_group' && col.id === 'col-done');
            const isUnassignedCol = col.type === 'unassigned';
            const isBlockedCol = col.type === 'status_group' && col.id === 'col-blocked';
            let headerColor = "border-slate-700 bg-slate-800/80";
            let icon = null;

            if (isCompletedCol) { 
                headerColor = "border-emerald-900/50 bg-emerald-900/20";
                icon = <div className="w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center text-xs text-white font-bold">✓</div>;
            } else if (isUnassignedCol) {
                headerColor = "border-slate-700 bg-slate-800/50 dashed";
                icon = <div className="w-6 h-6 rounded-full bg-slate-600 flex items-center justify-center text-xs text-white font-bold">?</div>;
            } else if (isBlockedCol) {
                headerColor = "border-rose-900/50 bg-rose-900/20";
                icon = <div className="w-6 h-6 rounded-full bg-rose-500 flex items-center justify-center text-xs text-white font-bold">!</div>;
            } else if (col.type === 'dev') {
                icon = <div className="w-6 h-6 rounded-full bg-indigo-500 flex items-center justify-center text-xs text-white font-bold">{col.title.substring(0,2).toUpperCase()}</div>;
            } else {
                icon = <div className="w-6 h-6 rounded-full bg-slate-600 flex items-center justify-center text-xs text-white font-bold">{col.title.substring(0,1)}</div>;
            }

            return (
                <div 
                  key={col.id} 
                  style={{ animationDelay: `${colIdx * 35}ms` }}
                  className={`${mobileSelectedCol !== 'all' ? 'w-full min-w-full' : 'w-[290px] sm:w-[330px] min-w-[290px] sm:min-w-[330px]'} flex-1 rounded-2xl border flex flex-col transition-all duration-300 bg-dark-900/50 backdrop-blur-sm border-slate-800/80 animate-fade-in shadow-xl shadow-black/15`} 
                  onDragOver={(e) => e.preventDefault()} 
                  onDrop={(e) => onDrop(e, col.id, col.type, col.targetStatus)}
                >
                <div className={`p-3.5 border-b rounded-t-2xl sticky top-0 backdrop-blur-md z-10 flex justify-between items-center ${headerColor}`}>
                    <div className="flex items-center gap-2.5">
                         {icon}
                        <h3 className="font-bold text-slate-100 text-sm tracking-tight truncate max-w-[190px]">{col.title}</h3>
                    </div>
                    <span className="bg-dark-950/70 border border-slate-700/60 text-xs px-2.5 py-0.5 rounded-full text-slate-300 font-mono font-semibold">{colTasks.length}</span>
                </div>
                <div className="p-3 space-y-3 overflow-y-auto flex-1 custom-scrollbar h-full min-h-[120px]">
                    {colTasks.map((task, cardIdx) => {
                        const deadline = getDeadlineInfo(task);
                        const isBeingDraggedOver = dragOverTaskId === task.id;

                        return (
                            <div 
                                key={task.id} 
                                style={{ animationDelay: `${cardIdx * 25}ms` }}
                                draggable 
                                onDragStart={(e) => onDragStart(e, task.id)} 
                                onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragOverTaskId(task.id); }}
                                onDragLeave={() => setDragOverTaskId(null)}
                                onDrop={(e) => onDrop(e, col.id, col.type, col.targetStatus, task.id)}
                                onClick={() => onEditTask(task)} 
                                className={`p-4 rounded-xl border hover:shadow-2xl cursor-pointer active:cursor-grabbing group relative overflow-hidden transition-all duration-200 animate-fade-in
                                ${isBeingDraggedOver ? 'border-t-4 border-t-indigo-500 border-indigo-500/50 bg-indigo-950/30' : ''}
                                ${isCompletedCol ? 'bg-dark-850/40 border-slate-800/70 opacity-60 hover:opacity-100 hover:border-slate-700' : 'bg-dark-850/80 hover:bg-dark-800/95 border-slate-800/90 hover:border-indigo-500/50 shadow-md shadow-black/20'}`}
                            >
                            <div className={`absolute left-0 top-0 bottom-0 w-1 ${task.type === 'Incidente' ? 'bg-rose-500' : task.type === 'Melhoria' ? 'bg-emerald-500' : task.type === 'Agendamento de Execução' ? 'bg-amber-500' : task.type === 'Demanda Interna' ? 'bg-cyan-500' : 'bg-indigo-500'}`}></div>
                            <div className="flex justify-between items-start mb-2 pl-2">
                              <span className="text-[11px] text-slate-400 font-mono tracking-wider font-semibold group-hover:text-indigo-300 transition-colors">{task.id}</span>
                              <Badge type={task.priority} />
                            </div>
                            <h4 className={`text-sm font-semibold mb-2.5 pl-2 leading-snug line-clamp-3 ${isCompletedCol ? 'text-slate-400 line-through' : 'text-slate-100 group-hover:text-white transition-colors'}`}>{task.summary}</h4>
                            
                            {deadline && (
                                <div className={`ml-2 mb-3 flex items-center justify-between px-2.5 py-1 rounded-lg border text-[10px] ${deadline.statusColor}`}>
                                    <div className="flex items-center gap-1.5">
                                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" /></svg>
                                        <span className="font-mono">{deadline.range}</span>
                                    </div>
                                    <span className="font-bold uppercase tracking-wide">{deadline.label}</span>
                                </div>
                            )}

                            <div className="flex justify-between items-end pl-2 mt-auto pt-1">
                                <div className="flex flex-col gap-1">
                                    <Badge type={task.type} />
                                    <span className="text-[10px] text-slate-400 font-medium mt-0.5">{task.status}</span>
                                    {kanbanMode === 'status' && <span className="text-[11px] text-indigo-400 font-semibold">{task.assignee || 'Sem Dev'}</span>}
                                </div>
                                {task.estimatedTime && (<div className="flex items-center gap-1 text-xs text-slate-400 bg-dark-950/70 border border-slate-800 px-2 py-1 rounded-lg font-mono"><IconClock className="w-3 h-3 text-indigo-400" /> {task.estimatedTime}</div>)}
                            </div>
                            </div>
                        )
                    })}
                    {colTasks.length === 0 && (<div className="h-20 flex items-center justify-center text-slate-600 text-xs italic border-2 border-dashed border-slate-700/50 rounded-lg">Arraste tarefas aqui</div>)}
                </div>
                </div>
            )
          })}
        </div>
      </div>
    </div>
  );
};

const ListView = ({ 
  tasks, 
  setTasks, 
  devs, 
  onEditTask, 
  user, 
  sprints = [], 
  setSprints, 
  showToast 
}: { 
  tasks: Task[]; 
  setTasks: any; 
  devs: Developer[]; 
  onEditTask: (task: Task) => void; 
  user: User; 
  sprints?: Sprint[]; 
  setSprints?: any; 
  showToast?: (type: 'error' | 'success' | 'info', message: string, title?: string) => void; 
}) => {
  const [searchParams] = useSearchParams();
  const initialType = searchParams.get('type');
  const [filters, setFilters] = useState<{
    search: string;
    type: string[];
    priority: string[];
    status: string[];
    assignee: string[];
    sprint: string[];
  }>(() => ({
    search: '',
    type: initialType ? [initialType] : [],
    priority: [],
    status: [],
    assignee: [],
    sprint: []
  }));

  useEffect(() => {
    const qType = searchParams.get('type');
    if (qType) {
      setFilters(prev => ({ ...prev, type: [qType] }));
    }
  }, [searchParams]);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [isBulkSprintModalOpen, setIsBulkSprintModalOpen] = useState(false);
  const [targetSprintChoice, setTargetSprintChoice] = useState<string>('');
  const [allowConcludedSprint, setAllowConcludedSprint] = useState<boolean>(false);
  const [isSubmittingSprint, setIsSubmittingSprint] = useState<boolean>(false);
  const [sprintModalError, setSprintModalError] = useState<string | null>(null);

  const userPerms = getUserPermissions(user);
  const canBulkSprint = isUserAdmin(user) || (Boolean(userPerms?.canManageSprints) && Boolean(userPerms?.actions?.edit));
  const canBulkEdit = isUserAdmin(user) || Boolean(userPerms?.actions?.edit);

  const filtered = useMemo(() => {
    return tasks.filter(t => {
      const matchesSearch = t.summary.toLowerCase().includes(filters.search.toLowerCase()) || 
                            t.id.toLowerCase().includes(filters.search.toLowerCase()) || 
                            (t.requester && t.requester.toLowerCase().includes(filters.search.toLowerCase()));
      const matchesType = filters.type.length === 0 || filters.type.includes(t.type);
      const matchesPriority = filters.priority.length === 0 || filters.priority.includes(t.priority);
      const matchesStatus = filters.status.length === 0 || filters.status.includes(t.status);
      let matchesAssignee = true;
      if (filters.assignee.length > 0) {
        const hasUnassigned = filters.assignee.includes('Não Atribuído');
        if (hasUnassigned) { 
          matchesAssignee = !t.assignee || filters.assignee.includes(t.assignee); 
        } else { 
          matchesAssignee = !!t.assignee && filters.assignee.includes(t.assignee); 
        }
      }
      let matchesSprint = true;
      if (filters.sprint && filters.sprint.length > 0) {
        const taskSprint = getTaskSprint(t, sprints);
        const hasNoSprintFilter = filters.sprint.includes('Sem sprint');
        if (hasNoSprintFilter && !taskSprint) {
          matchesSprint = true;
        } else if (taskSprint && (filters.sprint.includes(taskSprint.name) || filters.sprint.includes(taskSprint.id))) {
          matchesSprint = true;
        } else {
          matchesSprint = false;
        }
      }
      return matchesSearch && matchesType && matchesPriority && matchesStatus && matchesAssignee && matchesSprint;
    });
  }, [tasks, filters, sprints]);

  // Only tasks that current user has explicit permission to edit/manage
  const filteredAuthorized = useMemo(() => {
    return filtered.filter(t => isTaskAuthorized(t, user));
  }, [filtered, user]);

  // Clear selection whenever filters, user or workspace change
  useEffect(() => {
    setSelected(new Set());
  }, [filters, user?.id]);

  // Indeterminate state on select-all checkbox
  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current) {
      const authIds = filteredAuthorized.map(t => t.id);
      const selectedAuthCount = authIds.filter(id => selected.has(id)).length;
      selectAllRef.current.indeterminate = selectedAuthCount > 0 && selectedAuthCount < authIds.length;
    }
  }, [selected, filteredAuthorized]);

  const toggleSelect = (id: string) => { 
    const task = tasks.find(t => t.id === id);
    if (!task || !isTaskAuthorized(task, user)) return;
    const newSelected = new Set(selected); 
    if (newSelected.has(id)) newSelected.delete(id); 
    else newSelected.add(id); 
    setSelected(newSelected); 
  };

  const handleBulkAction = (action: string, payload?: any) => {
    if (selected.size === 0) return;
    if (action === 'assign' && payload) { 
      const currentHours = getDevWorkload(payload, tasks); 
      if (currentHours > 40) { 
        if (!window.confirm(`ALERTA DE SOBRECARGA: ${payload} já possui ${formatDuration(currentHours)} em tarefas pendentes. \n\nDeseja atribuir mais ${selected.size} tarefas mesmo assim?`)) { 
          return; 
        } 
      } 
    }
    const updated = tasks.map(t => {
      if (selected.has(t.id) && isTaskAuthorized(t, user)) {
        if (action === 'delete') return null;
        let updatedTask = { ...t }; 
        let actionName = '';
        if (action === 'status') { updatedTask.status = payload; actionName = `Alterou Status (Em massa) para ${payload}`; }
        if (action === 'type') { updatedTask.type = payload as TaskType; actionName = `Alterou Tipo (Em massa) para ${payload}`; }
        if (action === 'priority') { updatedTask.priority = payload; actionName = `Alterou Prioridade (Em massa) para ${payload}`; }
        if (action === 'assign') { updatedTask.assignee = payload; actionName = `Atribuiu (Em massa) para ${payload}`; }
        if (actionName) { 
          const entry: HistoryEntry = { id: Math.random().toString(36).substr(2, 9), date: new Date().toISOString(), user: user.name, action: actionName }; 
          updatedTask.history = [...normalizeTaskHistory(t.history), entry]; 
        }
        return updatedTask;
      }
      return t;
    }).filter(Boolean) as Task[];
    setTasks(updated); 
    StorageService.saveTasks(updated); 
    setSelected(new Set());
  };

  const handleDirectTypeChange = (taskId: string, newType: TaskType) => {
      const updated = tasks.map(t => {
          if (t.id === taskId) {
              const entry: HistoryEntry = { id: Math.random().toString(36).substr(2, 9), date: new Date().toISOString(), user: user.name, action: `Alterou Tipo para ${newType}` };
              return { ...t, type: newType, history: [...normalizeTaskHistory(t.history), entry] };
          }
          return t;
      });
      setTasks(updated);
      StorageService.saveTasks(updated);
  };

  const handleDirectStatusChange = (taskId: string, newStatus: string) => {
      const updated = tasks.map(t => {
          if (t.id === taskId) {
              const entry: HistoryEntry = { id: Math.random().toString(36).substr(2, 9), date: new Date().toISOString(), user: user.name, action: `Alterou Status para ${newStatus}` };
              return { ...t, status: newStatus, history: [...normalizeTaskHistory(t.history), entry] };
          }
          return t;
      });
      setTasks(updated);
      StorageService.saveTasks(updated);
  };

  const handleDirectAssigneeChange = (taskId: string, newAssignee: string) => {
      const updated = tasks.map(t => {
          if (t.id === taskId) {
              const val = newAssignee || null;
              const entry: HistoryEntry = { id: Math.random().toString(36).substr(2, 9), date: new Date().toISOString(), user: user.name, action: `Alterou Desenvolvedor para ${val || 'Sem Atribuição'}` };
              return { ...t, assignee: val, history: [...normalizeTaskHistory(t.history), entry] };
          }
          return t;
      });
      setTasks(updated);
      StorageService.saveTasks(updated);
  };

  // Selected tasks for mass sprint modal
  const selectedTasks = useMemo(() => {
    return tasks.filter(t => selected.has(t.id));
  }, [tasks, selected]);

  const selectedSprintObj = useMemo(() => {
    if (!targetSprintChoice || targetSprintChoice === '__none__') return null;
    return sprints.find(s => s.id === targetSprintChoice) || null;
  }, [targetSprintChoice, sprints]);

  const isDestinationConcluded = selectedSprintObj?.status === 'Concluída';

  const canConfirmSprintChange = useMemo(() => {
    if (selected.size === 0) return false;
    if (!targetSprintChoice) return false;
    if (isDestinationConcluded && !allowConcludedSprint) return false;
    if (isSubmittingSprint) return false;
    return true;
  }, [selected.size, targetSprintChoice, isDestinationConcluded, allowConcludedSprint, isSubmittingSprint]);

  const [isAligningOpenDemands, setIsAligningOpenDemands] = useState(false);

  const openFilteredAuthorized = useMemo(() => {
    return filteredAuthorized.filter(t => !isTerminalStatus(t.status));
  }, [filteredAuthorized]);

  const handleConfirmSprintChange = async () => {
    if (!canConfirmSprintChange) return;
    setIsSubmittingSprint(true);
    setSprintModalError(null);

    try {
      const targetSprintId = targetSprintChoice === '__none__' ? null : targetSprintChoice;
      const targetIds = Array.from(selected) as string[];
      const res = await StorageService.updateTasksSprint(
        targetIds,
        targetSprintId,
        user,
        { allowConcludedSprint }
      );

      setTasks(res.updatedTasks);
      if (setSprints) {
        setSprints(res.updatedSprints);
      }

      const destLabel = targetSprintChoice === '__none__' 
        ? 'Sem sprint' 
        : (selectedSprintObj ? selectedSprintObj.name : 'Sprint de destino');

      if (showToast) {
        const devopsInfo = res.devopsSyncedCount ? ` (${res.devopsSyncedCount} sincronizada(s) no Azure DevOps)` : '';
        showToast('success', `Sprint atualizada para "${destLabel}" em ${targetIds.length} demanda(s)${devopsInfo}.`, 'Sprint Atualizada');
      }

      setSelected(new Set());
      setIsBulkSprintModalOpen(false);
      setTargetSprintChoice('');
      setAllowConcludedSprint(false);
    } catch (err: any) {
      setSprintModalError(err.message || 'Erro inesperado ao atualizar a sprint em massa.');
    } finally {
      setIsSubmittingSprint(false);
    }
  };

  const exportToExcel = () => { const ws = XLSX.utils.json_to_sheet(filtered); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Demandas"); XLSX.writeFile(wb, "Nexus_Demandas.xlsx"); };

  const completedCount = filtered.filter(t => isCompletedStatus(t.status)).length;
  const cancelledCount = filtered.filter(t => isCancelledStatus(t.status)).length;
  const autoActiveCount = filtered.filter(t => t.type === 'Nova Automação' && !isTerminalStatus(t.status)).length;
  const featActiveCount = filtered.filter(t => t.type === 'Melhoria' && !isTerminalStatus(t.status)).length;
  const incActiveCount = filtered.filter(t => t.type === 'Incidente' && !isTerminalStatus(t.status)).length;
  const schedActiveCount = filtered.filter(t => t.type === 'Agendamento de Execução' && !isTerminalStatus(t.status)).length;
  const internalActiveCount = filtered.filter(t => t.type === 'Demanda Interna' && !isTerminalStatus(t.status)).length;

  return (
    <div className="space-y-4 h-full flex flex-col">
      <FilterBar filters={filters} setFilters={setFilters} devs={devs} sprints={sprints} />
      
      {/* Visual Counters matching Dashboard */}
      <div className="flex flex-wrap items-center gap-2 bg-dark-850/80 backdrop-blur-md p-2.5 px-4 rounded-2xl border border-slate-800/90 text-xs shadow-md shadow-black/15">
        <span className="text-slate-400 font-medium">Filtradas: <strong className="text-white font-bold">{filtered.length}</strong></span>
        <span className="text-slate-700">|</span>
        <span className="text-indigo-300 font-medium">Automações Ativas: <strong className="text-white bg-indigo-950/80 border border-indigo-500/40 px-2 py-0.5 rounded-full ml-1 font-bold font-mono">{autoActiveCount}</strong></span>
        <span className="text-slate-700">|</span>
        <span className="text-emerald-300 font-medium">Melhorias Ativas: <strong className="text-white bg-emerald-950/80 border border-emerald-500/40 px-2 py-0.5 rounded-full ml-1 font-bold font-mono">{featActiveCount}</strong></span>
        <span className="text-slate-700">|</span>
        <span className="text-rose-300 font-medium">Incidentes Ativos: <strong className="text-white bg-rose-950/80 border border-rose-500/40 px-2 py-0.5 rounded-full ml-1 font-bold font-mono">{incActiveCount}</strong></span>
        <span className="text-slate-700">|</span>
        <span className="text-amber-300 font-medium">Agendamentos Ativos: <strong className="text-white bg-amber-950/80 border border-amber-500/40 px-2 py-0.5 rounded-full ml-1 font-bold font-mono">{schedActiveCount}</strong></span>
        <span className="text-slate-700">|</span>
        <span className="text-cyan-300 font-medium">Demandas Internas Ativas: <strong className="text-white bg-cyan-950/80 border border-cyan-500/40 px-2 py-0.5 rounded-full ml-1 font-bold font-mono">{internalActiveCount}</strong></span>
        <span className="text-slate-700">|</span>
        <span className="text-slate-400 font-medium">Concluídos: <strong className="text-slate-200 bg-dark-900/90 border border-slate-700/80 px-2 py-0.5 rounded-full ml-1 font-bold font-mono">{completedCount}</strong></span>
        {cancelledCount > 0 && (
          <>
            <span className="text-slate-700">|</span>
            <span className="text-amber-400 font-medium">Cancelados: <strong className="text-amber-300 bg-amber-950/60 border border-amber-500/40 px-2 py-0.5 rounded-full ml-1 font-bold font-mono">{cancelledCount}</strong></span>
          </>
        )}
      </div>

      <div className="flex flex-wrap justify-between items-center gap-4 bg-dark-850/80 backdrop-blur-md p-3.5 sm:p-4 rounded-2xl border border-slate-800/90 shadow-md shadow-black/15">
        <div className="flex flex-wrap gap-2.5 items-center w-full">
             {selected.size > 0 ? (
                 <>
                    <span className="text-xs font-semibold text-indigo-300 mr-1 bg-indigo-950/80 px-3 py-1.5 rounded-xl border border-indigo-500/40 font-mono">
                      {selected.size} selecionado(s)
                    </span>

                    {/* Mass Sprint Action Button */}
                    {canBulkSprint && (
                      <Button 
                        variant="primary" 
                        onClick={() => {
                          setSprintModalError(null);
                          setTargetSprintChoice('');
                          setAllowConcludedSprint(false);
                          setIsBulkSprintModalOpen(true);
                        }} 
                        className="text-xs py-1.5 px-3 flex items-center gap-1.5 bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 shadow-md shadow-indigo-950/40 font-semibold cursor-pointer"
                        title="Alterar Sprint das demandas selecionadas em massa"
                      >
                        <IconSprint className="w-3.5 h-3.5 text-white" />
                        Alterar sprint ({selected.size})
                      </Button>
                    )}

                    {canBulkEdit && (
                      <>
                        <select 
                          className="bg-slate-900 text-xs font-semibold rounded-xl px-3 py-1.5 outline-none text-slate-100 border border-slate-600 hover:border-indigo-400 transition-colors shadow-sm cursor-pointer" 
                          onChange={(e) => { if (e.target.value) { handleBulkAction('type', e.target.value); e.target.value = ''; } }}
                          defaultValue=""
                        >
                            <option value="" disabled>Mudar Tipo...</option>
                            <option value="Nova Automação">Nova Automação</option>
                            <option value="Melhoria">Melhoria</option>
                            <option value="Incidente">Incidente</option>
                            <option value="Agendamento de Execução">Agendamento de Execução</option>
                            <option value="Demanda Interna">Demanda Interna</option>
                        </select>
                        <select 
                          className="bg-slate-900 text-xs font-semibold rounded-xl px-3 py-1.5 outline-none text-slate-100 border border-slate-600 hover:border-indigo-400 transition-colors shadow-sm cursor-pointer" 
                          onChange={(e) => { if (e.target.value) { handleBulkAction('status', e.target.value); e.target.value = ''; } }}
                          defaultValue=""
                        >
                            <option value="" disabled>Mudar Status...</option>
                            <option value="Novo">Novo</option>
                            <option value="Backlog">Backlog</option>
                            <option value="Pendente">Pendente</option>
                            <option value="Em Atendimento">Em Atendimento</option>
                            <option value="Em Progresso">Em Progresso</option>
                            <option value="Aguardando">Aguardando</option>
                            <option value="Resolvido">Resolvido</option>
                            <option value="Concluído">Concluído</option>
                            <option value="Fechado">Fechado</option>
                            <option value="Cancelado">Cancelado</option>
                        </select>
                        <select 
                          className="bg-slate-900 text-xs font-semibold rounded-xl px-3 py-1.5 outline-none text-slate-100 border border-slate-600 hover:border-indigo-400 transition-colors shadow-sm cursor-pointer" 
                          onChange={(e) => { if (e.target.value) { handleBulkAction('assign', e.target.value); e.target.value = ''; } }}
                          defaultValue=""
                        >
                            <option value="" disabled>Atribuir Dev...</option>
                            {devs.map(d => <option key={d.id} value={d.name}>{d.name}</option>)}
                        </select>
                        {isUserAdmin(user) && (
                          <Button variant="danger" onClick={() => handleBulkAction('delete')} className="text-xs py-1.5 px-3">Excluir</Button>
                        )}
                      </>
                    )}
                 </>
             ) : (
               <div className="text-xs text-slate-400">
                 Selecione checkboxes na tabela para ações em massa (Alterar Sprint, Tipo, Status ou Desenvolvedor).
               </div>
             )}
             <div className="flex-1"></div>
             <Button onClick={exportToExcel} variant="success" className="text-xs py-1.5 px-3"><IconDownload className="w-3.5 h-3.5" /> Exportar Excel</Button>
        </div>
      </div>
      <div className="bg-dark-850/80 backdrop-blur-md rounded-2xl border border-slate-800/90 overflow-hidden flex-1 shadow-xl shadow-black/20">
        <div className="overflow-auto h-full custom-scrollbar">
            <table className="w-full text-left text-sm">
            <thead className="bg-dark-950/90 backdrop-blur-md text-slate-400 font-semibold text-xs uppercase tracking-wider sticky top-0 z-10 border-b border-slate-800/80">
              <tr>
                <th className="p-3.5 w-10 bg-dark-950/90">
                  <input 
                    ref={selectAllRef}
                    id="select-all-tasks" 
                    type="checkbox" 
                    aria-label="Selecionar todas as demandas autorizadas e filtradas" 
                    title="Selecionar todas as demandas filtradas com permissão de edição" 
                    className="rounded accent-indigo-600 cursor-pointer" 
                    checked={filteredAuthorized.length > 0 && selected.size === filteredAuthorized.length} 
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelected(new Set(filteredAuthorized.map(t => t.id)));
                      } else {
                        setSelected(new Set());
                      }
                    }} 
                  />
                </th>
                <th className="p-3.5 bg-dark-950/90">ID</th>
                <th className="p-3.5 bg-dark-950/90 min-w-[150px]">Tipo</th>
                <th className="p-3.5 w-1/3 bg-dark-950/90">Título</th>
                <th className="p-3.5 bg-dark-950/90">Prioridade</th>
                <th className="p-3.5 bg-dark-950/90 min-w-[140px]">Status</th>
                <th className="p-3.5 bg-dark-950/90 min-w-[140px]">Sprint</th>
                <th className="p-3.5 bg-dark-950/90 min-w-[140px]">Atribuído</th>
                <th className="p-3.5 text-right bg-dark-950/90">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
                {filtered.map(task => {
                  const authorized = isTaskAuthorized(task, user);
                  return (
                    <tr key={task.id} className="hover:bg-dark-800/60 transition-colors group">
                        <td className="p-3.5">
                          <input 
                            id={`select-task-${task.id}`} 
                            type="checkbox" 
                            aria-label={`Selecionar demanda ${task.id} - ${task.summary}`} 
                            title={authorized ? `Selecionar demanda ${task.id}` : 'Demanda não atribuída/autorizada para seu usuário'} 
                            disabled={!authorized}
                            className={`rounded accent-indigo-600 ${authorized ? 'cursor-pointer' : 'opacity-40 cursor-not-allowed'}`} 
                            checked={selected.has(task.id)} 
                            onChange={() => toggleSelect(task.id)} 
                          />
                        </td>
                        <td className="p-3.5 font-mono text-slate-400 group-hover:text-indigo-300 font-medium text-xs">{task.id}</td>
                        <td className="p-3.5">
                          {authorized && canBulkEdit ? (
                            <select 
                              className={`text-xs font-bold rounded-lg px-2.5 py-1 transition-all outline-none cursor-pointer shadow-sm border font-mono ${
                                task.type === 'Incidente' ? 'bg-rose-950/70 text-rose-200 border-rose-700/70 hover:border-rose-400' :
                                task.type === 'Melhoria' ? 'bg-emerald-950/70 text-emerald-200 border-emerald-700/70 hover:border-emerald-400' :
                                task.type === 'Agendamento de Execução' ? 'bg-amber-950/70 text-amber-200 border-amber-700/70 hover:border-amber-400' :
                                task.type === 'Demanda Interna' ? 'bg-cyan-950/70 text-cyan-200 border-cyan-700/70 hover:border-cyan-400' :
                                'bg-indigo-950/70 text-indigo-200 border-indigo-700/70 hover:border-indigo-400'
                              }`}
                              value={task.type}
                              title="Clique para alterar a classificação diretamente"
                              onChange={(e) => handleDirectTypeChange(task.id, e.target.value as TaskType)}
                            >
                              <option value="Nova Automação" className="bg-slate-900 text-white">Nova Automação</option>
                              <option value="Melhoria" className="bg-slate-900 text-white">Melhoria</option>
                              <option value="Incidente" className="bg-slate-900 text-white">Incidente</option>
                              <option value="Agendamento de Execução" className="bg-slate-900 text-white">Agendamento de Execução</option>
                              <option value="Demanda Interna" className="bg-slate-900 text-white">Demanda Interna</option>
                            </select>
                          ) : (
                            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-900/60 border border-slate-700/60 font-mono text-slate-300">
                              {task.type}
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 font-medium text-slate-200 group-hover:text-white transition-colors">
                          <div>{task.summary}</div>
                          {task.type === 'Agendamento de Execução' && (
                            <div className="flex items-center gap-2 mt-1 text-[10px] font-mono">
                              {task.hasCost ? (
                                <>
                                  <span className="bg-amber-950/70 border border-amber-500/50 text-amber-300 px-1.5 py-0.5 rounded font-semibold">
                                    💰 R$ {Number(task.costValue || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                  </span>
                                  {task.dispatchCount && (
                                    <span className="text-amber-200/80 bg-slate-900 border border-slate-700 px-1.5 py-0.5 rounded">
                                      🚀 {Number(task.dispatchCount).toLocaleString('pt-BR')} envios
                                    </span>
                                  )}
                                </>
                              ) : task.hasCost === false ? (
                                <span className="text-slate-400 bg-slate-900/60 border border-slate-700/60 px-1.5 py-0.5 rounded text-[9px]">
                                  🚫 Sem custo
                                </span>
                              ) : null}
                            </div>
                          )}
                        </td>
                        <td className="p-3.5"><Badge type={task.priority} /></td>
                        <td className="p-3.5">
                          {authorized && canBulkEdit ? (
                            <select 
                              className={`text-xs font-semibold rounded-lg px-2.5 py-1 transition-all outline-none cursor-pointer shadow-sm border ${
                                isCompletedStatus(task.status) 
                                  ? 'bg-emerald-950/80 text-emerald-200 border-emerald-600/70 hover:border-emerald-400' 
                                  : task.status === 'Aguardando' || task.status === 'Pendente'
                                    ? 'bg-amber-950/80 text-amber-200 border-amber-600/70 hover:border-amber-400'
                                    : 'bg-slate-900/90 text-slate-200 border-slate-700/90 hover:border-indigo-400'
                              }`}
                              value={task.status}
                              title="Clique para alterar o status diretamente"
                              onChange={(e) => handleDirectStatusChange(task.id, e.target.value)}
                            >
                              {STATUSES.map(s => <option key={s} value={s} className="bg-slate-900 text-white">{s}</option>)}
                            </select>
                          ) : (
                            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-900/60 border border-slate-700/60 text-slate-300">
                              {task.status}
                            </span>
                          )}
                        </td>
                        {/* Sprint Column */}
                        <td className="p-3.5">
                          {(() => {
                            const taskSprint = getTaskSprint(task, sprints);
                            const displaySprintName = taskSprint?.name || task.iterationPath;
                            if (!displaySprintName) {
                              return (
                                <span className="text-xs text-slate-500 italic px-2 py-0.5 rounded bg-slate-900/40 border border-slate-800/60 font-mono">
                                  Sem sprint
                                </span>
                              );
                            }
                            const isConcluded = taskSprint?.status === 'Concluída';
                            const isRunning = taskSprint?.status === 'Em Execução';
                            return (
                              <div className="flex flex-col gap-0.5">
                                <span 
                                  title={`Sprint / Iteration Path: ${displaySprintName}${taskSprint ? ` (${taskSprint.status})` : ''}`}
                                  className={`text-xs font-semibold px-2 py-0.5 rounded-lg border font-mono inline-flex items-center gap-1.5 w-fit max-w-[260px] truncate ${
                                    isConcluded 
                                      ? 'bg-slate-900/90 text-slate-400 border-slate-700/70' 
                                      : isRunning 
                                        ? 'bg-cyan-950/80 text-cyan-200 border-cyan-600/70 shadow-sm shadow-cyan-950/30' 
                                        : 'bg-indigo-950/70 text-indigo-200 border-indigo-700/70'
                                  }`}
                                >
                                  <span className="text-[11px]">{isConcluded ? '🏁' : isRunning ? '⚡' : '🎯'}</span>
                                  <span className="truncate">{displaySprintName}</span>
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono pl-1">
                                  {taskSprint ? taskSprint.status : 'Iteration Path DevOps'}
                                </span>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="p-3.5">
                          {authorized && canBulkEdit ? (
                            <select 
                              className="bg-slate-900/90 text-xs text-slate-200 hover:text-white border border-slate-700/90 hover:border-indigo-400 rounded-lg px-2 py-1 transition-all outline-none cursor-pointer shadow-sm max-w-[140px] truncate"
                              value={task.assignee || ''}
                              title="Alterar desenvolvedor responsável diretamente"
                              onChange={(e) => handleDirectAssigneeChange(task.id, e.target.value)}
                            >
                              <option value="" className="bg-slate-900 text-slate-400">Não Atribuído</option>
                              {devs.map(d => <option key={d.id} value={d.name} className="bg-slate-900 text-white">{d.name}</option>)}
                            </select>
                          ) : (
                            <span className="text-xs text-slate-400 font-mono">
                              {task.assignee || 'Não Atribuído'}
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-right">
                          <button 
                            onClick={() => onEditTask(task)} 
                            className="text-indigo-400 hover:text-indigo-300 text-xs font-semibold px-2.5 py-1 rounded-lg border border-indigo-500/30 hover:bg-indigo-950/40 transition-colors cursor-pointer"
                          >
                            {authorized ? 'Editar' : 'Visualizar'}
                          </button>
                        </td>
                    </tr>
                  );
                })}
            </tbody>
            </table>
        </div>
      </div>

      {/* Review & Confirmation Modal for Mass Sprint Assignment */}
      {isBulkSprintModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-dark-900 border border-slate-700/90 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-fade-in">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-dark-950/60">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-400">
                  <IconSprint className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white leading-tight">
                    Alterar Sprint em Massa
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Revise as demandas selecionadas e escolha a nova sprint de destino.
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => {
                  if (!isSubmittingSprint) {
                    setIsBulkSprintModalOpen(false);
                    setTargetSprintChoice('');
                    setAllowConcludedSprint(false);
                    setSprintModalError(null);
                  }
                }}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Fechar modal"
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar flex-1">
              {/* Notice / Rules */}
              <div className="p-3 bg-indigo-950/20 border border-indigo-500/20 rounded-xl text-xs text-indigo-200/90 leading-relaxed">
                ℹ️ <strong>Importante:</strong> Esta operação atualizará a Sprint, o campo <code className="text-sky-300">System.IterationPath</code> (sincronizando demandas vinculadas ao Azure DevOps) e registrará o histórico de auditoria. Status, responsável, datas e sub-tarefas <strong>não sofrerão alterações</strong>.
              </div>

              {/* Selected Demands Table */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-300">
                    Demandas Selecionadas:
                  </span>
                  <span className="text-xs font-mono font-bold text-indigo-400 bg-indigo-950/70 border border-indigo-500/30 px-2 py-0.5 rounded-lg">
                    {selectedTasks.length} demanda(s)
                  </span>
                </div>
                <div className="max-h-48 overflow-y-auto custom-scrollbar border border-slate-800 rounded-xl divide-y divide-slate-800/80 bg-dark-950/50">
                  {selectedTasks.map(task => {
                    const currentSprint = getTaskSprint(task, sprints);
                    return (
                      <div key={task.id} className="p-2.5 px-3 flex items-center justify-between text-xs gap-3">
                        <div className="min-w-0 flex-1">
                          <span className="font-mono text-indigo-300 font-bold mr-2">{task.id}</span>
                          <span className="text-slate-200 font-medium truncate">{task.summary}</span>
                        </div>
                        <div className="shrink-0 flex items-center gap-1.5">
                          <span className="text-[11px] text-slate-500 font-mono">Sprint atual:</span>
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700/80 text-slate-300">
                            {currentSprint ? currentSprint.name : 'Sem sprint'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Destination Sprint Selection */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Sprint de Destino: <span className="text-rose-400">*</span>
                </label>
                <select
                  className="w-full bg-dark-950/90 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-indigo-500 transition-colors cursor-pointer"
                  value={targetSprintChoice}
                  onChange={(e) => {
                    setTargetSprintChoice(e.target.value);
                    setAllowConcludedSprint(false);
                    setSprintModalError(null);
                  }}
                >
                  <option value="" disabled>-- Selecione a Sprint de Destino --</option>
                  <option value="__none__" className="text-amber-300 font-semibold">
                    🚫 Remover da Sprint (Deixar sem sprint vinculada)
                  </option>
                  {sprints.map(sp => {
                    const isConcluded = sp.status === 'Concluída';
                    const isRunning = sp.status === 'Em Execução';
                    const icon = isConcluded ? '🏁' : isRunning ? '⚡' : '🎯';
                    return (
                      <option key={sp.id} value={sp.id}>
                        {icon} {sp.name} — Status: {sp.status} ({formatCivilDate(sp.startDate)} a {formatCivilDate(sp.endDate)})
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Concluded Destination Sprint Warning & Admin Checkbox */}
              {isDestinationConcluded && (
                <div className="p-3.5 bg-amber-950/30 border border-amber-500/40 rounded-xl space-y-2">
                  <div className="flex items-start gap-2">
                    <span className="text-base leading-none">⚠️</span>
                    <p className="text-xs text-amber-200 leading-relaxed">
                      A sprint <strong>{selectedSprintObj?.name}</strong> está com status <strong>Concluída</strong>. Inserir novas demandas em sprints já finalizadas pode impactar relatórios históricos e métricas de fechamento.
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-amber-300 cursor-pointer pt-1 font-semibold select-none">
                    <input 
                      type="checkbox"
                      className="rounded accent-amber-500 cursor-pointer"
                      checked={allowConcludedSprint}
                      onChange={(e) => setAllowConcludedSprint(e.target.checked)}
                    />
                    Estou ciente e confirmo adicionar demandas a uma sprint já concluída
                  </label>
                </div>
              )}

              {/* Error Banner */}
              {sprintModalError && (
                <div className="p-3 bg-rose-950/40 border border-rose-500/50 rounded-xl text-xs text-rose-200">
                  ⚠️ {sprintModalError}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-800 bg-dark-950/60 flex items-center justify-end gap-2.5">
              <Button
                variant="secondary"
                disabled={isSubmittingSprint}
                onClick={() => {
                  setIsBulkSprintModalOpen(false);
                  setTargetSprintChoice('');
                  setAllowConcludedSprint(false);
                  setSprintModalError(null);
                }}
                className="text-xs py-2 px-3.5"
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={!canConfirmSprintChange}
                onClick={handleConfirmSprintChange}
                className="text-xs py-2 px-4 font-bold bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {isSubmittingSprint ? (
                  <>
                    <span className="animate-spin text-xs">⏳</span>
                    Salvando Sprint...
                  </>
                ) : (
                  <>
                    <IconCheck className="w-4 h-4" />
                    Confirmar Alteração ({selected.size})
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const GanttView = ({ tasks, devs, onEditTask, onUpdateTask }: { tasks: Task[], devs: Developer[], onEditTask?: (task: Task) => void, onUpdateTask?: (task: Task) => void }) => {
    const [filters, setFilters] = useState<{search: string, type: string[], priority: string[], status: string[], assignee: string[]}>({ search: '', type: [], priority: [], status: [], assignee: [] });
    const [viewMode, setViewMode] = useState<'Day' | 'Week' | 'Month'>('Day');
    const [startDate, setStartDate] = useState(new Date());
    const [dragPreview, setDragPreview] = useState<{ taskId: string; deltaDays: number } | null>(null);
    const dragRef = useRef<{ task: Task; startX: number; moved: boolean; deltaDays: number } | null>(null);

    const todayStr = getTodayCivilString();

    const ganttTasks = useMemo(() => {
        return tasks.filter(t => {
             if(!t.startDate || !t.endDate) return false;
             const matchesSearch = t.summary.toLowerCase().includes(filters.search.toLowerCase()) || t.id.toLowerCase().includes(filters.search.toLowerCase());
             const matchesType = filters.type.length === 0 || filters.type.includes(t.type);
             const matchesPriority = filters.priority.length === 0 || filters.priority.includes(t.priority);
             const matchesStatus = filters.status.length === 0 || filters.status.includes(t.status);
             let matchesAssignee = true;
             if (filters.assignee.length > 0) {
                 const hasUnassigned = filters.assignee.includes('Não Atribuído');
                 if (hasUnassigned) { matchesAssignee = !t.assignee || filters.assignee.includes(t.assignee); } 
                 else { matchesAssignee = !!t.assignee && filters.assignee.includes(t.assignee); }
             }
             return matchesSearch && matchesType && matchesPriority && matchesStatus && matchesAssignee;
        }).sort((a, b) => {
             const ta = parseCivilDate(a.startDate!)?.getTime() || 0;
             const tb = parseCivilDate(b.startDate!)?.getTime() || 0;
             return ta - tb;
        });
    }, [tasks, filters]);

    const { dates, columnWidth, totalWidth } = useMemo(() => {
        const d = new Date(startDate); const datesArr: Date[] = []; let colW = 50;
        let count = 30; if (viewMode === 'Week') { count = 12; colW = 150; } else if (viewMode === 'Month') { count = 12; colW = 200; } else { count = 45; colW = 40; }
        const startOffset = viewMode === 'Day' ? 5 : 1; 
        if (viewMode === 'Day') d.setDate(d.getDate() - startOffset); if (viewMode === 'Week') d.setDate(d.getDate() - (startOffset * 7)); if (viewMode === 'Month') d.setMonth(d.getMonth() - startOffset);
        for (let i = 0; i < count; i++) {
            const next = new Date(d);
            if (viewMode === 'Day') next.setDate(d.getDate() + i); if (viewMode === 'Week') next.setDate(d.getDate() + (i * 7)); if (viewMode === 'Month') next.setMonth(d.getMonth() + i);
            datesArr.push(next);
        }
        return { dates: datesArr, columnWidth: colW, totalWidth: datesArr.length * colW };
    }, [startDate, viewMode]);

    const pixelsPerDay = viewMode === 'Day' ? columnWidth : viewMode === 'Week' ? columnWidth / 7 : columnWidth / 30;

    const handleShiftTaskDates = useCallback((task: Task, deltaDays: number) => {
        if (!onUpdateTask || !task.startDate || !task.endDate || deltaDays === 0) return;
        const nextStart = addCalendarDaysIso(task.startDate, deltaDays);
        const nextEnd = addCalendarDaysIso(task.endDate, deltaDays);
        if (!nextStart || !nextEnd) return;
        const calc = calculateBusinessHoursBetween(nextStart, nextEnd, DEFAULT_PLANNING_CONFIG);
        const nextEstimate = calc.valid && calc.hours > 0 ? formatHoursAsDuration(calc.hours) : task.estimatedTime;
        onUpdateTask({
            ...task,
            startDate: nextStart,
            endDate: nextEnd,
            estimatedTime: nextEstimate
        });
    }, [onUpdateTask]);

    useEffect(() => {
        const handleWindowMouseMove = (e: MouseEvent) => {
            if (!dragRef.current) return;
            const dx = e.clientX - dragRef.current.startX;
            if (Math.abs(dx) > 6) {
                dragRef.current.moved = true;
            }
            const deltaDays = Math.round(dx / Math.max(1, pixelsPerDay));
            if (deltaDays !== dragRef.current.deltaDays) {
                dragRef.current.deltaDays = deltaDays;
                setDragPreview({ taskId: dragRef.current.task.id, deltaDays });
            }
        };
        const handleWindowMouseUp = () => {
            if (!dragRef.current) return;
            const { task, moved, deltaDays } = dragRef.current;
            dragRef.current = null;
            setDragPreview(null);
            if (moved && deltaDays !== 0) {
                handleShiftTaskDates(task, deltaDays);
            } else if (!moved && onEditTask) {
                onEditTask(task);
            }
        };
        window.addEventListener('mousemove', handleWindowMouseMove);
        window.addEventListener('mouseup', handleWindowMouseUp);
        return () => {
            window.removeEventListener('mousemove', handleWindowMouseMove);
            window.removeEventListener('mouseup', handleWindowMouseUp);
        };
    }, [pixelsPerDay, handleShiftTaskDates, onEditTask]);

    const handleShiftDate = (dir: number) => { const newDate = new Date(startDate); if (viewMode === 'Day') newDate.setDate(newDate.getDate() + (dir * 7)); if (viewMode === 'Week') newDate.setDate(newDate.getDate() + (dir * 28)); if (viewMode === 'Month') newDate.setMonth(newDate.getMonth() + (dir * 3)); setStartDate(newDate); }
    const getTaskPosition = (task: Task) => {
        if (!task.startDate || !task.endDate || dates.length === 0) return { left: 0, width: 0 };
        const timelineStart = dates[0].getTime();
        const timelineEnd = viewMode === 'Month' ? new Date(dates[dates.length-1].getFullYear(), dates[dates.length-1].getMonth() + 1, 0).getTime() : dates[dates.length-1].getTime() + (viewMode === 'Week' ? 7 : 1) * 86400000;
        const startCivil = parseCivilDate(task.startDate);
        const endCivil = parseCivilDate(task.endDate);
        if (!startCivil || !endCivil) return null;
        const taskStart = new Date(startCivil.getFullYear(), startCivil.getMonth(), startCivil.getDate()).getTime();
        const taskEnd = new Date(endCivil.getFullYear(), endCivil.getMonth(), endCivil.getDate()).getTime();
        if (taskEnd < timelineStart || taskStart > timelineEnd) return null;
        const oneDay = 86400000; let scaleFactor = 1; 
        if (viewMode === 'Day') scaleFactor = columnWidth / oneDay; if (viewMode === 'Week') scaleFactor = columnWidth / (oneDay * 7); if (viewMode === 'Month') scaleFactor = columnWidth / (oneDay * 30);
        const offsetTime = Math.max(0, taskStart - timelineStart); const left = offsetTime * scaleFactor;
        const duration = Math.max(oneDay, (taskEnd - taskStart) + oneDay); const width = Math.max(8, duration * scaleFactor);
        return { left, width };
    }

    const handleExportExcel = () => {
        const exportData = ganttTasks.map((t: Task) => {
            const metrics = getTaskPlanningMetrics(t, todayStr, DEFAULT_PLANNING_CONFIG);
            return {
                'ID': t.id,
                'Tipo': t.type,
                'Tarefa': t.summary,
                'Responsável': t.assignee || 'N/A',
                'Início': formatDateSafely(t.startDate),
                'Fim': formatDateSafely(t.endDate),
                'Dias Úteis': metrics.businessDays,
                'Esforço Estimado': t.estimatedTime || `${metrics.estimatedHours}h`,
                'Esforço Realizado': t.actualTime || `${metrics.actualHours}h`,
                'Status': t.status,
                'Atrasada': metrics.isOverdue ? 'Sim' : 'Não'
            };
        });
        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Cronograma Gantt");
        XLSX.writeFile(wb, "Nexus_Cronograma.xlsx");
    };

    const handleExportPPT = () => {
        const pres = new pptxgen();
        pres.layout = 'LAYOUT_WIDE';
        let slide = pres.addSlide();
        slide.background = { color: "0f172a" };
        slide.addText("Cronograma de Demandas", { x: 0.5, y: 0.5, fontSize: 24, color: 'FFFFFF', bold: true });
        slide.addText(`Gerado em: ${formatDateSafely(new Date())}`, { x: 0.5, y: 1.0, fontSize: 14, color: '94a3b8' });

        const tableData: any[] = [
            ['ID', 'Tarefa', 'Início', 'Fim', 'Est. / Real', 'Status'].map(h => ({ text: h, options: { bold: true, fill: '1e293b', color: 'ffffff' } })),
            ...ganttTasks.map(t => [
                t.id, 
                t.summary, 
                formatDateSafely(t.startDate), 
                formatDateSafely(t.endDate),
                `${t.estimatedTime || '0h'} / ${t.actualTime || '0h'}`,
                t.status
            ])
        ];
        
        const ROWS_PER_SLIDE = 12;
        for (let i = 0; i < tableData.length - 1; i += ROWS_PER_SLIDE) {
            if (i > 0) {
                 slide = pres.addSlide();
                 slide.background = { color: "0f172a" };
                 slide.addText("Cronograma (Cont.)", { x: 0.5, y: 0.5, fontSize: 18, color: 'FFFFFF', bold: true });
            }
            const chunk = [tableData[0], ...tableData.slice(i + 1, i + 1 + ROWS_PER_SLIDE)];
            slide.addTable(chunk as any, { x: 0.5, y: 1.5, w: '90%', colW: [1.3, 4.5, 1.3, 1.3, 1.4, 1.7], color: 'cbd5e1', fontSize: 10, border: { type: 'solid', color: '334155', pt: 0.5 } });
        }

        if (ganttTasks.length > 0) {
             const visualSlide = pres.addSlide();
             visualSlide.background = { color: "0f172a" };
             visualSlide.addText("Linha do Tempo (Visual - Top 15)", { x: 0.5, y: 0.5, fontSize: 20, color: 'FFFFFF', bold: true });
             const tasksToDraw = ganttTasks.slice(0, 15);
             const minDate = new Date(Math.min(...tasksToDraw.map(t => (parseCivilDate(t.startDate!)?.getTime() || Date.now()))));
             const maxDate = new Date(Math.max(...tasksToDraw.map(t => (parseCivilDate(t.endDate!)?.getTime() || Date.now()))));
             const buffer = (maxDate.getTime() - minDate.getTime()) * 0.1; 
             const totalDuration = (maxDate.getTime() - minDate.getTime()) + buffer || 1;
             const chartX = 0.5; const chartW = 12;
             tasksToDraw.forEach((task, idx) => {
                 const start = parseCivilDate(task.startDate!)?.getTime() || minDate.getTime();
                 const end = parseCivilDate(task.endDate!)?.getTime() || maxDate.getTime();
                 const offset = start - minDate.getTime();
                 const duration = Math.max(86400000, end - start);
                 const xPos = chartX + (offset / totalDuration) * chartW;
                 const width = Math.max(0.1, (duration / totalDuration) * chartW);
                 const yPos = 1.5 + (idx * 0.4);
                 let barColor = '6366f1';
                 if (task.type === 'Incidente') barColor = 'e11d48';
                 if (task.type === 'Melhoria') barColor = '10b981';
                 visualSlide.addShape(pres.ShapeType.rect, { x: xPos, y: yPos, w: width, h: 0.25, fill: { color: barColor }, line: { color: 'ffffff', width: 0.5 } });
                 visualSlide.addText(task.summary, { x: 0.5, y: yPos - 0.15, fontSize: 9, color: 'cbd5e1' });
             });
             visualSlide.addShape(pres.ShapeType.line, { x: 0.5, y: 1.2, w: 12, h: 0, line: { color: '94a3b8', width: 1 } });
             visualSlide.addText(minDate.toLocaleDateString(), { x: 0.5, y: 1.25, fontSize: 10, color: '94a3b8' });
             visualSlide.addText(maxDate.toLocaleDateString(), { x: 12, y: 1.25, fontSize: 10, color: '94a3b8' });
        }
        pres.writeFile({ fileName: "Nexus_Gantt_Presentation.pptx" });
    };

    return (
      <div className="h-full flex flex-col space-y-4">
           <div className="flex flex-col xl:flex-row justify-between xl:items-center gap-4 bg-slate-800 p-4 rounded-xl border border-slate-700">
              <div><h2 className="text-xl font-bold text-white">Cronograma Interativo</h2><p className="text-sm text-slate-400">Linha do tempo dinâmica com esforço em dias úteis (8h/dia)</p></div>
              <div className="flex gap-2 bg-slate-900/50 p-1 rounded-lg border border-slate-700">{['Day', 'Week', 'Month'].map((m) => (<button key={m} onClick={() => setViewMode(m as any)} className={`px-4 py-1.5 rounded text-xs font-medium transition-all ${viewMode === m ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}>{m === 'Day' ? 'Dia' : m === 'Week' ? 'Semana' : 'Mês'}</button>))}</div>
              <div className="flex items-center gap-2">
                  <Button onClick={handleExportExcel} variant="success" className="px-3 py-1 text-xs"><IconDownload className="w-3 h-3" /> Excel</Button>
                  <Button onClick={handleExportPPT} variant="primary" className="px-3 py-1 text-xs"><IconDownload className="w-3 h-3" /> PPT</Button>
                  <div className="w-px h-6 bg-slate-600 mx-2"></div>
                  <button onClick={() => handleShiftDate(-1)} aria-label="Voltar período no cronograma" title="Voltar período no cronograma" className="p-2 hover:bg-slate-700 rounded-lg text-slate-300 transition-colors"><IconChevronLeft className="w-5 h-5" /></button><span className="text-sm font-mono text-slate-300 min-w-[100px] text-center">{startDate.toLocaleDateString()}</span><button onClick={() => handleShiftDate(1)} aria-label="Avançar período no cronograma" title="Avançar período no cronograma" className="p-2 hover:bg-slate-700 rounded-lg text-slate-300 transition-colors"><IconChevronLeft className="w-5 h-5 rotate-180" /></button>
              </div>
          </div>
          <FilterBar filters={filters} setFilters={setFilters} devs={devs} />
          <div className="flex-1 bg-slate-900/50 rounded-xl border border-slate-700 overflow-hidden flex flex-col md:flex-row">
               <div className="w-72 flex-shrink-0 border-r border-slate-700 bg-slate-800/30 flex flex-col">
                   <div className="h-10 border-b border-slate-700 flex items-center justify-between px-4 bg-slate-800 text-xs font-bold text-slate-400 uppercase tracking-wider"><span>Tarefas</span><span className="text-[10px] font-normal text-slate-500">Dias úteis / Horas</span></div>
                   <div className="overflow-y-hidden flex-1 relative"><div className="absolute inset-0 overflow-y-auto custom-scrollbar no-scrollbar-vertical-sync"> 
                             {ganttTasks.map((task, i) => {
                               const metrics = getTaskPlanningMetrics(task, todayStr, DEFAULT_PLANNING_CONFIG);
                               return (
                                 <div key={task.id} onClick={() => onEditTask?.(task)} className={`h-10 border-b border-slate-700/50 flex items-center justify-between gap-2 px-3 hover:bg-slate-800/50 transition-colors group cursor-pointer ${metrics.isOverdue ? 'bg-rose-950/20' : ''}`} title={`${task.summary} (${task.status})`}>
                                   <div className="truncate text-xs font-medium text-slate-300 group-hover:text-white min-w-0 flex-1">
                                     <span className="text-slate-500 mr-1.5 opacity-60">{i+1}.</span>{task.summary}
                                   </div>
                                   <div className="flex items-center gap-1.5 shrink-0">
                                     <span className="text-[10px] font-mono text-slate-400">{metrics.businessDays}du</span>
                                     {metrics.isOverdue && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40">Atrasada</span>}
                                   </div>
                                 </div>
                               );
                             })}
                        </div></div>
               </div>
               <div className="flex-1 overflow-x-auto custom-scrollbar bg-slate-900 relative flex flex-col">
                    <div className="h-10 flex border-b border-slate-700 bg-slate-800 sticky top-0 z-10" style={{ width: totalWidth }}>
                        {dates.map((d, i) => (<div key={i} className="flex-shrink-0 border-r border-slate-700 flex items-center justify-center text-[10px] text-slate-400 font-mono uppercase" style={{ width: columnWidth }}>{viewMode === 'Day' && `${d.getDate()}/${d.getMonth()+1}`}{viewMode === 'Week' && `Sem ${getWeekNumber(d)}`}{viewMode === 'Month' && d.toLocaleDateString('pt-BR', { month: 'short' })}</div>))}
                    </div>
                    <div className="flex-1 relative" style={{ width: totalWidth }}>
                         <div className="absolute inset-0 flex pointer-events-none">{dates.map((_, i) => (<div key={i} className="flex-shrink-0 h-full border-r border-slate-800/40" style={{ width: columnWidth }}></div>))}</div>
                         <div className="absolute inset-0">
                             {ganttTasks.map((task) => {
                                 const pos = getTaskPosition(task);
                                 const metrics = getTaskPlanningMetrics(task, todayStr, DEFAULT_PLANNING_CONFIG);
                                 const isDraggingThis = dragPreview?.taskId === task.id;
                                 const previewOffsetPx = isDraggingThis ? dragPreview!.deltaDays * pixelsPerDay : 0;

                                 let color = "bg-indigo-600 border-indigo-500";
                                 if (isCompletedStatus(task.status)) color = "bg-emerald-600 border-emerald-500 opacity-70";
                                 else if (isCancelledStatus(task.status)) color = "bg-slate-600 border-slate-500 opacity-50";
                                 else if (metrics.isOverdue) color = "bg-rose-600 border-rose-300 ring-1 ring-rose-400/70";
                                 else if (task.priority === '1 - Crítica') color = "bg-rose-600 border-rose-500";
                                 else if (task.type === 'Melhoria') color = "bg-teal-600 border-teal-500";

                                 const estDisplay = task.estimatedTime || (metrics.estimatedHours > 0 ? formatHoursAsDuration(metrics.estimatedHours) : '0h');
                                 const actDisplay = task.actualTime || (metrics.actualHours > 0 ? formatHoursAsDuration(metrics.actualHours) : '0h');

                                 return (
                                   <div key={task.id} className="h-10 border-b border-slate-700/30 relative w-full group hover:bg-white/5 transition-colors">
                                     {pos && (
                                       <div
                                         onMouseDown={(e) => {
                                           if (e.button !== 0) return;
                                           dragRef.current = { task, startX: e.clientX, moved: false, deltaDays: 0 };
                                         }}
                                         className={`absolute top-2 h-6 rounded-md shadow-lg border ${color} bg-opacity-90 hover:bg-opacity-100 transition-all ${onUpdateTask ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'} z-10 flex items-center justify-between gap-2 px-2 overflow-visible select-none`}
                                         style={{ left: pos.left + previewOffsetPx, width: pos.width }}
                                       >
                                         <span className="text-[10px] font-bold text-white whitespace-nowrap truncate drop-shadow-md">
                                           {metrics.isOverdue ? '⚠ ' : ''}{task.assignee ? `${task.assignee.split(' ')[0]}: ` : ''}{task.summary}
                                         </span>
                                         <span className="text-[9px] font-mono text-white/90 whitespace-nowrap shrink-0 hidden sm:inline">
                                           {metrics.businessDays}du • {estDisplay}
                                         </span>
                                         <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 bg-slate-800 border border-slate-600 text-white text-xs p-2.5 rounded-lg shadow-2xl opacity-0 group-hover:opacity-100 pointer-events-none w-max max-w-xs z-50 space-y-1">
                                           <div className="flex items-center gap-2">
                                             <p className="font-bold text-white truncate max-w-[220px]">{task.summary}</p>
                                             {metrics.isOverdue && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40">Atrasada</span>}
                                           </div>
                                           <p className="text-[11px] text-slate-300 font-mono">
                                             {formatDateSafely(task.startDate)} → {formatDateSafely(task.endDate)} ({metrics.businessDays} {metrics.businessDays === 1 ? 'dia útil' : 'dias úteis'})
                                           </p>
                                           <p className="text-[11px] text-indigo-300">
                                             Estimado: <strong>{estDisplay}</strong> • Realizado: <strong className="text-emerald-300">{actDisplay}</strong>
                                           </p>
                                           <p className="text-[10px] text-slate-400">
                                             Status: <span className="text-slate-200">{task.status}</span>{onUpdateTask ? ' • Arraste para mover ou clique para editar' : ''}
                                           </p>
                                         </div>
                                       </div>
                                     )}
                                   </div>
                                 );
                             })}
                         </div>
                    </div>
               </div>
          </div>
          {ganttTasks.length === 0 && <div className="text-center p-8 text-slate-500 border border-dashed border-slate-700 rounded-xl">Nenhuma tarefa encontrada com data de início e fim definidos para os filtros selecionados.</div>}
      </div>
    )
}

const formatDateSafely = (dateStr: string | Date | undefined | null): string => {
    if (!dateStr) return '-';
    if (dateStr instanceof Date) {
        return isNaN(dateStr.getTime()) ? '-' : dateStr.toLocaleDateString('pt-BR');
    }
    const cleanStr = String(dateStr).trim();
    if (cleanStr === '' || cleanStr === '-' || cleanStr.toLowerCase() === 'n/a' || cleanStr.toLowerCase() === 'undefined' || cleanStr.toLowerCase() === 'null') {
        return '-';
    }
    const dateOnly = cleanStr.split('T')[0].trim();
    const isoParts = dateOnly.split('-');
    if (isoParts.length === 3 && isoParts[0].length === 4 && isoParts[1].length === 2 && isoParts[2].length === 2) {
        return `${isoParts[2]}/${isoParts[1]}/${isoParts[0]}`;
    }
    const brParts = dateOnly.split('/');
    if (brParts.length === 3 && brParts[0].length === 2 && brParts[1].length === 2 && brParts[2].length === 4) {
        return dateOnly;
    }
    try {
        const d = new Date(cleanStr);
        return isNaN(d.getTime()) ? cleanStr : d.toLocaleDateString('pt-BR');
    } catch {
        return cleanStr;
    }
};

const getPriorityDisplayName = (priority: string | undefined | null): string => {
    if (!priority) return '-';
    const parts = String(priority).split(' - ');
    return parts[1] || parts[0] || '-';
};

function getWeekNumber(d: Date): number {
    const target = new Date(d.valueOf());
    const dayNr = (d.getDay() + 6) % 7;
    target.setDate(target.getDate() - dayNr + 3);
    const firstThursday = target.valueOf();
    target.setMonth(0, 1);
    if (target.getDay() !== 4) {
        target.setMonth(0, 1 + ((4 - target.getDay()) + 7) % 7);
    }
    return 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
}

const getNumericFte = (value: any): number => {
    if (value === undefined || value === null || value === '') return 0.20;
    const num = parseFloat(String(value));
    return isNaN(num) ? 0.20 : num;
};

const formatFte = (value: any): string => {
    const num = getNumericFte(value);
    return num.toFixed(2).replace('.', ',');
};

const formatFteDot = (value: any): string => {
    const num = getNumericFte(value);
    return num.toFixed(2);
};

const ProjectReportView = ({ tasks, workflowConfig, devs, sprints = [] }: { tasks: Task[], workflowConfig: WorkflowPhase[], devs: Developer[], sprints?: Sprint[] }) => {
    const safeTasks = tasks || [];
    const safeDevs = devs || [];
    const safeWorkflowConfig = workflowConfig || [];
    const safeSprints = sprints || [];

    // 1. FILTERS STATE
    const [filters, setFilters] = useState({
        search: '',
        dev: 'Todos',
        type: 'Todos',
        status: 'Todos',
        sprint: 'Todos',
        client: 'Todos',
        area: 'Todos'
    });

    const [activeSlide, setActiveSlide] = useState(0); // 0 to 5 for Slide Preview Player

    // 2. EXTRACT UNIQUE VALUES FOR COCKPIT FILTERS
    const uniqueClients = useMemo(() => {
        const clients = new Set<string>();
        safeTasks.forEach(t => { if (t && t.subcategory) clients.add(t.subcategory); });
        return Array.from(clients).sort();
    }, [safeTasks]);

    const uniqueAreas = useMemo(() => {
        const areas = new Set<string>();
        safeTasks.forEach(t => { if (t && t.managementArea) areas.add(t.managementArea); });
        return Array.from(areas).sort();
    }, [safeTasks]);

    const uniqueStatuses = useMemo(() => {
        const statuses = new Set<string>();
        safeTasks.forEach(t => { if (t && t.status) statuses.add(t.status); });
        return Array.from(statuses).sort();
    }, [safeTasks]);

    // 3. APPLY REACTIVE EXECUTIVE FILTRATION
    const filteredProjects = useMemo(() => {
        // Resolve tasks for the selected sprint if applicable
        const foundSprint = filters.sprint !== 'Todos' ? s_find(safeSprints, filters.sprint) : null;
        const sprintTaskIds = foundSprint && foundSprint.tasks 
            ? foundSprint.tasks.map(t => t && t.taskId).filter(Boolean) 
            : [];

        function s_find(arr: Sprint[], sprId: string) {
            return arr.find(s => s && s.id === sprId);
        }

        return safeTasks.filter(t => {
            if (!t) return false;
            const tSummary = String(t.summary || '').toLowerCase();
            const tId = String(t.id || '').toLowerCase();
            const tRequester = String(t.requester || '').toLowerCase();
            const fSearch = String(filters.search || '').toLowerCase();

            const matchesSearch = tSummary.includes(fSearch) || 
                                  tId.includes(fSearch) || 
                                  tRequester.includes(fSearch);
            const matchesDev = filters.dev === 'Todos' || t.assignee === filters.dev;
            const matchesType = filters.type === 'Todos' || t.type === filters.type;
            const matchesStatus = filters.status === 'Todos' || t.status === filters.status;
            const matchesSprint = filters.sprint === 'Todos' || sprintTaskIds.includes(t.id);
            const matchesClient = filters.client === 'Todos' || t.subcategory === filters.client;
            const matchesArea = filters.area === 'Todos' || t.managementArea === filters.area;

            return matchesSearch && matchesDev && matchesType && matchesStatus && matchesSprint && matchesClient && matchesArea;
        });
    }, [safeTasks, filters, safeSprints]);

    // Helper for priority weighting
    const getPriorityWeight = (priority: string | any) => {
        const pStr = String(priority || '').toLowerCase();
        if (!pStr) return 0;
        if (pStr.includes('1') || pStr.includes('crítica') || pStr.includes('critica')) return 4;
        if (pStr.includes('2') || pStr.includes('alta')) return 3;
        if (pStr.includes('3') || pStr.includes('moderada')) return 2;
        return 1;
    };

    // Sort Queue automatically by priority
    const sortedQueue = useMemo(() => {
        return [...filteredProjects].sort((a, b) => getPriorityWeight(b ? b.priority : '') - getPriorityWeight(a ? a.priority : ''));
    }, [filteredProjects]);

    // 4. CALCULATE COCKPIT KPIs & METRICS (REAL-TIME)
    const metrics = useMemo(() => {
        const total = sortedQueue.length;
        
        let inDevelopment = 0;
        let inQA = 0;
        let inHomologation = 0;
        let completed = 0;
        let blocked = 0;
        let totalFteAllocated = 0;

        sortedQueue.forEach(p => {
            if (!p) return;
            const status = (p.status || '').toLowerCase();
            const phaseId = p.projectData?.currentPhaseId;
            const phaseName = (safeWorkflowConfig.find(w => w && w.id === phaseId)?.name || '').toLowerCase();

            // Completed / Concluídos
            if (['concluido', 'concluído', 'resolvido', 'fechado'].includes(status)) {
                completed++;
            } else {
                // Active FTE sum
                totalFteAllocated += getNumericFte(p.fteValue);
                
                // Blocked / Bloqueados
                if (status === 'aguardando' || status === 'pendente' || p.blocker) {
                    blocked++;
                }

                // QA / Homologação / Desenvolvimento (Mutually exclusive classification for executive clarity)
                if (status.includes('progresso') || status.includes('atendimento') || phaseName.includes('desenvolvimento') || phaseName.includes('dev')) {
                    inDevelopment++;
                } else if (phaseName.includes('qa') || phaseName.includes('teste') || status.includes('teste')) {
                    inQA++;
                } else if (phaseName.includes('homolog') || phaseName.includes('valida') || phaseName.includes('uat')) {
                    inHomologation++;
                } else {
                    inDevelopment++; // fallback definition
                }
            }
        });

        // Developer Capacity metrics
        const totalCapacity = safeDevs.length * 1.0; // Assume 1.0 FTE per registered resource is standard capacity
        const availableCapacity = Math.max(0, totalCapacity - totalFteAllocated);

        return {
            total,
            inDevelopment,
            inQA,
            inHomologation,
            completed,
            blocked,
            totalFteAllocated,
            totalCapacity,
            availableCapacity
        };
    }, [sortedQueue, safeWorkflowConfig, safeDevs]);

    // 5. CALCULATE CAPACITY & PROJECT DIVISIONS PER DEVELOPER
    const developerAllocation = useMemo(() => {
        return safeDevs.map(dev => {
            if (!dev) return { id: '', name: '', activeCount: 0, usedFte: 0, availableFte: 1.0, backlog: [], inProgress: [], inQA: [], blocked: [] };
            // Get non-completed tasks assigned to dev
            const activeProjects = filteredProjects.filter(p => 
                p && p.assignee === dev.name && 
                !isCompletedStatus(p.status)
            );

            const usedFte = activeProjects.reduce((acc, p) => acc + getNumericFte(p.fteValue), 0);
            const availableFte = Math.max(0, 1.0 - usedFte);

            const isBlocked = (p: any): boolean => {
                if (!p) return false;
                return p.status === 'Aguardando' || p.status === 'Pendente' || !!p.blocker;
            };

            const blocked = activeProjects.filter(p => p && isBlocked(p));

            // Backlog list
            const backlog = activeProjects.filter(p => 
                p && !isBlocked(p) && ['Novo', 'Backlog'].includes(p.status) && 
                !(p.projectData?.currentPhaseId && ['2', '3', '4'].includes(p.projectData.currentPhaseId))
            );

            // In Progress list
            const inProgress = activeProjects.filter(p => 
                p && !isBlocked(p) && (['Em Progresso', 'Em Atendimento'].includes(p.status) || 
                (p.projectData?.currentPhaseId === '2'))
            );

            // QA / Homologation list
            const inQA = activeProjects.filter(p => 
                p && !isBlocked(p) && ((p.projectData?.currentPhaseId && ['3', '4'].includes(p.projectData.currentPhaseId)) ||
                ['Resolvido'].includes(p.status))
            );

            return {
                id: dev.id,
                name: dev.name,
                activeCount: activeProjects.length,
                usedFte,
                availableFte,
                backlog,
                inProgress,
                inQA,
                blocked
            };
        });
    }, [safeDevs, filteredProjects]);

    // 6. PMO ADVISORY & INSIGHTS (DELIVERABLE 9)
    const pmoInsights = useMemo(() => {
        const insights: string[] = [];
        
        // Check overcommitted resources
        developerAllocation.forEach(d => {
            if (d.usedFte > 1.0) {
                insights.push(`Sobrecarga detectada para ${d.name}: Alocado com ${formatFteDot(d.usedFte)} FTE. Recomendamos reatribuir demandas secundárias.`);
            }
        });

        // Check severe blockages
        const highPriorityBlocked = sortedQueue.filter(p => 
            p && p.blocker && 
            (String(p.priority || '').includes('1') || String(p.priority || '').includes('2'))
        );
        if (highPriorityBlocked.length > 0) {
            insights.push(`Existem ${highPriorityBlocked.length} projetos críticos bloqueados! Verifique impedimentos listados na Fila de Demandas.`);
        }

        // Capacity utilization check
        const capacityUtilizationRate = metrics.totalCapacity > 0 ? (metrics.totalFteAllocated / metrics.totalCapacity) * 100 : 0;
        if (capacityUtilizationRate > 90) {
            insights.push(`Gargalo de Equipe Geral: Portfólio operando a ${capacityUtilizationRate.toFixed(1)}% da capacidade de FTE dos desenvolvedores.`);
        } else if (capacityUtilizationRate < 60 && metrics.totalCapacity > 0) {
            insights.push(`Disponibilidade de Processamento: Equipe com ${capacityUtilizationRate.toFixed(1)}% de ocupação. Há espaço para acelerar backlog.`);
        }

        if (insights.length === 0) {
            insights.push("Fluxo estável de projetos. Capacidade ideal e sem detecção de sobrefaturamento ou sobrecarga.");
        }

        return insights;
    }, [developerAllocation, sortedQueue, metrics]);

    // 7. EXPORT POWERPOINT SLIDES (DELIVERABLE 8)
    const handleExportReportPPT = () => {
        const pres = new pptxgen();
        pres.layout = 'LAYOUT_WIDE';

        // Slide 1 – Resumo Executivo
        {
            const slide = pres.addSlide();
            slide.background = { color: "050B24" };
            slide.addText("RESUMO EXECUTIVO DO PORTFÓLIO DE PROJETOS", { x: 0.5, y: 0.5, w: 12, fontSize: 24, color: 'FFFFFF', bold: true });
            slide.addText(`Geração Executiva Semanal • Portal Nexus PMO • ${new Date().toLocaleDateString()}`, { x: 0.5, y: 1.0, w: 12, fontSize: 13, color: '38BDF8' });

            // Shape Indicators
            const cards = [
                { title: 'Total Projetos', value: metrics.total.toString(), color: '38BDF8' },
                { title: 'Em Desenvolvimento', value: metrics.inDevelopment.toString(), color: '6366f1' },
                { title: 'Em Homologação / QA', value: (metrics.inQA + metrics.inHomologation).toString(), color: 'FBBF24' },
                { title: 'Bloqueados', value: metrics.blocked.toString(), color: 'F43F5E' },
                { title: 'FTE Total Alocado', value: formatFteDot(metrics.totalFteAllocated), color: '10B981' }
            ];

            cards.forEach((c, idx) => {
                const x = 0.5 + (idx * 2.5);
                slide.addShape(pres.ShapeType.roundRect, { x, y: 1.5, w: 2.3, h: 1.2, fill: { color: '111A4E' }, line: { color: c.color, width: 2 } });
                slide.addText(c.title, { x, y: 1.7, w: 2.3, fontSize: 10, color: '94A3B8', align: 'center', bold: true });
                slide.addText(c.value, { x, y: 2.0, w: 2.3, fontSize: 28, color: 'FFFFFF', align: 'center', bold: true });
            });

            // Active Priorities table
            slide.addText("Demandas Relevantes Ordenadas por Prioridade", { x: 0.5, y: 3.1, w: 12, fontSize: 14, color: 'FFFFFF', bold: true });
            const topProjects = sortedQueue.slice(0, 5);
            const headers = ['Projeto', 'FTE', 'Prioridade', 'Status', 'Data Prevista'].map(h => ({ text: h, options: { bold: true, fill: '111A4E', color: 'FFFFFF', fontSize: 10 } }));
            const rows = topProjects.map(p => [
                p.summary,
                formatFteDot(p.fteValue),
                getPriorityDisplayName(p.priority),
                p.status,
                formatDateSafely(p.endDate)
            ]);
            slide.addTable([headers, ...rows] as any, { x: 0.5, y: 3.6, w: 12.3, color: 'E2E8F0', border: { type: 'solid', color: '1E293B', pt: 0.5 } });
        }

        // Slide 2 – Capacity da Equipe
        {
            const slide = pres.addSlide();
            slide.background = { color: "050B24" };
            slide.addText("CAPACITY E ALOCAÇÃO DA EQUIPE", { x: 0.5, y: 0.5, w: 12, fontSize: 24, color: 'FFFFFF', bold: true });
            slide.addText("Balanço e Alocação de Recursos de Desenvolvimento", { x: 0.5, y: 1.0, w: 12, fontSize: 13, color: '38BDF8' });

            const headers = ['Membro da Equipe', 'Qtd Projetos Ativos', 'FTE Utilizado (Utilized)', 'Capacity Disponível', 'Classificação'].map(h => ({ text: h, options: { bold: true, fill: '111A4E', color: 'FFFFFF', fontSize: 11 } }));
            const rows = developerAllocation.map(d => [
                d.name,
                d.activeCount.toString(),
                formatFteDot(d.usedFte),
                formatFteDot(d.availableFte),
                d.usedFte > 1.0 ? 'Atenção: Sobrecarga' : d.usedFte > 0.7 ? 'Capacidade Limite' : d.usedFte > 0.2 ? 'Produtivo' : 'Ocioso'
            ]);
            slide.addTable([headers, ...rows] as any, { x: 0.5, y: 1.6, w: 12.3, color: 'E2E8F0', border: { type: 'solid', color: '1E293B', pt: 0.5 } });
        }

        // Slide 3 – Backlog Priorizado
        {
            const slide = pres.addSlide();
            slide.background = { color: "050B24" };
            slide.addText("BACKLOG PRIORIZADO", { x: 0.5, y: 0.5, w: 12, fontSize: 24, color: 'FFFFFF', bold: true });
            slide.addText("Faturamento de Iniciativas Pendentes de Início", { x: 0.5, y: 1.0, w: 12, fontSize: 13, color: '38BDF8' });

            const backlogTasks = sortedQueue.filter(t => ['Novo', 'Backlog', 'Pendente'].includes(t.status)).slice(0, 7);
            if (backlogTasks.length === 0) {
                slide.addText("Sem demandas no backlog ativo para os filtros selecionados.", { x: 0.5, y: 2.0, w: 12, fontSize: 14, color: '94A3B8', italic: true });
            } else {
                const headers = ['ID', 'Nome do Projeto', 'Prioridade', 'FTE Estimado', 'Área Originadora'].map(h => ({ text: h, options: { bold: true, fill: '111A4E', color: 'FFFFFF', fontSize: 11 } }));
                const rows = backlogTasks.map(t => [
                    t.id,
                    t.summary,
                    getPriorityDisplayName(t.priority),
                    formatFteDot(t.fteValue),
                    t.managementArea || 'Global'
                ]);
                slide.addTable([headers, ...rows] as any, { x: 0.5, y: 1.6, w: 12.3, color: 'E2E8F0', border: { type: 'solid', color: '1E293B', pt: 0.5 } });
            }
        }

        // Slide 4 – Projetos em QA
        {
            const slide = pres.addSlide();
            slide.background = { color: "050B24" };
            slide.addText("PROJETOS E INICIATIVAS EM VALIDAÇÃO (QA)", { x: 0.5, y: 0.5, w: 12, fontSize: 24, color: 'FFFFFF', bold: true });
            slide.addText("Fila de projetos sob auditoria, QA e testes funcionais cooperados", { x: 0.5, y: 1.0, w: 12, fontSize: 13, color: '38BDF8' });

            const qaTasks = sortedQueue.filter(p => p.status === 'Resolvido' || (p.projectData?.currentPhaseId && ['3', '4'].includes(p.projectData.currentPhaseId))).slice(0, 7);
            if (qaTasks.length === 0) {
                slide.addText("Sem demandas ativas em fase de QA ou testes homologatórios.", { x: 0.5, y: 2.0, w: 12, fontSize: 14, color: '94A3B8', italic: true });
            } else {
                const headers = ['Nome do Projeto', 'Dev Responsável', 'FTE Alocado', 'Fase Interna', 'Entrega Prevista'].map(h => ({ text: h, options: { bold: true, fill: '111A4E', color: 'FFFFFF', fontSize: 11 } }));
                const rows = qaTasks.map(p => [
                    p.summary,
                    p.assignee || 'Sem Responsável',
                    formatFteDot(p.fteValue),
                    p.projectData?.phaseStatus || 'Verificação Interna',
                    formatDateSafely(p.endDate)
                ]);
                slide.addTable([headers, ...rows] as any, { x: 0.5, y: 1.6, w: 12.3, color: 'E2E8F0', border: { type: 'solid', color: '1E293B', pt: 0.5 } });
            }
        }

        // Slide 5 – Projetos Concluídos
        {
            const slide = pres.addSlide();
            slide.background = { color: "050B24" };
            slide.addText("PROJETOS E ENTREGAS RECENTES (COMPLETED)", { x: 0.5, y: 0.5, w: 12, fontSize: 24, color: 'FFFFFF', bold: true });
            slide.addText("Iniciativas concluídas com sucesso e integradas à operação", { x: 0.5, y: 1.0, w: 12, fontSize: 13, color: '38BDF8' });

            const completedTasks = sortedQueue.filter(t => ['Concluído', 'Fechado'].includes(t.status)).slice(0, 7);
            if (completedTasks.length === 0) {
                slide.addText("Sem dejetos ou projetos registrados como Concluídos no portfólio selecionado.", { x: 0.5, y: 2.0, w: 12, fontSize: 14, color: '94A3B8', italic: true });
            } else {
                const headers = ['ID', 'Iniciativa Entregue', 'Gerência Recebedora', 'Responsável', 'Savings / FTE Resolvido'].map(h => ({ text: h, options: { bold: true, fill: '111A4E', color: 'FFFFFF', fontSize: 11 } }));
                const rows = completedTasks.map(t => [
                    t.id,
                    t.summary,
                    t.managementArea || 'Geral',
                    t.assignee || '-',
                    formatFteDot(t.fteValue || 0.5)
                ]);
                slide.addTable([headers, ...rows] as any, { x: 0.5, y: 1.6, w: 12.3, color: 'E2E8F0', border: { type: 'solid', color: '1E293B', pt: 0.5 } });
            }
        }

        // Slide 6 – Bloqueios e Riscos
        {
            const slide = pres.addSlide();
            slide.background = { color: "050B24" };
            slide.addText("BLOQUEIOS E GARGALOS OPERACIONAIS (RISCOS)", { x: 0.5, y: 0.5, w: 12, fontSize: 24, color: 'FFFFFF', bold: true });
            slide.addText("Projetos estagnados com necessidade urgente de deliberação gerencial", { x: 0.5, y: 1.0, w: 12, fontSize: 13, color: '38BDF8' });

            const blockedTasks = sortedQueue.filter(t => t.blocker || ['Aguardando', 'Pendente'].includes(t.status)).slice(0, 7);
            if (blockedTasks.length === 0) {
                slide.addText("Parabéns! Nenhum bloqueio catalogado no momento para as demandas sob foco.", { x: 0.5, y: 2.0, w: 12, fontSize: 14, color: '10B981', italic: true });
            } else {
                const headers = ['Projeto Afetado', 'Status Crítico', 'Recurso Alocado', 'Motivo Detalhado do Impedimento'].map(h => ({ text: h, options: { bold: true, fill: '111A4E', color: 'FFFFFF', fontSize: 11 } }));
                const rows = blockedTasks.map(t => [
                    t.summary,
                    t.status,
                    t.assignee || 'Sem Responsável',
                    t.blocker || 'Pendência operacional genérica.'
                ]);
                slide.addTable([headers, ...rows] as any, { x: 0.5, y: 1.6, w: 12.3, color: 'E2E8F0', border: { type: 'solid', color: '1E293B', pt: 0.5 } });
            }
        }

        pres.writeFile({ fileName: `Nexus_Report_PMO_Semanal_${new Date().toISOString().substring(0,10)}.pptx` });
    };

    // 8. EXPORT EXCEL SHEETS (DELIVERABLE 8)
    const handleExportExcel = () => {
        const wb = XLSX.utils.book_new();
        
        // Tab 1: KPIs
        const kpiSheetData = [
            { 'Indicador Estratégico': 'Total de Projetos', 'Métrica Alçada': metrics.total },
            { 'Indicador Estratégico': 'Projetos em Desenvolvimento', 'Métrica Alçada': metrics.inDevelopment },
            { 'Indicador Estratégico': 'Projetos em QA', 'Métrica Alçada': metrics.inQA },
            { 'Indicador Estratégico': 'Projetos em Homologação', 'Métrica Alçada': metrics.inHomologation },
            { 'Indicador Estratégico': 'Projetos Concluídos', 'Métrica Alçada': metrics.completed },
            { 'Indicador Estratégico': 'Projetos Bloqueados / Outros', 'Métrica Alçada': metrics.blocked },
            { 'Indicador Estratégico': 'Capacidade Total Disposta (FTE)', 'Métrica Alçada': metrics.totalCapacity },
            { 'Indicador Estratégico': 'Total de FTE Alocado Corrente', 'Métrica Alçada': metrics.totalFteAllocated },
            { 'Indicador Estratégico': 'Capacidade Ociosa / Disponível (FTE)', 'Métrica Alçada': metrics.availableCapacity }
        ];
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(kpiSheetData), "Indicadores Gerais");

        // Tab 2: Fila
        const filaSheetData = sortedQueue.map(t => ({
            'ID do Chamado': t.id,
            'Tipo de Demanda': t.type,
            'Título do Projeto': t.summary,
            'Prioridade': t.priority,
            'Status de Fluxo': t.status,
            'FTE Alocado': getNumericFte(t.fteValue),
            'Developer Responsável': t.assignee || 'Sem Alocação',
            'Data Estimada Termino': t.endDate || '-',
            'Gargalos / Blocker': t.blocker || '-'
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filaSheetData), "Fila de Atividades");

        // Tab 3: Capacity
        const capSheetData = developerAllocation.map(d => ({
            'Nome': d.name,
            'Count Projetos Ativos': d.activeCount,
            'FTE Utilizados': getNumericFte(d.usedFte),
            'FTE Disponível': getNumericFte(d.availableFte),
            'Estado de Processamento': d.usedFte > 1.0 ? 'Excedido' : d.usedFte > 0.8 ? 'Operando no Limite' : 'Ideal'
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(capSheetData), "Capacidade do Time");

        // Tab 4: Riscos
        const risksSheetData = sortedQueue.filter(t => t.blocker || ['Aguardando', 'Pendente'].includes(t.status)).map(t => ({
            'Projeto com Impedimento': t.summary,
            'Severidade': t.priority,
            'Desenvolvedor': t.assignee || '-',
            'Gargalo Catalogado': t.blocker || 'Pendência operacional genérica.'
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(risksSheetData), "Riscos e Bloqueios");

        XLSX.writeFile(wb, `Fila_Capacity_Dashboard_Consolidado_${new Date().toISOString().substring(0,10)}.xlsx`);
    };

    // 9. TRIGGER LIVE DECK PRINT WINDOW (PDF INTERACTION)
    const handlePrintPDF = () => {
        window.print();
    };

    // Split tasks for Queue columnization (as requested in referencial visual layout)
    const LeftFilaProjetos = useMemo(() => {
        // Incidents or standard support tasks
        return sortedQueue.filter(t => t.type === 'Incidente');
    }, [sortedQueue]);

    const RightFilaProjetos = useMemo(() => {
        // Automation, improvements or major changes
        return sortedQueue.filter(t => t.type !== 'Incidente');
    }, [sortedQueue]);

    return (
        <div className="space-y-6 animate-fade-in pb-16 relative bg-[#050B24] p-6 lg:p-8 rounded-2xl border border-indigo-900/40 text-slate-200">
            {/* INLINE SPECIFIC MEDIA PRINT STYLING STAGE */}
            <style>{`
                @media print {
                    body * {
                        visibility: hidden !important;
                    }
                    #pmo-print-zone, #pmo-print-zone * {
                        visibility: visible !important;
                    }
                    #pmo-print-zone {
                        position: absolute !important;
                        left: 0 !important;
                        top: 0 !important;
                        width: 100% !important;
                        background: #050B24 !important;
                        color: white !important;
                    }
                    .no-print {
                        display: none !important;
                    }
                }
            `}</style>

            {/* HEADER PMO EXEC COCKPIT */}
            <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-indigo-950 pb-6 no-print">
                <div className="space-y-1">
                    <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-widest bg-indigo-950/60 border border-indigo-800/40 px-3 py-1 rounded-full">
                        PMO & Solution Architecture Suite
                    </span>
                    <h2 className="text-3xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
                        <span className="w-3.5 h-3.5 bg-gradient-to-r from-emerald-500 to-indigo-500 rounded-full animate-pulse inline-block"></span>
                        Report de Projetos (Cockpit Executivo)
                    </h2>
                    <p className="text-xs text-slate-400">
                        Acompanhamento em tempo real, capacidade de equipes (FTE) e faturamento mensal de RPAs.
                    </p>
                </div>
                
                {/* GLOBAL EXEC REPORT CONTROLLER */}
                <div className="flex flex-wrap items-center gap-3">
                    <button 
                        onClick={handleExportReportPPT}
                        className="bg-indigo-600 hover:bg-indigo-700 transition-all font-semibold text-xs flex items-center gap-2 px-4 py-2.5 rounded-xl text-white shadow-lg shadow-indigo-950"
                    >
                        <IconDownload className="w-4 h-4 text-white" />
                        PowerPoint (.pptx)
                    </button>
                    <button 
                        onClick={handleExportExcel}
                        className="bg-emerald-600 hover:bg-emerald-700 transition-all font-semibold text-xs flex items-center gap-2 px-4 py-2.5 rounded-xl text-white shadow-lg shadow-emerald-950"
                    >
                        <IconUpload className="w-4 h-4 text-white" />
                        Planilha (.xlsx)
                    </button>
                    <button 
                        onClick={handlePrintPDF}
                        className="bg-slate-700 hover:bg-slate-600 transition-all font-semibold text-xs flex items-center gap-2 px-4 py-2.5 rounded-xl text-white"
                    >
                        <IconTerminal className="w-4 h-4 text-slate-300" />
                        Imprimir (PDF)
                    </button>
                </div>
            </header>

            {/* FILTERS PANEL */}
            <div className="bg-[#091136]/60 border border-indigo-900/50 p-5 rounded-2xl space-y-4 no-print relative overflow-hidden backdrop-blur-md">
                <div className="absolute top-0 left-0 w-1.5 h-full bg-gradient-to-b from-indigo-500 to-blue-600"></div>
                <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-2">
                        <IconSearch className="w-3.5 h-3.5" /> Filtros Globais de Portfólio
                    </h3>
                    <button 
                        onClick={() => setFilters({ search: '', dev: 'Todos', type: 'Todos', status: 'Todos', sprint: 'Todos', client: 'Todos', area: 'Todos' })}
                        className="text-[10px] text-slate-500 hover:text-indigo-400 font-bold transition-colors uppercase"
                    >
                        Limpar Filtros
                    </button>
                </div>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
                    {/* SEARCH INPUT */}
                    <div className="col-span-1 sm:col-span-2 md:col-span-3 lg:col-span-4 xl:col-span-1">
                        <label className="block text-[10px] text-slate-400 mb-1 uppercase font-semibold">Pesquisar ID / Nome</label>
                        <input 
                            type="text" 
                            placeholder="Buscar..."
                            className="w-full bg-slate-900/90 border border-slate-700 hover:border-indigo-500 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-400 outline-none focus:ring-2 focus:ring-indigo-500/30 transition-all"
                            value={filters.search}
                            onChange={e => setFilters(prev => ({ ...prev, search: e.target.value }))}
                        />
                    </div>

                    {/* SELECT DEV */}
                    <div>
                        <label className="block text-[10px] text-slate-400 mb-1 uppercase font-semibold">Desenvolvedor</label>
                        <select 
                            className="w-full bg-slate-900/90 border border-slate-700 hover:border-indigo-500 rounded-xl px-3 py-2 text-xs font-medium text-white shadow-sm transition-all cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500/30"
                            value={filters.dev}
                            onChange={e => setFilters(prev => ({ ...prev, dev: e.target.value }))}
                        >
                            <option value="Todos" className="bg-slate-900 text-white">Todos</option>
                            {devs.map(d => <option key={d.id} value={d.name} className="bg-slate-900 text-white">{d.name}</option>)}
                        </select>
                    </div>

                    {/* SELECT TYPE */}
                    <div>
                        <label className="block text-[10px] text-slate-400 mb-1 uppercase font-semibold">Tipo</label>
                        <select 
                            className="w-full bg-slate-900/90 border border-slate-700 hover:border-indigo-500 rounded-xl px-3 py-2 text-xs font-medium text-white shadow-sm transition-all cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500/30"
                            value={filters.type}
                            onChange={e => setFilters(prev => ({ ...prev, type: e.target.value }))}
                        >
                            <option value="Todos" className="bg-slate-900 text-white">Todos</option>
                            <option value="Incidente" className="bg-slate-900 text-white">Incidente</option>
                            <option value="Melhoria" className="bg-slate-900 text-white">Melhoria</option>
                            <option value="Nova Automação" className="bg-slate-900 text-white">Nova Automação</option>
                            <option value="Agendamento de Execução" className="bg-slate-900 text-white">Agendamento de Execução</option>
                            <option value="Demanda Interna" className="bg-slate-900 text-white">Demanda Interna</option>
                        </select>
                    </div>

                    {/* SELECT STATUS */}
                    <div>
                        <label className="block text-[10px] text-slate-400 mb-1 uppercase font-semibold">Status de Fluxo</label>
                        <select 
                            className="w-full bg-slate-900/90 border border-slate-700 hover:border-indigo-500 rounded-xl px-3 py-2 text-xs font-medium text-white shadow-sm transition-all cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500/30"
                            value={filters.status}
                            onChange={e => setFilters(prev => ({ ...prev, status: e.target.value }))}
                        >
                            <option value="Todos" className="bg-slate-900 text-white">Todos</option>
                            {uniqueStatuses.map(s => <option key={s} value={s} className="bg-slate-900 text-white">{s}</option>)}
                        </select>
                    </div>

                    {/* SELECT SPRINT */}
                    <div>
                        <label className="block text-[10px] text-slate-400 mb-1 uppercase font-semibold">Sprint Ativa</label>
                        <select 
                            className="w-full bg-slate-900/90 border border-slate-700 hover:border-indigo-500 rounded-xl px-3 py-2 text-xs font-medium text-white shadow-sm transition-all cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500/30"
                            value={filters.sprint}
                            onChange={e => setFilters(prev => ({ ...prev, sprint: e.target.value }))}
                        >
                            <option value="Todos" className="bg-slate-900 text-white">Todas</option>
                            {safeSprints.map(s => <option key={s.id} value={s.id} className="bg-slate-900 text-white">{s.name}</option>)}
                        </select>
                    </div>

                    {/* SELECT CLIENT */}
                    <div>
                        <label className="block text-[10px] text-slate-400 mb-1 uppercase font-semibold">Cliente</label>
                        <select 
                            className="w-full bg-slate-900/90 border border-slate-700 hover:border-indigo-500 rounded-xl px-3 py-2 text-xs font-medium text-white shadow-sm transition-all cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500/30"
                            value={filters.client}
                            onChange={e => setFilters(prev => ({ ...prev, client: e.target.value }))}
                        >
                            <option value="Todos" className="bg-slate-900 text-white">Todos</option>
                            {uniqueClients.map(c => <option key={c} value={c} className="bg-slate-900 text-white">{c}</option>)}
                        </select>
                    </div>

                    {/* SELECT AREA */}
                    <div>
                        <label className="block text-[10px] text-slate-400 mb-1 uppercase font-semibold">Área de Negócio</label>
                        <select 
                            className="w-full bg-slate-900/90 border border-slate-700 hover:border-indigo-500 rounded-xl px-3 py-2 text-xs font-medium text-white shadow-sm transition-all cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500/30"
                            value={filters.area}
                            onChange={e => setFilters(prev => ({ ...prev, area: e.target.value }))}
                        >
                            <option value="Todos" className="bg-slate-900 text-white">Todas</option>
                            {uniqueAreas.map(a => <option key={a} value={a} className="bg-slate-900 text-white">{a}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            {/* 1. VISÃO EXECUTIVA (KPIs CARDS) */}
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
                <Card className="bg-[#0A1136] border border-indigo-900/60 p-4 rounded-2xl flex flex-col justify-between shadow-xl">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block mb-1">Total Geral</span>
                    <span className="text-3xl font-extrabold text-white font-mono">{metrics.total}</span>
                    <span className="text-[9px] text-indigo-400 mt-2 block">Demandas Ativas</span>
                </Card>

                <Card className="bg-[#0A1136] border border-blue-900/60 p-4 rounded-2xl flex flex-col justify-between shadow-xl">
                    <span className="text-[10px] text-blue-400 font-bold uppercase tracking-wider block mb-1">Em Dev</span>
                    <span className="text-3xl font-extrabold text-[#38BDF8] font-mono">{metrics.inDevelopment}</span>
                    <span className="text-[9px] text-slate-400 mt-2 block">Codificação</span>
                </Card>

                <Card className="bg-[#0A1136] border border-yellow-900/60 p-4 rounded-2xl flex flex-col justify-between shadow-xl">
                    <span className="text-[10px] text-amber-400 font-bold uppercase tracking-wider block mb-1">Em QA</span>
                    <span className="text-3xl font-extrabold text-amber-400 font-mono">{metrics.inQA}</span>
                    <span className="text-[9px] text-slate-400 mt-2 block">Validação QA</span>
                </Card>

                <Card className="bg-[#0A1136] border border-indigo-950 p-4 rounded-2xl flex flex-col justify-between shadow-xl">
                    <span className="text-[10px] text-violet-400 font-bold uppercase tracking-wider block mb-1">Homologação</span>
                    <span className="text-3xl font-extrabold text-violet-400 font-mono">{metrics.inHomologation}</span>
                    <span className="text-[9px] text-slate-400 mt-2 block">Aprovação Final</span>
                </Card>

                <Card className="bg-[#0A1136] border border-emerald-900/60 p-4 rounded-2xl flex flex-col justify-between shadow-xl">
                    <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider block mb-1">Concluídos</span>
                    <span className="text-3xl font-extrabold text-emerald-400 font-mono">{metrics.completed}</span>
                    <span className="text-[9px] text-emerald-400 mt-2 block">Fechados & OK</span>
                </Card>

                <Card className="bg-[#0A1136] border border-rose-900/60 p-4 rounded-2xl flex flex-col justify-between shadow-xl">
                    <span className="text-[10px] text-rose-400 font-bold uppercase tracking-wider block mb-1">Bloqueados</span>
                    <span className="text-3xl font-extrabold text-rose-400 font-mono">{metrics.blocked}</span>
                    <span className="text-[9px] text-rose-400 mt-2 block">Parados (Block)</span>
                </Card>

                <Card className="bg-[#0A1136] border border-teal-900/60 p-4 rounded-2xl flex flex-col justify-between shadow-xl">
                    <span className="text-[10px] text-[#2dd4bf] font-bold uppercase tracking-wider block mb-1">FTE Alocado</span>
                    <span className="text-3xl font-extrabold text-[#2dd4bf] font-mono">{formatFteDot(metrics.totalFteAllocated)}</span>
                    <span className="text-[9px] text-slate-400 mt-2 block">Esforço Ativo</span>
                </Card>

                <Card className="bg-[#0A1136] border border-indigo-900/60 p-4 rounded-2xl flex flex-col justify-between shadow-xl">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block mb-1">Capac. Livre</span>
                    <span className="text-3xl font-extrabold text-slate-200 font-mono">{formatFteDot(metrics.availableCapacity)}</span>
                    <span className="text-[9px] text-slate-500 mt-2 block">Massa de Equipe</span>
                </Card>
            </div>

            {/* ADVISORY AD_PANEL (PMO INSIGHTS) */}
            <div className="bg-[#0C1647]/50 border border-[#1b2668]/60 p-4 rounded-2xl shadow-inner flex items-start gap-4">
                <div className="p-2.5 bg-indigo-500/10 rounded-xl text-indigo-400 border border-indigo-500/20">
                    <IconTerminal className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-300">PMO Advisory & Insights do Portfólio (Reunião Semanal)</h4>
                    <ul className="list-disc pl-4 space-y-1">
                        {pmoInsights.map((insight, idx) => (
                            <li key={idx} className="text-xs text-slate-300 font-medium">
                                {insight}
                            </li>
                        ))}
                    </ul>
                </div>
            </div>

            {/* 2. FILA DE PROJETOS (VISUAL LAYOUT INSPIRED BY ATTACHED IMAGE) */}
            <div className="bg-[#091136]/60 border border-indigo-900/40 rounded-2xl p-6 space-y-4 shadow-2xl relative">
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                    <div className="flex items-center gap-2">
                        <IconList className="w-5 h-5 text-indigo-400" />
                        <h3 className="text-lg font-bold text-white uppercase tracking-tight">Fila de Projetos & Demandas Prioritárias</h3>
                    </div>
                    <span className="text-[10px] text-slate-400 bg-indigo-950 px-2 py-1 rounded border border-indigo-900 font-mono">
                        Ordenação: Prioridade Decrescente
                    </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 divide-y lg:divide-y-0 lg:divide-x divide-indigo-950/80">
                    {/* LEFT SIDE: SUPPORT & INCIDENTS FILA */}
                    <div className="space-y-3">
                        <h4 className="text-xs font-extrabold text-[#38BDF8] tracking-widest uppercase border-b border-indigo-950 pb-2">
                            Módulo 1: Sustentação & Incidentes ({LeftFilaProjetos.length})
                        </h4>
                        
                        <div className="overflow-x-auto select-none">
                            <table className="w-full text-left text-xs font-sans">
                                <thead>
                                    <tr className="text-slate-400 border-b border-indigo-950 text-[10px] uppercase tracking-wider font-semibold">
                                        <th className="py-2.5">Projeto</th>
                                        <th className="py-2.5 text-center">FTE</th>
                                        <th className="py-2.5 text-center">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-indigo-950/60 text-slate-300">
                                    {LeftFilaProjetos.length === 0 ? (
                                        <tr>
                                            <td colSpan={3} className="py-4 text-center text-slate-500 italic">Nenhum incidente ativo</td>
                                        </tr>
                                    ) : (
                                        LeftFilaProjetos.map(task => (
                                            <tr key={task.id} className="hover:bg-indigo-950/30 transition-colors">
                                                <td className="py-3 pr-2 font-medium">
                                                    <span className="text-[10px] bg-slate-900 px-1 py-0.5 rounded mr-1.5 font-mono text-slate-400">{task.id}</span>
                                                    {task.summary}
                                                </td>
                                                <td className="py-3 text-center font-mono font-bold text-emerald-400 hover:scale-105 transition-transform">
                                                    {formatFte(task.fteValue)}
                                                </td>
                                                <td className="py-3 text-center">
                                                    <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase 
                                                        ${task.status === 'Resolvido' ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30' : 
                                                          task.status === 'Aguardando' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' : 
                                                          'bg-[#19224E] text-slate-300'}`}>
                                                        {task.status}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* RIGHT SIDE: AUTOMATIONS & IMPROVEMENTS FILA */}
                    <div className="space-y-3 lg:pl-8 pt-4 lg:pt-0">
                        <h4 className="text-xs font-extrabold text-[#10B981] tracking-widest uppercase border-b border-indigo-950 pb-2">
                            Módulo 2: Robôs (RPA) & Melhorias ({RightFilaProjetos.length})
                        </h4>
                        
                        <div className="overflow-x-auto select-none">
                            <table className="w-full text-left text-xs font-sans">
                                <thead>
                                    <tr className="text-slate-400 border-b border-indigo-950 text-[10px] uppercase tracking-wider font-semibold">
                                        <th className="py-2.5">Projeto</th>
                                        <th className="py-2.5 text-center">FTE</th>
                                        <th className="py-2.5">Comentário / Blocker</th>
                                        <th className="py-2.5 text-center">Data Fim</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-indigo-950/60 text-slate-300">
                                    {RightFilaProjetos.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="py-4 text-center text-slate-500 italic">Nenhuma melhoria ou RPA ativo</td>
                                        </tr>
                                    ) : (
                                        RightFilaProjetos.map(task => (
                                            <tr key={task.id} className="hover:bg-indigo-950/30 transition-colors">
                                                <td className="py-3 pr-2 font-medium">
                                                    <span className="text-[10px] bg-slate-900 px-1 py-0.5 rounded mr-1.5 font-mono text-slate-400">{task.id}</span>
                                                    {task.summary}
                                                </td>
                                                <td className="py-3 text-center font-mono font-bold text-[#38BDF8]">
                                                    {formatFte(task.fteValue)}
                                                </td>
                                                <td className="py-3 text-xs text-rose-300 max-w-[180px] truncate" title={task.blocker || ''}>
                                                    {task.blocker ? (
                                                        <span className="flex items-center gap-1.5 text-rose-400 font-medium">
                                                            <span className="w-1.5 h-1.5 bg-rose-500 rounded-full inline-block animate-ping"></span>
                                                            {task.blocker}
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-500 font-mono">Pronto p/ Desenvolvimento</span>
                                                    )}
                                                </td>
                                                <td className="py-3 text-center font-mono text-slate-400 text-[10px]">
                                                    {formatDateSafely(task.endDate)}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>

            {/* 3. CAPACITY POR DESENVOLVEDOR (INDIVIDUAL CARD PER RESOURCE) */}
            <div className="space-y-4">
                <div className="flex items-center gap-2 border-b border-indigo-950 pb-2">
                    <IconUsers className="w-5 h-5 text-indigo-400" />
                    <h3 className="text-xl font-bold text-white uppercase tracking-tight">Capacidade Disponível por Recurso (FTE)</h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
                    {developerAllocation.map(d => {
                        const usagePercentage = Math.min(100, Math.round(d.usedFte * 100));
                        const isOverload = d.usedFte > 1.0;

                        return (
                            <div 
                                key={d.id} 
                                className={`rounded-2xl p-5 border shadow-2xl relative overflow-hidden flex flex-col justify-between min-h-[510px] transition-all duration-300 hover:scale-[1.02]
                                ${isOverload 
                                    ? 'bg-rose-950/20 border-rose-500/40 shadow-rose-950/20' 
                                    : 'bg-[#0A1136] border-indigo-900/60 shadow-indigo-950/50'}`}
                            >
                                {/* CARD TOP HEADER */}
                                <div className="space-y-3">
                                    <div className="flex justify-between items-start">
                                        <div className="flex items-center gap-3">
                                            {/* RESOURCE CORPORATE AVATAR */}
                                            <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-indigo-500 to-indigo-700 flex items-center justify-center text-sm font-extrabold text-white border border-indigo-400/40">
                                                {d.name.substring(0, 2).toUpperCase()}
                                            </div>
                                            <div>
                                                <h4 className="text-base font-bold text-white tracking-tight">{d.name}</h4>
                                                <span className="text-[10px] text-slate-400 italic font-mono">Developer Resource</span>
                                            </div>
                                        </div>
                                        
                                        {/* ACTIVE ASSIGNMENTS COUNT */}
                                        <div className="text-right">
                                            <span className="text-3xl font-extrabold text-white font-mono block leading-none">{d.activeCount}</span>
                                            <span className="text-[8px] text-indigo-300 font-bold uppercase tracking-wider">Altivas Atividades</span>
                                        </div>
                                    </div>

                                    {/* FTE CAPACITY BAR */}
                                    <div className="bg-slate-900/80 border border-indigo-950/80 p-3 rounded-xl space-y-1.5 relative overflow-hidden">
                                        <div className="flex justify-between text-[10px] font-bold">
                                            <span className="text-slate-400">Utilização de FTE</span>
                                            <span className={isOverload ? 'text-rose-400 font-extrabold animate-pulse' : 'text-[#38BDF8] font-extrabold'}>
                                                {formatFteDot(d.usedFte)} FTE
                                            </span>
                                        </div>
                                        <div className="w-full bg-indigo-950 h-2 rounded-full overflow-hidden">
                                            <div 
                                                style={{ width: `${usagePercentage}%` }} 
                                                className={`h-full rounded-full transition-all duration-500 
                                                    ${isOverload ? 'bg-rose-500 shadow-lg shadow-rose-500/50' : 'bg-gradient-to-r from-emerald-500 to-indigo-500'}`}
                                            ></div>
                                        </div>
                                        <div className="flex justify-between text-[8px] text-slate-400 font-mono pt-1">
                                            <span>Ocupado: {usagePercentage}%</span>
                                            <span>Disponível: {formatFteDot(d.availableFte)} FTE</span>
                                        </div>
                                        {isOverload && (
                                            <div className="bg-rose-950/40 rounded p-1.5 mt-2 border border-rose-900/50 text-[9px] text-rose-300 text-center font-bold">
                                                ⚠️ SOBRECARREGADO (LIMITE EXCEDIDO)
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* CARD COLUMNS DIVISIONS (BACKLOG, EM ANDAMENTO, IN QA, BLOQUEIOS) */}
                                <div className="space-y-4 mt-4 flex-1">
                                    {/* Division 1: BACKLOG */}
                                    <div className="space-y-1">
                                        <h5 className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider border-b border-indigo-950 pb-1 flex justify-between">
                                            <span>🗄️ BACKLOG ATIVO</span>
                                            <span className="font-mono">{d.backlog.length}</span>
                                        </h5>
                                        {d.backlog.length === 0 ? (
                                            <span className="text-[10px] text-slate-600 block italic">Lista de espera vazia</span>
                                        ) : (
                                            <div className="space-y-1 max-h-[70px] overflow-y-auto custom-scrollbar">
                                                {d.backlog.map(p => (
                                                    <div key={p.id} className="flex justify-between items-center text-[10px] bg-indigo-950/30 p-1.5 rounded border border-indigo-900/20">
                                                        <span className="truncate max-w-[120px] text-slate-300 font-medium" title={p.summary}>{p.summary}</span>
                                                        <span className="font-mono font-bold text-slate-500 text-[9px]">FTE: {formatFte(p.fteValue)}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* Division 2: EM ANDAMENTO */}
                                    <div className="space-y-1">
                                        <h5 className="text-[10px] font-extrabold text-[#38BDF8] uppercase tracking-wider border-b border-indigo-950 pb-1 flex justify-between">
                                            <span>⚙️ EM ANDAMENTO</span>
                                            <span className="font-mono">{d.inProgress.length}</span>
                                        </h5>
                                        {d.inProgress.length === 0 ? (
                                            <span className="text-[10px] text-slate-600 block italic">Nenhum em andamento</span>
                                        ) : (
                                            <div className="space-y-1 max-h-[70px] overflow-y-auto custom-scrollbar">
                                                {d.inProgress.map(p => (
                                                    <div key={p.id} className="flex justify-between items-center text-[10px] bg-sky-950/20 p-1.5 rounded border border-sky-900/30">
                                                        <span className="truncate max-w-[120px] text-slate-200 font-medium animate-fade-in" title={p.summary}>{p.summary}</span>
                                                        <span className="font-mono font-bold text-[#38BDF8] text-[9px]">FTE: {formatFte(p.fteValue)}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* Division 3: EM QA */}
                                    <div className="space-y-1">
                                        <h5 className="text-[10px] font-extrabold text-amber-400 uppercase tracking-wider border-b border-indigo-950 pb-1 flex justify-between">
                                            <span>🧪 EM QA / VALIDAÇÃO</span>
                                            <span className="font-mono">{d.inQA.length}</span>
                                        </h5>
                                        {d.inQA.length === 0 ? (
                                            <span className="text-[10px] text-slate-600 block italic">Vazio ou em homologação</span>
                                        ) : (
                                            <div className="space-y-1 max-h-[70px] overflow-y-auto custom-scrollbar">
                                                {d.inQA.map(p => (
                                                    <div key={p.id} className="flex justify-between items-center text-[10px] bg-amber-950/20 p-1.5 rounded border border-amber-900/30">
                                                        <span className="truncate max-w-[120px] text-slate-300 font-medium" title={p.summary}>{p.summary}</span>
                                                        <span className="font-mono font-bold text-amber-400 text-[9px]">FTE: {formatFte(p.fteValue)}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* Division 4: BLOQUEIOS / IMPEDIMENTOS */}
                                    <div className="space-y-1">
                                        <h5 className="text-[10px] font-extrabold text-rose-400 uppercase tracking-wider border-b border-rose-950 pb-1 flex justify-between">
                                            <span>🚨 BLOQUEIOS / IMPEDIMENTOS</span>
                                            <span className="font-mono text-rose-300">{d.blocked.length}</span>
                                        </h5>
                                        {d.blocked.length === 0 ? (
                                            <span className="text-[10px] text-slate-600 block italic">Sem impedimentos ativos</span>
                                        ) : (
                                            <div className="space-y-1 max-h-[70px] overflow-y-auto custom-scrollbar">
                                                {d.blocked.map(p => (
                                                    <div key={p.id} className="flex flex-col text-[10px] bg-rose-950/20 p-1.5 rounded border border-rose-900/30 space-y-1">
                                                        <div className="flex justify-between items-center">
                                                            <span className="truncate max-w-[120px] text-rose-200 font-bold" title={p.summary}>{p.summary}</span>
                                                            <span className="font-mono font-bold text-rose-300 text-[9px]">FTE: {formatFte(p.fteValue)}</span>
                                                        </div>
                                                        {p.blocker ? (
                                                            <div className="text-[8px] text-rose-300 bg-rose-950/50 px-1.5 py-0.5 rounded italic truncate" title={p.blocker}>
                                                                Motivo: {p.blocker}
                                                            </div>
                                                        ) : (
                                                            <div className="text-[8px] text-amber-300 bg-amber-950/20 px-1.5 py-0.5 rounded italic truncate">
                                                                Status: {p.status}
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* 4. INTERACTIVE SLIDES PREVIEW HUD / PRESENTE LAYOUT */}
            <div className="bg-[#091136]/60 border border-indigo-900/40 rounded-2xl p-6 space-y-4 shadow-2xl no-print">
                <div className="flex justify-between items-center border-b border-indigo-950 pb-3">
                    <div className="flex items-center gap-2">
                        <IconTerminal className="w-5 h-5 text-indigo-400 animate-pulse" />
                        <h3 className="text-lg font-bold text-white uppercase tracking-tight">Slide Deck Previewer (Visualizador de Slides Executivos)</h3>
                    </div>
                    <div className="flex gap-1.5">
                        {[0, 1, 2, 3, 4, 5].map(idx => (
                            <button 
                                key={idx} 
                                onClick={() => setActiveSlide(idx)}
                                className={`text-[10px] px-2.5 py-1 rounded transition-colors font-bold ${activeSlide === idx ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'}`}
                            >
                                Sl. {idx + 1}
                            </button>
                        ))}
                    </div>
                </div>

                <div 
                    id="pmo-print-zone"
                    className="aspect-video w-full bg-[#050B24] border border-indigo-800/60 rounded-xl relative p-8 flex flex-col justify-between overflow-hidden shadow-2xl"
                >
                    {/* WATERMARK CORPORATIVO BACKGROUND */}
                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-indigo-950 opacity-20 text-[18vw] font-black select-none pointer-events-none tracking-widest font-mono">
                        NEXUS
                    </div>

                    {/* TOP BRAND DECK */}
                    <div className="flex justify-between items-center z-10 border-b border-indigo-950 pb-2">
                        <div className="flex items-center gap-2">
                            <span className="text-[10px] text-indigo-400 font-black uppercase tracking-widest bg-indigo-950 px-2 py-0.5 rounded">WEEKLY COCKPIT REPORT</span>
                            <span className="text-[9px] text-slate-500">• REUNIÃO PMO GERENCIAL</span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">NEXUS CoE AUTOMAÇÕES</div>
                    </div>

                    {/* ACTIVE SLIDE CONTENT */}
                    <div className="flex-1 py-6 z-10 text-left overflow-hidden">
                        {activeSlide === 0 && (
                            <div className="space-y-6 animate-fade-in">
                                <div>
                                    <h4 className="text-xl font-black text-white uppercase tracking-tight">SLIDE 1: RESUMO EXECUTIVO DO PORTFÓLIO</h4>
                                    <p className="text-xs text-slate-400">Snapshot de alocação de FTEs, estado geral de atividades e taxas de bloqueios no portfólio</p>
                                </div>
                                <div className="grid grid-cols-5 gap-3">
                                    {[
                                        { title: 'PROJETOS ATIVOS', val: metrics.total },
                                        { title: 'DESENVOLVIMENTO', val: metrics.inDevelopment },
                                        { title: 'EM QA', val: metrics.inQA },
                                        { title: 'BLOQUEADOS', val: metrics.blocked },
                                        { title: 'FTE ESTIMADO', val: formatFteDot(metrics.totalFteAllocated) }
                                    ].map((k, i) => (
                                        <div key={i} className="bg-indigo-950/60 p-3 rounded-lg border border-indigo-900/50 text-center">
                                            <span className="text-[9px] text-[#38BDF8] font-bold block mb-1">{k.title}</span>
                                            <span className="text-2xl font-extrabold text-white font-mono">{k.val}</span>
                                        </div>
                                    ))}
                                </div>
                                <div className="space-y-1">
                                    <span className="text-[10px] text-indigo-300 font-bold block uppercase">Principais Iniciativas Sob Foco Semanal</span>
                                    <div className="bg-[#0A1136] rounded-lg p-2.5 border border-indigo-950/80 h-[105px] overflow-hidden">
                                        <table className="w-full text-left text-[11px]">
                                            <thead>
                                                <tr className="text-slate-400 border-b border-indigo-950 uppercase text-[9px] font-bold">
                                                    <th>Projeto</th>
                                                    <th className="text-center">FTE</th>
                                                    <th>Prioridade</th>
                                                    <th>Status</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {sortedQueue.slice(0,3).map(p => (
                                                    <tr key={p.id}>
                                                        <td className="py-1 flex items-center gap-1"><span className="text-[9px] bg-slate-900 font-mono text-slate-500 inline-block px-1 rounded">{p.id}</span> {p.summary}</td>
                                                        <td className="text-center text-emerald-400 font-mono">{formatFteDot(p.fteValue)}</td>
                                                        <td>{getPriorityDisplayName(p.priority)}</td>
                                                        <td><span className="text-[9px] text-[#38BDF8] font-bold">{p.status}</span></td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeSlide === 1 && (
                            <div className="space-y-6 animate-fade-in">
                                <div>
                                    <h4 className="text-xl font-black text-white uppercase tracking-tight">SLIDE 2: CAPACITY DA EQUIPE (FTE)</h4>
                                    <p className="text-xs text-slate-400">Alocação por recurso de desenvolvimento de sistemas e sustentação operacional</p>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-[11px] font-sans">
                                        <thead>
                                            <tr className="text-[#38BDF8] border-b border-indigo-950 uppercase text-[9px] font-bold">
                                                <th>Desenvolvedor</th>
                                                <th className="text-center">Projetos Ativos</th>
                                                <th className="text-center">FTE Utilizado</th>
                                                <th className="text-center">Capacity Livre</th>
                                                <th>Estado</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-indigo-950/60 text-slate-300">
                                            {developerAllocation.map(d => (
                                                <tr key={d.id}>
                                                    <td className="py-2.5 font-bold">{d.name}</td>
                                                    <td className="text-center font-mono">{d.activeCount}</td>
                                                    <td className="text-center font-mono font-bold text-indigo-400">{formatFteDot(d.usedFte)} FTE</td>
                                                    <td className="text-center font-mono text-slate-400">{formatFteDot(d.availableFte)} FTE</td>
                                                    <td>
                                                        <span className={`text-[9px] px-1.5 py-0.5 rounded font-black uppercase ${d.usedFte > 1.0 ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30 animate-pulse' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'}`}>
                                                            {d.usedFte > 1.0 ? 'Sobrecarga' : d.usedFte > 0.70 ? 'Capacidade Limite' : 'Ideal'}
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {activeSlide === 2 && (
                            <div className="space-y-5 animate-fade-in">
                                <div>
                                    <h4 className="text-xl font-black text-white uppercase tracking-tight">SLIDE 3: BACKLOG PRIORIZADO</h4>
                                    <p className="text-xs text-slate-400">Demandas na fila de espera esperando a designação formal por desenvolvedor, ordenadas por criticidade</p>
                                </div>

                                <div className="bg-[#0A1136] rounded-xl border border-indigo-950 p-2 overflow-hidden h-[180px]">
                                    <table className="w-full text-left text-[11px]">
                                        <thead>
                                            <tr className="text-[#38BDF8] border-b border-indigo-950 text-[9px] uppercase font-bold">
                                                <th>ID Chamado</th>
                                                <th>Projeto / Demanda</th>
                                                <th className="text-center">FTE</th>
                                                <th>Prioridade</th>
                                                <th>Área Originadora</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-indigo-950/50 text-slate-300">
                                            {sortedQueue.filter(t => ['Novo', 'Backlog', 'Pendente'].includes(t.status)).slice(0, 4).map(t => (
                                                <tr key={t.id}>
                                                    <td className="py-2.5 font-mono text-slate-400">{t.id}</td>
                                                    <td className="font-medium truncate max-w-[200px]">{t.summary}</td>
                                                    <td className="text-center font-mono text-[#38BDF8]">{formatFteDot(t.fteValue)}</td>
                                                    <td>
                                                        <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold ${String(t.priority || '').includes('1') ? 'bg-rose-500/20 text-rose-400' : 'bg-slate-700 text-slate-400'}`}>
                                                            {getPriorityDisplayName(t.priority)}
                                                        </span>
                                                    </td>
                                                    <td>{t.managementArea || 'Corporativo'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {activeSlide === 3 && (
                            <div className="space-y-5 animate-fade-in">
                                <div>
                                    <h4 className="text-xl font-black text-white uppercase tracking-tight">SLIDE 4: PROJETOS EM VALIDAÇÃO E QA</h4>
                                    <p className="text-xs text-slate-400">Demandas ativas em homologação de código, testes sistêmicos ou homologações integradas</p>
                                </div>

                                <div className="bg-[#0A1136] rounded-xl border border-indigo-950 p-2 overflow-hidden h-[185px]">
                                    <table className="w-full text-left text-[11px]">
                                        <thead>
                                            <tr className="text-amber-400 border-b border-indigo-950 text-[9px] uppercase font-bold">
                                                <th>Nome do Projeto</th>
                                                <th>Responsável</th>
                                                <th className="text-center">FTE</th>
                                                <th>Status Atual</th>
                                                <th>Previsão Fim</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-indigo-950/50 text-slate-300">
                                            {sortedQueue.filter(p => p.status === 'Resolvido' || (p.projectData?.currentPhaseId && ['3', '4'].includes(p.projectData.currentPhaseId))).slice(0, 4).map(p => (
                                                <tr key={p.id}>
                                                    <td className="py-2.5 font-bold truncate max-w-[240px]">{p.summary}</td>
                                                    <td>{p.assignee || 'Sem Responsável'}</td>
                                                    <td className="text-center font-mono text-slate-400">{formatFteDot(p.fteValue)}</td>
                                                    <td><span className="text-[10px] text-amber-400">{p.projectData?.phaseStatus || p.status}</span></td>
                                                    <td className="font-mono text-[9px] text-slate-500">{formatDateSafely(p.endDate)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {activeSlide === 5 && (
                            <div className="space-y-5 animate-fade-in">
                                <div>
                                    <h4 className="text-xl font-black text-white uppercase tracking-tight text-rose-500">SLIDE 6: MAIORES IMPEDIMENTOS E RISCOS</h4>
                                    <p className="text-xs text-slate-400">Mapeamento de bloqueios sérios que necessitam de intervenção ou comitê de re-alocação</p>
                                </div>

                                <div className="bg-[#0A1136] rounded-xl border border-indigo-950 p-2 overflow-hidden h-[185px]">
                                    <table className="w-full text-left text-[11px]">
                                        <thead>
                                            <tr className="text-rose-500 border-b border-indigo-950 text-[9px] uppercase font-bold">
                                                <th>Iniciativa com Risco</th>
                                                <th>Desenvolvedor</th>
                                                <th>Gravidade</th>
                                                <th>Descrição Detalhada do Bloqueio</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-indigo-950/50 text-slate-300">
                                            {sortedQueue.filter(t => t.blocker || ['Aguardando', 'Pendente'].includes(t.status)).slice(0, 3).map(t => (
                                                <tr key={t.id}>
                                                    <td className="py-2.5 font-bold text-rose-400 truncate max-w-[200px]">{t.summary}</td>
                                                    <td>{t.assignee || 'Sem Recurso'}</td>
                                                    <td><span className="font-bold text-rose-500">ALTA</span></td>
                                                    <td className="text-rose-300 text-xs truncate max-w-[280px]" title={t.blocker}>{t.blocker || 'Pendência genérica'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {activeSlide === 4 && (
                            <div className="space-y-5 animate-fade-in">
                                <div>
                                    <h4 className="text-xl font-black text-white uppercase tracking-tight text-emerald-400">SLIDE 5: PROJETOS CONCLUÍDOS RECENTEMENTE</h4>
                                    <p className="text-xs text-slate-400">Melhorias e Robôs RPA entregues em ambiente operacional</p>
                                </div>

                                <div className="bg-[#0A1136] rounded-xl border border-indigo-950 p-2 overflow-hidden h-[185px]">
                                    <table className="w-full text-left text-[11px]">
                                        <thead>
                                            <tr className="text-emerald-400 border-b border-indigo-950 text-[9px] uppercase font-bold">
                                                <th>Código</th>
                                                <th>Descrição da Solução</th>
                                                <th>Área Originadora</th>
                                                <th>Responsável</th>
                                                <th className="text-center">FTE Salvo</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-indigo-950/50 text-slate-300">
                                            {sortedQueue.filter(t => ['Concluído', 'Fechado'].includes(t.status)).slice(0, 4).map(t => (
                                                <tr key={t.id}>
                                                    <td className="py-2.5 font-mono text-slate-500">{t.id}</td>
                                                    <td className="font-bold text-slate-200 truncate max-w-[200px]">{t.summary}</td>
                                                    <td>{t.managementArea || 'Geral'}</td>
                                                    <td>{t.assignee || '-'}</td>
                                                    <td className="text-center font-mono font-bold text-[#10B981]">{formatFteDot(t.fteValue || 0.50)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* SLIDE FOOTER */}
                    <div className="flex justify-between items-center z-10 border-t border-indigo-950/80 pt-2 text-[#94A3B8] text-[9px] font-semibold">
                        <span>Página Executiva {activeSlide + 1} de 6</span>
                        <span>Nexus CoE Portfolio Tool</span>
                    </div>
                </div>

                <div className="text-center">
                    <p className="text-xs text-slate-400 leading-relaxed italic">
                        💡 Este player renderiza os slides estruturados exatamente em formato 16:9. Clique nos controles numéricos para ensaiar a sua apresentação executiva antes de exportar!
                    </p>
                </div>
            </div>
        </div>
    );
};

const ReportsView = ({ 
    tasks, 
    devs, 
    robots, 
    workflowConfig, 
    docsConfig,
    onEditTask,
    onCreateTask,
    onUpdateTask
}: { 
    tasks: Task[]; 
    devs: Developer[]; 
    robots: Robot[]; 
    workflowConfig: WorkflowPhase[]; 
    docsConfig: DocumentConfig[];
    onEditTask?: (task: Task) => void;
    onCreateTask?: () => void;
    onUpdateTask?: (task: Task) => void;
}) => {
    const [activeReportTab, setActiveReportTab] = useState<'downloads' | 'envios_custos' | 'custom' | 'all'>('downloads');
    const [apiKey, setApiKey] = useState<string | null>(StorageService.getApiKey());
    const [selectedModules, setSelectedModules] = useState<Set<string>>(new Set(['envios_custos', 'general', 'backlog', 'robots', 'capacity_table', 'exec_summary', 'chart_status']));

    // Filters for "Demandas de Envio e Seus Valores" report
    const [searchQuery, setSearchQuery] = useState('');
    const [costFilter, setCostFilter] = useState<'ALL' | 'WITH_COST' | 'WITHOUT_COST'>('ALL');
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [devFilter, setDevFilter] = useState('ALL');
    const [sortBy, setSortBy] = useState<'cost_desc' | 'dispatch_desc' | 'unit_cost_desc' | 'recent' | 'id'>('cost_desc');

    const toggleModule = (id: string) => {
        const next = new Set(selectedModules);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        setSelectedModules(next);
    };

    const handleConsolidatedExport = async () => {
      ConsolidatedReportService.exportExcel(tasks, robots, workflowConfig, docsConfig, devs);
      await ConsolidatedReportService.exportPPT(tasks, robots, workflowConfig, docsConfig, devs);
    };

    // All execution scheduling tasks (or any tasks with dispatch/cost data)
    const schedulingTasks = useMemo(() => {
        return tasks.filter(t => t.type === 'Agendamento de Execução' || t.hasCost !== undefined || (t.dispatchCount && t.dispatchCount > 0));
    }, [tasks]);

    // Financial & Operational Metrics
    const costTasks = useMemo(() => schedulingTasks.filter(t => t.hasCost === true), [schedulingTasks]);
    const noCostTasks = useMemo(() => schedulingTasks.filter(t => t.hasCost === false), [schedulingTasks]);
    const totalDispatches = useMemo(() => schedulingTasks.reduce((sum, t) => sum + (Number(t.dispatchCount) || 0), 0), [schedulingTasks]);
    const totalCost = useMemo(() => schedulingTasks.reduce((sum, t) => sum + (Number(t.costValue) || 0), 0), [schedulingTasks]);
    const avgCostPerDispatch = totalDispatches > 0 ? (totalCost / totalDispatches) : 0;
    const avgCostPerDemand = costTasks.length > 0 ? (totalCost / costTasks.length) : 0;

    // Filtered demands for the report table
    const filteredSchedulingTasks = useMemo(() => {
        return schedulingTasks.filter(t => {
            if (costFilter === 'WITH_COST' && t.hasCost !== true) return false;
            if (costFilter === 'WITHOUT_COST' && t.hasCost === true) return false;
            if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
            if (devFilter !== 'ALL' && (t.assignee || 'Não Atribuído') !== devFilter) return false;
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase().trim();
                const idMatch = (t.id || '').toLowerCase().includes(q);
                const summaryMatch = (t.summary || '').toLowerCase().includes(q);
                const autoMatch = (t.automationName || t.category || '').toLowerCase().includes(q);
                const devMatch = (t.assignee || '').toLowerCase().includes(q);
                const reqMatch = (t.requester || '').toLowerCase().includes(q);
                if (!idMatch && !summaryMatch && !autoMatch && !devMatch && !reqMatch) return false;
            }
            return true;
        }).sort((a, b) => {
            const costA = Number(a.costValue) || 0;
            const costB = Number(b.costValue) || 0;
            const dispA = Number(a.dispatchCount) || 0;
            const dispB = Number(b.dispatchCount) || 0;
            const unitA = dispA > 0 ? costA / dispA : 0;
            const unitB = dispB > 0 ? costB / dispB : 0;
            if (sortBy === 'cost_desc') return costB - costA;
            if (sortBy === 'dispatch_desc') return dispB - dispA;
            if (sortBy === 'unit_cost_desc') return unitB - unitA;
            if (sortBy === 'id') return (a.id || '').localeCompare(b.id || '');
            return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        });
    }, [schedulingTasks, costFilter, statusFilter, devFilter, searchQuery, sortBy]);

    // Filtered totals for dynamic table footer
    const filteredTotalDispatches = useMemo(() => filteredSchedulingTasks.reduce((s, t) => s + (Number(t.dispatchCount) || 0), 0), [filteredSchedulingTasks]);
    const filteredTotalCost = useMemo(() => filteredSchedulingTasks.reduce((s, t) => s + (Number(t.costValue) || 0), 0), [filteredSchedulingTasks]);
    const filteredAvgUnit = filteredTotalDispatches > 0 ? (filteredTotalCost / filteredTotalDispatches) : 0;

    // Breakdown by Automation
    const automationBreakdown = useMemo(() => {
        const map: { [key: string]: { count: number; dispatches: number; cost: number } } = {};
        schedulingTasks.forEach(t => {
            const key = t.automationName || t.category || (t.summary.length > 25 ? t.summary.substring(0, 25) + '...' : t.summary);
            if (!map[key]) map[key] = { count: 0, dispatches: 0, cost: 0 };
            map[key].count += 1;
            map[key].dispatches += Number(t.dispatchCount) || 0;
            map[key].cost += Number(t.costValue) || 0;
        });
        return Object.entries(map)
            .map(([name, data]) => ({ name, ...data, unitCost: data.dispatches > 0 ? data.cost / data.dispatches : 0 }))
            .sort((a, b) => b.cost - a.cost);
    }, [schedulingTasks]);

    // Breakdown by Status
    const statusBreakdown = useMemo(() => {
        const map: { [key: string]: { count: number; dispatches: number; cost: number } } = {};
        schedulingTasks.forEach(t => {
            const key = t.status || 'Novo';
            if (!map[key]) map[key] = { count: 0, dispatches: 0, cost: 0 };
            map[key].count += 1;
            map[key].dispatches += Number(t.dispatchCount) || 0;
            map[key].cost += Number(t.costValue) || 0;
        });
        return Object.entries(map).map(([status, data]) => ({ status, ...data })).sort((a, b) => b.cost - a.cost);
    }, [schedulingTasks]);

    // Breakdown by Dev
    const devBreakdown = useMemo(() => {
        const map: { [key: string]: { count: number; dispatches: number; cost: number } } = {};
        schedulingTasks.forEach(t => {
            const key = t.assignee || 'Não Atribuído';
            if (!map[key]) map[key] = { count: 0, dispatches: 0, cost: 0 };
            map[key].count += 1;
            map[key].dispatches += Number(t.dispatchCount) || 0;
            map[key].cost += Number(t.costValue) || 0;
        });
        return Object.entries(map).map(([dev, data]) => ({ dev, ...data })).sort((a, b) => b.cost - a.cost);
    }, [schedulingTasks]);

    // Export Scheduling Report to Excel
    const handleExportSchedulingExcel = () => {
        const wb = XLSX.utils.book_new();

        // 1. Resumo Executivo
        const summaryData = [
            { Indicador: 'Total de Demandas de Agendamento', Valor: schedulingTasks.length },
            { Indicador: 'Demandas com Custo Financeiro (Sim)', Valor: costTasks.length },
            { Indicador: 'Demandas sem Custo (Não)', Valor: noCostTasks.length },
            { Indicador: 'Volume Total de Envios / Disparos', Valor: totalDispatches },
            { Indicador: 'Custo Financeiro Total Acumulado (R$)', Valor: totalCost },
            { Indicador: 'Custo Médio por Envio / Disparo (R$)', Valor: avgCostPerDispatch.toFixed(4) },
            { Indicador: 'Custo Médio por Demanda Faturada (R$)', Valor: avgCostPerDemand.toFixed(2) },
            { Indicador: 'Data da Extração', Valor: new Date().toLocaleString('pt-BR') }
        ];
        const wsSummary = XLSX.utils.json_to_sheet(summaryData);
        XLSX.utils.book_append_sheet(wb, wsSummary, "Resumo Executivo");

        // 2. Tabela Detalhada
        const detailsData = filteredSchedulingTasks.map(t => {
            const disp = Number(t.dispatchCount) || 0;
            const cost = Number(t.costValue) || 0;
            const unit = disp > 0 && cost > 0 ? (cost / disp).toFixed(4) : '-';
            return {
                'ID / Chamado': t.id,
                'Tipo': t.type,
                'Demanda / Resumo': t.summary,
                'Automação / Robô': t.automationName || t.category || '-',
                'Houve Custo?': t.hasCost ? 'Sim' : 'Não',
                'Quantidade de Envios': disp,
                'Valor do Custo (R$)': cost,
                'Custo Unitário (R$/envio)': unit,
                'Responsável': t.assignee || 'Não Atribuído',
                'Status': t.status,
                'Prioridade': t.priority,
                'Solicitante': t.requester || '-',
                'Data Início': t.startDate || '-',
                'Data Fim': t.endDate || '-',
                'Data de Cadastro': t.createdAt ? new Date(t.createdAt).toLocaleDateString('pt-BR') : '-'
            };
        });
        const wsDetails = XLSX.utils.json_to_sheet(detailsData);
        XLSX.utils.book_append_sheet(wb, wsDetails, "Demandas de Envio & Custos");

        // 3. Resumo por Automação
        const autoData = automationBreakdown.map(a => ({
            'Automação / Solução': a.name,
            'Qtd. Demandas': a.count,
            'Total Envios': a.dispatches,
            'Custo Total (R$)': a.cost,
            'Custo Médio Unitário (R$)': a.unitCost.toFixed(4)
        }));
        const wsAuto = XLSX.utils.json_to_sheet(autoData);
        XLSX.utils.book_append_sheet(wb, wsAuto, "Custos por Automação");

        XLSX.writeFile(wb, `Nexus_Relatorio_Envios_e_Custos_${Date.now()}.xlsx`);
    };

    // Export Scheduling Report to CSV
    const handleExportSchedulingCSV = () => {
        const header = 'ID;Demanda;Automacao;HouveCusto;QuantidadeEnvios;ValorCusto;CustoUnitario;Responsavel;Status;Solicitante;DataCadastro';
        const rows = filteredSchedulingTasks.map(t => {
            const disp = Number(t.dispatchCount) || 0;
            const cost = Number(t.costValue) || 0;
            const unit = disp > 0 && cost > 0 ? (cost / disp).toFixed(4) : '0';
            return `"${t.id}";"${(t.summary || '').replace(/"/g, '""')}";"${(t.automationName || t.category || '').replace(/"/g, '""')}";"${t.hasCost ? 'Sim' : 'Não'}";${disp};${cost.toFixed(2)};${unit};"${t.assignee || 'Não Atribuído'}";"${t.status}";"${t.requester || '-'}";"${t.createdAt ? new Date(t.createdAt).toLocaleDateString('pt-BR') : '-'}"`;
        });
        const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [header, ...rows].join('\n');
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement('a');
        link.setAttribute('href', encodedUri);
        link.setAttribute('download', `Nexus_Demandas_Envios_Custos_${Date.now()}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    // 1. Export Base Geral de Demandas
    const handleExportBaseGeralExcel = () => {
        const data = tasks.map(t => ({
            'ID': t.id,
            'Tipo': t.type,
            'Resumo': t.summary,
            'Prioridade': t.priority,
            'Status': t.status,
            'Responsável': t.assignee || 'Não Atribuído',
            'Criado Em': t.createdAt ? new Date(t.createdAt).toLocaleDateString('pt-BR') : '',
            'Solicitante': t.requester || '-',
            'Estimativa': t.estimatedTime || '',
            'Tempo Real': t.actualTime || '',
            'Início': t.startDate || '',
            'Fim': t.endDate || '',
            'Gerência': t.managementArea || '',
            'FTE': t.fteValue || 0,
            'Houve Custo?': t.hasCost !== undefined ? (t.hasCost ? 'Sim' : 'Não') : '-',
            'Qtd. Envios': t.dispatchCount || 0,
            'Valor Custo (R$)': t.costValue || 0
        }));
        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Base Geral");
        XLSX.writeFile(wb, `Nexus_Base_Geral_Demandas_${Date.now()}.xlsx`);
    };

    // 2. Export Relatório de Backlog Ativo
    const handleExportBacklogExcel = () => {
        const backlog = tasks.filter(t => !isCompletedStatus(t.status) && !isCancelledStatus(t.status));
        const data = backlog.map(t => ({
            'ID': t.id,
            'Tipo': t.type,
            'Resumo': t.summary,
            'Status': t.status,
            'Prioridade': t.priority,
            'Responsável': t.assignee || 'Não Atribuído',
            'Solicitante': t.requester || '-',
            'Início': t.startDate || '-',
            'Fim Previsto': t.endDate || '-',
            'Estimativa': t.estimatedTime || '-'
        }));
        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Backlog Ativo");
        XLSX.writeFile(wb, `Nexus_Relatorio_Backlog_${Date.now()}.xlsx`);
    };

    // 3. Export Inventário de Robôs (RPA)
    const handleExportRobotsExcel = () => {
        const data = robots.map(r => ({
            'Nome do Robô': r.name,
            'Situação': r.status,
            'Área': r.area,
            'Desenvolvedor': r.developer,
            'Owners': r.owners || '-',
            'FTE Gerado': r.fte || 0,
            'Chamado Origem': r.ticketNumber || '-',
            'Pasta Armazenamento': r.folder
        }));
        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Inventário Robôs");
        XLSX.writeFile(wb, `Nexus_Inventario_Robos_${Date.now()}.xlsx`);
    };

    // 4. Export Capacidade da Equipe (Capacity)
    const handleExportCapacityExcel = () => {
        const capacityData = devs.map(dev => {
            const myTasks = tasks.filter(t => t.assignee === dev.name && !isCompletedStatus(t.status) && !isCancelledStatus(t.status));
            const totalHours = myTasks.reduce((acc, t) => acc + parseDuration(t.estimatedTime), 0);
            return {
                'Desenvolvedor': dev.name,
                'Demandas Ativas': myTasks.length,
                'Carga Estimada (h)': totalHours.toFixed(1),
                'Dias Úteis Estimados': Math.ceil(totalHours / 8),
                'Diagnóstico de Carga': totalHours > 160 ? 'Sobrecarregado' : totalHours > 100 ? 'Alta Carga' : 'Adequada'
            };
        });
        const ws = XLSX.utils.json_to_sheet(capacityData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Capacidade Equipe");
        XLSX.writeFile(wb, `Nexus_Capacidade_Equipe_${Date.now()}.xlsx`);
    };

    // 5. Export Esteira Documental de Projetos
    const handleExportEsteiraExcel = () => {
        const activeDocs = docsConfig.filter(d => d.active);
        const projectDocs = tasks.filter(t => t.type === 'Melhoria' || t.type === 'Nova Automação');
        const data = projectDocs.map(t => {
            const row: any = {
                'ID': t.id,
                'Projeto': t.summary,
                'Tipo': t.type,
                'Responsável': t.assignee || 'Não Atribuído',
                'Status Global': t.status
            };
            activeDocs.forEach(d => {
                row[d.label] = (t.docStatuses || {})[d.id] || 'Pendente';
            });
            return row;
        });
        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Esteira Documental");
        XLSX.writeFile(wb, `Nexus_Esteira_Documental_${Date.now()}.xlsx`);
    };

    // 6. Export Fluxo de Projetos e Fases
    const handleExportFluxoExcel = () => {
        const projectTasks = tasks.filter(t => t.type === 'Melhoria' || t.type === 'Nova Automação');
        const data = projectTasks.map(t => {
            const row: any = {
                'ID': t.id,
                'Projeto': t.summary,
                'Tipo': t.type,
                'Responsável': t.assignee || 'Não Atribuído',
                'Status Global': t.status
            };
            workflowConfig.forEach(phase => {
                const isCurrent = t.projectData?.currentPhaseId === phase.id;
                row[phase.name] = isCurrent ? (t.projectData?.phaseStatus || 'Não Iniciado') : 'Aguardando/Concluído';
            });
            return row;
        });
        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Fluxo de Projetos");
        XLSX.writeFile(wb, `Nexus_Fluxo_Projetos_${Date.now()}.xlsx`);
    };

    // 7. Export Fila Estratégica & Riscos PMO
    const handleExportPmoQueueExcel = () => {
        const activeTasks = tasks.filter(t => !isCompletedStatus(t.status) && !isCancelledStatus(t.status));
        const data = activeTasks.map(t => ({
            'ID do Chamado': t.id,
            'Tipo de Demanda': t.type,
            'Título do Projeto': t.summary,
            'Prioridade': t.priority,
            'Status': t.status,
            'FTE Alocado': t.fteValue || 0,
            'Responsável': t.assignee || 'Sem Alocação',
            'Data Término': t.endDate || '-',
            'Gargalo / Blocker': t.blocker || '-'
        }));
        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Fila e Riscos PMO");
        XLSX.writeFile(wb, `Nexus_Fila_Riscos_PMO_${Date.now()}.xlsx`);
    };

    // 8. Export Apresentação Slides PPTX
    const handleExportPPTXOnly = async () => {
        await ConsolidatedReportService.exportPPT(tasks, robots, workflowConfig, docsConfig, devs);
    };

    // Shortcut to create new execution scheduling task
    const handleNewSchedulingTask = () => {
        if (onEditTask) {
            onEditTask({
                id: '',
                type: 'Agendamento de Execução',
                summary: '',
                description: '',
                priority: '3 - Moderada',
                status: 'Novo',
                assignee: devs.length > 0 ? devs[0].name : null,
                estimatedTime: '4h',
                actualTime: '',
                startDate: new Date().toISOString().split('T')[0],
                endDate: '',
                projectPath: '',
                automationName: '',
                managementArea: '',
                fteValue: undefined,
                createdAt: new Date().toISOString(),
                requester: 'Key User / Operações',
                projectData: { currentPhaseId: '1', phaseStatus: 'Não Iniciado', completedActivities: [] },
                blocker: '',
                hasCost: true,
                dispatchCount: 10000,
                costValue: 250.00
            });
        } else if (onCreateTask) {
            onCreateTask();
        }
    };

    // Quick seed demo scheduling tasks for the key user
    const handleSeedDemoScheduling = () => {
        if (!onUpdateTask) return;
        const now = new Date();
        const demoTasks: Task[] = [
            {
                id: `AG-${Math.floor(1000 + Math.random() * 9000)}`,
                type: 'Agendamento de Execução',
                summary: 'Disparo Mensal de Extratos e Demonstrativos Financeiros via Robô RPA',
                description: 'Processamento em lote e envio massivo de extratos mensais para a carteira de clientes corporativos.',
                automationName: 'Robô Extratos Faturamento B2B',
                category: 'Financeiro',
                priority: '2 - Alta',
                status: 'Concluído',
                assignee: devs.length > 0 ? devs[0].name : 'Especialista RPA',
                requester: 'Gerência Financeira',
                startDate: new Date(now.getTime() - 86400000 * 5).toISOString().split('T')[0],
                endDate: new Date(now.getTime() - 86400000 * 2).toISOString().split('T')[0],
                hasCost: true,
                dispatchCount: 125000,
                costValue: 3125.00,
                createdAt: new Date(now.getTime() - 86400000 * 5).toISOString(),
                projectData: { currentPhaseId: '4', phaseStatus: 'Concluído', completedActivities: ['Disparo Homologado', 'Lote Transmitido'] }
            },
            {
                id: `AG-${Math.floor(1000 + Math.random() * 9000)}`,
                type: 'Agendamento de Execução',
                summary: 'Disparo de Notificações de Cobrança Preventiva WhatsApp D+3',
                description: 'Envio automatizado de mensagens ativas com código PIX e link de boleto para clientes em atraso recente.',
                automationName: 'Robô Cobrança Omnichannel',
                category: 'Crédito & Cobrança',
                priority: '1 - Crítica',
                status: 'Em Atendimento',
                assignee: devs.length > 1 ? devs[1].name : (devs[0]?.name || 'Dev CoE'),
                requester: 'Operações de Crédito',
                startDate: new Date(now.getTime() - 86400000 * 2).toISOString().split('T')[0],
                endDate: new Date(now.getTime() + 86400000 * 3).toISOString().split('T')[0],
                hasCost: true,
                dispatchCount: 68400,
                costValue: 2052.00,
                createdAt: new Date(now.getTime() - 86400000 * 2).toISOString(),
                projectData: { currentPhaseId: '3', phaseStatus: 'Em Execução', completedActivities: ['Validação Base'] }
            },
            {
                id: `AG-${Math.floor(1000 + Math.random() * 9000)}`,
                type: 'Agendamento de Execução',
                summary: 'Envio Diário de Relatório de Fechamento Operacional por E-mail',
                description: 'Compilação de dados do ERP e disparo diário de e-mails para os supervisores de turno. Processamento sem custo de disparador externo.',
                automationName: 'Robô Fechamento Diário ERP',
                category: 'Controladoria',
                priority: '3 - Moderada',
                status: 'Concluído',
                assignee: devs.length > 0 ? devs[0].name : 'Dev Nexus',
                requester: 'Supervisão de Turno',
                startDate: new Date(now.getTime() - 86400000 * 1).toISOString().split('T')[0],
                endDate: new Date(now.getTime()).toISOString().split('T')[0],
                hasCost: false,
                dispatchCount: 850,
                costValue: 0,
                createdAt: new Date(now.getTime() - 86400000 * 1).toISOString(),
                projectData: { currentPhaseId: '4', phaseStatus: 'Concluído', completedActivities: [] }
            }
        ];
        demoTasks.forEach(t => onUpdateTask(t));
    };

    const handleCustomExportExcel = () => {
        if (selectedModules.size === 0) return alert('Selecione ao menos um módulo!');
        const wb = XLSX.utils.book_new();

        if (selectedModules.has('envios_custos')) {
            const schedTasks = tasks.filter(t => t.type === 'Agendamento de Execução' || t.hasCost !== undefined);
            const data = schedTasks.map(t => {
                const count = Number(t.dispatchCount) || 0;
                const cost = Number(t.costValue) || 0;
                return {
                    'ID / Chamado': t.id,
                    'Tipo': t.type,
                    'Resumo / Demanda': t.summary,
                    'Automação / Robô': t.automationName || t.category || '-',
                    'Houve Custo?': t.hasCost ? 'Sim' : 'Não',
                    'Quantidade de Envios': count,
                    'Valor do Custo (R$)': cost,
                    'Custo Unitário (R$/envio)': count > 0 && cost > 0 ? (cost / count).toFixed(4) : '-',
                    'Responsável': t.assignee || 'Não Atribuído',
                    'Status': t.status,
                    'Prioridade': t.priority,
                    'Solicitante': t.requester || '-',
                    'Data Registro': t.createdAt ? new Date(t.createdAt).toLocaleDateString('pt-BR') : '-'
                };
            });
            const ws = XLSX.utils.json_to_sheet(data);
            XLSX.utils.book_append_sheet(wb, ws, "Envios e Custos");
        }

        if (selectedModules.has('general')) {
            const data = tasks.map(t => ({ 'ID': t.id, 'Tipo': t.type, 'Resumo': t.summary, 'Prioridade': t.priority, 'Status': t.status, 'Responsável': t.assignee || 'Não Atribuído', 'Criado Em': t.createdAt ? new Date(t.createdAt).toLocaleDateString() : '', 'Solicitante': t.requester, 'Estimativa': t.estimatedTime || '', 'Tempo Real': t.actualTime || '', 'Início': t.startDate || '', 'Fim': t.endDate || '', 'Gerência': t.managementArea || '', 'FTE': t.fteValue || 0 }));
            const ws = XLSX.utils.json_to_sheet(data);
            XLSX.utils.book_append_sheet(wb, ws, "Base Geral");
        }
        if (selectedModules.has('backlog')) {
            const backlog = tasks.filter(t => !isCompletedStatus(t.status));
            const data = backlog.map(t => ({ 'ID': t.id, 'Tipo': t.type, 'Resumo': t.summary, 'Status': t.status, 'Prioridade': t.priority, 'Responsável': t.assignee || 'Não Atribuído' }));
            const ws = XLSX.utils.json_to_sheet(data);
            XLSX.utils.book_append_sheet(wb, ws, "Backlog");
        }
        if (selectedModules.has('robots')) {
            const data = robots.map(r => ({ 'Nome': r.name, 'Status': r.status, 'Área': r.area, 'Desenvolvedor': r.developer, 'FTE': r.fte, 'Pasta': r.folder }));
            const ws = XLSX.utils.json_to_sheet(data);
            XLSX.utils.book_append_sheet(wb, ws, "Inventário RPA");
        }
        if (selectedModules.has('capacity_table')) {
            const capacityData = devs.map(dev => {
                const myTasks = tasks.filter(t => t.assignee === dev.name && !isCompletedStatus(t.status));
                const totalHours = myTasks.reduce((acc, t) => acc + parseDuration(t.estimatedTime), 0);
                return { 'Desenvolvedor': dev.name, 'Demandas Ativas': myTasks.length, 'Carga Estimada (h)': totalHours.toFixed(1), 'Dias Úteis Est.': Math.ceil(totalHours / 8) };
            });
            const ws = XLSX.utils.json_to_sheet(capacityData);
            XLSX.utils.book_append_sheet(wb, ws, "Capacidade Equipe");
        }
        if (selectedModules.has('esteira')) {
            const activeDocs = docsConfig.filter(d => d.active);
            const projectDocs = tasks.filter(t => t.type === 'Melhoria' || t.type === 'Nova Automação');
            const data = projectDocs.map(t => {
                const row: any = { 'ID': t.id, 'Projeto': t.summary, 'Tipo': t.type, 'Responsável': t.assignee || 'Não Atribuído', 'Status': t.status };
                activeDocs.forEach(d => { row[d.label] = (t.docStatuses || {})[d.id] || 'Pendente'; });
                return row;
            });
            const ws = XLSX.utils.json_to_sheet(data);
            XLSX.utils.book_append_sheet(wb, ws, "Esteira Documental");
        }
        if (selectedModules.has('flow')) {
            const projectTasks = tasks.filter(t => t.type === 'Melhoria' || t.type === 'Nova Automação');
            const data = projectTasks.map(t => {
                const row: any = { 'ID': t.id, 'Projeto': t.summary, 'Tipo': t.type, 'Responsável': t.assignee || 'Não Atribuído', 'Status': t.status };
                workflowConfig.forEach(phase => {
                    const isCurrent = t.projectData?.currentPhaseId === phase.id;
                    row[phase.name] = isCurrent ? (t.projectData?.phaseStatus || 'Não Iniciado') : 'Aguardando/Concluído';
                });
                return row;
            });
            const ws = XLSX.utils.json_to_sheet(data);
            XLSX.utils.book_append_sheet(wb, ws, "Fluxo de Projetos");
        }

        XLSX.writeFile(wb, "Nexus_Report_Personalizado.xlsx");
    };

    const handleCustomExportPPT = () => {
        if (selectedModules.size === 0) return alert('Selecione ao menos um módulo!');
        const pres = new pptxgen();
        pres.layout = 'LAYOUT_WIDE';

        let slide = pres.addSlide();
        slide.background = { color: "0f172a" };
        slide.addText("Relatório de Performance Nexus", { x: 1, y: 3, w: '80%', fontSize: 36, color: 'FFFFFF', bold: true });
        slide.addText(`Gerado em: ${new Date().toLocaleDateString()}`, { x: 1, y: 4, fontSize: 18, color: '94a3b8' });

        const activeTasks = tasks.filter(t => !isCompletedStatus(t.status));

        if (selectedModules.has('exec_summary')) {
            slide = pres.addSlide();
            slide.background = { color: "0f172a" };
            slide.addText("Resumo Executivo do Portfólio", { x: 0.5, y: 0.5, fontSize: 24, color: 'FFFFFF', bold: true });
            const metrics = {
                active: activeTasks.length,
                inc: activeTasks.filter(t => t.type === 'Incidente').length,
                mel: activeTasks.filter(t => t.type === 'Melhoria').length,
                aut: activeTasks.filter(t => t.type === 'Nova Automação').length,
                sch: activeTasks.filter(t => t.type === 'Agendamento de Execução').length,
                int: activeTasks.filter(t => t.type === 'Demanda Interna').length
            };
            const drawCard = (x:number, title:string, val:number, color:string) => {
                slide.addShape(pres.ShapeType.roundRect, { x, y: 1.5, w: 1.95, h: 1.5, fill: { color: '1e293b' }, line: { color, width: 2 } });
                slide.addText(title, { x, y: 1.7, w: 1.95, fontSize: 11, color: '94a3b8', align: 'center' });
                slide.addText(val.toString(), { x, y: 2.2, w: 1.95, fontSize: 28, color: 'FFFFFF', bold: true, align: 'center' });
            };
            drawCard(0.35, "Total Ativos", metrics.active, '6366f1');
            drawCard(2.45, "Incidentes", metrics.inc, 'e11d48');
            drawCard(4.55, "Melhorias", metrics.mel, '10b981');
            drawCard(6.65, "Automações", metrics.aut, '8b5cf6');
            drawCard(8.75, "Agendamentos", metrics.sch, 'f59e0b');
            drawCard(10.85, "Dem. Internas", metrics.int, '06b6d4');
        }

        if (selectedModules.has('chart_status')) {
            slide = pres.addSlide();
            slide.background = { color: "0f172a" };
            slide.addText("Distribuição por Status", { x: 0.5, y: 0.5, fontSize: 22, color: 'FFFFFF' });
            const grouped = ['Novo', 'Pendente', 'Em Progresso', 'Aguardando', 'Backlog'].map(s => {
                return { name: s, value: activeTasks.filter(t => t.status === s).length };
            }).filter(d => d.value > 0);
            if (grouped.length > 0) {
                slide.addChart(pres.ChartType.bar, [{ name: 'Status', labels: grouped.map(g => g.name), values: grouped.map(g => g.value) }], { x: 0.5, y: 1.5, w: 12, h: 4, barDir: 'col', chartColors: ['6366f1'], valAxisLabelColor: 'ffffff', catAxisLabelColor: 'ffffff' });
            }
        }

        if (selectedModules.has('table_capacity')) {
            slide = pres.addSlide();
            slide.background = { color: "0f172a" };
            slide.addText("Capacidade da Equipe (Backlog Ativo)", { x: 0.5, y: 0.5, fontSize: 22, color: 'FFFFFF' });
            const capData = devs.map(d => {
                const h = tasks.filter(t => t.assignee === d.name && !isCompletedStatus(t.status)).reduce((acc, t) => acc + parseDuration(t.estimatedTime), 0);
                return [d.name, formatDuration(h), `${Math.ceil(h / 8)}d`];
            });
            slide.addTable([['Dev', 'Horas', 'Dias Est.'], ...capData] as any, { x: 0.5, y: 1.5, w: 12, color: 'cbd5e1', fill: { color: '1e293b' }, fontSize: 12, border: { type: 'solid', color: '334155', pt: 0.5 } });
        }

        if (selectedModules.has('chart_fte')) {
            slide = pres.addSlide();
            slide.background = { color: "0f172a" };
            slide.addText("Geração de Valor (FTE) por Área", { x: 0.5, y: 0.5, fontSize: 22, color: 'FFFFFF' });
            const fteMap: Record<string, number> = {};
            activeTasks.forEach(t => { const area = t.managementArea || 'N/A'; fteMap[area] = (fteMap[area] || 0) + (Number(t.fteValue) || 0); });
            const fteData = Object.entries(fteMap).map(([name, value]) => ({ name, value }));
            if (fteData.length > 0) {
                slide.addChart(pres.ChartType.bar, [{ name: 'FTE', labels: fteData.map(d => d.name), values: fteData.map(d => d.value) }], { x: 0.5, y: 1.5, w: 12, h: 4, barDir: 'bar', chartColors: ['10b981'], valAxisLabelColor: 'ffffff', catAxisLabelColor: 'ffffff' });
            }
        }

        pres.writeFile({ fileName: `Nexus_Apresentacao_${Date.now()}.pptx` });
    };

    const handleGenerateKey = () => { const key = StorageService.generateApiKey(); setApiKey(key); };
    const powerBiUrl = useMemo(() => { if (!apiKey) return ''; return `${window.location.origin}${window.location.pathname}#/powerbi-data?key=${apiKey}`; }, [apiKey]);
    const copyToClipboard = () => { if (powerBiUrl) { navigator.clipboard.writeText(powerBiUrl); alert('URL copiada para a área de transferência!'); } };

    const exportOptions = [
        { id: 'envios_custos', label: 'Demandas de Envio & Custos (Agendamentos)', cat: 'Operacional', icon: <IconClock className="w-4 h-4" /> },
        { id: 'general', label: 'Base Geral de Demandas', cat: 'Operacional', icon: <IconList className="w-4 h-4" /> },
        { id: 'backlog', label: 'Relatório de Backlog', cat: 'Operacional', icon: <IconClock className="w-4 h-4" /> },
        { id: 'robots', label: 'Inventário de Robôs', cat: 'Operacional', icon: <IconRobot className="w-4 h-4" /> },
        { id: 'capacity_table', label: 'Tabela de Capacidade', cat: 'Operacional', icon: <IconUsers className="w-4 h-4" /> },
        { id: 'esteira', label: 'Esteira Documental', cat: 'Operacional', icon: <IconDocument className="w-4 h-4" /> },
        { id: 'flow', label: 'Fluxo de Projetos / Fases', cat: 'Operacional', icon: <IconProject className="w-4 h-4" /> },
        { id: 'exec_summary', label: 'KPIs do Portfólio (Cards)', cat: 'Gerencial', icon: <IconChartBar className="w-4 h-4" /> },
        { id: 'chart_status', label: 'Gráfico: Status por Tipo', cat: 'Gerencial', icon: <IconChartBar className="w-4 h-4" /> },
        { id: 'chart_fte', label: 'Gráfico: FTE por Área', cat: 'Gerencial', icon: <IconChartBar className="w-4 h-4" /> },
        { id: 'table_capacity', label: 'Tabela: Carga da Equipe', cat: 'Gerencial', icon: <IconUsers className="w-4 h-4" /> },
    ];

    // Catálogo completo de Opções de Relatório para Baixar (10 opções com a nova opção de Envios e Custos)
    const reportDownloadOptions = [
        {
            id: 'envios_custos',
            title: 'Demandas de Envio & Custos',
            subtitle: 'Agendamentos de Execução com Gestão Financeira',
            badge: 'NOVA OPÇÃO',
            badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
            cardBorder: 'border-2 border-amber-500/60 bg-gradient-to-br from-amber-950/25 via-slate-900 to-amber-950/40 shadow-xl shadow-amber-950/30',
            icon: '💰',
            description: 'Relatório dedicado ao controle de volumetria de disparos, custos totais apurados, custo unitário por envio e faturamento dos agendamentos de execução.',
            stats: [
                { label: 'Agendamentos', value: `${schedulingTasks.length}` },
                { label: 'Total de Envios', value: totalDispatches.toLocaleString('pt-BR') },
                { label: 'Custo Total', value: `R$ ${totalCost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` }
            ],
            actions: [
                { label: 'Baixar em Excel (.xlsx)', onClick: handleExportSchedulingExcel, variant: 'primary', icon: <IconDownload className="w-4 h-4" /> },
                { label: 'Baixar em CSV', onClick: handleExportSchedulingCSV, variant: 'secondary', icon: <IconDocument className="w-4 h-4" /> }
            ],
            isNew: true
        },
        {
            id: 'consolidado',
            title: 'Relatório Semanal Consolidado',
            subtitle: 'Dossiê Executivo de Gestão (PPT + Excel)',
            badge: 'PACOTE COMPLETO',
            badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50',
            cardBorder: 'border border-emerald-500/40 bg-slate-900/80 hover:border-emerald-500/70',
            icon: '📑',
            description: 'Dossiê semanal completo contendo visão executiva de indicadores, base de projetos, esteira documental, fluxo de fases, robôs e demandas de envio.',
            stats: [
                { label: 'Demandas Ativas', value: `${tasks.filter(t => !isCompletedStatus(t.status)).length}` },
                { label: 'Robôs Catalogados', value: `${robots.length}` },
                { label: 'Formato', value: 'PPTX + XLSX' }
            ],
            actions: [
                { label: 'Exportar Report Semanal (PPT + Excel)', onClick: handleConsolidatedExport, variant: 'success', icon: <IconDownload className="w-4 h-4" /> }
            ],
            isNew: false
        },
        {
            id: 'geral',
            title: 'Base Geral de Demandas',
            subtitle: 'Todas as Demandas Cadastradas no Sistema',
            badge: 'EXCEL (.XLSX)',
            badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/50',
            cardBorder: 'border border-indigo-500/40 bg-slate-900/80 hover:border-indigo-500/70',
            icon: '📋',
            description: 'Planilha tabular completa com todas as tarefas cadastradas (Incidentes, Melhorias, Novas Automações, Agendamentos e Demandas Internas), campos, datas e horas.',
            stats: [
                { label: 'Total Registros', value: `${tasks.length}` },
                { label: 'Completas', value: `${tasks.filter(t => isCompletedStatus(t.status)).length}` },
                { label: 'Em Andamento', value: `${tasks.filter(t => !isCompletedStatus(t.status)).length}` }
            ],
            actions: [
                { label: 'Baixar Base Geral (.xlsx)', onClick: handleExportBaseGeralExcel, variant: 'outline', icon: <IconDownload className="w-4 h-4" /> }
            ],
            isNew: false
        },
        {
            id: 'backlog',
            title: 'Relatório de Backlog Ativo',
            subtitle: 'Fila Operacional e Demandas Pendentes',
            badge: 'EXCEL (.XLSX)',
            badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/50',
            cardBorder: 'border border-sky-500/40 bg-slate-900/80 hover:border-sky-500/70',
            icon: '⏱️',
            description: 'Demandas em fila, pendentes ou aguardando aprovação, estruturadas com prioridades, prazos previstos e desenvolvedores designados.',
            stats: [
                { label: 'Demandas Backlog', value: `${tasks.filter(t => !isCompletedStatus(t.status) && !isCancelledStatus(t.status)).length}` },
                { label: 'Críticas', value: `${tasks.filter(t => !isCompletedStatus(t.status) && String(t.priority || '').includes('1')).length}` },
                { label: 'Não Atribuídas', value: `${tasks.filter(t => !isCompletedStatus(t.status) && !t.assignee).length}` }
            ],
            actions: [
                { label: 'Baixar Backlog (.xlsx)', onClick: handleExportBacklogExcel, variant: 'outline', icon: <IconDownload className="w-4 h-4" /> }
            ],
            isNew: false
        },
        {
            id: 'robos',
            title: 'Inventário de Robôs (RPA)',
            subtitle: 'Catálogo de Automações e Retorno FTE',
            badge: 'EXCEL (.XLSX)',
            badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/50',
            cardBorder: 'border border-purple-500/40 bg-slate-900/80 hover:border-purple-500/70',
            icon: '🤖',
            description: 'Inventário de robôs da empresa com status (Ativo/Desativo), área demandante, desenvolvedor responsável, pasta de repositório e FTE gerado.',
            stats: [
                { label: 'Robôs Totais', value: `${robots.length}` },
                { label: 'Ativos', value: `${robots.filter(r => r.status === 'ATIVO').length}` },
                { label: 'FTE Acumulado', value: `${robots.reduce((acc, r) => acc + (Number(r.fte) || 0), 0).toFixed(2)}` }
            ],
            actions: [
                { label: 'Baixar Inventário Robôs (.xlsx)', onClick: handleExportRobotsExcel, variant: 'outline', icon: <IconDownload className="w-4 h-4" /> }
            ],
            isNew: false
        },
        {
            id: 'capacity',
            title: 'Capacidade & Carga da Equipe',
            subtitle: 'Distribuição de Esforço por Desenvolvedor',
            badge: 'EXCEL (.XLSX)',
            badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50',
            cardBorder: 'border border-cyan-500/40 bg-slate-900/80 hover:border-cyan-500/70',
            icon: '👥',
            description: 'Análise de alocação horária, total de horas estimadas em aberto, dias úteis de trabalho e diagnóstico de carga por especialista.',
            stats: [
                { label: 'Desenvolvedores', value: `${devs.length}` },
                { label: 'Demandas em Carga', value: `${tasks.filter(t => !isCompletedStatus(t.status) && t.assignee).length}` },
                { label: 'Média de Horas', value: devs.length > 0 ? `${(tasks.filter(t => !isCompletedStatus(t.status)).reduce((s, t) => s + parseDuration(t.estimatedTime), 0) / devs.length).toFixed(0)}h` : '0h' }
            ],
            actions: [
                { label: 'Baixar Capacidade da Equipe (.xlsx)', onClick: handleExportCapacityExcel, variant: 'outline', icon: <IconDownload className="w-4 h-4" /> }
            ],
            isNew: false
        },
        {
            id: 'esteira',
            title: 'Esteira Documental de Projetos',
            subtitle: 'Governança e Matriz de Artefatos',
            badge: 'EXCEL (.XLSX)',
            badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-500/50',
            cardBorder: 'border border-blue-500/40 bg-slate-900/80 hover:border-blue-500/70',
            icon: '📂',
            description: 'Matriz de conformidade dos documentos obrigatórios da esteira (PDD, SDD, Homologação QA, DoD, Go Live) para todos os projetos ativos.',
            stats: [
                { label: 'Projetos em Esteira', value: `${tasks.filter(t => t.type === 'Melhoria' || t.type === 'Nova Automação').length}` },
                { label: 'Docs Obrigatórios', value: `${docsConfig.filter(d => d.active).length}` },
                { label: 'Tipo', value: 'Governança' }
            ],
            actions: [
                { label: 'Baixar Esteira Documental (.xlsx)', onClick: handleExportEsteiraExcel, variant: 'outline', icon: <IconDownload className="w-4 h-4" /> }
            ],
            isNew: false
        },
        {
            id: 'fluxo',
            title: 'Fluxo de Projetos e Fases',
            subtitle: 'Pipeline de Entrega (Assessment a Go Live)',
            badge: 'EXCEL (.XLSX)',
            badgeClass: 'bg-teal-500/20 text-teal-300 border-teal-500/50',
            cardBorder: 'border border-teal-500/40 bg-slate-900/80 hover:border-teal-500/70',
            icon: '🔄',
            description: 'Acompanhamento etapa por etapa do pipeline de projetos, registrando em qual fase cada iniciativa se encontra e o status de entrega.',
            stats: [
                { label: 'Fases no Pipeline', value: `${workflowConfig.length}` },
                { label: 'Projetos Mapeados', value: `${tasks.filter(t => t.type === 'Melhoria' || t.type === 'Nova Automação').length}` },
                { label: 'Status', value: 'Faseamento' }
            ],
            actions: [
                { label: 'Baixar Fluxo de Fases (.xlsx)', onClick: handleExportFluxoExcel, variant: 'outline', icon: <IconDownload className="w-4 h-4" /> }
            ],
            isNew: false
        },
        {
            id: 'pmo',
            title: 'Fila Estratégica & Riscos PMO',
            subtitle: 'Priorização, Gargalos e Impedimentos',
            badge: 'EXCEL (.XLSX)',
            badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/50',
            cardBorder: 'border border-rose-500/40 bg-slate-900/80 hover:border-rose-500/70',
            icon: '🎯',
            description: 'Visão analítica de projetos prioritários, identificação de bloqueios (blockers), alocação de capacidade e datas estimadas de término.',
            stats: [
                { label: 'Fila Priorizada', value: `${tasks.filter(t => !isCompletedStatus(t.status)).length}` },
                { label: 'Com Impedimento', value: `${tasks.filter(t => t.blocker && !isCompletedStatus(t.status)).length}` },
                { label: 'Foco', value: 'PMO / Gestão' }
            ],
            actions: [
                { label: 'Baixar Fila & Riscos (.xlsx)', onClick: handleExportPmoQueueExcel, variant: 'outline', icon: <IconDownload className="w-4 h-4" /> }
            ],
            isNew: false
        },
        {
            id: 'pptx',
            title: 'Apresentação Executiva do Portfólio',
            subtitle: 'Deck Corporativo em Slides para Diretoria',
            badge: 'POWERPOINT (.PPTX)',
            badgeClass: 'bg-orange-500/20 text-orange-300 border-orange-500/50',
            cardBorder: 'border border-orange-500/40 bg-slate-900/80 hover:border-orange-500/70',
            icon: '📽️',
            description: 'Apresentação em slides 16:9 widescreen pronta para comitês e reuniões, com cards de volume, distribuição por status e alocação.',
            stats: [
                { label: 'Formato', value: 'Widescreen 16:9' },
                { label: 'Tema', value: 'Dark Corporativo' },
                { label: 'Conteúdo', value: 'Visual & Gráficos' }
            ],
            actions: [
                { label: 'Baixar Apresentação (.pptx)', onClick: handleExportPPTXOnly, variant: 'outline', icon: <IconDownload className="w-4 h-4" /> }
            ],
            isNew: false
        }
    ];

    return (
        <div className="space-y-6 pb-20 animate-fade-in">
            {/* HEADER PRINCIPAL DA CENTRAL DE RELATÓRIOS */}
            <div className="bg-slate-800 p-6 rounded-2xl border border-slate-700 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shadow-xl">
                <div>
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
                            <IconDocument className="w-6 h-6" />
                        </div>
                        <div>
                            <h2 className="text-2xl font-bold text-white tracking-tight">Central de Relatórios</h2>
                            <p className="text-sm text-slate-400">Extração de relatórios gerenciais, operacionais, acompanhamento de custos e integrações.</p>
                        </div>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <Button onClick={handleConsolidatedExport} variant="success" className="py-2.5 px-4 text-xs font-bold flex items-center gap-2 shadow-lg">
                        <IconDownload className="w-4 h-4" /> Exportar Report Semanal (PPT + Excel)
                    </Button>
                    <button
                        onClick={handleExportSchedulingExcel}
                        className="py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-2 transition-all shadow-md shadow-amber-950/60 cursor-pointer"
                        title="Baixar planilha com a nova opção de Relatório de Envios & Custos"
                    >
                        <span>💰</span> Baixar Relatório de Envios (.xlsx)
                    </button>
                </div>
            </div>

            {/* BARRA DE NAVEGAÇÃO INTERNA ENTRE SEÇÕES DE RELATÓRIO */}
            <div className="flex flex-wrap items-center gap-2 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-800 shadow-md">
                <button
                    onClick={() => setActiveReportTab('downloads')}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        activeReportTab === 'downloads'
                            ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-950/60'
                            : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                    }`}
                >
                    <span>📥</span>
                    <span>Opções de Relatórios para Baixar</span>
                    <span className="text-[10px] bg-slate-950/80 px-2 py-0.5 rounded-full font-mono text-amber-300 border border-amber-500/40 font-bold">
                        10 Opções
                    </span>
                </button>

                <button
                    onClick={() => setActiveReportTab('envios_custos')}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        activeReportTab === 'envios_custos'
                            ? 'bg-amber-600 text-white shadow-lg shadow-amber-950/60'
                            : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                    }`}
                >
                    <span>📊</span>
                    <span>Painel de Demandas de Envio & Custos (Key User)</span>
                    <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded uppercase font-bold">
                        Gestão
                    </span>
                </button>

                <button
                    onClick={() => setActiveReportTab('custom')}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        activeReportTab === 'custom'
                            ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950/60'
                            : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                    }`}
                >
                    <span>🛠️</span>
                    <span>Relatório Personalizado & Power BI</span>
                </button>

                <button
                    onClick={() => setActiveReportTab('all')}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ml-auto ${
                        activeReportTab === 'all'
                            ? 'bg-slate-700 text-white shadow-md'
                            : 'text-slate-500 hover:text-slate-300'
                    }`}
                >
                    <span>🌐</span>
                    <span>Exibir Tudo na Mesma Tela</span>
                </button>
            </div>

            {(activeReportTab === 'downloads' || activeReportTab === 'all') && (
            <HubRpas tasks={tasks} phases={workflowConfig} devs={devs} />
          )}

          {/* SEÇÃO PRINCIPAL: OPÇÕES DE RELATÓRIO PARA BAIXAR (TODOS OS 10 RELATÓRIOS EXISTENTES + NOVA OPÇÃO DE ENVIOS & CUSTOS) */}
            {(activeReportTab === 'downloads' || activeReportTab === 'all') && (
                <div className="space-y-4">
                    <div className="bg-slate-850/80 p-4 rounded-xl border border-slate-750 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                        <div>
                            <h3 className="text-lg font-bold text-white flex items-center gap-2">
                                <span>📥</span> Opções de Relatórios Disponíveis para Download
                            </h3>
                            <p className="text-xs text-slate-400">
                                Selecione qualquer um dos 10 relatórios abaixo para baixar imediatamente em Excel (.xlsx), CSV ou PowerPoint (.pptx).
                            </p>
                        </div>
                        <span className="text-xs font-mono text-emerald-400 bg-slate-900 border border-slate-700 px-3 py-1.5 rounded-lg">
                            ✓ Todos os relatórios preservados + Nova opção adicionada
                        </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                        {reportDownloadOptions.map((rep) => (
                            <div
                                key={rep.id}
                                className={`rounded-2xl p-5 flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 ${rep.cardBorder}`}
                            >
                                <div className="space-y-3">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-xl shadow-inner">
                                                {rep.icon}
                                            </div>
                                            <div>
                                                <h4 className="font-bold text-white text-sm leading-tight">{rep.title}</h4>
                                                <p className="text-[11px] text-slate-400">{rep.subtitle}</p>
                                            </div>
                                        </div>
                                        <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border whitespace-nowrap ${rep.badgeClass}`}>
                                            {rep.badge}
                                        </span>
                                    </div>

                                    <p className="text-xs text-slate-300 leading-relaxed min-h-[48px]">
                                        {rep.description}
                                    </p>

                                    {/* Stats Grid */}
                                    <div className="bg-slate-950/70 p-2 rounded-xl border border-slate-800 grid grid-cols-3 gap-2 text-center">
                                        {rep.stats.map((st, i) => (
                                            <div key={i} className="min-w-0">
                                                <div className="text-[10px] text-slate-400 truncate">{st.label}</div>
                                                <div className="text-xs font-bold text-white font-mono truncate">{st.value}</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Download Actions */}
                                <div className="pt-4 border-t border-slate-800/80 flex flex-wrap gap-2 mt-4">
                                    {rep.actions.map((act, i) => {
                                        if (act.variant === 'primary') {
                                            return (
                                                <button
                                                    key={i}
                                                    onClick={act.onClick}
                                                    className="flex-1 min-w-[120px] py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-amber-950/60 cursor-pointer transition-all"
                                                >
                                                    {act.icon}
                                                    <span>{act.label}</span>
                                                </button>
                                            );
                                        }
                                        if (act.variant === 'success') {
                                            return (
                                                <button
                                                    key={i}
                                                    onClick={act.onClick}
                                                    className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-emerald-950/60 cursor-pointer transition-all"
                                                >
                                                    {act.icon}
                                                    <span>{act.label}</span>
                                                </button>
                                            );
                                        }
                                        if (act.variant === 'secondary') {
                                            return (
                                                <button
                                                    key={i}
                                                    onClick={act.onClick}
                                                    className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                                                >
                                                    {act.icon}
                                                    <span>{act.label}</span>
                                                </button>
                                            );
                                        }
                                        return (
                                            <button
                                                key={i}
                                                onClick={act.onClick}
                                                className="w-full py-2.5 px-3 rounded-xl bg-slate-800/90 hover:bg-indigo-600 hover:border-indigo-500 text-slate-200 hover:text-white border border-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-sm"
                                            >
                                                {act.icon}
                                                <span>{act.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* SEÇÃO CONSTRUTOR PERSONALIZADO & INTEGRAÇÃO POWER BI */}
            {(activeReportTab === 'custom' || activeReportTab === 'all') && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 pt-2">
                    {/* Coluna 1: Relatório Personalizado (Excel e PowerPoint) */}
                    <div className="lg:col-span-2 space-y-6">
                        <Card className="border-indigo-500/30 bg-indigo-900/5">
                            <div className="flex justify-between items-center mb-6">
                                <div>
                                    <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                        <IconDocument className="w-6 h-6 text-indigo-400" /> Montar Relatório Personalizado
                                    </h3>
                                    <p className="text-xs text-slate-400 mt-1">
                                        Selecione os módulos desejados para exportar em planilha Excel (.xlsx) combinada ou apresentação (.pptx).
                                    </p>
                                </div>
                                <div className="flex gap-2">
                                    <button onClick={() => setSelectedModules(new Set(exportOptions.map(o => o.id)))} className="text-xs text-indigo-400 hover:underline cursor-pointer">Selecionar Todos</button>
                                    <button onClick={() => setSelectedModules(new Set())} className="text-xs text-slate-500 hover:underline cursor-pointer">Limpar</button>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
                                <div>
                                    <h4 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Módulos Operacionais</h4>
                                    <div className="space-y-2">
                                        {exportOptions.filter(o => o.cat === 'Operacional').map(opt => (
                                            <label key={opt.id} className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-all ${
                                                opt.id === 'envios_custos'
                                                    ? (selectedModules.has(opt.id) ? 'bg-amber-600/15 border-amber-500/60 text-amber-200 ring-1 ring-amber-500/40' : 'bg-slate-900/50 border-amber-500/30 text-amber-300 hover:border-amber-400')
                                                    : (selectedModules.has(opt.id) ? 'bg-indigo-600/10 border-indigo-500/50 text-white' : 'bg-slate-900/50 border-slate-700 text-slate-400 hover:border-slate-600')
                                            }`}>
                                                <input type="checkbox" className="hidden" checked={selectedModules.has(opt.id)} onChange={() => toggleModule(opt.id)} />
                                                <div className={`w-5 h-5 rounded flex items-center justify-center border ${
                                                    selectedModules.has(opt.id) 
                                                        ? (opt.id === 'envios_custos' ? 'bg-amber-500 border-amber-500' : 'bg-indigo-500 border-indigo-500') 
                                                        : 'border-slate-600'
                                                }`}>
                                                    {selectedModules.has(opt.id) && <IconCheck className="w-3 h-3 text-white" />}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="text-sm font-medium flex items-center gap-1.5">
                                                        <span>{opt.label}</span>
                                                        {opt.id === 'envios_custos' && (
                                                            <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded font-bold uppercase">Novo</span>
                                                        )}
                                                    </div>
                                                </div>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                                <div>
                                    <h4 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Módulos Gerenciais (PPT)</h4>
                                    <div className="space-y-2">
                                        {exportOptions.filter(o => o.cat === 'Gerencial').map(opt => (
                                            <label key={opt.id} className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-all ${selectedModules.has(opt.id) ? 'bg-emerald-600/10 border-emerald-500/50 text-white' : 'bg-slate-900/50 border-slate-700 text-slate-400 hover:border-slate-600'}`}>
                                                <input type="checkbox" className="hidden" checked={selectedModules.has(opt.id)} onChange={() => toggleModule(opt.id)} />
                                                <div className={`w-5 h-5 rounded flex items-center justify-center border ${selectedModules.has(opt.id) ? 'bg-emerald-500 border-emerald-500' : 'border-slate-600'}`}>
                                                    {selectedModules.has(opt.id) && <IconCheck className="w-3 h-3 text-white" />}
                                                </div>
                                                <span className="text-sm font-medium">{opt.label}</span>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-wrap gap-4 pt-6 border-t border-slate-700">
                                <Button variant="success" onClick={handleCustomExportExcel} className="flex-1 min-w-[200px] py-3">
                                    <IconDownload className="w-5 h-5" /> Exportar para Excel (.xlsx)
                                </Button>
                                <Button variant="primary" onClick={handleCustomExportPPT} className="flex-1 min-w-[200px] py-3">
                                    <IconDownload className="w-5 h-5" /> Exportar para PowerPoint (.pptx)
                                </Button>
                            </div>
                        </Card>
                    </div>

                    {/* Coluna 2: Integração Power BI */}
                    <div className="space-y-6">
                        <Card className="border-yellow-500/30 bg-yellow-900/5">
                            <div className="flex justify-between items-start mb-4">
                                <div>
                                    <h4 className="font-bold text-white flex items-center gap-2">
                                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5 text-yellow-500"><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5m.75-9l3-3 2.148 2.148A12.061 12.061 0 0116.5 7.605" /></svg>
                                        Integração Power BI
                                    </h4>
                                    <p className="text-xs text-slate-400 mt-1">Sincronização em tempo real via endpoint JSON.</p>
                                </div>
                                <div className={`px-2 py-1 rounded text-xs font-bold uppercase ${apiKey ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-700 text-slate-400'}`}>{apiKey ? 'Ativo' : 'Inativo'}</div>
                            </div>
                            {apiKey ? (
                                <div className="space-y-3">
                                    <div className="bg-slate-900 border border-slate-700 rounded p-3 flex items-center justify-between">
                                        <code className="text-xs text-slate-300 font-mono break-all">{powerBiUrl}</code>
                                        <button onClick={copyToClipboard} className="ml-2 p-1 hover:bg-slate-700 rounded text-slate-400 hover:text-white cursor-pointer" title="Copiar URL">
                                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 011.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 00-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 01-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5" /></svg>
                                        </button>
                                    </div>
                                    <Button variant="warning" onClick={handleGenerateKey} className="w-full text-xs mt-2">Regerar Chave</Button>
                                </div>
                            ) : (
                                <Button variant="primary" onClick={handleGenerateKey} className="w-full">Gerar Chave de Acesso</Button>
                            )}
                        </Card>
                    </div>
                </div>
            )}

            {/* SEÇÃO 2: PAINEL DE GESTÃO E CONTROLE: DEMANDAS DE ENVIO E SEUS VALORES */}
            <div className="space-y-6 pt-4 border-t-2 border-slate-800">
                {/* Header Panel */}
                <div className="bg-gradient-to-br from-slate-800/90 via-slate-850 to-amber-950/30 p-6 rounded-2xl border-2 border-amber-500/40 shadow-2xl flex flex-col lg:flex-row justify-between items-start lg:items-center gap-5">
                    <div className="space-y-1.5">
                        <div className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 text-2xl shadow-md">
                                ⏱️
                            </div>
                            <div>
                                <div className="flex items-center gap-2.5 flex-wrap">
                                    <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                                        Painel de Gestão: Demandas de Envio & Custos
                                    </h3>
                                    <span className="text-xs bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                                        Controle Operacional & Financeiro
                                    </span>
                                </div>
                                <p className="text-xs sm:text-sm text-slate-300">
                                    Visão interativa para o Key User gerenciar e controlar as demandas de envio, seus custos e volumetria.
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
                        <button
                            onClick={handleNewSchedulingTask}
                            className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-2 transition-all shadow-md shadow-amber-950/60 cursor-pointer"
                        >
                            <IconPlus className="w-4 h-4" />
                            <span>Novo Agendamento</span>
                        </button>
                        <button
                            onClick={handleExportSchedulingExcel}
                            className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs flex items-center gap-2 transition-all shadow-md shadow-emerald-950/60 cursor-pointer"
                            title="Baixar planilha formatada com resumo e demandas"
                        >
                            <IconDownload className="w-4 h-4" />
                            <span>Baixar Excel</span>
                        </button>
                        <button
                            onClick={handleExportSchedulingCSV}
                            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs flex items-center gap-2 transition-all cursor-pointer"
                            title="Baixar arquivo CSV compatível com Power BI e planilhas"
                        >
                            <IconDocument className="w-4 h-4" />
                            <span>CSV</span>
                        </button>
                        {schedulingTasks.length === 0 && (
                            <button
                                onClick={handleSeedDemoScheduling}
                                className="px-3.5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-600 text-white font-bold text-xs flex items-center gap-2 transition-all cursor-pointer"
                                title="Inserir dados demonstrativos de agendamento para testar o relatório"
                            >
                                <span>⚡ Exemplos</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Executive KPI Cards (6 Cards) */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
                    {/* Total de Agendamentos */}
                    <div className="bg-slate-850/90 p-4 rounded-xl border border-slate-700/80 shadow-md">
                        <div className="flex items-center justify-between text-slate-400 mb-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider">Agendamentos</span>
                            <span className="text-amber-400">⏱️</span>
                        </div>
                        <div className="text-2xl font-black text-white font-mono">{schedulingTasks.length}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">demandas cadastradas</div>
                    </div>

                    {/* Demandas com Custo */}
                    <div className="bg-slate-850/90 p-4 rounded-xl border border-amber-600/40 shadow-md">
                        <div className="flex items-center justify-between text-amber-300 mb-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider">Com Custo</span>
                            <span>💰</span>
                        </div>
                        <div className="text-2xl font-black text-amber-400 font-mono">{costTasks.length}</div>
                        <div className="text-[10px] text-amber-200/80 mt-0.5">
                            {schedulingTasks.length > 0 ? `${Math.round((costTasks.length / schedulingTasks.length) * 100)}% das demandas` : '0%'}
                        </div>
                    </div>

                    {/* Demandas Sem Custo */}
                    <div className="bg-slate-850/90 p-4 rounded-xl border border-slate-700/80 shadow-md">
                        <div className="flex items-center justify-between text-slate-400 mb-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider">Sem Custo</span>
                            <span>🚫</span>
                        </div>
                        <div className="text-2xl font-black text-slate-300 font-mono">{noCostTasks.length}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">gratuitas / isentas</div>
                    </div>

                    {/* Volume Total de Envios */}
                    <div className="bg-slate-850/90 p-4 rounded-xl border border-sky-600/40 shadow-md">
                        <div className="flex items-center justify-between text-sky-300 mb-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider">Total Envios</span>
                            <span>🚀</span>
                        </div>
                        <div className="text-2xl font-black text-sky-400 font-mono truncate" title={totalDispatches.toLocaleString('pt-BR')}>
                            {totalDispatches.toLocaleString('pt-BR')}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">disparos acumulados</div>
                    </div>

                    {/* Custo Financeiro Total */}
                    <div className="bg-slate-850/90 p-4 rounded-xl border-2 border-emerald-500/50 shadow-md">
                        <div className="flex items-center justify-between text-emerald-300 mb-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider">Custo Total</span>
                            <span>💵</span>
                        </div>
                        <div className="text-xl sm:text-2xl font-black text-emerald-400 font-mono truncate" title={`R$ ${totalCost.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}>
                            R$ {totalCost.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        <div className="text-[10px] text-emerald-200/80 mt-0.5">valor total apurado</div>
                    </div>

                    {/* Custo Médio Unitário por Disparo */}
                    <div className="bg-slate-850/90 p-4 rounded-xl border border-indigo-600/40 shadow-md">
                        <div className="flex items-center justify-between text-indigo-300 mb-1">
                            <span className="text-[11px] font-bold uppercase tracking-wider">Custo / Envio</span>
                            <span>🏷️</span>
                        </div>
                        <div className="text-xl font-black text-indigo-300 font-mono truncate">
                            R$ {avgCostPerDispatch.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">média por disparo</div>
                    </div>
                </div>

                {/* Visual Analytics Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* 1. Ranking por Automação */}
                    <Card className="border-slate-700 bg-slate-900/60 p-5 space-y-4">
                        <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                            <h4 className="text-sm font-bold text-white flex items-center gap-2">
                                <span>🤖</span> Top Automações por Custo & Envios
                            </h4>
                            <span className="text-[10px] text-slate-400 font-mono">{automationBreakdown.length} agrupamentos</span>
                        </div>

                        {automationBreakdown.length === 0 ? (
                            <p className="text-xs text-slate-500 italic py-4 text-center">Nenhum dado cadastrado.</p>
                        ) : (
                            <div className="space-y-3 max-h-[260px] overflow-y-auto custom-scrollbar pr-1">
                                {automationBreakdown.slice(0, 5).map((auto, idx) => {
                                    const pct = totalCost > 0 ? (auto.cost / totalCost) * 100 : 0;
                                    return (
                                        <div key={idx} className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80 space-y-1.5">
                                            <div className="flex justify-between items-start text-xs gap-2">
                                                <span className="font-semibold text-slate-200 truncate" title={auto.name}>{auto.name}</span>
                                                <span className="font-mono font-bold text-emerald-400 whitespace-nowrap">
                                                    R$ {auto.cost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                                </span>
                                            </div>
                                            <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                                                <div className="bg-gradient-to-r from-amber-500 to-emerald-400 h-full rounded-full transition-all" style={{ width: `${Math.min(100, Math.max(5, pct))}%` }}></div>
                                            </div>
                                            <div className="flex justify-between items-center text-[10px] text-slate-400 font-mono">
                                                <span>🚀 {auto.dispatches.toLocaleString('pt-BR')} envios</span>
                                                <span>🏷️ R$ {auto.unitCost.toLocaleString('pt-BR', { minimumFractionDigits: 4 })} / un</span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </Card>

                    {/* 2. Status das Demandas de Envio */}
                    <Card className="border-slate-700 bg-slate-900/60 p-5 space-y-4">
                        <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                            <h4 className="text-sm font-bold text-white flex items-center gap-2">
                                <span>📊</span> Demandas por Status
                            </h4>
                            <span className="text-[10px] text-slate-400 font-mono">{statusBreakdown.length} estados</span>
                        </div>

                        {statusBreakdown.length === 0 ? (
                            <p className="text-xs text-slate-500 italic py-4 text-center">Nenhum dado cadastrado.</p>
                        ) : (
                            <div className="space-y-2.5 max-h-[260px] overflow-y-auto custom-scrollbar pr-1">
                                {statusBreakdown.map((s, idx) => (
                                    <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-xs">
                                        <div className="flex items-center gap-2">
                                            <span className={`w-2 h-2 rounded-full ${
                                                s.status === 'Concluído' || s.status === 'Fechado' ? 'bg-emerald-500' :
                                                s.status === 'Em Progresso' || s.status === 'Em Atendimento' ? 'bg-indigo-500' :
                                                s.status === 'Aguardando' || s.status === 'Pendente' ? 'bg-amber-500' : 'bg-slate-500'
                                            }`}></span>
                                            <span className="font-semibold text-slate-200">{s.status}</span>
                                            <span className="text-[10px] text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded font-mono">
                                                {s.count} {s.count === 1 ? 'demanda' : 'demandas'}
                                            </span>
                                        </div>
                                        <div className="text-right">
                                            <div className="font-mono font-bold text-emerald-400">
                                                R$ {s.cost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                            </div>
                                            <div className="text-[10px] text-slate-400 font-mono">
                                                {s.dispatches.toLocaleString('pt-BR')} envios
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>

                    {/* 3. Distribuição por Responsável */}
                    <Card className="border-slate-700 bg-slate-900/60 p-5 space-y-4">
                        <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                            <h4 className="text-sm font-bold text-white flex items-center gap-2">
                                <span>👥</span> Demandas por Responsável
                            </h4>
                            <span className="text-[10px] text-slate-400 font-mono">{devBreakdown.length} responsáveis</span>
                        </div>

                        {devBreakdown.length === 0 ? (
                            <p className="text-xs text-slate-500 italic py-4 text-center">Nenhum dado cadastrado.</p>
                        ) : (
                            <div className="space-y-2.5 max-h-[260px] overflow-y-auto custom-scrollbar pr-1">
                                {devBreakdown.map((d, idx) => (
                                    <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-xs">
                                        <div className="flex items-center gap-2">
                                            <div className="w-6 h-6 rounded-full bg-indigo-900/80 border border-indigo-700/60 flex items-center justify-center text-[10px] font-bold text-indigo-300">
                                                {d.dev.substring(0, 1).toUpperCase()}
                                            </div>
                                            <div>
                                                <div className="font-semibold text-slate-200">{d.dev}</div>
                                                <div className="text-[10px] text-slate-400">{d.count} agendamento(s)</div>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <div className="font-mono font-bold text-emerald-400">
                                                R$ {d.cost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                            </div>
                                            <div className="text-[10px] text-slate-400 font-mono">
                                                {d.dispatches.toLocaleString('pt-BR')} envios
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>
                </div>

                {/* Filter and Control Bar */}
                <Card className="border-slate-800 bg-slate-900/80 p-4 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        {/* Search */}
                        <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs">🔍</span>
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Buscar ID, demanda, robô..."
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-500 transition-all"
                            />
                        </div>

                        {/* Custo: Sim / Não / Todos */}
                        <div>
                            <select
                                value={costFilter}
                                onChange={(e) => setCostFilter(e.target.value as any)}
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500 transition-all cursor-pointer"
                            >
                                <option value="ALL">💰 Custo: Todos os Agendamentos</option>
                                <option value="WITH_COST">💰 Apenas com Custo (Sim)</option>
                                <option value="WITHOUT_COST">🚫 Sem Custo (Não)</option>
                            </select>
                        </div>

                        {/* Status */}
                        <div>
                            <select
                                value={statusFilter}
                                onChange={(e) => setStatusFilter(e.target.value)}
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500 transition-all cursor-pointer"
                            >
                                <option value="ALL">Status: Todos</option>
                                {STATUSES.map(s => (
                                    <option key={s} value={s}>{s}</option>
                                ))}
                            </select>
                        </div>

                        {/* Responsável */}
                        <div>
                            <select
                                value={devFilter}
                                onChange={(e) => setDevFilter(e.target.value)}
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500 transition-all cursor-pointer"
                            >
                                <option value="ALL">Responsável: Todos</option>
                                <option value="Não Atribuído">Não Atribuído</option>
                                {devs.map(d => (
                                    <option key={d.id} value={d.name}>{d.name}</option>
                                ))}
                            </select>
                        </div>

                        {/* Ordenação */}
                        <div>
                            <select
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value as any)}
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500 transition-all cursor-pointer"
                            >
                                <option value="cost_desc">Ordenar: Maior Custo (R$)</option>
                                <option value="dispatch_desc">Ordenar: Maior Volume de Envios</option>
                                <option value="unit_cost_desc">Ordenar: Maior Custo Unitário</option>
                                <option value="recent">Ordenar: Mais Recentes</option>
                                <option value="id">Ordenar: Chamado / ID</option>
                            </select>
                        </div>
                    </div>

                    {/* Filter Status Tag & Reset */}
                    <div className="flex flex-wrap items-center justify-between text-xs text-slate-400 pt-1 border-t border-slate-800/80">
                        <div>
                            Exibindo <span className="text-white font-bold">{filteredSchedulingTasks.length}</span> de <span className="text-white font-bold">{schedulingTasks.length}</span> agendamentos encontrados
                        </div>
                        {(searchQuery || costFilter !== 'ALL' || statusFilter !== 'ALL' || devFilter !== 'ALL') && (
                            <button
                                onClick={() => {
                                    setSearchQuery('');
                                    setCostFilter('ALL');
                                    setStatusFilter('ALL');
                                    setDevFilter('ALL');
                                }}
                                className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                            >
                                Limpar Filtros
                            </button>
                        )}
                    </div>
                </Card>

                {/* Interactive Table of Demands */}
                <Card className="border-slate-800 bg-slate-900/90 overflow-hidden shadow-2xl">
                    <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-slate-850/50">
                        <div>
                            <h4 className="text-base font-bold text-white flex items-center gap-2">
                                <span>📋</span> Demandas de Envio e Seus Valores
                            </h4>
                            <p className="text-xs text-slate-400">
                                Clique em &quot;Editar&quot; em qualquer linha para abrir o formulário e ajustar a quantidade de envios ou o valor.
                            </p>
                        </div>
                        <span className="text-xs bg-slate-800 text-slate-300 border border-slate-700 px-2.5 py-1 rounded-lg font-mono">
                            Total: R$ {filteredTotalCost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </span>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="border-b border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-slate-950/70">
                                    <th className="py-3 px-4">Chamado (ID)</th>
                                    <th className="py-3 px-4">Demanda / Automação</th>
                                    <th className="py-3 px-4 text-center">Houve Custo?</th>
                                    <th className="py-3 px-4 text-right">Qtd. Envios</th>
                                    <th className="py-3 px-4 text-right">Valor Custo (R$)</th>
                                    <th className="py-3 px-4 text-right">Custo / Envio</th>
                                    <th className="py-3 px-4">Responsável</th>
                                    <th className="py-3 px-4">Status</th>
                                    <th className="py-3 px-4">Data</th>
                                    <th className="py-3 px-4 text-center">Ações</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-850 text-slate-200">
                                {filteredSchedulingTasks.length === 0 ? (
                                    <tr>
                                        <td colSpan={10} className="py-12 text-center text-slate-500">
                                            <div className="flex flex-col items-center justify-center space-y-3">
                                                <span className="text-3xl">📭</span>
                                                <p className="text-sm font-semibold text-slate-300">
                                                    Nenhuma demanda de Agendamento de Execução encontrada para os filtros selecionados.
                                                </p>
                                                <p className="text-xs text-slate-500 max-w-md">
                                                    Cadastre uma nova demanda informando se houve custo e os envios, ou clique em &quot;Limpar Filtros&quot;.
                                                </p>
                                                <button
                                                    onClick={handleNewSchedulingTask}
                                                    className="mt-2 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl font-bold text-xs cursor-pointer shadow-md"
                                                >
                                                    + Cadastrar Agendamento
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    filteredSchedulingTasks.map((task) => {
                                        const disp = Number(task.dispatchCount) || 0;
                                        const cost = Number(task.costValue) || 0;
                                        const unit = disp > 0 && cost > 0 ? (cost / disp) : 0;
                                        return (
                                            <tr key={task.id} className="hover:bg-slate-800/40 transition-colors group">
                                                <td className="py-3 px-4 font-mono font-bold text-amber-300 whitespace-nowrap">
                                                    {task.id}
                                                </td>
                                                <td className="py-3 px-4">
                                                    <div className="font-semibold text-slate-100 group-hover:text-amber-200 transition-colors">
                                                        {task.summary}
                                                    </div>
                                                    {(task.automationName || task.category) && (
                                                        <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1 font-mono">
                                                            <span>🤖</span>
                                                            <span>{task.automationName || task.category}</span>
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="py-3 px-4 text-center whitespace-nowrap">
                                                    {task.hasCost ? (
                                                        <span className="bg-amber-950/80 border border-amber-500/60 text-amber-300 px-2 py-0.5 rounded-full font-bold text-[10px]">
                                                            💰 Sim (Com Custo)
                                                        </span>
                                                    ) : task.hasCost === false ? (
                                                        <span className="bg-slate-800 text-slate-400 border border-slate-700 px-2 py-0.5 rounded-full font-semibold text-[10px]">
                                                            🚫 Não (Sem Custo)
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-500 text-[10px] italic">Não informado</span>
                                                    )}
                                                </td>
                                                <td className="py-3 px-4 text-right font-mono font-bold text-sky-300 whitespace-nowrap">
                                                    {disp > 0 ? disp.toLocaleString('pt-BR') : '-'}
                                                </td>
                                                <td className="py-3 px-4 text-right font-mono font-bold text-emerald-400 whitespace-nowrap">
                                                    {cost > 0 ? `R$ ${cost.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : (task.hasCost === false ? 'R$ 0,00' : '-')}
                                                </td>
                                                <td className="py-3 px-4 text-right font-mono text-indigo-300 whitespace-nowrap text-[11px]">
                                                    {disp > 0 && cost > 0 ? `R$ ${unit.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}` : '-'}
                                                </td>
                                                <td className="py-3 px-4 whitespace-nowrap text-slate-300">
                                                    {task.assignee || <span className="text-slate-500 italic">Não Atribuído</span>}
                                                </td>
                                                <td className="py-3 px-4 whitespace-nowrap">
                                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                                        task.status === 'Concluído' || task.status === 'Fechado'
                                                            ? 'bg-emerald-950/80 text-emerald-300 border-emerald-600/50'
                                                            : task.status === 'Em Progresso' || task.status === 'Em Atendimento'
                                                            ? 'bg-indigo-950/80 text-indigo-300 border-indigo-600/50'
                                                            : task.status === 'Pendente' || task.status === 'Aguardando'
                                                            ? 'bg-amber-950/80 text-amber-300 border-amber-600/50'
                                                            : 'bg-slate-800 text-slate-300 border-slate-700'
                                                    }`}>
                                                        {task.status}
                                                    </span>
                                                </td>
                                                <td className="py-3 px-4 whitespace-nowrap text-slate-400 font-mono text-[11px]">
                                                    {task.createdAt ? new Date(task.createdAt).toLocaleDateString('pt-BR') : '-'}
                                                </td>
                                                <td className="py-3 px-4 text-center whitespace-nowrap">
                                                    <button
                                                        onClick={() => onEditTask && onEditTask(task)}
                                                        className="px-2.5 py-1 bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white border border-amber-500/40 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 mx-auto"
                                                        title="Editar demanda, envios ou valor"
                                                    >
                                                        <IconPencil className="w-3 h-3" />
                                                        <span>Editar</span>
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>

                            {/* Totals Summary Footer */}
                            {filteredSchedulingTasks.length > 0 && (
                                <tfoot>
                                    <tr className="bg-slate-950 border-t-2 border-slate-700 text-white font-bold text-xs">
                                        <td className="py-3 px-4 font-mono text-amber-400 uppercase">Totais</td>
                                        <td className="py-3 px-4 text-slate-300">
                                            {filteredSchedulingTasks.length} {filteredSchedulingTasks.length === 1 ? 'demanda filtrada' : 'demandas filtradas'}
                                        </td>
                                        <td className="py-3 px-4 text-center font-mono text-amber-300">
                                            {filteredSchedulingTasks.filter(t => t.hasCost).length} com custo
                                        </td>
                                        <td className="py-3 px-4 text-right font-mono text-sky-400">
                                            {filteredTotalDispatches.toLocaleString('pt-BR')} envios
                                        </td>
                                        <td className="py-3 px-4 text-right font-mono text-emerald-400 text-sm">
                                            R$ {filteredTotalCost.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-3 px-4 text-right font-mono text-indigo-300">
                                            R$ {filteredAvgUnit.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}
                                        </td>
                                        <td colSpan={4} className="py-3 px-4 text-right text-slate-400 text-[11px] font-normal italic">
                                            Totais dinâmicos conforme filtros aplicados
                                        </td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                </Card>
            </div>
        </div>
    );
};

const RobotManagementView = ({ robots, setRobots }: { robots: Robot[], setRobots: any }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('Todos');
    const [areaFilter, setAreaFilter] = useState('Todas');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingRobot, setEditingRobot] = useState<Robot | null>(null);
    const [file, setFile] = useState<File | null>(null);
    const areas = useMemo(() => { const unique = new Set(robots.map(r => r.area).filter(Boolean)); return ['Todas', ...Array.from(unique).sort()]; }, [robots]);
    const statuses = ['Todos', 'ATIVO', 'DESATIVO', 'EM DESENVOLVIMENTO'];
    const filteredRobots = useMemo(() => { return robots.filter(r => { const matchSearch = r.name.toLowerCase().includes(searchTerm.toLowerCase()) || r.developer.toLowerCase().includes(searchTerm.toLowerCase()) || r.area.toLowerCase().includes(searchTerm.toLowerCase()); const matchStatus = statusFilter === 'Todos' || r.status === statusFilter; const matchArea = areaFilter === 'Todas' || r.area === areaFilter; return matchSearch && matchStatus && matchArea; }); }, [robots, searchTerm, statusFilter, areaFilter]);
    const statusData = useMemo(() => { const counts: Record<string, number> = {}; filteredRobots.forEach(r => { counts[r.status] = (counts[r.status] || 0) + 1; }); return Object.entries(counts).map(([name, value]) => ({ name, value })); }, [filteredRobots]);
    const areaData = useMemo(() => { const counts: Record<string, number> = {}; filteredRobots.forEach(r => { counts[r.area] = (counts[r.area] || 0) + 1; }); return Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a,b) => b.value - a.value); }, [filteredRobots]);
    const [robotFeedback, setRobotFeedback] = useState<string | null>(null);
    const handleFileUpload = async () => { 
      if (!file) return; 
      try { 
        const newRobots = await ExcelService.parseRobotFile(file); 
        const currentNames = new Set(robots.map(r => r.name.toLowerCase()));
        const toAdd = newRobots.filter(r => !currentNames.has(r.name.toLowerCase()));
        const merged = [...robots, ...toAdd]; 
        setRobots(merged); 
        StorageService.saveRobots(merged); 
        setRobotFeedback(`✔ ${newRobots.length} robôs identificados (${toAdd.length} novos cadastrados)!`); 
        setFile(null); 
        setTimeout(() => setRobotFeedback(null), 3000);
      } catch (e) { 
        setRobotFeedback('❌ Erro ao importar planilha de robôs.'); 
        setTimeout(() => setRobotFeedback(null), 3000);
      } 
    };
    const handleSaveRobot = (robot: Robot) => { if (editingRobot) { const updated = robots.map(r => r.id === robot.id ? robot : r); setRobots(updated); StorageService.saveRobots(updated); } else { const newRobot = { ...robot, id: `rpa-${Date.now()}` }; const updated = [...robots, newRobot]; setRobots(updated); StorageService.saveRobots(updated); } setIsModalOpen(false); setEditingRobot(null); };
    const handleDeleteRobot = (id: string) => { if (window.confirm('Tem certeza que deseja excluir este robô?')) { const updated = robots.filter(r => r.id !== id); setRobots(updated); StorageService.saveRobots(updated); } };
    const handleExport = () => { const ws = XLSX.utils.json_to_sheet(filteredRobots.map(r => ({ 'NOME DO ROBÔ': r.name, 'PASTA QUE ESTÁ ARMAZENADO': r.folder, 'SITUAÇÃO': r.status, 'DESENVOLVEDOR': r.developer, 'OWNERS': r.owners, 'ÁREA': r.area, 'FTE': r.fte || 0, 'CHAMADO': r.ticketNumber || '' }))); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Robôs"); XLSX.writeFile(wb, "Nexus_Robots_Base.xlsx"); };
    return (<div className="space-y-6 h-full flex flex-col pb-20">
      {robotFeedback && (
        <div className="p-3 bg-emerald-950/80 border border-emerald-500 text-emerald-300 rounded-xl text-xs font-semibold flex items-center gap-2">
          <IconCheck className="w-4 h-4 text-emerald-400" />
          <span>{robotFeedback}</span>
        </div>
      )}
      <div className="flex flex-col xl:flex-row justify-between xl:items-center gap-4 bg-slate-800 p-4 rounded-xl border border-slate-700"><div><h2 className="text-xl font-bold text-white">Gestão de RPAs</h2><p className="text-sm text-slate-400">Base de conhecimento e status dos robôs</p></div><div className="flex gap-2 items-center flex-wrap"><div className="flex items-center gap-2 bg-slate-900 border border-slate-600 rounded-xl px-2.5 h-9"><input type="file" id="robotUpload" className="hidden" accept=".xlsx, .xls, .csv" onChange={(e) => setFile(e.target.files?.[0] || null)} /><label htmlFor="robotUpload" className="text-xs text-slate-400 cursor-pointer hover:text-white py-1.5 px-1 truncate max-w-[140px]">{file ? file.name : 'Selecionar Planilha...'}</label>{file && <button onClick={handleFileUpload} className="text-xs text-emerald-400 font-bold hover:underline px-2 cursor-pointer">Importar</button>}</div><Button variant="secondary" onClick={handleExport} className="h-9 px-3 text-xs"><IconDownload className="w-4 h-4 text-slate-300" /> Exportar</Button><Button variant="primary" onClick={() => { setEditingRobot(null); setIsModalOpen(true); }} className="h-9 px-3 text-xs font-bold"><IconPlus className="w-4 h-4" /> Novo Robô</Button></div></div><div className="grid grid-cols-1 md:grid-cols-2 gap-6"><Card className="h-64 flex flex-col"><h3 className="text-sm font-bold text-slate-300 mb-2">Distribuição por Status</h3><div className="flex-1"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={statusData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} label>{statusData.map((entry, index) => <Cell key={index} fill={entry.name === 'ATIVO' ? '#10b981' : entry.name === 'DESATIVO' ? '#f43f5e' : '#f59e0b'} />)}</Pie><Tooltip contentStyle={{ backgroundColor: '#1e293b' }} /><Legend layout="vertical" verticalAlign="middle" align="right" wrapperStyle={{fontSize:'10px'}} /></PieChart></ResponsiveContainer></div></Card><Card className="h-64 flex flex-col"><h3 className="text-sm font-bold text-slate-300 mb-2">Robôs por Área</h3><div className="flex-1"><ResponsiveContainer width="100%" height="100%"><BarChart data={areaData} layout="vertical" margin={{ left: 20 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#334155" /><XAxis type="number" stroke="#94a3b8" hide /><YAxis type="category" dataKey="name" stroke="#94a3b8" width={100} tick={{fontSize: 10}} /><Tooltip contentStyle={{ backgroundColor: '#1e293b' }} /><Bar dataKey="value" fill="#6366f1" radius={[0, 4, 4, 0]} barSize={20}><LabelList dataKey="value" position="right" fill="#fff" fontSize={10} /></Bar></BarChart></ResponsiveContainer></div></Card></div><div className="flex flex-col md:flex-row gap-4 bg-slate-800 p-4 rounded-xl border border-slate-700"><div className="relative flex-1"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" /></svg><input type="text" placeholder="Buscar robô..." className="w-full bg-slate-900 border border-slate-600 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} /></div><select className="bg-slate-900 border border-slate-600 rounded px-3 py-2 text-sm text-slate-200 outline-none" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>{statuses.map(s => <option key={s} value={s}>{s === 'Todos' ? 'Status: Todos' : s}</option>)}</select><select className="bg-slate-900 border border-slate-600 rounded px-3 py-2 text-sm text-slate-200 outline-none max-w-[200px]" value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)}>{areas.map(a => <option key={a} value={a}>{a === 'Todas' ? 'Área: Todas' : a}</option>)}</select></div><div className="flex-1 bg-slate-900/50 rounded-xl border border-slate-700 overflow-hidden flex flex-col"><div className="overflow-auto custom-scrollbar flex-1"><table className="w-full text-left text-sm"><thead className="bg-slate-900 text-slate-400 font-medium sticky top-0 z-10 shadow-md"><tr><th className="p-4">Nome do Robô</th><th className="p-4">Situação</th><th className="p-4">Área</th><th className="p-4">Chamado</th><th className="p-4">FTE</th><th className="p-4">Desenvolvedor</th><th className="p-4">Pasta</th><th className="p-4 text-right">Ações</th></tr></thead><tbody className="divide-y divide-slate-700">{filteredRobots.map(robot => (<tr key={robot.id} className="hover:bg-slate-800/50 transition-colors group"><td className="p-4 font-medium text-white">{robot.name}</td><td className="p-4"><span className={`px-2 py-0.5 text-[10px] rounded font-bold uppercase ${robot.status === 'ATIVO' ? 'bg-emerald-500/20 text-emerald-400' : robot.status === 'DESATIVO' ? 'bg-rose-500/20 text-rose-400' : 'bg-slate-700 text-slate-400'}`}>{robot.status}</span></td><td className="p-4 text-slate-300">{robot.area}</td><td className="p-4 text-slate-400 font-mono text-xs">{robot.ticketNumber || '-'}</td><td className="p-4 text-slate-300">{robot.fte || '-'}</td><td className="p-4 text-slate-400">{robot.developer}</td><td className="p-4 text-xs text-slate-500 font-mono truncate max-w-[150px]" title={robot.folder}>{robot.folder}</td><td className="p-4 text-right"><button onClick={() => { setEditingRobot(robot); setIsModalOpen(true); }} className="text-indigo-400 hover:text-indigo-300 mr-3">Editar</button><button onClick={() => handleDeleteRobot(robot.id)} className="text-rose-400 hover:text-rose-300">Excluir</button></td></tr>))}</tbody></table>{filteredRobots.length === 0 && <div className="p-10 text-center text-slate-500">Nenhum robô encontrado.</div>}</div></div>{isModalOpen && (<div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4"><div className="bg-slate-800 rounded-2xl border border-slate-700 w-full max-w-lg shadow-2xl"><div className="p-6 border-b border-slate-700"><h3 className="text-xl font-bold text-white">{editingRobot ? 'Editar Robô' : 'Novo Robô'}</h3></div><div className="p-6 space-y-4"><form id="robotForm" onSubmit={(e) => { e.preventDefault(); const form = e.target as HTMLFormElement; const data = new FormData(form); handleSaveRobot({ id: editingRobot?.id || '', name: data.get('name') as string, folder: data.get('folder') as string, status: data.get('status') as string, developer: data.get('developer') as string, owners: data.get('owners') as string, area: data.get('area') as string, fte: parseFloat(data.get('fte') as string) || undefined, ticketNumber: data.get('ticketNumber') as string }); }}><div className="space-y-4"><div><label className="block text-xs text-slate-400 mb-1">Nome do Robô</label><input name="name" defaultValue={editingRobot?.name} required className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:border-indigo-500" /></div><div className="grid grid-cols-2 gap-4"><div><label className="block text-xs text-slate-400 mb-1">Área</label><input name="area" defaultValue={editingRobot?.area} required className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:border-indigo-500" /></div><div><label className="block text-xs text-slate-400 mb-1">Situação</label><select name="status" defaultValue={editingRobot?.status || 'ATIVO'} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:border-indigo-500"><option value="ATIVO">ATIVO</option><option value="DESATIVO">DESATIVO</option><option value="EM DESENVOLVIMENTO">EM DESENVOLVIMENTO</option></select></div></div><div className="grid grid-cols-2 gap-4"><div><label className="block text-xs text-slate-400 mb-1">Desenvolvedor</label><input name="developer" defaultValue={editingRobot?.developer} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:border-indigo-500" /></div><div><label className="block text-xs text-slate-400 mb-1">Owners</label><input name="owners" defaultValue={editingRobot?.owners} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:border-indigo-500" /></div></div><div className="grid grid-cols-2 gap-4 bg-slate-900/30 p-2 rounded"><div><label className="block text-xs text-slate-400 mb-1">Nº Chamado</label><input name="ticketNumber" defaultValue={editingRobot?.ticketNumber} placeholder="Ex: R12345" className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:border-indigo-500" /></div><div><label className="block text-xs text-slate-400 mb-1">FTE</label><input type="number" step="0.01" name="fte" defaultValue={editingRobot?.fte} placeholder="0.00" className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:border-indigo-500" /></div></div><div><label className="block text-xs text-slate-400 mb-1">Pasta de Armazenamento</label><input name="folder" defaultValue={editingRobot?.folder} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:border-indigo-500" /></div></div><div className="flex justify-end gap-3 mt-6"><Button variant="secondary" onClick={() => setIsModalOpen(false)}>Cancelar</Button><Button type="submit">Salvar</Button></div></form></div></div></div>)}</div>); };

const AutomationTotemView = ({ tasks, setTasks, robots }: any) => {
    const [logs, setLogs] = useState([
        { id: '1', time: new Date().toLocaleTimeString(), message: 'Robô "Nexus_Auto_01" iniciou processamento de fila.', status: 'info' },
        { id: '2', time: new Date().toLocaleTimeString(), message: 'Demanda INC10293 cadastrada via integração SAP.', status: 'success' },
        { id: '3', time: new Date().toLocaleTimeString(), message: 'Falha ao atualizar Relatório Financeiro: Timeout no servidor.', status: 'error' },
        { id: '4', time: new Date().toLocaleTimeString(), message: 'Relatório de Sprints atualizado com sucesso.', status: 'success' },
    ]);
    const [apiKey] = useState(StorageService.getApiKey() || 'NEXUS-' + Math.random().toString(36).substr(2, 12).toUpperCase());
    const [isRefreshing, setIsRefreshing] = useState(false);

    useEffect(() => {
        if (!StorageService.getApiKey()) StorageService.saveApiKey(apiKey);
    }, [apiKey]);

    const handleRefreshReports = () => {
        setIsRefreshing(true);
        const newLog = { id: Date.now().toString(), time: new Date().toLocaleTimeString(), message: 'Solicitação de atualização de relatórios enviada para a fila RPA.', status: 'info' };
        setLogs(prev => [newLog, ...prev]);
        setTimeout(() => setIsRefreshing(false), 2000);
    };

    const automationQueue = useMemo(() => {
        return tasks.filter((t: Task) => (t.status === 'Novo' || t.status === 'Pendente') && (t.type === 'Melhoria' || t.type === 'Nova Automação')).slice(0, 5);
    }, [tasks]);

    return (
        <div className="space-y-6 animate-fade-in pb-10">
            <div className="flex justify-between items-center bg-slate-800 p-5 rounded-2xl border border-slate-700 shadow-xl">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-indigo-500/20 rounded-xl flex items-center justify-center border border-indigo-500/30">
                        <IconTerminal className="w-7 h-7 text-indigo-400" />
                    </div>
                    <div>
                        <h2 className="text-2xl font-bold text-white tracking-tight">Totem de Automação</h2>
                        <p className="text-sm text-slate-400">Cockpit de controle e integração RPA (Robotic Process Automation)</p>
                    </div>
                </div>
                <div className="flex bg-slate-900 border border-slate-700 rounded-xl p-2 items-center gap-3">
                    <div className="px-3">
                        <p className="text-[10px] text-slate-500 uppercase font-bold">Status do Hub</p>
                        <div className="flex items-center gap-1.5">
                            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
                            <span className="text-xs text-emerald-400 font-mono font-bold">ONLINE</span>
                        </div>
                    </div>
                    <div className="h-8 w-px bg-slate-700"></div>
                    <div className="px-3">
                        <p className="text-[10px] text-slate-500 uppercase font-bold">Filas Ativas</p>
                        <span className="text-xs text-white font-mono font-bold">4 Integradas</span>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-6">
                    <Card className="flex flex-col h-[350px]">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-sm font-bold text-slate-300 flex items-center gap-2">
                                <IconList className="w-4 h-4 text-indigo-400" /> Fila de Demandas para Automação
                            </h3>
                            <span className="text-[10px] bg-slate-900 text-slate-400 px-2 py-0.5 rounded border border-slate-700 font-mono">Pendente: {automationQueue.length}</span>
                        </div>
                        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-3">
                            {automationQueue.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center text-slate-500 italic text-sm">
                                    Nenhuma demanda pendente na fila de automação.
                                </div>
                            ) : (
                                automationQueue.map((task: any) => (
                                    <div key={task.id} className="bg-slate-900/50 border border-slate-700 rounded-xl p-4 flex justify-between items-center hover:border-indigo-500/50 transition-all group">
                                        <div className="flex items-center gap-4">
                                            <div className={`p-2 rounded-lg ${task.type === 'Incidente' ? 'bg-rose-500/10 text-rose-400' : 'bg-indigo-500/10 text-indigo-400'}`}>
                                                <IconProject className="w-5 h-5" />
                                            </div>
                                            <div>
                                                <p className="text-xs text-slate-500 font-mono mb-0.5">{task.id}</p>
                                                <h4 className="text-sm font-medium text-slate-200 group-hover:text-white transition-colors">{task.summary}</h4>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${String(task.priority || '').includes('Crítica') ? 'bg-rose-500/20 text-rose-400' : 'bg-slate-700 text-slate-400'}`}>
                                                {getPriorityDisplayName(task.priority)}
                                            </span>
                                            <p className="text-[10px] text-indigo-400 mt-1 font-bold">AGUARDANDO ROBÔ</p>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                        <div className="mt-4 pt-4 border-t border-slate-700/50 flex justify-center">
                            <Button variant="secondary" className="text-[10px] py-1 px-4">Ver Fila Completa</Button>
                        </div>
                    </Card>

                    <Card className="flex flex-col h-[350px]">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-sm font-bold text-slate-300 flex items-center gap-2">
                                <IconTerminal className="w-4 h-4 text-emerald-400" /> Console de Live Feed (Logs RPA)
                            </h3>
                            <button onClick={() => setLogs([])} className="text-[10px] text-slate-500 hover:text-rose-400 transition-colors uppercase font-bold">Limpar Console</button>
                        </div>
                        <div className="flex-1 bg-black/40 rounded-xl p-4 font-mono text-xs overflow-y-auto custom-scrollbar space-y-2 border border-slate-700/50">
                            {logs.map(log => (
                                <div key={log.id} className="flex gap-3">
                                    <span className="text-slate-600 shrink-0">[{log.time}]</span>
                                    <span className={`${log.status === 'success' ? 'text-emerald-400' : log.status === 'error' ? 'text-rose-400' : 'text-indigo-300'}`}>
                                        {log.status === 'error' ? '>> ERR: ' : log.status === 'success' ? '>> OK: ' : '>> INF: '}
                                        {log.message}
                                    </span>
                                </div>
                            ))}
                            <div className="animate-pulse text-indigo-500">_</div>
                        </div>
                    </Card>
                </div>

                <div className="space-y-6">
                    <Card className="bg-indigo-900/10 border-indigo-500/30">
                        <div className="flex items-center gap-3 mb-4">
                            <div className="p-2 bg-indigo-500/20 rounded-lg">
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5 text-indigo-400">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z" />
                                </svg>
                            </div>
                            <div>
                                <h4 className="text-sm font-bold text-white uppercase tracking-wider">Chave de Integração</h4>
                                <p className="text-[10px] text-slate-500 uppercase font-medium">Nexus API Token</p>
                            </div>
                        </div>
                        <div className="bg-black/30 border border-indigo-500/20 rounded-lg p-3 group relative overflow-hidden">
                            <p className="text-sm font-mono text-indigo-300 break-all">{apiKey}</p>
                            <button 
                                onClick={() => { navigator.clipboard.writeText(apiKey); alert('Chave copiada!'); }}
                                className="absolute right-2 top-1/2 -translate-y-1/2 bg-indigo-600 p-1.5 rounded-md opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3 h-3 text-white"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 011.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 00-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 01-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5a1.125 1.125 0 01-1.125-1.125v-1.5a3.375 3.375 0 00-3.375-3.375H9.75" /></svg>
                            </button>
                        </div>
                        <p className="text-[10px] text-slate-500 mt-3 italic leading-relaxed">Use esta chave no Header "X-Nexus-API-Key" para autenticar as requisições do seu robô.</p>
                    </Card>

                    <Card>
                        <h4 className="text-sm font-bold text-slate-300 mb-4 flex items-center gap-2">
                             <IconDocument className="w-4 h-4 text-emerald-400" /> Atualização de Relatórios
                        </h4>
                        <div className="space-y-4">
                            <div className="flex justify-between items-center p-3 bg-slate-900 rounded-xl border border-slate-700">
                                <span className="text-xs text-slate-300 font-medium">Relatório Operacional</span>
                                <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded">ATUALIZADO</span>
                            </div>
                            <div className="flex justify-between items-center p-3 bg-slate-900 rounded-xl border border-slate-700">
                                <span className="text-xs text-slate-300 font-medium">Dashboard CoE (BI)</span>
                                <span className="text-[10px] text-amber-400 font-bold bg-amber-500/10 px-2 py-0.5 rounded">PENDENTE</span>
                            </div>
                            <div className="flex justify-between items-center p-3 bg-slate-900 rounded-xl border border-slate-700">
                                <span className="text-xs text-slate-300 font-medium">Base de Conhecimento</span>
                                <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded">ATUALIZADO</span>
                            </div>
                            <Button 
                                onClick={handleRefreshReports} 
                                disabled={isRefreshing}
                                variant="primary" 
                                className="w-full justify-center group"
                            >
                                <IconClock className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : 'group-hover:rotate-180 transition-transform duration-500'}`} />
                                {isRefreshing ? 'Enviando...' : 'Solicitar Atualização'}
                            </Button>
                        </div>
                    </Card>

                    <div className="bg-slate-800/50 p-4 rounded-xl border border-slate-700/50 text-center">
                        <p className="text-xs text-slate-500 mb-2 font-medium">Deseja automatizar o cadastro?</p>
                        <a 
                            href={`#/powerbi-data?key=${encodeURIComponent(apiKey)}`} 
                            target="_blank" 
                            rel="noopener noreferrer" 
                            className="text-indigo-400 text-[10px] font-bold hover:underline uppercase tracking-wider inline-flex items-center gap-1"
                        >
                            Ver Documentação de Dados (API / Power BI) ↗
                        </a>
                    </div>
                </div>
            </div>
        </div>
    );
};

const inQa = (task: Task | undefined, phases: WorkflowPhase[]) => {
    if (!task || !['Melhoria', 'Nova Automação'].includes(task.type)) return false;
    const data = task.projectData;
    const phase = phases.find(p => p.id === data?.currentPhaseId);
    const status = data?.phaseStatus || '';
    if (/conclu[ií]d|cancelad|executar produ|primeiras execu/i.test(status)) return false;
    return /\bQA\b|homologa/i.test(phase?.name || '') || /^(executar )?(qa|homologa)/i.test(status);
};

const qaEmail = (assignee: string | null, devs: Developer[], members: WorkspaceMember[]) => {
    const name = assignee?.trim().toLowerCase();
    if (!name) return '';
    const valid = (s?: string) => !!s && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s);
    if (valid(name)) return name;
    const matches = devs.filter(d => d.name.trim().toLowerCase() === name);
    if (matches.length > 1) return '';
    const dev = matches[0];
    if (valid(dev?.email?.trim())) return dev.email!.trim();
    const contacts = members.filter(m => dev?.linkedUid ? m.uid === dev.linkedUid :
        dev?.linkedMemberId ? m.id === dev.linkedMemberId :
        (dev && m.linkedDevId === dev.id) || m.linkedDevName?.trim().toLowerCase() === name);
    return contacts.length === 1 && valid(contacts[0].email?.trim()) ? contacts[0].email.trim() : '';
};

const qaMeetingUrl = (task: Task, email: string) => {
    const project = window.location.origin + window.location.pathname + '#/projects?project=' + encodeURIComponent(task.id);
    const params = new URLSearchParams({
        subject: '[Nexus] Homologação QA – ' + task.summary,
        content: 'Alinhar os cenários de teste e critérios de aceite do projeto ' + task.id +
            '. Duração sugerida: 30 minutos.\n' + project
    });
    if (email) params.set('attendees', email);
    return 'https://teams.microsoft.com/l/meeting/new?' + params.toString().replace(/\+/g, '%20');
};

const QaMeetingDialog = ({ task, devs, close }: { task: Task; devs: Developer[]; close: () => void }) => {
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const element = dialog.current!;
        element.showModal();
        return () => element.close();
    }, []);
    const email = qaEmail(task.assignee, devs, StorageService.getMembers());
    return (
        <dialog ref={dialog} onCancel={close} aria-labelledby="qa-title"
            className="m-auto w-[92%] max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-xl backdrop:bg-black/70">
            <h2 id="qa-title" className="text-lg font-bold">Agendar alinhamento de homologação?</h2>
            <p className="mt-3 break-words text-sm">{task.id} · {task.summary}</p>
            <p className="mt-2 break-words text-sm text-indigo-300">Atribuído a {task.assignee || 'ninguém'} {email && '(' + email + ')'}</p>
            {!email && <p className="mt-2 text-sm text-amber-300">Sem e-mail confirmado. Adicione o participante no Teams.</p>}
            <p className="my-4 text-sm text-slate-300">Escolha o horário e revise o convite no Teams antes de enviar.</p>
            <div className="flex flex-wrap justify-end gap-3 text-sm font-semibold">
                <button type="button" className="rounded-lg bg-slate-700 px-4 py-2" onClick={close}>Agora não</button>
                <a className="rounded-lg bg-indigo-600 px-4 py-2 hover:bg-indigo-500" target="_blank" rel="noopener noreferrer"
                    href={qaMeetingUrl(task, email)} onClick={close}>Agendar no Teams</a>
            </div>
        </dialog>
    );
};

const ProjectFlowView = ({ offerQa, tasks, setTasks, devs, onEditTask, user, workflowConfig: savedPhases, setWorkflowConfig, sprints, setSprints, syncTaskWithSprints, showToast }: any) => {
    const [projectParams] = useSearchParams();
    const projectId = projectParams.get('project');
    useEffect(() => {
        setFilters(prev => ({ ...prev, search: projectId || '' }));
    }, [projectId]);
    const [isConfigOpen, setIsConfigOpen] = useState(false);
    const [order, setOrder] = useState<string[] | null>(null);
    const [savingOrder, setSavingOrder] = useState(false);
    const [dropTarget, setDropTarget] = useState<string | null>(null);
    const draggedPhase = useRef<string | null>(null);
    const orderBase = useRef('');
    const phaseIds = (savedPhases as WorkflowPhase[]).map(p => p.id);
    const signature = JSON.stringify(phaseIds);
    const conflict = order !== null && orderBase.current !== signature && !savingOrder;
    const phaseMap = new Map<string,WorkflowPhase>((savedPhases as WorkflowPhase[]).map(p => [p.id, p]));
    const workflowConfig: WorkflowPhase[] = order && !conflict ? order.map(id => phaseMap.get(id)!) : savedPhases;
    const dirty = order !== null && JSON.stringify(order) !== signature;

    const movePhase = (source: string, target: string) => {
        if (savingOrder || conflict || source === target) return;
        const next = [...(order || phaseIds)];
        const from = next.indexOf(source);
        const to = next.indexOf(target);
        if (from < 0 || to < 0) return;
        if (!order) orderBase.current = signature;
        next.splice(from, 1);
        next.splice(to, 0, source);
        setOrder(next);
    };
    const saveOrder = async () => {
        if (savingOrder || conflict || !dirty || phaseMap.size !== phaseIds.length) return;
        setSavingOrder(true);
        try {
            const ok = await StorageService.saveWorkflowConfig(workflowConfig, user?.workspaceOwnerUid || user?.id);
            if (!ok) throw new Error('Ordem inválida');
            setWorkflowConfig(workflowConfig);
            setOrder(null);
            showToast?.('success', 'Ordem das fases salva.');
        } catch {
            showToast?.('error', 'Não foi possível salvar a ordem. Tente novamente.');
        } finally {
            setSavingOrder(false);
        }
    };
    const phaseHeader = (phase: WorkflowPhase, index: number) => {
        const control = (delta: number) => {
            const destination = workflowConfig[index + delta];
            const label = 'Mover ' + phase.name + (delta < 0 ? ' para a esquerda' : ' para a direita');
            return <button type="button" aria-label={label} title={label}
                disabled={!destination || savingOrder || conflict}
                className="rounded border border-slate-600 px-3 py-1 text-base text-indigo-200 hover:bg-indigo-600 disabled:opacity-25"
                onClick={() => destination && movePhase(phase.id, destination.id)}>{delta < 0 ? '←' : '→'}</button>;
        };
        return <th key={phase.id} scope="col"
            className={'pb-2 px-2 text-center min-w-[140px] ' + (dropTarget === phase.id ? 'bg-indigo-800/60 text-white' : '')}
            onDragOver={e => {
                if (!draggedPhase.current || savingOrder || conflict) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                setDropTarget(phase.id);
            }}
            onDrop={e => {
                if (!draggedPhase.current) return;
                e.preventDefault();
                movePhase(draggedPhase.current, phase.id);
                draggedPhase.current = null;
                setDropTarget(null);
            }}>
            <div draggable={!savingOrder && !conflict && workflowConfig.length > 1}
                title="Arraste para a posição de outra fase"
                className="cursor-grab select-none py-1 hover:text-indigo-200 active:cursor-grabbing"
                onDragStart={e => {
                    draggedPhase.current = phase.id;
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', phase.name);
                }}
                onDragEnd={() => { draggedPhase.current = null; setDropTarget(null); }}>
                <span aria-hidden="true" className="mr-1 text-indigo-400">⠿</span>{phase.name}
            </div>
            {order && <div className="flex items-center justify-center gap-2 mt-1">
                {control(-1)}<span>{index+1}</span>{control(1)}
            </div>}
        </th>;
    };
    const [filters, setFilters] = useState<{search: string, type: string[], priority: string[], status: string[], assignee: string[]}>({ search: '', type: [], priority: [], status: [], assignee: [] });
    const filteredTasks = useMemo(() => { return tasks.filter((t:Task) => { const isProjectType = t.type === 'Melhoria' || t.type === 'Nova Automação'; if (!isProjectType) return false; const matchesSearch = t.id.toLowerCase() === filters.search.toLowerCase() || t.summary.toLowerCase().includes(filters.search.toLowerCase()) || t.id.toLowerCase().includes(filters.search.toLowerCase()) || (t.requester && t.requester.toLowerCase().includes(filters.search.toLowerCase())); const matchesType = filters.type.length === 0 || filters.type.includes(t.type); const matchesPriority = filters.priority.length === 0 || filters.priority.includes(t.priority); const matchesStatus = filters.status.length === 0 || filters.status.includes(t.status); let matchesAssignee = true; if (filters.assignee.length > 0) { const hasUnassigned = filters.assignee.includes('Não Atribuído'); if (hasUnassigned) { matchesAssignee = !t.assignee || filters.assignee.includes(t.assignee); } else { matchesAssignee = !!t.assignee && filters.assignee.includes(t.assignee); } } return matchesSearch && matchesType && matchesPriority && matchesStatus && matchesAssignee; }); }, [tasks, filters]);
    
    const handlePhaseUpdate = (taskId: string, phaseId: string, status: string) => { 
        let updatedTask: Task | null = null;
        const updated = tasks.map((t:Task) => { 
            if (t.id === taskId) { 
                const currentData = t.projectData || { currentPhaseId: workflowConfig[0]?.id || '1', phaseStatus: 'Não Iniciado', completedActivities: [] }; 
                updatedTask = { ...t, projectData: { ...currentData, currentPhaseId: phaseId, phaseStatus: status } }; 
                const entry: HistoryEntry = { id: Math.random().toString(36).substr(2, 9), date: new Date().toISOString(), user: user.name, action: `Atualizou status da fase para ${status}` }; 
                updatedTask.history = [...normalizeTaskHistory(updatedTask.history), entry]; 
                
                // Set endDate if 100% complete
                const progress = calculateTaskProgress(updatedTask, workflowConfig);
                if (progress === 100 && !updatedTask.endDate) {
                    updatedTask.endDate = new Date().toISOString().split('T')[0];
                }

                return updatedTask;
            } 
            return t; 
        }); 
        setTasks(updated); 
        StorageService.saveTasks(updated); 

        if (updatedTask) {
            offerQa(tasks.find((t: Task) => t.id === taskId), updatedTask);
            const { newSprints, changed } = syncTaskWithSprints(updatedTask, sprints);
            if (changed) {
                setSprints(newSprints);
                StorageService.saveSprints(newSprints);
            }
        }
    };

    const handleChangePhase = (taskId: string, direction: number) => { 
        let updatedTask: Task | null = null;
        const updated = tasks.map((t:Task) => { 
            if (t.id === taskId) { 
                const currentPhaseId = t.projectData?.currentPhaseId || workflowConfig[0]?.id || '1'; 
                let currentIndex = workflowConfig.findIndex((w:any) => w.id === currentPhaseId); 
                if (currentIndex === -1) currentIndex = 0; 
                const newIndex = currentIndex + direction; 
                if (newIndex >= 0 && newIndex < workflowConfig.length) { 
                    const newPhase = workflowConfig[newIndex]; 
                    updatedTask = { 
                        ...t, 
                        projectData: { ...(t.projectData || { completedActivities: [] }), currentPhaseId: newPhase.id, phaseStatus: newPhase.statuses[0] } 
                    };
                    const entry: HistoryEntry = { id: Math.random().toString(36).substr(2, 9), date: new Date().toISOString(), user: user.name, action: `Alterou fase do projeto para ${newPhase.name}` }; 
                    updatedTask.history = [...normalizeTaskHistory(updatedTask.history), entry]; 

                    // Set endDate if 100% complete
                    const progress = calculateTaskProgress(updatedTask, workflowConfig);
                    if (progress === 100 && !updatedTask.endDate) {
                        updatedTask.endDate = new Date().toISOString().split('T')[0];
                    }

                    return updatedTask;
                } 
            } 
            return t; 
        }); 
        setTasks(updated); 
        StorageService.saveTasks(updated); 

        if (updatedTask) {
            offerQa(tasks.find((t: Task) => t.id === taskId), updatedTask);
            const { newSprints, changed } = syncTaskWithSprints(updatedTask, sprints);
            if (changed) {
                setSprints(newSprints);
                StorageService.saveSprints(newSprints);
            }
        }
    };

    const handleAddPhase = async (newPhase: WorkflowPhase) => { 
        const safeStatuses = (newPhase.statuses && newPhase.statuses.length > 0)
            ? newPhase.statuses
            : ['Não iniciado', 'Em andamento', 'Concluído'];
        const safePhase: WorkflowPhase = {
            ...newPhase,
            statuses: safeStatuses,
            activities: newPhase.activities || []
        };
        const updated = [...workflowConfig, safePhase]; 
        setWorkflowConfig(updated); 
        await StorageService.saveWorkflowConfig(updated, user?.workspaceOwnerUid || user?.id); 
        showToast?.('success', `Fase "${safePhase.name}" criada e persistida com sucesso!`);
    };

    const handleUpdatePhase = async (updatedPhase: WorkflowPhase) => { 
        const safeStatuses = (updatedPhase.statuses && updatedPhase.statuses.length > 0)
            ? updatedPhase.statuses
            : ['Não iniciado', 'Em andamento', 'Concluído'];
        const safePhase: WorkflowPhase = {
            ...updatedPhase,
            statuses: safeStatuses,
            activities: updatedPhase.activities || []
        };
        const updated = workflowConfig.map((p:any) => p.id === safePhase.id ? safePhase : p); 
        setWorkflowConfig(updated); 
        await StorageService.saveWorkflowConfig(updated, user?.workspaceOwnerUid || user?.id); 
        showToast?.('success', `Fase "${safePhase.name}" atualizada com sucesso!`);
    };

    const handleDeletePhase = async (phaseId: string) => { 
        const target = workflowConfig.find((p:any) => p.id === phaseId);
        const updated = workflowConfig.filter((p:any) => p.id !== phaseId); 
        setWorkflowConfig(updated); 
        await StorageService.saveWorkflowConfig(updated, user?.workspaceOwnerUid || user?.id); 
        showToast?.('info', `Fase "${target?.name || phaseId}" removida.`);
    };
    
    const getProgress = (task: Task) => calculateTaskProgress(task, workflowConfig);
    
    const handleExportExcel = () => { const exportData = filteredTasks.map((t:Task) => { const row: any = { 'ID': t.id, 'Projeto': t.summary, 'Tipo': t.type, 'Desenvolvedor': t.assignee || 'Não Atribuído', 'Status Global': t.status }; const progress = getProgress(t); let currentTaskPhaseIndex = workflowConfig.findIndex((w:any) => w.id === (t.projectData?.currentPhaseId || workflowConfig[0]?.id || '1')); if (currentTaskPhaseIndex === -1) currentTaskPhaseIndex = 0; workflowConfig.forEach((phase:any, idx:number) => { const isActive = (t.projectData?.currentPhaseId || workflowConfig[0]?.id || '1') === phase.id; const isPast = idx < currentTaskPhaseIndex; const isDone = progress === 100; let val = ''; if (isActive) val = t.projectData?.phaseStatus || 'Não Iniciado'; else if (isPast || isDone) val = 'Concluído'; else val = 'Não Iniciado'; row[phase.name] = val; }); row['% Conclusão'] = `${progress}%`; return row; }); const ws = XLSX.utils.json_to_sheet(exportData); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Fluxo de Projetos"); XLSX.writeFile(wb, "Nexus_FluxoProjetos.xlsx"); };
    return (<div className="h-full flex flex-col space-y-4"><div className="flex flex-wrap gap-3 justify-between items-center bg-slate-800 p-4 rounded-xl border border-slate-700"><div><h2 className="text-xl font-bold text-white">Fluxo de Projetos</h2><p className="text-sm text-slate-400">Acompanhamento detalhado das fases de Melhorias e Automações</p></div><div className="flex flex-wrap gap-2">
            {order ? <>
                <Button variant="secondary" disabled={savingOrder} onClick={() => setOrder(null)}>Cancelar</Button>
                <Button disabled={!dirty || savingOrder || conflict} onClick={saveOrder}>{savingOrder ? 'Salvando…' : 'Salvar ordem'}</Button>
            </> : <>
                <Button onClick={handleExportExcel} variant="success"><IconDownload className="w-4 h-4" /> Excel</Button>
                <Button variant="secondary" disabled={workflowConfig.length < 2} onClick={() => {
                    orderBase.current = signature;
                    setOrder(phaseIds);
                }}>↔ Mover fases</Button>
                <Button variant="secondary" onClick={() => setIsConfigOpen(true)}><IconPlus className="w-4 h-4" /> Configurar Fases</Button>
            </>}
        </div></div>
        {order && <div role="status" className="rounded-xl border border-indigo-500/40 bg-indigo-950/50 px-4 py-3 text-sm text-indigo-100">
            {conflict ? 'As fases mudaram durante a edição. Clique em Cancelar e reordene a lista atual.' :
             'Prévia da ordem. Arraste os títulos ou use as setas. Ao salvar, a sequência muda para todos e o percentual é recalculado. Cada projeto mantém sua fase atual.'}
        </div>}
        <FilterBar filters={filters} setFilters={setFilters} devs={devs} /><div className="flex-1 overflow-auto bg-slate-900/50 rounded-xl border border-slate-700 p-4 custom-scrollbar"><table className="w-full text-left text-sm border-separate border-spacing-y-2"><thead><tr className="text-slate-400 font-medium text-xs uppercase tracking-wider"><th className="pb-2 pl-2">Projeto</th>{workflowConfig.map(phaseHeader)}<th className="pb-2 text-center">% Conclusão</th></tr></thead><tbody>{filteredTasks.map((task:Task) => { let currentPhaseIndex = workflowConfig.findIndex((w:any) => w.id === (task.projectData?.currentPhaseId || workflowConfig[0]?.id || '1')); if (currentPhaseIndex === -1) currentPhaseIndex = 0; const progress = getProgress(task); const isGlobalDone = isCompletedStatus(task.status); return (<tr key={task.id} className="bg-slate-800 hover:bg-slate-700/50 transition-colors group"><td className="p-3 rounded-l-lg border-l-4 border-l-indigo-500 cursor-pointer" onClick={() => !order && onEditTask(task)}><div className="flex flex-col gap-1"><div className="flex items-center gap-2"><span className="font-mono text-xs text-slate-500">{task.id}</span><Badge type={task.type} /></div><span className="font-medium text-white truncate max-w-[200px]" title={task.summary}>{task.summary}</span><span className="text-xs text-slate-400">{task.assignee || 'Sem Dev'}</span></div></td>{workflowConfig.map((phase:any, idx:number) => { const isCurrentPhase = idx === currentPhaseIndex; const isActive = isCurrentPhase && !isGlobalDone; const isPast = idx < currentPhaseIndex || isGlobalDone; const phaseStatus = isActive ? (task.projectData?.phaseStatus || 'Não Iniciado') : isPast ? 'Concluído' : 'Não iniciado'; let bgClass = "bg-slate-900/50 border-slate-700"; let textClass = "text-slate-500"; if (isPast) { bgClass = "bg-emerald-900/20 border-emerald-500/30"; textClass = "text-emerald-500"; } else if (isActive) { bgClass = "bg-indigo-900/20 border-indigo-500/50 shadow-[0_0_10px_rgba(99,102,241,0.2)]"; textClass = "text-indigo-400 font-bold"; } let statusColor = "text-slate-400"; const statusLower = phaseStatus.toLowerCase(); if (statusLower.includes('concluído') || statusLower.includes('concluido')) statusColor = "text-emerald-400"; else if (statusLower.includes('andamento') || statusLower.includes('progresso')) statusColor = "text-indigo-400"; else if (statusLower.includes('cancelado')) statusColor = "text-rose-400"; else if (statusLower.includes('despriorizado')) statusColor = "text-rose-400 font-bold"; else if (statusLower.includes('aguardando')) statusColor = "text-orange-400 font-bold"; else if (statusLower.includes('validar')) statusColor = "text-blue-400"; else if (statusLower.includes('elaborar') || statusLower.includes('executar')) statusColor = "text-yellow-400"; else if (statusLower.includes('backlog')) statusColor = "text-purple-400"; return (<td key={phase.id} className={`p-2 border-y first:border-l last:border-r border-slate-700/50 text-center relative`}><div className={`w-full h-full p-2 rounded flex flex-col items-center justify-center border ${bgClass} min-h-[90px]`}><span className={`text-[10px] uppercase mb-1 leading-tight ${statusColor}`}>{phaseStatus}</span>{isActive && !order && (<><select className="bg-slate-900 text-xs border border-slate-600 rounded px-1 py-0.5 max-w-[130px] outline-none mb-2" value={phaseStatus} onChange={(e) => handlePhaseUpdate(task.id, phase.id, e.target.value)} onClick={(e) => e.stopPropagation()}>{phase.statuses.map((s:string) => <option key={s} value={s}>{s}</option>)}</select><div className="flex gap-2"><button onClick={(e) => { e.stopPropagation(); handleChangePhase(task.id, -1); }} disabled={currentPhaseIndex === 0} className="w-5 h-5 flex items-center justify-center rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-30 disabled:cursor-not-allowed text-xs" title="Fase Anterior">&lt;</button><button onClick={(e) => { e.stopPropagation(); handleChangePhase(task.id, 1); }} disabled={currentPhaseIndex === workflowConfig.length - 1} className="w-5 h-5 flex items-center justify-center rounded bg-indigo-600 hover:bg-indigo-500 disabled:opacity-30 disabled:cursor-not-allowed text-xs text-white" title="Próxima Fase">&gt;</button></div></>)}{isPast && <IconCheck className="w-4 h-4 text-emerald-500 mt-1" />}</div></td>) })}<td className="p-3 rounded-r-lg text-center"><div className="flex items-center justify-center gap-2"><div className="w-10 h-1 bg-slate-700 rounded-full overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${progress}%` }}></div></div><span className="text-xs font-bold text-slate-300">{progress}%</span></div></td></tr>) })}</tbody></table>{filteredTasks.length === 0 && <div className="p-10 text-center text-slate-500">Nenhum projeto encontrado com os filtros atuais.</div>}</div>{isConfigOpen && <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50"><WorkflowEditor currentConfig={workflowConfig} onSave={handleAddPhase} onUpdate={handleUpdatePhase} onDelete={handleDeletePhase} onClose={() => setIsConfigOpen(false)} /></div>}</div>); };

const WorkflowEditor = ({ currentConfig, onSave, onUpdate, onDelete, onClose }: any) => {
    const [editingId, setEditingId] = useState<string | null>(null);
    const [name, setName] = useState('');
    const [statuses, setStatuses] = useState('');
    const [activities, setActivities] = useState('');
    useEffect(() => { 
        if (editingId) { 
            const phase = currentConfig.find((p: WorkflowPhase) => p.id === editingId); 
            if (phase) { 
                setName(phase.name); 
                setStatuses(phase.statuses.join(', ')); 
                setActivities(phase.activities.join(', ')); 
            } 
        } else { 
            setName(''); 
            setStatuses('Não iniciado, Em andamento, Concluído'); 
            setActivities(''); 
        } 
    }, [editingId, currentConfig]);
    const handleSubmit = () => { 
        if (!name.trim()) return; 
        const parsedStatuses = statuses.split(',').map(s => s.trim()).filter(Boolean);
        const finalStatuses = parsedStatuses.length > 0 ? parsedStatuses : ['Não iniciado', 'Em andamento', 'Concluído'];
        const phaseData: WorkflowPhase = { 
            id: editingId || `ph-${Date.now()}`, 
            name: name.trim(), 
            statuses: finalStatuses, 
            activities: activities.split(',').map(a => a.trim()).filter(Boolean) 
        }; 
        if (editingId) { 
            onUpdate(phaseData); 
            setEditingId(null); 
        } else { 
            onSave(phaseData); 
            setName(''); 
            setStatuses('Não iniciado, Em andamento, Concluído'); 
            setActivities(''); 
        } 
    };
    const handleDelete = (id: string) => { if (window.confirm('Tem certeza? Isso removerá a visualização desta fase de todos os projetos.')) { onDelete(id); if (editingId === id) setEditingId(null); } }
    return (<div className="bg-slate-800 p-6 rounded-2xl border border-slate-600 max-w-4xl w-full flex flex-col md:flex-row gap-6 max-h-[90vh] overflow-hidden"><div className="flex-1 overflow-y-auto custom-scrollbar border-r border-slate-700 pr-4"><div className="flex justify-between items-center mb-4"><h3 className="text-lg font-bold text-white">Etapas Existentes</h3><span className="text-xs bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded border border-indigo-500/30 font-mono">{currentConfig.length} fases</span></div><div className="space-y-2">{currentConfig.map((phase: WorkflowPhase, idx: number) => (<div key={phase.id} className={`p-3 rounded border flex justify-between items-center ${editingId === phase.id ? 'bg-indigo-900/30 border-indigo-500' : 'bg-slate-900/50 border-slate-700'}`}><div><span className="text-xs text-slate-500 font-mono mr-2">{idx + 1}.</span><span className="font-medium text-slate-200">{phase.name}</span><p className="text-[10px] text-slate-500 mt-1">{phase.statuses.length} status, {phase.activities.length} atividades</p></div><div className="flex gap-1"><button onClick={() => setEditingId(phase.id)} className="p-1.5 hover:bg-slate-700 rounded text-indigo-400" title="Editar fase">✏️</button><button onClick={() => handleDelete(phase.id)} className="p-1.5 hover:bg-slate-700 rounded text-rose-400" title="Excluir fase">🗑️</button></div></div>))}</div><div className="mt-4"><Button variant="secondary" onClick={() => setEditingId(null)} className="w-full text-xs"><IconPlus className="w-3 h-3" /> Adicionar Nova Fase</Button></div></div><div className="flex-1 flex flex-col"><h3 className="text-lg font-bold mb-4 text-white">{editingId ? 'Editar Fase' : 'Nova Fase'}</h3><div className="space-y-4 flex-1"><div><label className="block text-xs text-slate-400 mb-1">Nome da Fase *</label><input className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:border-indigo-500" value={name} onChange={e => setName(e.target.value)} placeholder="Ex: Validação Final" /></div><div><label className="block text-xs text-slate-400 mb-1">Status Possíveis (separados por vírgula)</label><textarea className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:border-indigo-500" value={statuses} onChange={e => setStatuses(e.target.value)} rows={3} placeholder="Não iniciado, Em andamento, Concluído..." /></div><div><label className="block text-xs text-slate-400 mb-1">Atividades (separadas por vírgula)</label><textarea className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:border-indigo-500" value={activities} onChange={e => setActivities(e.target.value)} rows={3} placeholder="Criar Documento, Validar com Cliente..." /></div></div><div className="flex justify-between items-center mt-6 pt-4 border-t border-slate-700"><p className="text-[11px] text-slate-400 italic">As fases são salvas imediatamente e preservadas ao reiniciar.</p><div className="flex gap-2"><Button variant="secondary" onClick={onClose}>Fechar</Button><Button onClick={handleSubmit}>{editingId ? 'Atualizar' : 'Adicionar'}</Button></div></div></div></div>);
};

const DashboardView = ({ tasks, devs, onEditTask, onUpdateTask, onOpenUpload, onCreateTask, onOpenNotifications, user }: { tasks: Task[], devs: Developer[], onEditTask?: (task: Task) => void, onUpdateTask?: (task: Task) => void, onOpenUpload?: () => void, onCreateTask?: () => void, onOpenNotifications?: () => void, user?: User }) => {
  const navigate = useNavigate();
  const [widgets, setWidgets] = useState<Widget[]>(() => {
      try {
          const saved = localStorage.getItem('nexus_dashboard_widgets');
          if (saved) {
              const parsed = JSON.parse(saved);
              const hasIncidentAuto = parsed.find((w: Widget) => w.type === 'incidentByAuto');
              const hasCompletedKPIs = parsed.find((w: Widget) => w.type === 'completedKPIs');
              const hasAutoManager = parsed.find((w: Widget) => w.type === 'automationsByManager');
              let merged = [...parsed];
              if (!hasCompletedKPIs) merged.push(DEFAULT_WIDGETS.find(w => w.type === 'completedKPIs'));
              if (!hasIncidentAuto) merged.push(DEFAULT_WIDGETS.find(w => w.type === 'incidentByAuto'));
              if (!hasAutoManager) merged.push(DEFAULT_WIDGETS.find(w => w.type === 'automationsByManager'));
              if (!parsed.find((w: Widget) => w.type === 'fteByManager')) merged.push(DEFAULT_WIDGETS.find(w => w.type === 'fteByManager'));
              if (!parsed.find((w: Widget) => w.type === 'portfolioForecast')) {
                const forecastWidget = DEFAULT_WIDGETS.find(w => w.type === 'portfolioForecast');
                if (forecastWidget) merged.push(forecastWidget);
              }
              return merged;
          }
          return DEFAULT_WIDGETS;
      } catch (e) {
          return DEFAULT_WIDGETS;
      }
  });
  const [isEditMode, setIsEditMode] = useState(false);
  const [filterDev, setFilterDev] = useState<string[]>([]);
  const [filterType, setFilterType] = useState<string[]>([]);
  const [selectedKpiModal, setSelectedKpiModal] = useState<'total' | 'incidents' | 'features' | 'automations' | 'schedulings' | 'internal' | null>(null);
  const [kpiSearch, setKpiSearch] = useState('');

  const dashboardFilterKey = useMemo(() => {
    return `${filterType.slice().sort().join(',')}_${filterDev.slice().sort().join(',')}`;
  }, [filterType, filterDev]);

  useEffect(() => { localStorage.setItem('nexus_dashboard_widgets', JSON.stringify(widgets)); }, [widgets]);
  
  useEffect(() => {
    if (!selectedKpiModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedKpiModal(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedKpiModal]);
  
  const activeFilteredTasks = useMemo(() => { 
    return tasks.filter(t => { 
      if (isCompletedStatus(t.status) || isCancelledStatus(t.status)) return false; 
      let matchesDev = true;
      if (filterDev.length > 0) {
        const hasUnassigned = filterDev.includes('Não Atribuído');
        if (hasUnassigned) {
          matchesDev = !t.assignee || filterDev.includes(t.assignee);
        } else {
          matchesDev = !!t.assignee && filterDev.includes(t.assignee);
        }
      }
      const matchesType = filterType.length === 0 || filterType.includes(t.type); 
      return matchesDev && matchesType; 
    }); 
  }, [tasks, filterDev, filterType]);

  const completedMetrics = useMemo(() => { 
    const completed = tasks.filter(t => isCompletedStatus(t.status)); 
    const filteredCompleted = completed.filter(t => { 
      let matchesDev = true;
      if (filterDev.length > 0) {
        const hasUnassigned = filterDev.includes('Não Atribuído');
        if (hasUnassigned) {
          matchesDev = !t.assignee || filterDev.includes(t.assignee);
        } else {
          matchesDev = !!t.assignee && filterDev.includes(t.assignee);
        }
      }
      const matchesType = filterType.length === 0 || filterType.includes(t.type); 
      return matchesDev && matchesType; 
    }); 
    return { 
      incidents: filteredCompleted.filter(t => t.type === 'Incidente').length, 
      features: filteredCompleted.filter(t => t.type === 'Melhoria').length, 
      automations: filteredCompleted.filter(t => t.type === 'Nova Automação').length, 
      schedulings: filteredCompleted.filter(t => t.type === 'Agendamento de Execução').length, 
      internal: filteredCompleted.filter(t => t.type === 'Demanda Interna').length,
      total: filteredCompleted.length 
    }; 
  }, [tasks, filterDev, filterType]);

  const metrics = useMemo(() => { 
    return { 
      incidents: activeFilteredTasks.filter(t => t.type === 'Incidente').length, 
      features: activeFilteredTasks.filter(t => t.type === 'Melhoria').length, 
      automations: activeFilteredTasks.filter(t => t.type === 'Nova Automação').length, 
      schedulings: activeFilteredTasks.filter(t => t.type === 'Agendamento de Execução').length, 
      internal: activeFilteredTasks.filter(t => t.type === 'Demanda Interna').length,
      total: activeFilteredTasks.length 
    }; 
  }, [activeFilteredTasks]);

  const modalTasks = useMemo(() => {
    if (!selectedKpiModal) return [];
    let base = activeFilteredTasks;
    if (selectedKpiModal === 'incidents') base = activeFilteredTasks.filter(t => t.type === 'Incidente');
    if (selectedKpiModal === 'features') base = activeFilteredTasks.filter(t => t.type === 'Melhoria');
    if (selectedKpiModal === 'automations') base = activeFilteredTasks.filter(t => t.type === 'Nova Automação');
    if (selectedKpiModal === 'schedulings') base = activeFilteredTasks.filter(t => t.type === 'Agendamento de Execução');
    if (selectedKpiModal === 'internal') base = activeFilteredTasks.filter(t => t.type === 'Demanda Interna');
    
    if (!kpiSearch.trim()) return base;
    const q = kpiSearch.toLowerCase().trim();
    return base.filter(t => {
      const idStr = String(t.id || '').toLowerCase();
      const sumStr = String(t.summary || '').toLowerCase();
      const assStr = String(t.assignee || '').toLowerCase();
      const reqStr = String(t.requester || '').toLowerCase();
      const statStr = String(t.status || '').toLowerCase();
      return idStr.includes(q) || sumStr.includes(q) || assStr.includes(q) || reqStr.includes(q) || statStr.includes(q);
    });
  }, [selectedKpiModal, activeFilteredTasks, kpiSearch]);

  const modalTitle = selectedKpiModal === 'automations' ? 'Demandas em Automações (Ativas)' :
                     selectedKpiModal === 'features' ? 'Demandas em Melhorias (Ativas)' :
                     selectedKpiModal === 'incidents' ? 'Demandas em Incidentes (Ativas)' :
                     selectedKpiModal === 'schedulings' ? 'Demandas em Agendamento de Execução (Ativas)' :
                     selectedKpiModal === 'internal' ? 'Demandas Internas (Ativas)' :
                     'Todas as Demandas Ativas em Aberto';

  const modalBorderColor = selectedKpiModal === 'automations' ? 'border-indigo-500/70' :
                          selectedKpiModal === 'features' ? 'border-emerald-500/70' :
                          selectedKpiModal === 'incidents' ? 'border-rose-500/70' :
                          selectedKpiModal === 'schedulings' ? 'border-amber-500/70' :
                          selectedKpiModal === 'internal' ? 'border-cyan-500/70' :
                          'border-indigo-500/50';

  const handleOpenListFiltered = () => {
    const targetType = selectedKpiModal === 'incidents' ? 'Incidente' :
                       selectedKpiModal === 'features' ? 'Melhoria' :
                       selectedKpiModal === 'automations' ? 'Nova Automação' :
                       selectedKpiModal === 'schedulings' ? 'Agendamento de Execução' :
                       selectedKpiModal === 'internal' ? 'Demanda Interna' : null;
    setSelectedKpiModal(null);
    if (targetType) {
      navigate(`/list?type=${encodeURIComponent(targetType)}`);
    } else {
      navigate('/list');
    }
  };

  const handleQuickSwitchType = (task: Task, newType: TaskType) => {
    if (onUpdateTask) {
      onUpdateTask({ ...task, type: newType });
    }
  };

  const handleQuickComplete = (task: Task) => {
    if (onUpdateTask) {
      onUpdateTask({ ...task, status: 'Concluído' });
    }
  };
  const priorityData = useMemo(() => { const counts: Record<string, number> = { '1 - Crítica': 0, '2 - Alta': 0, '3 - Moderada': 0, '4 - Baixa': 0 }; activeFilteredTasks.forEach(t => { counts[t.priority] = (counts[t.priority] || 0) + 1; }); return Object.entries(counts).map(([name, value]) => ({ name, value })); }, [activeFilteredTasks]);
  const statusByTypeData = useMemo(() => { const STATUS_ORDER = ['Novo', 'Pendente', 'Em Atendimento', 'Em Progresso', 'Aguardando', 'Backlog']; return STATUS_ORDER.map(status => { const tasksInStatus = activeFilteredTasks.filter(t => t.status === status); return { name: status, Incidente: tasksInStatus.filter(t => t.type === 'Incidente').length, Melhoria: tasksInStatus.filter(t => t.type === 'Melhoria').length, 'Nova Automação': tasksInStatus.filter(t => t.type === 'Nova Automação').length, 'Agendamento de Execução': tasksInStatus.filter(t => t.type === 'Agendamento de Execução').length, 'Demanda Interna': tasksInStatus.filter(t => t.type === 'Demanda Interna').length, total: tasksInStatus.length }; }).filter(d => d.total > 0); }, [activeFilteredTasks]);
  const devTypeData = useMemo(() => { return devs.map(dev => { const devTasks = activeFilteredTasks.filter(t => t.assignee === dev.name); return { name: dev.name, Incidente: devTasks.filter(t => t.type === 'Incidente').length, Melhoria: devTasks.filter(t => t.type === 'Melhoria').length, 'Nova Automação': devTasks.filter(t => t.type === 'Nova Automação').length, 'Agendamento de Execução': devTasks.filter(t => t.type === 'Agendamento de Execução').length, 'Demanda Interna': devTasks.filter(t => t.type === 'Demanda Interna').length, total: devTasks.length }; }).filter(d => d.total > 0).sort((a, b) => b.total - a.total); }, [activeFilteredTasks, devs]);
  const capacityData = useMemo(() => { return devs.map(dev => { const myTasks = activeFilteredTasks.filter(t => t.assignee === dev.name); const totalHours = myTasks.reduce((acc, t) => acc + parseDuration(t.estimatedTime), 0); return { name: dev.name, activeTasksCount: myTasks.length, totalHours: totalHours }; }).sort((a, b) => a.totalHours - b.totalHours); }, [activeFilteredTasks, devs]);
  const incidentByAutoData = useMemo(() => { const relevantTasks = tasks.filter(t => { const matchesDev = filterDev.length === 0 || filterDev.includes(t.assignee || ''); const isTargetType = t.type === 'Incidente' || t.type === 'Melhoria' || t.type === 'Agendamento de Execução' || t.type === 'Demanda Interna'; return matchesDev && isTargetType; }); const grouped: Record<string, { name: string, Incidente: number, Melhoria: number, 'Nova Automação': number, 'Agendamento de Execução': number, 'Demanda Interna': number, total: number }> = {}; relevantTasks.forEach(t => { const name = t.automationName || t.subcategory || t.category || 'Não Classificado'; if (!grouped[name]) { grouped[name] = { name, Incidente: 0, Melhoria: 0, 'Nova Automação': 0, 'Agendamento de Execução': 0, 'Demanda Interna': 0, total: 0 }; } if (t.type === 'Incidente') grouped[name].Incidente++; else if (t.type === 'Melhoria') grouped[name].Melhoria++; else if (t.type === 'Agendamento de Execução') grouped[name]['Agendamento de Execução']++; else if (t.type === 'Demanda Interna') grouped[name]['Demanda Interna']++; grouped[name].total++; }); return Object.values(grouped).sort((a, b) => b.Incidente - a.Incidente || b.total - a.total).slice(0, 15); }, [tasks, filterDev]);
  const automationsByManagerData = useMemo(() => { const relevant = activeFilteredTasks.filter(t => t.type === 'Nova Automação'); const grouped: Record<string, number> = {}; relevant.forEach(t => { const area = t.managementArea || 'Sem Gerência'; grouped[area] = (grouped[area] || 0) + 1; }); return Object.entries(grouped).map(([name, value]) => ({ name, value })).sort((a,b) => b.value - a.value); }, [activeFilteredTasks]);
  const fteByManagerData = useMemo(() => { const grouped: Record<string, number> = {}; let total = 0; activeFilteredTasks.forEach(t => { const area = t.managementArea || 'Sem Gerência'; const fte = Number(t.fteValue) || 0; grouped[area] = (grouped[area] || 0) + fte; total += fte; }); const chartData = Object.entries(grouped).map(([name, value]) => ({ name, value })).sort((a,b) => b.value - a.value); return { chartData, total }; }, [activeFilteredTasks]);
  
  const hoursByProjectData = useMemo(() => {
    return tasks
      .filter(t => {
        const matchesType = filterType.length === 0 || filterType.includes(t.type);
        return t.subTasks && t.subTasks.length > 0 && matchesType;
      })
      .map(t => {
        const filteredSubTasks = (t.subTasks || []).filter(st => filterDev.length === 0 || filterDev.includes(st.assignee || ''));
        const est = filteredSubTasks.reduce((acc, st) => acc + (st.estimatedHours || 0), 0);
        const act = filteredSubTasks.reduce((acc, st) => acc + (st.actualHours || 0), 0);
        return { name: t.summary, estimated: est, actual: act, totalSubTasks: t.subTasks?.length || 0 };
      })
      .filter(d => d.estimated > 0 || d.actual > 0)
      .sort((a, b) => b.estimated - a.estimated)
      .slice(0, 10);
  }, [tasks, filterDev, filterType]);

  const hoursByDevData = useMemo(() => {
    const devHours: Record<string, { estimated: number, actual: number }> = {};
    tasks.forEach(t => {
      const matchesType = filterType.length === 0 || filterType.includes(t.type);
      if (!matchesType) return;

      (t.subTasks || []).forEach(st => {
        if (st.assignee && (filterDev.length === 0 || filterDev.includes(st.assignee))) {
          if (!devHours[st.assignee]) devHours[st.assignee] = { estimated: 0, actual: 0 };
          devHours[st.assignee].estimated += (st.estimatedHours || 0);
          devHours[st.assignee].actual += (st.actualHours || 0);
        }
      });
    });
    return Object.entries(devHours)
      .map(([name, hours]) => ({ name, ...hours }))
      .sort((a, b) => b.estimated - a.estimated);
  }, [tasks, filterDev, filterType]);

  const estVsActData = useMemo(() => {
    let totalEst = 0;
    let totalAct = 0;
    tasks.forEach(t => {
      const matchesType = filterType.length === 0 || filterType.includes(t.type);
      const matchesDev = filterDev.length === 0 || filterDev.includes(t.assignee || '');
      
      if (!matchesType) return;

      if (t.subTasks && t.subTasks.length > 0) {
        t.subTasks.forEach(st => {
          if (filterDev.length === 0 || filterDev.includes(st.assignee || '')) {
            totalEst += (st.estimatedHours || 0);
            totalAct += (st.actualHours || 0);
          }
        });
      } else if (matchesDev) {
        totalEst += parseDuration(t.estimatedTime);
        totalAct += parseDuration(t.actualTime);
      }
    });
    return [
      { name: 'Estimado', value: totalEst },
      { name: 'Realizado', value: totalAct }
    ];
  }, [tasks, filterDev, filterType]);

  const portfolioForecastData = useMemo(() => {
    const registeredDevCount = (devs || []).length;
    const hasRegisteredDevs = registeredDevCount > 0;
    const teamSize = registeredDevCount;
    const hoursPerDayPerDev = 8;
    const teamNominalDailyHours = hasRegisteredDevs ? teamSize * hoursPerDayPerDev : 0;
    const teamWeeklyHours = teamNominalDailyHours * 5;
    
    // Focus factor: 75% for realistic development throughput (taking meetings, reviews, blockers into account)
    const teamRealisticDailyHours = hasRegisteredDevs ? Math.max(1, Math.round(teamNominalDailyHours * 0.75)) : 0;
    const teamConservativeDailyHours = hasRegisteredDevs ? Math.max(1, Math.round(teamNominalDailyHours * 0.55)) : 0;

    let totalBacklogHours = 0;
    let incidentHours = 0;
    let featureHours = 0;
    let automationHours = 0;
    let schedulingHours = 0;
    let internalHours = 0;

    activeFilteredTasks.forEach(t => {
      let taskRemaining = 0;
      if (t.subTasks && t.subTasks.length > 0) {
        const subHours = t.subTasks.reduce((acc, st) => {
          if (st.status === 'Concluído') return acc;
          const est = st.estimatedHours || 0;
          const act = st.actualHours || 0;
          return acc + Math.max(0, est - act || (est > 0 ? est : 4));
        }, 0);
        taskRemaining = subHours;
      }
      
      if (taskRemaining === 0) {
        const est = parseDuration(t.estimatedTime);
        const act = parseDuration(t.actualTime);
        taskRemaining = Math.max(0, est - act);
      }

      if (taskRemaining === 0) {
        if (t.type === 'Incidente') taskRemaining = 4;
        else if (t.type === 'Melhoria') taskRemaining = 16;
        else if (t.type === 'Nova Automação') taskRemaining = 40;
        else if (t.type === 'Agendamento de Execução') taskRemaining = 2;
        else if (t.type === 'Demanda Interna') taskRemaining = 8;
        else taskRemaining = 8;
      }

      totalBacklogHours += taskRemaining;
      if (t.type === 'Incidente') incidentHours += taskRemaining;
      else if (t.type === 'Melhoria') featureHours += taskRemaining;
      else if (t.type === 'Nova Automação') automationHours += taskRemaining;
      else if (t.type === 'Agendamento de Execução') schedulingHours += taskRemaining;
      else if (t.type === 'Demanda Interna') internalHours += taskRemaining;
    });

    const hasBacklog = totalBacklogHours > 0;
    const daysOptimistic = hasBacklog && teamNominalDailyHours > 0 ? Math.max(1, Math.ceil(totalBacklogHours / teamNominalDailyHours)) : 0;
    const daysRealistic = hasBacklog && teamRealisticDailyHours > 0 ? Math.max(1, Math.ceil(totalBacklogHours / teamRealisticDailyHours)) : 0;
    const daysConservative = hasBacklog && teamConservativeDailyHours > 0 ? Math.max(1, Math.ceil(totalBacklogHours / teamConservativeDailyHours)) : 0;
    const weeksRealistic = hasBacklog && daysRealistic > 0 ? Math.max(1, Math.ceil(daysRealistic / 5)) : 0;

    const addBusinessDays = (days: number): Date => {
      const d = new Date();
      if (days === 0) return d;
      let added = 0;
      while (added < days) {
        d.setDate(d.getDate() + 1);
        const dayOfWeek = d.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) {
          added++;
        }
      }
      return d;
    };

    const dateOptimistic = addBusinessDays(daysOptimistic);
    const dateRealistic = addBusinessDays(daysRealistic);
    const dateConservative = addBusinessDays(daysConservative);

    const incPct = totalBacklogHours > 0 ? Math.round((incidentHours / totalBacklogHours) * 100) : 0;
    const featPct = totalBacklogHours > 0 ? Math.round((featureHours / totalBacklogHours) * 100) : 0;
    const autoPct = totalBacklogHours > 0 ? Math.round((automationHours / totalBacklogHours) * 100) : 0;
    const schedPct = totalBacklogHours > 0 ? Math.round((schedulingHours / totalBacklogHours) * 100) : 0;
    const intPct = totalBacklogHours > 0 ? Math.max(0, 100 - incPct - featPct - autoPct - schedPct) : 0;

    let healthStatus = { label: 'Excelente', color: 'text-emerald-400', bg: 'bg-emerald-950/60 border-emerald-500/40', dot: 'bg-emerald-400' };
    if (!hasBacklog) {
      healthStatus = { label: 'Backlog Zerado', color: 'text-emerald-400', bg: 'bg-emerald-950/60 border-emerald-500/40', dot: 'bg-emerald-400' };
    } else if (!hasRegisteredDevs) {
      healthStatus = { label: 'Capacidade Não Cadastrada', color: 'text-amber-400', bg: 'bg-amber-950/60 border-amber-500/40', dot: 'bg-amber-400' };
    } else if (daysRealistic > 90) {
      healthStatus = { label: 'Sobrecarga Alta', color: 'text-rose-400', bg: 'bg-rose-950/60 border-rose-500/40', dot: 'bg-rose-400' };
    } else if (daysRealistic > 45) {
      healthStatus = { label: 'Atenção ao Prazo', color: 'text-amber-400', bg: 'bg-amber-950/60 border-amber-500/40', dot: 'bg-amber-400' };
    } else if (daysRealistic > 20) {
      healthStatus = { label: 'Ritmo Estável', color: 'text-sky-400', bg: 'bg-sky-950/60 border-sky-500/40', dot: 'bg-sky-400' };
    }

    return {
      hasRegisteredDevs,
      registeredDevCount,
      teamSize,
      teamNominalDailyHours,
      teamWeeklyHours,
      teamRealisticDailyHours,
      totalBacklogHours: Math.round(totalBacklogHours),
      activeTasksCount: activeFilteredTasks.length,
      incidentHours: Math.round(incidentHours),
      featureHours: Math.round(featureHours),
      automationHours: Math.round(automationHours),
      schedulingHours: Math.round(schedulingHours),
      internalHours: Math.round(internalHours),
      incPct,
      featPct,
      autoPct,
      schedPct,
      intPct,
      daysOptimistic,
      daysRealistic,
      daysConservative,
      weeksRealistic,
      dateOptimistic,
      dateRealistic,
      dateConservative,
      healthStatus,
      avgHoursPerDev: teamSize > 0 ? Math.round(totalBacklogHours / teamSize) : 0
    };
  }, [activeFilteredTasks, devs]);

  const toggleSize = (id: string) => { setWidgets(prev => prev.map(w => w.id === id ? { ...w, size: w.size === 'full' ? 'half' : 'full' } : w)); };
  const moveWidget = (index: number, direction: 'up' | 'down') => { const newWidgets = [...widgets]; if (direction === 'up' && index > 0) { [newWidgets[index], newWidgets[index - 1]] = [newWidgets[index - 1], newWidgets[index]]; } else if (direction === 'down' && index < newWidgets.length - 1) { [newWidgets[index], newWidgets[index + 1]] = [newWidgets[index + 1], newWidgets[index]]; } setWidgets(newWidgets); };
  const toggleVisibility = (id: string) => { setWidgets(prev => prev.map(w => w.id === id ? { ...w, visible: !w.visible } : w)); };
  const changeVisualStyle = (id: string, style: any) => { setWidgets(prev => prev.map(w => w.id === id ? { ...w, visualStyle: style } : w)); };
  const exportPPT = () => { const pres = new pptxgen(); pres.layout = 'LAYOUT_WIDE'; let slide = pres.addSlide(); slide.background = { color: "0f172a" }; slide.addText("Dashboard Nexus Project", { x: 0.5, y: 2, w: '90%', fontSize: 36, color: 'FFFFFF', bold: true, align: 'center' }); slide.addText(`Gerado em: ${new Date().toLocaleDateString()}`, { x: 0.5, y: 3, w: '90%', fontSize: 18, color: '94a3b8', align: 'center' }); slide = pres.addSlide(); slide.background = { color: "0f172a" }; slide.addText("Visão Geral do Portfólio (Demandas Ativas)", { x: 0.5, y: 0.5, fontSize: 18, color: 'FFFFFF', bold: true }); const drawCard = (label: string, value: string, color: string, x: number) => { slide.addShape(pres.ShapeType.roundRect, { x, y: 1.5, w: 1.95, h: 1.5, fill: { color: '1e293b' }, line: { color, width: 2.5 } }); slide.addText(label, { x, y: 1.8, w: 1.95, fontSize: 11, color: '94a3b8', align: 'center' }); slide.addText(value, { x, y: 2.3, w: 1.95, fontSize: 28, color: 'FFFFFF', bold: true, align: 'center' }); }; drawCard("Total Ativos", metrics.total.toString(), 'ffffff', 0.35); drawCard("Incidentes", metrics.incidents.toString(), 'f43f5e', 2.45); drawCard("Melhorias", metrics.features.toString(), '10b981', 4.55); drawCard("Automações", metrics.automations.toString(), '6366f1', 6.65); drawCard("Agendamentos", metrics.schedulings.toString(), 'f59e0b', 8.75); drawCard("Dem. Internas", metrics.internal.toString(), '06b6d4', 10.85); slide = pres.addSlide(); slide.background = { color: "0f172a" }; slide.addText("Volume por Status e Prioridade", { x: 0.5, y: 0.5, fontSize: 18, color: 'FFFFFF', bold: true }); if (priorityData.length > 0) { slide.addChart(pres.ChartType.bar, [ { name: 'Prioridade', labels: priorityData.map(d => d.name), values: priorityData.map(d => d.value) } ], { x: 0.5, y: 1.5, w: 5, h: 4, chartColors: ['8b5cf6'], title: 'Por Prioridade', titleColor: 'ffffff' }); } if (statusByTypeData.length > 0) { const statusLabels = statusByTypeData.map(d => d.name); const incVals = statusByTypeData.map(d => d.Incidente); const melVals = statusByTypeData.map(d => d.Melhoria); const autoVals = statusByTypeData.map(d => d['Nova Automação']); const schVals = statusByTypeData.map(d => d['Agendamento de Execução'] || 0); const intVals = statusByTypeData.map(d => d['Demanda Interna'] || 0); slide.addChart(pres.ChartType.bar, [ { name: 'Incidentes', labels: statusLabels, values: incVals }, { name: 'Melhorias', labels: statusLabels, values: melVals }, { name: 'Automações', labels: statusLabels, values: autoVals }, { name: 'Agendamentos', labels: statusLabels, values: schVals }, { name: 'Demandas Internas', labels: statusLabels, values: intVals } ], { x: 6, y: 1.5, w: 7, h: 4, showLegend: true, barDir: 'col', title: 'Por Status', titleColor: 'ffffff', chartColors: ['f43f5e', '10b981', '6366f1', 'f59e0b', '06b6d4'] }); } slide = pres.addSlide(); slide.background = { color: "0f172a" }; slide.addText("Capacidade da Equipe & Sugestões", { x: 0.5, y: 0.5, fontSize: 18, color: 'FFFFFF', bold: true }); const tableHeader = ['Desenvolvedor', 'Tarefas', 'Horas Estimadas', 'Dias Estimados', 'Status'].map(t => ({ text: t, options: { bold: true, fill: '334155', color: 'ffffff' } })); const tableRows = capacityData.map(d => { const estimatedDays = Math.ceil(d.totalHours / 8); let statusText = 'Livre'; if (d.totalHours > 40) statusText = 'Sobrecarga'; else if (d.totalHours > 24) statusText = 'Ocupado'; else if (d.totalHours > 8) statusText = 'Moderado'; return [d.name, d.activeTasksCount, formatDuration(d.totalHours), `${estimatedDays}d`, statusText]; }); slide.addTable([tableHeader, ...tableRows] as any, { x: 0.5, y: 1.5, w: 12, color: 'cbd5e1', border: { type: 'solid', color: '475569', pt: 0.5 } }); pres.writeFile({ fileName: "Nexus_Dashboard.pptx" }); };

  const renderWidget = (widget: Widget) => {
      const style = widget.visualStyle || 'bar';
      const renderChartContent = () => {
          if (widget.type === 'priority') {
             if (style === 'pie') return <PieChart><Pie data={priorityData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>{priorityData.map((entry, index) => <Cell key={`cell-${index}`} fill={['#8b5cf6', '#a855f7', '#d8b4fe', '#ddd6fe'][index % 4]} />)}</Pie><Tooltip contentStyle={{ backgroundColor: '#1e293b' }} /></PieChart>;
             return <BarChart data={priorityData}><CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} /><XAxis dataKey="name" stroke="#94a3b8" tick={{fontSize: 10}} /><YAxis stroke="#94a3b8" /><Tooltip contentStyle={{ backgroundColor: '#1e293b', borderColor: '#475569', color: '#fff' }} cursor={{fill: '#334155', opacity: 0.4}} /><Bar dataKey="value" fill="#8b5cf6" radius={[4, 4, 0, 0]} barSize={40} /></BarChart>;
          }
          if (widget.type === 'incidentByAuto') {
              if (style === 'pie') return <PieChart><Pie data={incidentByAutoData} dataKey="total" nameKey="name" cx="50%" cy="50%" outerRadius={80} fill="#f43f5e" label>{incidentByAutoData.map((entry, index) => <Cell key={index} fill={['#f43f5e', '#10b981', '#6366f1', '#f59e0b', '#06b6d4'][index % 5]} />)}</Pie><Tooltip contentStyle={{ backgroundColor: '#1e293b' }} /></PieChart>;
              return <BarChart data={incidentByAutoData} layout="vertical" margin={{ left: 10, right: 30, top: 10 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#334155" /><XAxis type="number" stroke="#94a3b8" hide /><YAxis type="category" dataKey="name" width={180} stroke="#94a3b8" tick={{fontSize: 11, fill: '#cbd5e1'}} interval={0} tickLine={false} axisLine={false} /><Tooltip content={<CustomTooltip />} cursor={{fill: '#334155', opacity: 0.2}} /><Legend wrapperStyle={{fontSize: '12px', paddingTop: '10px'}} /><Bar dataKey="Incidente" name="Incidentes" stackId="a" fill="#f43f5e"><LabelList dataKey="Incidente" position="center" fill="#fff" fontSize={10} formatter={(val:number) => val > 0 ? val : ''} /></Bar><Bar dataKey="Melhoria" name="Melhorias" stackId="a" fill="#10b981"><LabelList dataKey="Melhoria" position="center" fill="#fff" fontSize={10} formatter={(val:number) => val > 0 ? val : ''} /></Bar><Bar dataKey="Nova Automação" name="Novas Auto." stackId="a" fill="#6366f1"><LabelList dataKey="Nova Automação" position="center" fill="#fff" fontSize={10} formatter={(val:number) => val > 0 ? val : ''} /></Bar><Bar dataKey="Agendamento de Execução" name="Agendamentos" stackId="a" fill="#f59e0b"><LabelList dataKey="Agendamento de Execução" position="center" fill="#fff" fontSize={10} formatter={(val:number) => val > 0 ? val : ''} /></Bar><Bar dataKey="Demanda Interna" name="Demandas Internas" stackId="a" fill="#06b6d4" radius={[0, 4, 4, 0]}><LabelList dataKey="Demanda Interna" position="center" fill="#fff" fontSize={10} formatter={(val:number) => val > 0 ? val : ''} /></Bar></BarChart>;
          }
          if (widget.type === 'status') {
             return <BarChart data={statusByTypeData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }} barSize={40}><CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} /><XAxis dataKey="name" stroke="#94a3b8" tick={{fontSize: 10}} /><YAxis stroke="#94a3b8" /><Tooltip content={<CustomTooltip />} cursor={{fill: '#334155', opacity: 0.2}} /><Legend wrapperStyle={{paddingTop: '10px'}} /><Bar dataKey="Incidente" stackId="a" fill="#f43f5e"><LabelList dataKey="Incidente" content={renderCustomBarLabel} /></Bar><Bar dataKey="Melhoria" stackId="a" fill="#10b981"><LabelList dataKey="Melhoria" content={renderCustomBarLabel} /></Bar><Bar dataKey="Nova Automação" stackId="a" fill="#6366f1"><LabelList dataKey="Nova Automação" content={renderCustomBarLabel} /></Bar><Bar dataKey="Agendamento de Execução" name="Agendamento" stackId="a" fill="#f59e0b"><LabelList dataKey="Agendamento de Execução" content={renderCustomBarLabel} /></Bar><Bar dataKey="Demanda Interna" name="Demanda Interna" stackId="a" fill="#06b6d4" radius={[4, 4, 0, 0]}><LabelList dataKey="Demanda Interna" content={renderCustomBarLabel} /></Bar></BarChart>;
          }
          if (widget.type === 'devType') {
              return <ComposedChart data={devTypeData} layout="vertical" margin={{ top: 5, right: 60, left: 10, bottom: 5 }} barSize={32}><CartesianGrid strokeDasharray="3 3" stroke="#334155" horizontal={false} vertical={true} opacity={0.2} /><XAxis type="number" stroke="#64748b" tick={{fontSize: 10}} hide /><YAxis dataKey="name" type="category" stroke="#94a3b8" tick={{fontSize: 12, fill: '#cbd5e1', fontWeight: 500}} width={150} interval={0} tickLine={false} axisLine={false} /><Tooltip content={<CustomTooltip />} cursor={{fill: '#334155', opacity: 0.2}} /><Legend wrapperStyle={{paddingTop: '10px'}} /><Bar dataKey="Incidente" stackId="a" fill="#f43f5e" radius={[4, 0, 0, 4]}><LabelList dataKey="Incidente" content={renderCustomBarLabel} /></Bar><Bar dataKey="Melhoria" stackId="a" fill="#10b981"><LabelList dataKey="Melhoria" content={renderCustomBarLabel} /></Bar><Bar dataKey="Nova Automação" stackId="a" fill="#6366f1"><LabelList dataKey="Nova Automação" content={renderCustomBarLabel} /></Bar><Bar dataKey="Agendamento de Execução" name="Agendamentos" stackId="a" fill="#f59e0b"><LabelList dataKey="Agendamento de Execução" content={renderCustomBarLabel} /></Bar><Bar dataKey="Demanda Interna" name="Demandas Internas" stackId="a" fill="#06b6d4" radius={[0, 4, 4, 0]}><LabelList dataKey="Demanda Interna" content={renderCustomBarLabel} /></Bar><Line dataKey="total" stroke="none" isAnimationActive={false}><LabelList dataKey="total" position="right" style={{ fill: "#94a3b8", fontSize: "12px", fontWeight: "bold" }} formatter={(val: any) => `Total: ${val}`} /></Line></ComposedChart>;
          }
          if (widget.type === 'automationsByManager') {
             return <BarChart data={automationsByManagerData}><CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} /><XAxis dataKey="name" stroke="#94a3b8" tick={{fontSize: 10}} /><YAxis stroke="#94a3b8" allowDecimals={false} /><Tooltip contentStyle={{ backgroundColor: '#1e293b', borderColor: '#475569', color: '#fff' }} cursor={{fill: '#334155', opacity: 0.4}} /><Bar dataKey="value" name="Automações" fill="#6366f1" radius={[4, 4, 0, 0]} barSize={40}><LabelList dataKey="value" position="top" fill="#fff" /></Bar></BarChart>;
          }
          if (widget.type === 'fteByManager') {
             return (
                 <div className="h-full flex flex-col relative">
                     <div className="absolute top-0 right-0 bg-slate-700/50 px-2 py-1 rounded text-xs text-white z-10">Total: {fteByManagerData.total.toFixed(2)}</div>
                     <ResponsiveContainer width="100%" height="100%"><BarChart data={fteByManagerData.chartData}><CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} /><XAxis dataKey="name" stroke="#94a3b8" tick={{fontSize: 10}} /><YAxis stroke="#94a3b8" /><Tooltip contentStyle={{ backgroundColor: '#1e293b', borderColor: '#475569', color: '#fff' }} cursor={{fill: '#334155', opacity: 0.4}} /><Bar dataKey="value" name="Valor FTE" fill="#10b981" radius={[4, 4, 0, 0]} barSize={40}><LabelList dataKey="value" position="top" fill="#fff" formatter={(val:number) => val.toFixed(2)} /></Bar></BarChart></ResponsiveContainer>
                 </div>
             );
          }
          if (widget.type === 'hoursByProject') {
              return (
                  <BarChart data={hoursByProjectData} layout="vertical" margin={{ left: 20, right: 30 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" horizontal={false} />
                      <XAxis type="number" stroke="#94a3b8" />
                      <YAxis type="category" dataKey="name" stroke="#94a3b8" width={150} tick={{fontSize: 10}} />
                      <Tooltip contentStyle={{ backgroundColor: '#1e293b', borderColor: '#475569' }} />
                      <Legend />
                      <Bar dataKey="estimated" name="Estimado (h)" fill="#6366f1" radius={[0, 4, 4, 0]} />
                      <Bar dataKey="actual" name="Realizado (h)" fill="#10b981" radius={[0, 4, 4, 0]} />
                  </BarChart>
              );
          }
          if (widget.type === 'hoursByDev') {
              return (
                  <BarChart data={hoursByDevData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
                      <XAxis dataKey="name" stroke="#94a3b8" tick={{fontSize: 10}} />
                      <YAxis stroke="#94a3b8" />
                      <Tooltip contentStyle={{ backgroundColor: '#1e293b', borderColor: '#475569' }} />
                      <Legend />
                      <Bar dataKey="estimated" name="Estimado (h)" fill="#6366f1" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="actual" name="Realizado (h)" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
              );
          }
          if (widget.type === 'estVsAct') {
              return (
                  <PieChart>
                      <Pie data={estVsActData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                          {estVsActData.map((entry, index) => <Cell key={index} fill={index === 0 ? '#6366f1' : '#10b981'} />)}
                      </Pie>
                      <Tooltip contentStyle={{ backgroundColor: '#1e293b', borderColor: '#475569' }} />
                      <Legend />
                  </PieChart>
              );
          }
          return null;
      };
      return (
          <div className="h-full flex flex-col">
             <div className="flex justify-between items-center mb-4"><h3 className="text-lg font-semibold text-slate-200">{widget.title}</h3><div className="flex items-center gap-2">{isEditMode && ['priority', 'status', 'incidentByAuto', 'automationsByManager', 'fteByManager', 'hoursByProject', 'hoursByDev', 'estVsAct'].includes(widget.type) && (<select className="bg-slate-900 border border-slate-600 text-xs text-white rounded px-2 py-1 outline-none" value={widget.visualStyle || 'bar'} onChange={(e) => changeVisualStyle(widget.id, e.target.value)}><option value="bar">Barras</option><option value="pie">Pizza</option></select>)}{isEditMode && (<div className="flex items-center gap-1 bg-slate-900 rounded p-1"><button onClick={() => toggleSize(widget.id)} className="p-1 hover:text-indigo-400 text-slate-400">↔</button><button onClick={() => toggleVisibility(widget.id)} className="p-1 hover:text-rose-400 text-slate-400">✕</button></div>)}</div></div>
             <div className="flex-1 min-h-[250px]">
                  {widget.type === 'cards' && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4 h-full">
                      <div 
                        onClick={() => { setSelectedKpiModal('total'); setKpiSearch(''); }} 
                        className="bg-slate-900/60 p-4 rounded-xl border border-slate-700/80 hover:border-indigo-400 hover:bg-slate-800/80 transition-all cursor-pointer group flex flex-col justify-between shadow-sm hover:shadow-lg animate-fade-in"
                        title="Clique para ver a lista de todas as demandas ativas"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-slate-400 text-xs uppercase font-bold tracking-wider">Total (Ativos)</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-white/5 border border-white/10 group-hover:bg-indigo-600/30 group-hover:border-indigo-500/50 text-slate-300 group-hover:text-indigo-200 transition-all font-semibold flex items-center gap-1 shrink-0">
                            Ver detalhes →
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between mt-2">
                          <span className="text-3xl font-bold text-white group-hover:text-slate-100 transition-colors">{metrics.total}</span>
                          <span className="text-[11px] text-slate-500 font-medium">em aberto</span>
                        </div>
                      </div>
                      
                      <div 
                        onClick={() => { setSelectedKpiModal('incidents'); setKpiSearch(''); }} 
                        style={{ animationDelay: '40ms' }}
                        className="bg-rose-950/20 p-4 rounded-xl border border-rose-500/30 hover:border-rose-400 hover:bg-rose-950/40 transition-all cursor-pointer group flex flex-col justify-between shadow-sm hover:shadow-lg animate-fade-in"
                        title="Clique para ver os Incidentes"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-rose-400 text-xs uppercase font-bold tracking-wider">Incidentes</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-rose-500/10 border border-rose-500/20 group-hover:bg-rose-600/30 group-hover:border-rose-400 text-rose-300 group-hover:text-rose-100 transition-all font-semibold flex items-center gap-1 shrink-0">
                            Ver detalhes →
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between mt-2">
                          <span className="text-3xl font-bold text-white group-hover:text-rose-100 transition-colors">{metrics.incidents}</span>
                          <span className="text-[11px] text-rose-300/70 font-medium">em aberto</span>
                        </div>
                      </div>
                      
                      <div 
                        onClick={() => { setSelectedKpiModal('features'); setKpiSearch(''); }} 
                        style={{ animationDelay: '80ms' }}
                        className="bg-emerald-950/20 p-4 rounded-xl border border-emerald-500/30 hover:border-emerald-400 hover:bg-emerald-950/40 transition-all cursor-pointer group flex flex-col justify-between shadow-sm hover:shadow-lg animate-fade-in"
                        title="Clique para ver as Melhorias"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-emerald-400 text-xs uppercase font-bold tracking-wider">Melhorias</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 group-hover:bg-emerald-600/30 group-hover:border-emerald-400 text-emerald-300 group-hover:text-emerald-100 transition-all font-semibold flex items-center gap-1 shrink-0">
                            Ver detalhes →
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between mt-2">
                          <span className="text-3xl font-bold text-white group-hover:text-emerald-100 transition-colors">{metrics.features}</span>
                          <span className="text-[11px] text-emerald-300/70 font-medium">em aberto</span>
                        </div>
                      </div>
                      
                      <div 
                        onClick={() => { setSelectedKpiModal('automations'); setKpiSearch(''); }} 
                        style={{ animationDelay: '120ms' }}
                        className="bg-indigo-950/20 p-4 rounded-xl border border-indigo-500/30 hover:border-indigo-400 hover:bg-indigo-950/40 transition-all cursor-pointer group flex flex-col justify-between shadow-sm hover:shadow-lg animate-fade-in"
                        title="Clique para ver as Automações"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-indigo-400 text-xs uppercase font-bold tracking-wider">Automações</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-indigo-500/10 border border-indigo-500/20 group-hover:bg-indigo-600/30 group-hover:border-indigo-400 text-indigo-300 group-hover:text-indigo-100 transition-all font-semibold flex items-center gap-1 shrink-0">
                            Ver detalhes →
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between mt-2">
                          <span className="text-3xl font-bold text-white group-hover:text-indigo-100 transition-colors">{metrics.automations}</span>
                          <span className="text-[11px] text-indigo-300/70 font-medium">em aberto</span>
                        </div>
                      </div>

                      <div 
                        onClick={() => { setSelectedKpiModal('schedulings'); setKpiSearch(''); }} 
                        style={{ animationDelay: '160ms' }}
                        className="bg-amber-950/20 p-4 rounded-xl border border-amber-500/30 hover:border-amber-400 hover:bg-amber-950/40 transition-all cursor-pointer group flex flex-col justify-between shadow-sm hover:shadow-lg animate-fade-in"
                        title="Clique para ver os Agendamentos de Execução"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-amber-400 text-xs uppercase font-bold tracking-wider">Agendamentos</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/20 group-hover:bg-amber-600/30 group-hover:border-amber-400 text-amber-300 group-hover:text-amber-100 transition-all font-semibold flex items-center gap-1 shrink-0">
                            Ver detalhes →
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between mt-2">
                          <span className="text-3xl font-bold text-white group-hover:text-amber-100 transition-colors">{metrics.schedulings}</span>
                          <span className="text-[11px] text-amber-300/70 font-medium">em aberto</span>
                        </div>
                      </div>

                      <div 
                        onClick={() => { setSelectedKpiModal('internal'); setKpiSearch(''); }} 
                        style={{ animationDelay: '200ms' }}
                        className="bg-cyan-950/20 p-4 rounded-xl border border-cyan-500/30 hover:border-cyan-400 hover:bg-cyan-950/40 transition-all cursor-pointer group flex flex-col justify-between shadow-sm hover:shadow-lg animate-fade-in"
                        title="Clique para ver as Demandas Internas"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-cyan-400 text-xs uppercase font-bold tracking-wider">Demandas Internas</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-500/20 group-hover:bg-cyan-600/30 group-hover:border-cyan-400 text-cyan-300 group-hover:text-cyan-100 transition-all font-semibold flex items-center gap-1 shrink-0">
                            Ver detalhes →
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between mt-2">
                          <span className="text-3xl font-bold text-white group-hover:text-cyan-100 transition-colors">{metrics.internal}</span>
                          <span className="text-[11px] text-cyan-300/70 font-medium">em aberto</span>
                        </div>
                      </div>
                    </div>
                  )}
                 {widget.type === 'completedKPIs' && (<div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4 h-full"><div className="bg-indigo-900/10 p-4 rounded-lg border-t-2 border-indigo-500 flex flex-col justify-between animate-fade-in transition-all hover:bg-indigo-900/20"><span className="text-indigo-300 text-xs uppercase font-bold">Total Concluído</span><span className="text-3xl font-bold text-white">{completedMetrics.total}</span></div><div style={{ animationDelay: '40ms' }} className="bg-slate-900/50 p-4 rounded-lg border-t-2 border-rose-800 flex flex-col justify-between opacity-80 animate-fade-in transition-all hover:opacity-100"><span className="text-rose-300 text-xs uppercase font-bold">Incid. Fechados</span><span className="text-3xl font-bold text-slate-300">{completedMetrics.incidents}</span></div><div style={{ animationDelay: '80ms' }} className="bg-slate-900/50 p-4 rounded-lg border-t-2 border-emerald-800 flex flex-col justify-between opacity-80 animate-fade-in transition-all hover:opacity-100"><span className="text-emerald-300 text-xs uppercase font-bold">Melhorias Entregues</span><span className="text-3xl font-bold text-slate-300">{completedMetrics.features}</span></div><div style={{ animationDelay: '120ms' }} className="bg-slate-900/50 p-4 rounded-lg border-t-2 border-indigo-800 flex flex-col justify-between opacity-80 animate-fade-in transition-all hover:opacity-100"><span className="text-indigo-300 text-xs uppercase font-bold">Automações Entregues</span><span className="text-3xl font-bold text-slate-300">{completedMetrics.automations}</span></div><div style={{ animationDelay: '160ms' }} className="bg-slate-900/50 p-4 rounded-lg border-t-2 border-amber-600 flex flex-col justify-between opacity-80 animate-fade-in transition-all hover:opacity-100"><span className="text-amber-300 text-xs uppercase font-bold">Agendamentos Executados</span><span className="text-3xl font-bold text-slate-300">{completedMetrics.schedulings}</span></div><div style={{ animationDelay: '200ms' }} className="bg-slate-900/50 p-4 rounded-lg border-t-2 border-cyan-600 flex flex-col justify-between opacity-80 animate-fade-in transition-all hover:opacity-100"><span className="text-cyan-300 text-xs uppercase font-bold">Internas Concluídas</span><span className="text-3xl font-bold text-slate-300">{completedMetrics.internal}</span></div></div>)}
                 {widget.type === 'capacity' && (<div className="h-full flex flex-col">{capacityData.length > 0 && (<div className="bg-emerald-900/20 border border-emerald-700/50 px-4 py-4 rounded-lg mb-4 flex items-center gap-4"><div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-500 flex items-center justify-center text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.3)]"><IconClock className="w-6 h-6" /></div><div><p className="text-[11px] text-emerald-400 font-bold uppercase tracking-widest mb-1">Sugestão (Disponível 1º)</p><p className="text-xl text-white font-bold leading-none">{capacityData[0].name}</p><p className="text-xs text-slate-400 mt-1">Livre em aprox. <span className="text-white font-mono">{formatDuration(capacityData[0].totalHours)}</span></p></div></div>)}<div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-2"><table className="w-full text-sm"><thead className="text-xs text-slate-400 uppercase bg-slate-900/50"><tr><th className="text-left p-2 rounded-l">Dev</th><th className="text-center p-2">Qtd</th><th className="text-center p-2">Backlog</th><th className="text-center p-2">Dias Est.</th><th className="text-center p-2 rounded-r">Saúde</th></tr></thead><tbody className="divide-y divide-slate-700/50">{capacityData.map((dev, idx) => { const estimatedDays = Math.ceil(dev.totalHours / 8); let statusColor = 'bg-emerald-500 text-white'; let statusText = 'Livre'; let barColor = 'bg-emerald-500'; if (dev.totalHours > 40) { statusColor = 'bg-rose-500 text-white'; statusText = 'Sobrecarga'; barColor = 'bg-rose-500'; } else if (dev.totalHours > 24) { statusColor = 'bg-orange-500 text-white'; statusText = 'Ocupado'; barColor = 'bg-orange-500'; } else if (dev.totalHours > 8) { statusColor = 'bg-yellow-500 text-black'; statusText = 'Moderado'; barColor = 'bg-yellow-500'; } return (<tr key={dev.name} className="group hover:bg-slate-700/30"><td className="p-2"><div className="font-medium text-slate-200">{dev.name}</div><div className="w-full h-1.5 bg-slate-800 rounded-full mt-1 overflow-hidden"><div className={`h-full ${barColor}`} style={{ width: `${Math.min((dev.totalHours / 60) * 100, 100)}%` }}></div></div></td><td className="p-2 text-center text-slate-300 font-bold">{dev.activeTasksCount}</td><td className="p-2 text-center font-mono text-slate-300">{formatDuration(dev.totalHours)}</td><td className="p-2 text-center text-slate-400">{estimatedDays}d</td><td className="p-2 text-center"><span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${statusColor}`}>{statusText}</span></td></tr>) })}</tbody></table></div></div>)}
                 {widget.type === 'portfolioForecast' && (
                    <div className="flex flex-col h-full space-y-4 animate-fade-in">
                      {/* Top Hero Banner with Projected Completion Date */}
                      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-950/70 via-dark-900 to-dark-850 p-4 sm:p-5 border border-indigo-500/30 shadow-lg">
                        <div className="absolute right-0 top-0 -mt-4 -mr-4 w-36 h-36 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none"></div>
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse"></span>
                                Projeção de Conclusão Estimada (Cenário Realista)
                              </span>
                              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${portfolioForecastData.healthStatus.bg} ${portfolioForecastData.healthStatus.color}`}>
                                {portfolioForecastData.healthStatus.label}
                              </span>
                            </div>
                            {portfolioForecastData.totalBacklogHours === 0 ? (
                              <div>
                                <h4 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                                  Backlog Zerado
                                </h4>
                                <p className="text-xs text-slate-400 mt-1">
                                  Estimado em <strong className="text-white font-mono">0 dias úteis</strong> (0 semanas). Não há demandas pendentes para o filtro atual.
                                </p>
                              </div>
                            ) : !portfolioForecastData.hasRegisteredDevs ? (
                              <div>
                                <h4 className="text-2xl sm:text-3xl font-extrabold text-amber-300 tracking-tight">
                                  Capacidade Não Cadastrada
                                </h4>
                                <p className="text-xs text-slate-400 mt-1">
                                  Cadastre desenvolvedores em <strong className="text-white font-mono">Devs</strong> no cabeçalho para calcular a estimativa da equipe.
                                </p>
                              </div>
                            ) : (
                              <div>
                                <div className="flex items-baseline gap-3 flex-wrap">
                                  <h4 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                                    {portfolioForecastData.dateRealistic.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
                                  </h4>
                                  <span className="text-xs text-indigo-300 font-medium capitalize">
                                    ({portfolioForecastData.dateRealistic.toLocaleDateString('pt-BR', { weekday: 'long' })})
                                  </span>
                                </div>
                                <p className="text-xs text-slate-400 mt-1">
                                  Estimado em <strong className="text-white font-mono">{portfolioForecastData.daysRealistic} dias úteis</strong> (~{portfolioForecastData.weeksRealistic} semanas) considerando <span className="text-indigo-300 font-semibold">75% de foco efetivo</span> da equipe em desenvolvimento.
                                </p>
                              </div>
                            )}
                          </div>

                          {/* Quick Capacity & Backlog Tag */}
                          <div className="flex items-center gap-3 bg-dark-950/80 border border-slate-800 p-3 rounded-xl shrink-0">
                            <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-400 flex items-center justify-center shrink-0">
                              <IconClock className="w-5 h-5" />
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-400 uppercase font-semibold">
                                {portfolioForecastData.hasRegisteredDevs ? 'Ritmo de Queima' : 'Capacidade da Equipe'}
                              </div>
                              <div className="text-sm font-bold text-white font-mono">
                                {portfolioForecastData.hasRegisteredDevs 
                                  ? `${portfolioForecastData.teamRealisticDailyHours}h / dia útil` 
                                  : 'Não Cadastrada'}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {portfolioForecastData.hasRegisteredDevs
                                  ? `${portfolioForecastData.teamSize} ${portfolioForecastData.teamSize === 1 ? 'dev disponível' : 'devs disponíveis'}`
                                  : '0 desenvolvedores cadastrados'}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 3 Scenarios Comparison Cards */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {/* Scenario 1: Optimistic */}
                        <div className="bg-dark-900/60 p-3.5 rounded-xl border border-slate-800/80 hover:border-emerald-500/40 transition-all flex flex-col justify-between space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1 font-semibold">
                              <span>⚡</span> Cenário Otimista
                            </span>
                            <span className="text-[10px] bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 px-1.5 py-0.5 rounded font-mono font-semibold">
                              100% Capacidade
                            </span>
                          </div>
                          <div>
                            <div className="text-lg font-bold text-white">
                              {portfolioForecastData.totalBacklogHours === 0 
                                ? 'Backlog Zerado' 
                                : portfolioForecastData.dateOptimistic.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {portfolioForecastData.totalBacklogHours === 0 ? (
                                <span className="text-emerald-400 font-semibold">0 dias úteis pendentes</span>
                              ) : (
                                <><strong className="text-emerald-300 font-mono">{portfolioForecastData.daysOptimistic} dias úteis</strong> ({portfolioForecastData.teamNominalDailyHours}h/dia)</>
                              )}
                            </div>
                          </div>
                          <p className="text-[10px] text-slate-500">Dedicação total sem bloqueios, incidentes críticos ou reuniões externas.</p>
                        </div>

                        {/* Scenario 2: Realistic (Featured) */}
                        <div className="bg-indigo-950/20 p-3.5 rounded-xl border border-indigo-500/40 shadow-md shadow-indigo-950/20 flex flex-col justify-between space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-400 flex items-center gap-1 font-semibold">
                              <span>🎯</span> Cenário Realista
                            </span>
                            <span className="text-[10px] bg-indigo-900/60 border border-indigo-500/40 text-indigo-200 px-1.5 py-0.5 rounded font-mono font-bold">
                              Recomendado (75%)
                            </span>
                          </div>
                          <div>
                            <div className="text-lg font-bold text-white">
                              {portfolioForecastData.totalBacklogHours === 0 
                                ? 'Backlog Zerado' 
                                : portfolioForecastData.dateRealistic.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {portfolioForecastData.totalBacklogHours === 0 ? (
                                <span className="text-indigo-300 font-semibold">0 dias úteis pendentes</span>
                              ) : (
                                <><strong className="text-indigo-300 font-mono">{portfolioForecastData.daysRealistic} dias úteis</strong> ({portfolioForecastData.teamRealisticDailyHours}h/dia)</>
                              )}
                            </div>
                          </div>
                          <p className="text-[10px] text-slate-400">Pondera cerimônias ágeis, code reviews e atividades de suporte operacional.</p>
                        </div>

                        {/* Scenario 3: Conservative */}
                        <div className="bg-dark-900/60 p-3.5 rounded-xl border border-slate-800/80 hover:border-amber-500/40 transition-all flex flex-col justify-between space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1 font-semibold">
                              <span>🛡</span> Cenário Conservador
                            </span>
                            <span className="text-[10px] bg-amber-950/60 border border-amber-500/30 text-amber-300 px-1.5 py-0.5 rounded font-mono font-semibold">
                              Margem de Risco
                            </span>
                          </div>
                          <div>
                            <div className="text-lg font-bold text-white">
                              {portfolioForecastData.totalBacklogHours === 0 
                                ? 'Backlog Zerado' 
                                : portfolioForecastData.dateConservative.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {portfolioForecastData.totalBacklogHours === 0 ? (
                                <span className="text-amber-300 font-semibold">0 dias úteis pendentes</span>
                              ) : (
                                <><strong className="text-amber-300 font-mono">{portfolioForecastData.daysConservative} dias úteis</strong> (~55% vazão)</>
                              )}
                            </div>
                          </div>
                          <p className="text-[10px] text-slate-500">Inclui margem de segurança para dependências externas e retrabalho.</p>
                        </div>
                      </div>

                      {/* Metric Pillars Row */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                        <div className="bg-dark-900/50 p-3 rounded-xl border border-slate-800/70">
                          <span className="text-[10px] text-slate-400 uppercase font-semibold block mb-0.5">Backlog Restante</span>
                          <span className="text-xl font-bold text-white font-mono">{portfolioForecastData.totalBacklogHours}h</span>
                          <span className="text-[10px] text-slate-500 block">{portfolioForecastData.activeTasksCount} demandas ativas</span>
                        </div>
                        <div className="bg-dark-900/50 p-3 rounded-xl border border-slate-800/70">
                          <span className="text-[10px] text-slate-400 uppercase font-semibold block mb-0.5">Capacidade Diária</span>
                          <span className="text-xl font-bold text-white font-mono">{portfolioForecastData.teamNominalDailyHours}h</span>
                          <span className="text-[10px] text-slate-500 block">{portfolioForecastData.teamSize} devs × 8h/dia</span>
                        </div>
                        <div className="bg-dark-900/50 p-3 rounded-xl border border-slate-800/70">
                          <span className="text-[10px] text-slate-400 uppercase font-semibold block mb-0.5">Capacidade Semanal</span>
                          <span className="text-xl font-bold text-white font-mono">{portfolioForecastData.teamWeeklyHours}h</span>
                          <span className="text-[10px] text-slate-500 block">40h semanais por dev</span>
                        </div>
                        <div className="bg-dark-900/50 p-3 rounded-xl border border-slate-800/70">
                          <span className="text-[10px] text-slate-400 uppercase font-semibold block mb-0.5">Média por Dev</span>
                          <span className="text-xl font-bold text-white font-mono">{portfolioForecastData.avgHoursPerDev}h</span>
                          <span className="text-[10px] text-slate-500 block">carga média equilibrada</span>
                        </div>
                      </div>

                      {/* Backlog Composition Segmented Bar */}
                      <div className="bg-dark-900/40 p-3.5 rounded-xl border border-slate-800/70 space-y-2">
                        <div className="flex justify-between items-center text-xs">
                          <span className="font-semibold text-slate-300">Distribuição do Backlog Pendente</span>
                          <span className="text-slate-400 font-mono text-[11px]">Total Estimado: {portfolioForecastData.totalBacklogHours}h</span>
                        </div>
                        <div className="w-full h-2.5 bg-dark-950 rounded-full overflow-hidden flex">
                          <div style={{ width: `${portfolioForecastData.autoPct}%` }} className="bg-indigo-500 h-full transition-all" title={`Automações: ${portfolioForecastData.automationHours}h (${portfolioForecastData.autoPct}%)`}></div>
                          <div style={{ width: `${portfolioForecastData.featPct}%` }} className="bg-emerald-500 h-full transition-all" title={`Melhorias: ${portfolioForecastData.featureHours}h (${portfolioForecastData.featPct}%)`}></div>
                          <div style={{ width: `${portfolioForecastData.incPct}%` }} className="bg-rose-500 h-full transition-all" title={`Incidentes: ${portfolioForecastData.incidentHours}h (${portfolioForecastData.incPct}%)`}></div>
                          <div style={{ width: `${portfolioForecastData.schedPct}%` }} className="bg-amber-500 h-full transition-all" title={`Agendamentos: ${portfolioForecastData.schedulingHours}h (${portfolioForecastData.schedPct}%)`}></div>
                          <div style={{ width: `${portfolioForecastData.intPct}%` }} className="bg-cyan-500 h-full transition-all" title={`Demandas Internas: ${portfolioForecastData.internalHours}h (${portfolioForecastData.intPct}%)`}></div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-400 pt-1 gap-2">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-indigo-500"></span>
                            <span>Automações: <strong className="text-slate-200 font-mono">{portfolioForecastData.automationHours}h</strong> ({portfolioForecastData.autoPct}%)</span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                            <span>Melhorias: <strong className="text-slate-200 font-mono">{portfolioForecastData.featureHours}h</strong> ({portfolioForecastData.featPct}%)</span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                            <span>Incidentes: <strong className="text-slate-200 font-mono">{portfolioForecastData.incidentHours}h</strong> ({portfolioForecastData.incPct}%)</span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                            <span>Agendamentos: <strong className="text-slate-200 font-mono">{portfolioForecastData.schedulingHours}h</strong> ({portfolioForecastData.schedPct}%)</span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-cyan-500"></span>
                            <span>Dem. Internas: <strong className="text-slate-200 font-mono">{portfolioForecastData.internalHours}h</strong> ({portfolioForecastData.intPct}%)</span>
                          </span>
                        </div>
                      </div>
                    </div>
                 )}
                 {['priority', 'status', 'devType', 'incidentByAuto', 'automationsByManager', 'hoursByProject', 'hoursByDev', 'estVsAct'].includes(widget.type) && (<ResponsiveContainer width="100%" height="100%">{renderChartContent() as any}</ResponsiveContainer>)}
                 {widget.type === 'fteByManager' && renderChartContent()}
             </div>
          </div>
      )
  }
  return (
    <div className="space-y-6 animate-fade-in pb-20">
      {/* Today Schedulings & Upcoming Deadlines Proactive Reminder Banner */}
      <TodayNotificationBanner 
        tasks={tasks} 
        user={user} 
        onOpenNotificationCenter={() => onOpenNotifications && onOpenNotifications()} 
        onEditTask={onEditTask} 
      />

      <div className="relative z-30 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">One Page Report</h2>
          <p className="text-slate-400 text-sm">Visão executiva e operacional do projeto</p>
        </div>
        <div className="flex flex-wrap gap-2.5 w-full md:w-auto items-center">
          <div className="flex gap-2 w-full md:w-auto">
            <MultiSelect options={TASK_TYPES} selected={filterType} onChange={setFilterType} placeholder="Tipos: Todos" />
            <MultiSelect options={['Não Atribuído', ...devs.map(d => d.name)]} selected={filterDev} onChange={setFilterDev} placeholder="Devs: Todos" />
          </div>
          {onOpenNotifications && (
            <Button 
              onClick={onOpenNotifications} 
              variant="secondary" 
              className="h-9 px-3 text-xs font-semibold gap-1.5 shadow-sm text-slate-300 hover:text-white"
              title="Abrir Central de Notificações, Lembretes de Prazos e Agendamentos"
            >
              <IconBell className="w-3.5 h-3.5 text-indigo-400" />
              <span className="hidden sm:inline">Lembretes & Prazos</span>
              <span className="sm:hidden">Lembretes</span>
            </Button>
          )}
          {onOpenUpload && (
            <Button onClick={onOpenUpload} variant="success" className="h-9 px-3.5 text-xs font-bold shadow-sm shadow-emerald-950/40">
              <IconUpload className="w-3.5 h-3.5" /> Importar Planilha
            </Button>
          )}
          <Button onClick={() => setIsEditMode(!isEditMode)} variant={isEditMode ? "success" : "secondary"} className="h-9 px-3.5 text-xs font-semibold">
            {isEditMode ? '✔ Salvar Layout' : '⚙ Editar Layout'}
          </Button>
          <Button onClick={exportPPT} variant="primary" className="h-9 px-3.5 text-xs font-semibold shadow-sm shadow-indigo-950/40">
            <IconDownload className="w-3.5 h-3.5" /> Exportar PPT
          </Button>
        </div>
      </div>
      {isEditMode && widgets.some(w => !w.visible) && (
        <div className="bg-slate-800 p-4 rounded-xl border border-slate-600 flex gap-4 items-center overflow-x-auto animate-slide-in">
          <span className="text-sm text-slate-400 font-medium whitespace-nowrap">Widgets Disponíveis:</span>
          {widgets.filter(w => !w.visible).map(w => (
            <button key={w.id} onClick={() => toggleVisibility(w.id)} className="bg-slate-700 hover:bg-indigo-600 px-3 py-1 rounded text-xs text-white transition-colors border border-slate-600 flex items-center gap-2">
              <IconPlus className="w-3 h-3" /> {w.title}
            </button>
          ))}
        </div>
      )}

      {/* Helpful Empty State Banner if no tasks exist yet */}
      {tasks.length === 0 && (
        <div className="bg-gradient-to-r from-indigo-950/70 via-slate-900 to-emerald-950/70 border-2 border-dashed border-indigo-500/40 rounded-2xl p-6 sm:p-8 text-center space-y-3 shadow-xl animate-fade-in">
          <div className="w-14 h-14 bg-indigo-600/20 text-indigo-400 rounded-2xl border border-indigo-500/30 flex items-center justify-center mx-auto shadow-inner">
            <IconUpload className="w-7 h-7" />
          </div>
          <h3 className="text-lg sm:text-xl font-bold text-white">Sua Base de Demandas está Pronta para Começar</h3>
          <p className="text-xs sm:text-sm text-slate-300 max-w-lg mx-auto leading-relaxed">
            Faça upload da sua planilha Excel de backup (.xlsx, .xls ou .csv) para sincronizar automaticamente todas as demandas, robôs e desenvolvedores no sistema.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {onOpenUpload && (
              <button 
                type="button"
                onClick={onOpenUpload}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-emerald-900/40 flex items-center gap-2 cursor-pointer transition-transform hover:scale-105 active:scale-95"
              >
                <IconUpload className="w-4 h-4" />
                Importar Planilha Excel / Backup
              </button>
            )}
            {onCreateTask && (
              <button 
                type="button"
                onClick={onCreateTask}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-indigo-900/40 flex items-center gap-2 cursor-pointer transition-transform hover:scale-105 active:scale-95"
              >
                <IconPlus className="w-4 h-4" />
                Cadastrar Demanda Manual
              </button>
            )}
            <button 
              type="button"
              onClick={() => ExcelService.downloadTemplateExcel()}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-xl text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors"
              title="Baixar planilha de exemplo com as colunas recomendadas"
            >
              <IconDownload className="w-4 h-4" />
              Baixar Planilha Modelo (.xlsx)
            </button>
          </div>
        </div>
      )}
      <div 
        key={dashboardFilterKey} 
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 animate-fade-in"
      >
        {widgets.filter(w => w.visible).map((widget, index) => (
          <div 
            key={`${widget.id}-${dashboardFilterKey}`} 
            style={{ animationDelay: `${index * 45}ms` }}
            className={`${widget.size === 'full' ? 'md:col-span-2 xl:col-span-4' : 'md:col-span-1 xl:col-span-2'} relative group transition-all duration-300 animate-fade-in`}
          >
            <Card className="h-full min-h-[340px] flex flex-col transition-all duration-300 hover:border-slate-600/70 hover:shadow-2xl">{renderWidget(widget)}</Card>
            {isEditMode && (
              <div className="absolute top-2 right-2 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity bg-slate-900/90 p-1.5 rounded border border-slate-700 shadow-xl z-20">
                {index > 0 && (
                  <button onClick={() => moveWidget(index, 'up')} className="p-1.5 bg-slate-800 hover:bg-indigo-600 rounded text-white transition-colors" title="Mover para Cima/Esquerda">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
                  </button>
                )}
                {index < widgets.filter(w => w.visible).length - 1 && (
                  <button onClick={() => moveWidget(index, 'down')} className="p-1.5 bg-slate-800 hover:bg-indigo-600 rounded text-white transition-colors" title="Mover para Baixo/Direita">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Drilldown Modal for KPIs mounted in document.body via Portal to prevent any parent transform or scrolling issues */}
      {selectedKpiModal && typeof document !== 'undefined' && createPortal(
        <div 
          onClick={() => setSelectedKpiModal(null)} 
          className="fixed inset-0 bg-black/65 backdrop-blur-sm flex items-center justify-center z-[9999] p-3 sm:p-5 overflow-y-auto animate-fade-in-overlay"
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0 }}
        >
          <div 
            onClick={(e) => e.stopPropagation()} 
            className="bg-slate-900 rounded-2xl border-2 border-slate-700/90 w-full max-w-4xl shadow-2xl shadow-black/80 flex flex-col max-h-[88vh] my-auto overflow-hidden animate-fade-in-dialog ring-1 ring-white/10"
          >
            {/* Top Category Accent Line */}
            <div className={`h-1.5 w-full ${
              selectedKpiModal === 'incidents' ? 'bg-gradient-to-r from-rose-500 via-rose-400 to-amber-500' :
              selectedKpiModal === 'features' ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-indigo-500' :
              selectedKpiModal === 'automations' ? 'bg-gradient-to-r from-indigo-500 via-blue-400 to-cyan-500' :
              selectedKpiModal === 'schedulings' ? 'bg-gradient-to-r from-amber-500 via-orange-400 to-yellow-500' :
              selectedKpiModal === 'internal' ? 'bg-gradient-to-r from-cyan-500 via-sky-400 to-indigo-500' :
              'bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500'
            }`} />

            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/95">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
                    <span className="text-xl">
                      {selectedKpiModal === 'incidents' ? '🚨' :
                       selectedKpiModal === 'features' ? '✨' :
                       selectedKpiModal === 'automations' ? '🤖' :
                       selectedKpiModal === 'schedulings' ? '⏱️' :
                       selectedKpiModal === 'internal' ? '🗂️' : '📊'}
                    </span>
                    <span>{modalTitle}</span>
                  </h3>
                  <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold border ${
                    selectedKpiModal === 'incidents' ? 'bg-rose-950/80 text-rose-300 border-rose-500/50' :
                    selectedKpiModal === 'features' ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50' :
                    selectedKpiModal === 'automations' ? 'bg-indigo-950/80 text-indigo-300 border-indigo-500/50' :
                    selectedKpiModal === 'schedulings' ? 'bg-amber-950/80 text-amber-300 border-amber-500/50' :
                    selectedKpiModal === 'internal' ? 'bg-cyan-950/80 text-cyan-300 border-cyan-500/50' :
                    'bg-slate-800 text-slate-200 border-slate-700'
                  }`}>
                    {modalTasks.length} {modalTasks.length === 1 ? 'demanda ativa' : 'demandas ativas'}
                  </span>
                </div>

                {/* Category Navigation Tabs */}
                <div className="flex flex-wrap items-center gap-1.5 mt-3">
                  <button
                    type="button"
                    onClick={() => { setSelectedKpiModal('total'); setKpiSearch(''); }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedKpiModal === 'total'
                        ? 'bg-indigo-600 text-white shadow-md shadow-indigo-900/50 scale-105'
                        : 'bg-slate-800/90 text-slate-300 hover:text-white hover:bg-slate-750 border border-slate-700/80'
                    }`}
                  >
                    <span>Todas</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/30 font-mono font-semibold">{activeFilteredTasks.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSelectedKpiModal('incidents'); setKpiSearch(''); }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedKpiModal === 'incidents'
                        ? 'bg-rose-600 text-white shadow-md shadow-rose-900/50 scale-105'
                        : 'bg-slate-800/90 text-rose-300 hover:text-rose-100 hover:bg-rose-950/50 border border-slate-700/80'
                    }`}
                  >
                    <span>Incidentes</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/30 font-mono font-semibold">{metrics.incidents}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSelectedKpiModal('features'); setKpiSearch(''); }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedKpiModal === 'features'
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/50 scale-105'
                        : 'bg-slate-800/90 text-emerald-300 hover:text-emerald-100 hover:bg-emerald-950/50 border border-slate-700/80'
                    }`}
                  >
                    <span>Melhorias</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/30 font-mono font-semibold">{metrics.features}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSelectedKpiModal('automations'); setKpiSearch(''); }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedKpiModal === 'automations'
                        ? 'bg-indigo-600 text-white shadow-md shadow-indigo-900/50 scale-105'
                        : 'bg-slate-800/90 text-indigo-300 hover:text-indigo-100 hover:bg-indigo-950/50 border border-slate-700/80'
                    }`}
                  >
                    <span>Automações</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/30 font-mono font-semibold">{metrics.automations}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSelectedKpiModal('schedulings'); setKpiSearch(''); }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedKpiModal === 'schedulings'
                        ? 'bg-amber-600 text-white shadow-md shadow-amber-900/50 scale-105'
                        : 'bg-slate-800/90 text-amber-300 hover:text-amber-100 hover:bg-amber-950/50 border border-slate-700/80'
                    }`}
                  >
                    <span>Agendamentos</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/30 font-mono font-semibold">{metrics.schedulings}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSelectedKpiModal('internal'); setKpiSearch(''); }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedKpiModal === 'internal'
                        ? 'bg-cyan-600 text-white shadow-md shadow-cyan-900/50 scale-105'
                        : 'bg-slate-800/90 text-cyan-300 hover:text-cyan-100 hover:bg-cyan-950/50 border border-slate-700/80'
                    }`}
                  >
                    <span>Demandas Internas</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/30 font-mono font-semibold">{metrics.internal}</span>
                  </button>
                </div>
              </div>

              {/* Header Action Buttons */}
              <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                <button
                  type="button"
                  onClick={handleOpenListFiltered}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-950/50 flex items-center gap-1.5 transition-all cursor-pointer hover:scale-105 active:scale-95"
                  title="Abrir esta lista completa na tabela de demandas com o filtro aplicado"
                >
                  <span>Ver na Tabela</span>
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                  </svg>
                </button>
                <button 
                  type="button"
                  onClick={() => setSelectedKpiModal(null)} 
                  className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 text-sm transition-colors cursor-pointer border border-slate-700/60"
                  title="Fechar (Esc)"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Search Filter Bar */}
            <div className="p-3 sm:p-4 bg-slate-950/70 border-b border-slate-800 flex items-center gap-3">
              <div className="relative flex-1">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                </svg>
                <input 
                  type="text" 
                  value={kpiSearch}
                  onChange={(e) => setKpiSearch(e.target.value)}
                  placeholder="Filtrar por ID, título, responsável ou solicitante..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-3.5 py-2 text-xs sm:text-sm text-white placeholder-slate-400 outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500"
                />
              </div>
              {kpiSearch && (
                <button 
                  type="button"
                  onClick={() => setKpiSearch('')} 
                  className="text-xs text-slate-300 hover:text-white px-2.5 py-1.5 bg-slate-800 hover:bg-slate-750 border border-slate-700 rounded-lg cursor-pointer transition-colors"
                >
                  Limpar
                </button>
              )}
            </div>

            {/* Tasks List */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 custom-scrollbar bg-slate-900/50">
              {modalTasks.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm space-y-3">
                  <div className="text-3xl">📋</div>
                  <p className="font-bold text-slate-200">Nenhuma demanda ativa encontrada nesta categoria.</p>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    {kpiSearch ? 'Nenhum resultado corresponde à sua pesquisa. Tente limpar o filtro de busca.' : 'Você pode cadastrar novas demandas ou importar sua planilha Excel de backup.'}
                  </p>
                  <div className="pt-2 flex justify-center gap-2">
                    {kpiSearch ? (
                      <button 
                        type="button"
                        onClick={() => setKpiSearch('')}
                        className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold"
                      >
                        Limpar Busca
                      </button>
                    ) : (
                      <button 
                        type="button"
                        onClick={handleOpenListFiltered}
                        className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-200 rounded-xl text-xs font-semibold"
                      >
                        Ir para Tabela de Demandas
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                modalTasks.map(t => (
                  <div key={t.id} className="bg-slate-850 border border-slate-750 hover:border-indigo-500/50 rounded-xl p-3 sm:p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-all shadow-sm">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                        <span className="font-mono text-xs font-bold text-indigo-300 bg-indigo-950/80 px-2 py-0.5 rounded border border-indigo-500/30">{t.id}</span>
                        <Badge type={t.type} />
                        <Badge type={t.priority} />
                        <span className="text-[10px] text-slate-300 bg-slate-800 px-2 py-0.5 rounded border border-slate-700">{t.status}</span>
                        {t.assignee && (
                          <span className="text-[11px] text-slate-300 font-medium flex items-center gap-1 bg-slate-800/80 px-2 py-0.5 rounded border border-slate-700/60">
                            <span>👤</span>
                            <span>{t.assignee}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-slate-100 truncate" title={t.summary}>{t.summary}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 self-end md:self-center shrink-0">
                      {t.type !== 'Melhoria' && (
                        <button 
                          type="button"
                          onClick={() => handleQuickSwitchType(t, 'Melhoria')}
                          className="text-[11px] bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-500/50 text-emerald-200 px-2.5 py-1 rounded-lg transition-colors font-medium flex items-center gap-1 cursor-pointer"
                          title="Mudar classificação para Melhoria"
                        >
                          🔄 p/ Melhoria
                        </button>
                      )}
                      {t.type !== 'Nova Automação' && (
                        <button 
                          type="button"
                          onClick={() => handleQuickSwitchType(t, 'Nova Automação')}
                          className="text-[11px] bg-indigo-950/70 hover:bg-indigo-900 border border-indigo-500/50 text-indigo-200 px-2.5 py-1 rounded-lg transition-colors font-medium flex items-center gap-1 cursor-pointer"
                          title="Mudar classificação para Automação"
                        >
                          🔄 p/ Automação
                        </button>
                      )}
                      {t.type !== 'Incidente' && (
                        <button 
                          type="button"
                          onClick={() => handleQuickSwitchType(t, 'Incidente')}
                          className="text-[11px] bg-rose-950/70 hover:bg-rose-900 border border-rose-500/50 text-rose-200 px-2.5 py-1 rounded-lg transition-colors font-medium flex items-center gap-1 cursor-pointer"
                          title="Mudar classificação para Incidente"
                        >
                          🔄 p/ Incidente
                        </button>
                      )}
                      {t.type !== 'Agendamento de Execução' && (
                        <button 
                          type="button"
                          onClick={() => handleQuickSwitchType(t, 'Agendamento de Execução')}
                          className="text-[11px] bg-amber-950/70 hover:bg-amber-900 border border-amber-500/50 text-amber-200 px-2.5 py-1 rounded-lg transition-colors font-medium flex items-center gap-1 cursor-pointer"
                          title="Mudar classificação para Agendamento"
                        >
                          🔄 p/ Agendamento
                        </button>
                      )}
                      {t.type !== 'Demanda Interna' && (
                        <button 
                          type="button"
                          onClick={() => handleQuickSwitchType(t, 'Demanda Interna')}
                          className="text-[11px] bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-200 px-2.5 py-1 rounded-lg transition-colors font-medium flex items-center gap-1 cursor-pointer"
                          title="Mudar classificação para Demanda Interna"
                        >
                          🔄 p/ Interna
                        </button>
                      )}
                      
                      <button 
                        type="button"
                        onClick={() => handleQuickComplete(t)}
                        className="text-[11px] bg-slate-800 hover:bg-emerald-950 border border-slate-700 hover:border-emerald-500/60 text-slate-200 hover:text-emerald-200 px-2.5 py-1 rounded-lg transition-colors font-medium flex items-center gap-1 cursor-pointer"
                        title="Marcar como Concluído"
                      >
                        ✓ Concluir
                      </button>

                      {onEditTask && (
                        <button 
                          type="button"
                          onClick={() => { setSelectedKpiModal(null); onEditTask(t); }}
                          className="text-[11px] bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1 rounded-lg transition-colors font-semibold cursor-pointer shadow-sm"
                        >
                          Editar
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer */}
            <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-900/95 flex justify-between items-center text-xs text-slate-400">
              <span className="hidden sm:inline">Pressione <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 font-mono text-[10px]">Esc</kbd> ou clique fora para fechar.</span>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={handleOpenListFiltered}
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 rounded-xl font-medium transition-colors cursor-pointer"
                >
                  Abrir Tabela Completa
                </button>
                <button 
                  type="button"
                  onClick={() => setSelectedKpiModal(null)} 
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold transition-colors cursor-pointer shadow-sm"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

const UserProfile = ({ user, setUser, onResetData, onOpenAIAgentApi, tasks = [], setTasks, sprints = [], setSprints, showToast }: { user: User, setUser: (u: User) => void, onResetData: () => Promise<boolean | void> | void, onOpenAIAgentApi?: () => void, tasks?: Task[], setTasks?: any, sprints?: Sprint[], setSprints?: any, showToast?: (type: 'error' | 'success' | 'info', message: string, title?: string) => void }) => {
    const [name, setName] = useState(user.name); 
    const [avatar, setAvatar] = useState(user.avatar || ''); 
    const [password, setPassword] = useState(user.password || '');
    const [devopsConfig, setDevopsConfig] = useState<DevOpsConfig>(() => StorageService.getDevOpsConfig());
    const [isSavingDevops, setIsSavingDevops] = useState(false);
    const [devopsSavedFeedback, setDevopsSavedFeedback] = useState(false);
    const [devopsSavedNotice, setDevopsSavedNotice] = useState('');
    const [newDevOpsSprintInput, setNewDevOpsSprintInput] = useState('');
    const [setNewSprintAsDefault, setSetNewSprintAsDefault] = useState(true);
    const [isRegisteringSprint, setIsRegisteringSprint] = useState(false);
    const [sprintActionFeedback, setSprintActionFeedback] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);
    const [quickBulkSprintPath, setQuickBulkSprintPath] = useState<string | null>(null);
    const [quickBulkTaskIds, setQuickBulkTaskIds] = useState<Set<string>>(new Set());
    const [isApplyingQuickBulk, setIsApplyingQuickBulk] = useState(false);
    const [isInspectingFields, setIsInspectingFields] = useState(false);
    const [devopsFieldsInfo, setDevopsFieldsInfo] = useState<{ status: 'idle' | 'ok' | 'error'; message: string; candidates?: Array<{ referenceName: string; name: string }> }>({ status: 'idle', message: '' });
    const [isResetModalOpen, setIsResetModalOpen] = useState(false);
    const [isResetting, setIsResetting] = useState(false);
    const [resetSuccessMessage, setResetSuccessMessage] = useState('');

    useEffect(() => {
      const handleUpdate = (e: any) => {
        if (e.detail) setDevopsConfig(e.detail);
      };
      window.addEventListener('nexus-devops-config-updated', handleUpdate);

      // Active synchronization from Firestore cloud & backend
      StorageService.syncDevOpsFromCloud(user?.id).then(cfg => {
        if (cfg && (cfg.organization || cfg.pat || cfg.project)) {
          setDevopsConfig(cfg);
        }
      }).catch(() => {});

      return () => window.removeEventListener('nexus-devops-config-updated', handleUpdate);
    }, [user?.id]);

    const handleSave = () => { const updated = { ...user, name, avatar, password }; setUser(updated); StorageService.updateUser(updated); alert('Perfil atualizado com sucesso!'); }
    const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => { const file = e.target.files?.[0]; if (file) { const reader = new FileReader(); reader.onload = (ev) => { if(ev.target?.result) setAvatar(ev.target.result as string); }; reader.readAsDataURL(file); } }

    const handleConfirmReset = async () => {
      setIsResetting(true);
      try {
        await onResetData();
        setIsResetModalOpen(false);
        setResetSuccessMessage('Todos os dados da ferramenta e do banco de dados foram apagados com sucesso!');
        setTimeout(() => setResetSuccessMessage(''), 7000);
      } catch (err: any) {
        alert('Erro ao apagar dados do banco de dados: ' + (err.message || err));
      } finally {
        setIsResetting(false);
      }
    };

    return (
      <div className="max-w-4xl mx-auto space-y-8 pb-16 animate-fade-in">
        <h2 className="text-2xl font-bold text-white">Meu Perfil e Configurações</h2>
      <AppearanceSettings />
        {/* User Details */}
        <Card className="space-y-6">
          <div className="flex flex-col md:flex-row gap-6 items-center md:items-start">
            <div className="relative group">
              <div className="w-24 h-24 rounded-full bg-slate-700 border-2 border-indigo-500 overflow-hidden flex items-center justify-center shadow-lg">
                {avatar ? <img src={avatar} alt="Avatar" className="w-full h-full object-cover" /> : <span className="text-2xl font-bold text-indigo-300">{user.name.substring(0,2).toUpperCase()}</span>}
              </div>
              <label className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity rounded-full cursor-pointer">
                <IconUpload className="w-6 h-6 text-white" />
                <input type="file" className="hidden" accept="image/*" onChange={handleFile} />
              </label>
            </div>
            <div className="flex-1 space-y-4 w-full">
              <div>
                <label className="block text-xs text-slate-400 mb-1 font-medium">Nome Completo</label>
                <input value={name} onChange={e => setName(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded-lg p-2.5 text-white outline-none focus:border-indigo-500 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1 font-medium">Email Corporativo</label>
                <input value={user.email} disabled className="w-full bg-slate-900/50 border border-slate-700 rounded-lg p-2.5 text-slate-500 cursor-not-allowed text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1 font-medium">Senha</label>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded-lg p-2.5 text-white outline-none focus:border-indigo-500 text-sm" placeholder="Nova senha..." />
              </div>
            </div>
          </div>
          <div className="flex justify-end pt-4 border-t border-slate-700">
            <Button onClick={handleSave}>Salvar Alterações</Button>
          </div>
        </Card>

        {/* Firebase Cloud Sync Card */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-indigo-400 flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
              Armazenamento em Nuvem Firebase (Firestore & Auth)
            </h3>
            <span className="text-xs bg-emerald-950/80 text-emerald-400 border border-emerald-500/30 px-3 py-1 rounded-full font-medium">
              Conexão Ativa
            </span>
          </div>

          <Card className="space-y-4">
            <p className="text-xs text-slate-300">
              Seus projetos, tarefas, robôs RPA e configurações estão conectados ao <strong>Google Firebase Firestore</strong>. Você pode acessar, criar e editar de qualquer computador ou dispositivo em tempo real sem depender apenas do armazenamento local deste navegador.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
              <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-700/60">
                <span className="text-[11px] text-slate-400 uppercase font-semibold block mb-1">Projeto Firebase</span>
                <span className="text-sm font-mono text-indigo-300 font-medium">atomic-chess-2kpr3</span>
              </div>
              <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-700/60">
                <span className="text-[11px] text-slate-400 uppercase font-semibold block mb-1">Banco Firestore</span>
                <span className="text-xs font-mono text-slate-300 truncate block" title="ai-studio-nexusproject-4dcf951c-17f1-4c17-b326-8e7464cce3c8">
                  Nexus Project Cloud
                </span>
              </div>
              <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-700/60">
                <span className="text-[11px] text-slate-400 uppercase font-semibold block mb-1">Modo de Acesso</span>
                <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Multi-Dispositivo
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-700/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <span className="text-xs text-slate-400">
                Os dados são sincronizados automaticamente a cada alteração.
              </span>
              <Button
                variant="secondary"
                onClick={async () => {
                  try {
                    const tasks = StorageService.getTasks();
                    const devs = StorageService.getDevs();
                    const robots = StorageService.getRobots();
                    const sprints = StorageService.getSprints();
                    await FirebaseService.saveTasksBatch(tasks);
                    await FirebaseService.saveDevs(devs);
                    await FirebaseService.saveRobots(robots);
                    await FirebaseService.saveSprints(sprints);
                    alert(`Sincronização em nuvem concluída com sucesso! ${tasks.length} demandas, ${devs.length} devs e ${robots.length} robôs foram verificados no Firestore.`);
                  } catch (e: any) {
                    alert(`Erro ao sincronizar com Firestore: ${e.message || e}`);
                  }
                }}
                className="text-xs"
              >
                Sincronizar com Nuvem Agora
              </Button>
            </div>
          </Card>
        </div>

        {/* Azure DevOps Configuration */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-sky-400 mb-0 flex items-center gap-2">
              <IconTerminal className="w-5 h-5 text-sky-400" />
              Integração Azure DevOps
            </h3>
            <span className="text-xs bg-sky-950/80 text-sky-300 border border-sky-500/30 px-3 py-1 rounded-full font-medium flex items-center gap-1.5">
              <IconShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Persistência Segura Ativa
            </span>
          </div>
          <Card className="space-y-6">
            <p className="text-xs text-slate-300">
              Configure as credenciais do Azure DevOps para conectar as demandas manualmente ou sincronizar de forma automatizada. <strong>Seus dados agora são armazenados de forma persistente</strong> (no navegador, na nuvem Firestore e no servidor), permanecendo salvos mesmo após reiniciar ou fazer novo login.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1 font-medium">Organização (ex: Bkbrasil)</label>
                <input value={devopsConfig.organization} onChange={e => setDevopsConfig({ ...devopsConfig, organization: e.target.value })} className="w-full bg-slate-900 border border-slate-600 rounded-lg p-2.5 text-white outline-none focus:border-indigo-500 font-mono text-sm" placeholder="Bkbrasil" />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1 font-medium">Projeto (ex: Hyperautomation)</label>
                <input value={devopsConfig.project} onChange={e => setDevopsConfig({ ...devopsConfig, project: e.target.value })} className="w-full bg-slate-900 border border-slate-600 rounded-lg p-2.5 text-white outline-none focus:border-indigo-500 font-mono text-sm" placeholder="Hyperautomation" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs text-slate-400 mb-1 font-medium">Token de Acesso Pessoal (PAT)</label>
                <input type="password" value={devopsConfig.pat} onChange={e => setDevopsConfig({...devopsConfig, pat: e.target.value})} className="w-full bg-slate-900 border border-slate-600 rounded-lg p-2.5 text-white outline-none focus:border-indigo-500 font-mono text-xs" placeholder="Insira o seu PAT - CQJSl..." />
              </div>
              <div className="md:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-slate-400 font-medium">Iteration Path Padrão (Azure DevOps)</label>
                  <button
                    type="button"
                    onClick={() => {
                      const suggested = formatDevOpsSprintName(getTodayCivilString(), devopsConfig);
                      if (suggested) setDevopsConfig({ ...devopsConfig, defaultIterationPath: suggested });
                    }}
                    className="text-[11px] text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
                  >
                    Sugerir Sprint Atual
                  </button>
                </div>
                <input 
                  value={devopsConfig.defaultIterationPath || ''} 
                  onChange={e => setDevopsConfig({ ...devopsConfig, defaultIterationPath: e.target.value })} 
                  className="w-full bg-slate-900 border border-slate-600 rounded-lg p-2.5 text-white outline-none focus:border-indigo-500 font-mono text-xs" 
                  placeholder="ex: Hyperautomation\Sprint Semana 3 e 4 - Nov-2026" 
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Caminho padrão da iteração / Sprint no Azure DevOps (campo System.IterationPath). Ao salvar, esta Sprint também é disponibilizada automaticamente na aba Sprints e na Lista de Demandas.
                </p>
              </div>

              {/* DevOps Sprint Registry Panel */}
              <div className="md:col-span-2 bg-slate-900/70 border border-sky-500/30 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-sky-300 uppercase tracking-wider">Sprints DevOps Cadastradas (Nexus + DevOps)</h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Cadastre novas Sprints no formato exato do Azure DevOps (<code className="text-sky-300">Hyperautomation\Sprint Semana 3 e 4 - Nov-2026</code>) para aplicar em massa na Lista de Demandas e na aba Sprints.
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={newDevOpsSprintInput}
                    onChange={e => setNewDevOpsSprintInput(e.target.value)}
                    placeholder={`${extractDevOpsProjectPrefix(devopsConfig) || 'Hyperautomation'}\\Sprint Semana 3 e 4 - Nov-2026`}
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none focus:border-sky-500"
                  />
                  <Button
                    type="button"
                    variant="primary"
                    disabled={isRegisteringSprint || !newDevOpsSprintInput.trim()}
                    onClick={async () => {
                      setIsRegisteringSprint(true);
                      setSprintActionFeedback(null);
                      try {
                        const res = await StorageService.registerDevOpsSprint(newDevOpsSprintInput, {
                          setAsDefault: setNewSprintAsDefault,
                          userId: user?.id
                        });
                        setDevopsConfig(res.devopsConfig);
                        if (setSprints) setSprints(res.sprints);
                        setSprintActionFeedback({
                          type: 'ok',
                          message: res.created
                            ? `Sprint "${res.sprint?.name}" cadastrada e disponível em Lista de Demandas e Sprints!`
                            : `Sprint "${res.sprint?.name}" atualizada e sincronizada com sucesso!`
                        });
                        setNewDevOpsSprintInput('');
                      } catch (e: any) {
                        setSprintActionFeedback({ type: 'error', message: e?.message || 'Erro ao cadastrar sprint.' });
                      } finally {
                        setIsRegisteringSprint(false);
                      }
                    }}
                    className="text-xs py-2 px-3 whitespace-nowrap"
                  >
                    {isRegisteringSprint ? 'Cadastrando...' : '+ Cadastrar Sprint'}
                  </Button>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={setNewSprintAsDefault}
                    onChange={e => setSetNewSprintAsDefault(e.target.checked)}
                    className="rounded accent-sky-500 cursor-pointer"
                  />
                  Definir sprint cadastrada também como Iteration Path Padrão
                </label>

                {sprintActionFeedback && (
                  <div className={`p-2.5 rounded-lg text-xs border ${sprintActionFeedback.type === 'ok' ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/60 border-rose-500/40 text-rose-300'}`}>
                    {sprintActionFeedback.message}
                  </div>
                )}

                {(() => {
                  const allPaths = collectRegisteredIterationPaths(devopsConfig, sprints);
                  if (allPaths.length === 0) return null;
                  const openAuthTasks = (tasks || []).filter((t: Task) => !isTerminalStatus(t.status) && isTaskAuthorized(t, user));
                  return (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                      {allPaths.map((iterPath) => {
                        const matchedSprint = sprints.find((s: Sprint) =>
                          normalizeIterationPath(s.iterationPath || s.name).toLowerCase() === iterPath.toLowerCase()
                        );
                        const isDefault = normalizeIterationPath(devopsConfig.defaultIterationPath).toLowerCase() === iterPath.toLowerCase();
                        return (
                          <div key={iterPath} className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-slate-100 truncate">{iterPath}</span>
                              {isDefault && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 font-semibold shrink-0">Padrão</span>
                              )}
                              {matchedSprint && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 shrink-0">{matchedSprint.status}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {!isDefault && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const nextCfg = { ...devopsConfig, defaultIterationPath: iterPath };
                                    setDevopsConfig(nextCfg);
                                    await StorageService.saveDevOpsConfig(nextCfg, user?.id);
                                    if (setSprints) setSprints(StorageService.getSprints());
                                  }}
                                  className="text-[11px] text-slate-300 hover:text-white px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 cursor-pointer"
                                >
                                  Tornar Padrão
                                </button>
                              )}
                              {matchedSprint && openAuthTasks.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuickBulkSprintPath(matchedSprint.id);
                                    setQuickBulkTaskIds(new Set(openAuthTasks.map((t: Task) => t.id)));
                                  }}
                                  className="text-[11px] text-indigo-300 hover:text-white px-2 py-1 rounded bg-indigo-600/20 hover:bg-indigo-600/40 border border-indigo-500/40 font-semibold cursor-pointer"
                                >
                                  Aplicar em Demandas em Aberto ({openAuthTasks.length})
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1 font-medium">Campo Data Início na Task (Opcional)</label>
                <input
                  value={devopsConfig.startDateField || ''}
                  onChange={e => setDevopsConfig({ ...devopsConfig, startDateField: e.target.value })}
                  list="devops-date-field-options"
                  className="w-full bg-slate-900 border border-slate-600 rounded-lg p-2.5 text-white outline-none focus:border-indigo-500 font-mono text-xs"
                  placeholder="Automático (se habilitado no DevOps)"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1 font-medium">Campo Data Fim Prevista na Task (Opcional)</label>
                <input
                  value={devopsConfig.targetDateField || ''}
                  onChange={e => setDevopsConfig({ ...devopsConfig, targetDateField: e.target.value })}
                  list="devops-date-field-options"
                  className="w-full bg-slate-900 border border-slate-600 rounded-lg p-2.5 text-white outline-none focus:border-indigo-500 font-mono text-xs"
                  placeholder="Automático (se habilitado no DevOps)"
                />
                <datalist id="devops-date-field-options">
                  <option value="Microsoft.VSTS.Scheduling.StartDate" />
                  <option value="Microsoft.VSTS.Scheduling.TargetDate" />
                  <option value="Microsoft.VSTS.Scheduling.FinishDate" />
                  <option value="none" />
                  {(devopsFieldsInfo.candidates || []).map(c => (
                    <option key={c.referenceName} value={c.referenceName}>{c.name}</option>
                  ))}
                </datalist>
              </div>
              <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 bg-slate-900/60 p-3 rounded-xl border border-slate-700/60">
                <span className="text-[11px] text-slate-400">
                  Deixe em branco para detectar automaticamente ou use <code className="text-slate-300">none</code> para não enviar datas.
                </span>
                <button
                  type="button"
                  disabled={isInspectingFields || !devopsConfig.organization || !devopsConfig.project || !devopsConfig.pat}
                  onClick={async () => {
                    setIsInspectingFields(true);
                    setDevopsFieldsInfo({ status: 'idle', message: '' });
                    try {
                      const res = await fetch('/api/devops/task-fields', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          organization: devopsConfig.organization,
                          project: devopsConfig.project,
                          pat: devopsConfig.pat,
                          forceRefresh: true
                        })
                      });
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.error || 'Erro ao consultar campos');
                      const startRec = data.recommendedStartDateField || '';
                      const targetRec = data.recommendedTargetDateField || '';
                      setDevopsConfig(prev => ({
                        ...prev,
                        startDateField: prev.startDateField || startRec || 'none',
                        targetDateField: prev.targetDateField || targetRec || 'none',
                        verifiedTaskFields: (data.dateFieldCandidates || []).map((c: any) => c.referenceName)
                      }));
                      setDevopsFieldsInfo({
                        status: 'ok',
                        candidates: data.dateFieldCandidates || [],
                        message: `Campos verificados (${data.totalFields} campos). OriginalEstimate: ${data.effortFields?.hasOriginalEstimate ? 'OK' : 'ausente'}, CompletedWork: ${data.effortFields?.hasCompletedWork ? 'OK' : 'ausente'}. Datas detectadas: Início=${startRec || 'não disponível'}, Fim=${targetRec || 'não disponível'}.`
                      });
                    } catch (e: any) {
                      setDevopsFieldsInfo({ status: 'error', message: e?.message || 'Não foi possível verificar campos no Azure DevOps.' });
                    } finally {
                      setIsInspectingFields(false);
                    }
                  }}
                  className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/30 font-medium disabled:opacity-50 cursor-pointer"
                >
                  {isInspectingFields ? 'Verificando Campos...' : 'Verificar Campos da Task no DevOps'}
                </button>
              </div>
              {devopsFieldsInfo.status !== 'idle' && (
                <div className={`md:col-span-2 p-2.5 rounded-lg text-xs border ${devopsFieldsInfo.status === 'ok' ? 'bg-sky-950/50 border-sky-500/30 text-sky-200' : 'bg-rose-950/50 border-rose-500/30 text-rose-300'}`}>
                  {devopsFieldsInfo.message}
                </div>
              )}
              <div className="md:col-span-2 flex items-center gap-2 pt-2">
                <input type="checkbox" id="devops_active" checked={devopsConfig.isActive} onChange={e => setDevopsConfig({...devopsConfig, isActive: e.target.checked})} className="rounded bg-slate-900 border-slate-600 text-indigo-600 focus:ring-indigo-500 h-4 w-4 cursor-pointer" />
                <label htmlFor="devops_active" className="text-sm text-slate-200 cursor-pointer">Sincronização Ativa (Cria e atualiza recursos automaticamente no Azure DevOps)</label>
              </div>
            </div>

            {devopsSavedFeedback && (
              <div className="p-3 bg-emerald-950/80 border border-emerald-500/50 rounded-xl text-emerald-300 text-xs flex items-center gap-2">
                <IconCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{devopsSavedNotice || 'Configurações do Azure DevOps salvas e sincronizadas na sua conta Firestore!'}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-4 border-t border-slate-700">
              <span className="text-[11px] text-slate-400">
                {devopsConfig.organization ? `Conectado à organização: ${devopsConfig.organization}` : "Nenhuma organização configurada"}
              </span>
              <Button 
                disabled={isSavingDevops}
                onClick={async () => { 
                  setIsSavingDevops(true);
                  try {
                    const saveRes = await StorageService.saveDevOpsConfig(devopsConfig, user?.id); 
                    if (setSprints) setSprints(StorageService.getSprints());
                    setDevopsSavedNotice(
                      saveRes.registeredSprintsCount
                        ? `Configurações do Azure DevOps salvas e ${saveRes.registeredSprintsCount} nova(s) Sprint(s) sincronizada(s) automaticamente em Sprints e Lista de Demandas!`
                        : 'Configurações do Azure DevOps e Sprints sincronizadas com sucesso!'
                    );
                    setDevopsSavedFeedback(true);
                    setTimeout(() => setDevopsSavedFeedback(false), 6000);
                  } catch (e: any) {
                    alert('Erro ao salvar configurações do Azure DevOps: ' + (e?.message || e));
                  } finally {
                    setIsSavingDevops(false);
                  }
                }}
              >
                {isSavingDevops ? "Salvando na Nuvem..." : "Salvar Configurações DevOps"}
              </Button>
            </div>
          </Card>

          {/* Quick Bulk Apply Modal from Azure DevOps Integration */}
          {quickBulkSprintPath && (() => {
            const targetSp = sprints.find((s: Sprint) => s.id === quickBulkSprintPath);
            const openAuthTasks = (tasks || []).filter((t: Task) => !isTerminalStatus(t.status) && isTaskAuthorized(t, user));
            if (!targetSp) return null;
            return (
              <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                <div className="bg-slate-800 rounded-2xl border border-slate-700 w-full max-w-2xl shadow-2xl flex flex-col max-h-[85vh]">
                  <div className="p-5 border-b border-slate-700 flex justify-between items-start gap-3">
                    <div>
                      <h3 className="text-lg font-bold text-white">Aplicar Sprint DevOps nas Demandas em Aberto</h3>
                      <p className="text-xs text-sky-300 font-mono mt-0.5">{targetSp.name}</p>
                    </div>
                    <button onClick={() => setQuickBulkSprintPath(null)} className="text-slate-400 hover:text-white p-1">✕</button>
                  </div>
                  <div className="p-4 overflow-y-auto custom-scrollbar space-y-2 flex-1">
                    {openAuthTasks.map((t: Task) => {
                      const checked = quickBulkTaskIds.has(t.id);
                      return (
                        <label key={t.id} className={`p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer ${checked ? 'bg-indigo-950/50 border-indigo-500/60' : 'bg-slate-900 border-slate-700'}`}>
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const next = new Set(quickBulkTaskIds);
                                if (next.has(t.id)) next.delete(t.id);
                                else next.add(t.id);
                                setQuickBulkTaskIds(next);
                              }}
                              className="rounded accent-indigo-500 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">{t.summary}</p>
                              <p className="text-[10px] text-slate-400 font-mono">{t.id} | {t.assignee || 'Sem Dev'} | {t.status}</p>
                            </div>
                          </div>
                          <span className="text-[10px] font-mono text-slate-400 shrink-0">
                            {t.iterationPath || 'Sem iteration'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="p-4 border-t border-slate-700 flex justify-between items-center">
                    <span className="text-xs text-slate-400">{quickBulkTaskIds.size} demanda(s) selecionada(s)</span>
                    <div className="flex gap-2">
                      <Button variant="secondary" disabled={isApplyingQuickBulk} onClick={() => setQuickBulkSprintPath(null)}>Cancelar</Button>
                      <Button
                        variant="primary"
                        disabled={isApplyingQuickBulk || quickBulkTaskIds.size === 0}
                        onClick={async () => {
                          setIsApplyingQuickBulk(true);
                          try {
                            const res = await StorageService.updateTasksSprint(
                              Array.from(quickBulkTaskIds) as string[],
                              targetSp.id,
                              user,
                              { allowConcludedSprint: targetSp.status === 'Concluída' }
                            );
                            if (setTasks) setTasks(res.updatedTasks);
                            if (setSprints) setSprints(res.updatedSprints);
                            setSprintActionFeedback({
                              type: 'ok',
                              message: `Sprint "${targetSp.name}" aplicada em ${quickBulkTaskIds.size} demanda(s) em aberto!`
                            });
                            if (showToast) {
                              showToast('success', `Sprint "${targetSp.name}" aplicada em ${quickBulkTaskIds.size} demanda(s).`, 'Sprint Aplicada');
                            }
                            setQuickBulkSprintPath(null);
                          } catch (err: any) {
                            alert(err?.message || 'Erro ao aplicar sprint nas demandas.');
                          } finally {
                            setIsApplyingQuickBulk(false);
                          }
                        }}
                      >
                        {isApplyingQuickBulk ? 'Aplicando...' : `Confirmar Aplicação (${quickBulkTaskIds.size})`}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* AI Agent API Card */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-indigo-400 flex items-center gap-2">
              <IconBot className="w-5 h-5 text-indigo-400" />
              API para Agentes de Inteligência Artificial
            </h3>
            <span className="text-xs bg-indigo-950/80 text-indigo-400 border border-indigo-500/30 px-3 py-1 rounded-full font-medium">
              Operação Autônoma Ativa
            </span>
          </div>

          <Card className="space-y-4">
            <p className="text-xs text-slate-300">
              Disponibilizamos uma API REST e de <strong>Tool Calling</strong> para permitir a integração e operação do Nexus Project por meio de agentes de Inteligência Artificial (ChatGPT, Claude, AutoGen, CrewAI, LangChain e n8n). Agentes podem consultar demandas, criar automações informando o <em>Iteration Path</em>, atualizar status e recuperar relatórios executivos.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-700/60">
                <span className="text-[11px] text-slate-400 uppercase font-semibold block mb-1">Rota de Demandas</span>
                <span className="text-xs font-mono text-sky-300">/api/ai/tasks</span>
              </div>
              <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-700/60">
                <span className="text-[11px] text-slate-400 uppercase font-semibold block mb-1">Rota de Métricas</span>
                <span className="text-xs font-mono text-emerald-300">/api/ai/metrics</span>
              </div>
              <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-700/60">
                <span className="text-[11px] text-slate-400 uppercase font-semibold block mb-1">Tool Dispatcher</span>
                <span className="text-xs font-mono text-purple-300">/api/ai/execute-tool</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-700/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <span className="text-xs text-slate-400">
                Chave de API Nexus, esquemas OpenAPI 3.0 e prompts prontos para copiar.
              </span>
              {onOpenAIAgentApi && (
                <Button
                  onClick={onOpenAIAgentApi}
                  className="text-xs gap-1.5 bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white shadow-md shadow-indigo-950/50"
                >
                  <IconBot className="w-4 h-4" />
                  Abrir Central de API de IA
                </Button>
              )}
            </div>
          </Card>
        </div>

        {/* System Auto-Backup & Restore Management */}
        <BackupManagementSection />

        {/* Danger Zone */}
        <div className="border-t border-slate-800 pt-8">
          <h3 className="text-lg font-bold text-rose-500 mb-2">Zona de Perigo</h3>

          {resetSuccessMessage && (
            <div className="mb-4 p-4 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-300 text-sm flex items-center gap-3">
              <span className="text-emerald-400 font-bold text-base">✓</span>
              <span>{resetSuccessMessage}</span>
            </div>
          )}

          <div className="bg-rose-900/10 border border-rose-900/30 p-5 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="text-slate-200 font-bold text-sm">Resetar Dados e Configurações</p>
              <p className="text-xs text-slate-400 mt-0.5">Apaga todas as tarefas e restaura as configurações de fábrica. Um backup preventivo será registrado automaticamente antes de resetar.</p>
            </div>
            <Button variant="danger" onClick={() => setIsResetModalOpen(true)}>Resetar Tudo</Button>
          </div>
        </div>

        {/* Modal Popup Sim/Não para confirmação de exclusão total no banco de dados */}
        {isResetModalOpen && typeof document !== 'undefined' && createPortal(
          <div 
            onClick={() => !isResetting && setIsResetModalOpen(false)}
            className="fixed inset-0 bg-black/65 backdrop-blur-sm flex items-center justify-center z-[9999] p-4 animate-fade-in-overlay"
            style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0 }}
          >
            <div 
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-lg w-full p-6 sm:p-8 shadow-2xl relative text-left animate-fade-in-dialog"
            >
              <div className="w-14 h-14 rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-500 mb-4 mx-auto">
                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>

              <h3 className="text-xl font-bold text-center text-white mb-2">
                Apagar Todos os Dados do Banco de Dados?
              </h3>

              <div className="bg-rose-950/40 border border-rose-900/60 rounded-xl p-4 my-4 text-xs text-rose-200 space-y-2">
                <p className="font-bold text-rose-400 text-sm">Aviso Importante: Esta ação é definitiva e irreversível!</p>
                <p>Ao confirmar, <strong>todos os dados da ferramenta serão excluídos do banco de dados Firestore</strong>:</p>
                <ul className="list-disc list-inside space-y-1 text-slate-300 pl-1">
                  <li>Todas as Demandas, Projetos, Incidentes e Automações</li>
                  <li>Toda a Equipe de Desenvolvedores</li>
                  <li>Todos os Robôs RPA e Inventário de Automações</li>
                  <li>Todas as Sprints e Cronogramas de Execução</li>
                  <li>Configurações de Fases e Esteira Documental</li>
                </ul>
                <p className="text-slate-400 italic pt-1 text-[11px]">
                  * Um backup preventivo de segurança será gerado automaticamente antes da exclusão.
                </p>
              </div>

              <p className="text-sm text-center text-slate-300 mb-6">
                Você confirma que deseja apagar permanentemente todos os registros do banco de dados?
              </p>

              <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsResetModalOpen(false)}
                  disabled={isResetting}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 transition font-medium text-sm disabled:opacity-50 cursor-pointer"
                >
                  Não, Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  disabled={isResetting}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm shadow-lg shadow-rose-900/40 transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {isResetting ? (
                    <>
                      <svg className="animate-spin h-4 w-4 text-white" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      Apagando do Banco...
                    </>
                  ) : (
                    'Sim, Apagar Tudo'
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      </div>
    );
};

const Layout = ({ children, user, onLogout, onGoogleLogin, headerContent, onCreateTask, onOpenUpload, onOpenManageDevs, onOpenNotifications, unreadNotificationsCount = 0, hasCriticalNotifications = false }: any) => {
  const navigate = useNavigate(); 
  const location = useLocation(); 
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const appearance = useAppearance(user?.id || "guest");
    const sidebarRef = useRef<HTMLElement>(null);
    const toggleRef = useRef<HTMLButtonElement>(null);
    const mobileOpener = useRef<HTMLButtonElement | null>(null);
    const openMobileMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
        mobileOpener.current = event.currentTarget;
        setIsMobileDrawerOpen(true);
    };

    useEffect(() => {
        const desktop = window.matchMedia('(min-width: 768px)');
        const closeMenus = () => {
            setIsCollapsed(true);
            setIsMobileDrawerOpen(false);
        };
        desktop.addEventListener('change', closeMenus);
        return () => desktop.removeEventListener('change', closeMenus);
    }, []);

    useEffect(() => {
        if (isCollapsed && !isMobileDrawerOpen) return;
        const outside = (event: Event) => {
            if (event.target instanceof Node && !sidebarRef.current?.contains(event.target)) setIsCollapsed(true);
        };
        const escape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            if (isMobileDrawerOpen) {
                setIsMobileDrawerOpen(false);
                mobileOpener.current?.focus();
            } else {
                setIsCollapsed(true);
                toggleRef.current?.focus();
            }
        };
        document.addEventListener('pointerdown', outside);
        document.addEventListener('focusin', outside);
        document.addEventListener('keydown', escape);
        return () => {
            document.removeEventListener('pointerdown', outside);
            document.removeEventListener('focusin', outside);
            document.removeEventListener('keydown', escape);
        };
    }, [isCollapsed, isMobileDrawerOpen]);

  if (location.pathname === '/powerbi-data') return <>{children}</>;

  const isAdmin = isUserAdmin(user);
  const userPerms = getUserPermissions(user);

  const allMenuItems = [ 
    { path: '/', icon: <IconHome className="w-5 h-5" />, label: 'Dashboard', moduleKey: 'dashboard' }, 
    { path: '/projects', icon: <IconProject className="w-5 h-5" />, label: 'Projetos', moduleKey: 'projects' }, 
    { path: '/esteira', icon: <IconDocument className="w-5 h-5" />, label: 'Esteira Documental', moduleKey: 'esteira' }, 
    { path: '/sprints', icon: <IconSprint className="w-5 h-5" />, label: 'Sprints (CoE)', moduleKey: 'sprints' }, 
    { path: '/project-report', icon: <IconChartBar className="w-5 h-5" />, label: 'Report Projetos', moduleKey: 'projectReport' }, 
    { path: '/kanban', icon: <IconKanban className="w-5 h-5" />, label: 'Kanban', moduleKey: 'kanban' }, 
    { path: '/list', icon: <IconList className="w-5 h-5" />, label: 'Lista', moduleKey: 'list' }, 
    { path: '/gantt', icon: <IconClock className="w-5 h-5" />, label: 'Gantt', moduleKey: 'gantt' }, 
    { path: '/robots', icon: <IconRobot className="w-5 h-5" />, label: 'Robôs (RPA)', moduleKey: 'robots' }, 
    { path: '/totem', icon: <IconTerminal className="w-5 h-5" />, label: 'Totem RPA', moduleKey: 'totem' },
    { path: '/reports', icon: <IconDocument className="w-5 h-5" />, label: 'Relatórios', moduleKey: 'reports' },
    ...(isAdmin ? [{ path: '/admin', icon: <IconShieldCheck className="w-5 h-5 text-indigo-400" />, label: 'Administração', moduleKey: 'admin' }] : []),
    { path: '/profile', icon: <IconUsers className="w-5 h-5" />, label: 'Meu Perfil', moduleKey: 'profile' }
  ];

  const menuItems = allMenuItems.filter(item => {
    if (isAdmin) return true;
    if (item.moduleKey === 'profile') return true;
    if (item.moduleKey === 'admin') return false;
    return Boolean(userPerms.modules[item.moduleKey as keyof UserPermissions['modules']]);
  });

  const isGuestOrLocal = !user?.email || user.email.includes('convidado') || user.id === 'user-1' || user.id === 'guest-1' || String(user?.id || '').startsWith('guest-');

  return (
    <Appearance.Provider value={appearance}>
    <div className={`flex h-screen bg-dark-900 text-slate-200 font-sans overflow-hidden ${appearance.mode === 'classic' ? '' : 'nx-shell nx-' + appearance.mode}`}>
      {/* Mobile Backdrop Overlay */}
      {isMobileDrawerOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-black/75 backdrop-blur-sm z-50 transition-opacity animate-fade-in"
          onClick={() => setIsMobileDrawerOpen(false)}
        />
      )}

      {/* Mobile Drawer (Slide-Over from Left) */}
      <div 
                id="mobile-navigation" inert={!isMobileDrawerOpen} aria-hidden={!isMobileDrawerOpen}
                className={`md:hidden fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-slate-900 border-r border-slate-700/80 z-50 flex flex-col shadow-2xl transition-transform duration-200 ease-out motion-reduce:transition-none ${
          isMobileDrawerOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Mobile Drawer Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between h-16 shrink-0 bg-slate-950">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-gradient-to-tr from-indigo-500 to-emerald-500 rounded-xl shadow-md flex items-center justify-center font-black text-white text-base">
              N
            </div>
            <div>
              <h2 className="text-base font-bold text-white leading-none">Nexus</h2>
              <span className="text-[10px] text-indigo-400 font-semibold uppercase tracking-wider">Project Cloud</span>
            </div>
          </div>
          <button 
            onClick={() => setIsMobileDrawerOpen(false)}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            title="Fechar menu"
          >
            <IconX className="w-5 h-5" />
          </button>
        </div>

        {/* Mobile Quick Action Buttons in Drawer */}
        <div className="p-3 border-b border-slate-800 bg-slate-950/60 space-y-2">
          {isAdmin && onOpenUpload && (
            <button
              onClick={() => {
                onOpenUpload();
                setIsMobileDrawerOpen(false);
              }}
              className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-md shadow-emerald-950/40 cursor-pointer active:scale-95 transition-all"
            >
              <IconUpload className="w-4 h-4" />
              <span>Importar Planilha / Backup</span>
            </button>
          )}
          {isAdmin && onOpenManageDevs && (
            <button
              onClick={() => {
                onOpenManageDevs();
                setIsMobileDrawerOpen(false);
              }}
              className="w-full py-2 px-3 rounded-xl bg-dark-800 hover:bg-dark-750 text-indigo-300 border border-indigo-800/60 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
            >
              <IconUsers className="w-4 h-4 text-indigo-400" />
              <span>Gerenciar Desenvolvedores (Equipe)</span>
            </button>
          )}
          {onOpenNotifications && (
            <button
              onClick={() => {
                onOpenNotifications();
                setIsMobileDrawerOpen(false);
              }}
              className="w-full py-2 px-3 rounded-xl bg-dark-800 hover:bg-dark-750 text-amber-300 border border-amber-800/60 text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer active:scale-95 transition-all"
            >
              <div className="flex items-center gap-2">
                <IconBell className="w-4 h-4 text-amber-400" />
                <span>Lembretes & Agendamentos</span>
              </div>
              {unreadNotificationsCount > 0 && (
                <span className={`px-2 py-0.5 rounded-full text-[10px] text-white font-bold ${
                  hasCriticalNotifications ? 'bg-rose-600 animate-pulse' : 'bg-indigo-600'
                }`}>
                  {unreadNotificationsCount}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Mobile Navigation Links */}
        <nav className="flex-1 min-h-0 p-3 space-y-1 overflow-y-auto custom-scrollbar">
          {menuItems.map(item => {
            const isActive = location.pathname === item.path;
            return (
              <button 
                key={item.path} 
                onClick={() => { 
                  navigate(item.path); 
                  setIsMobileDrawerOpen(false); 
                }} 
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all text-sm font-medium ${
                  isActive 
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-900/50 font-semibold' 
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Mobile Drawer Footer: Profile & Logout */}
        <div className="p-3 border-t border-slate-800 bg-slate-950 shrink-0 space-y-2">
          <div 
            onClick={() => { 
              navigate('/profile'); 
              setIsMobileDrawerOpen(false); 
            }} 
            className="flex items-center gap-2.5 p-2 rounded-xl cursor-pointer hover:bg-slate-900 transition-colors"
          >
            <div className="w-9 h-9 rounded-full bg-slate-700 border-2 border-indigo-500/60 flex items-center justify-center text-xs font-bold text-indigo-300 overflow-hidden shrink-0">
              {user?.avatar ? (
                <img src={user.avatar} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                (user?.name || 'U').substring(0, 2).toUpperCase()
              )}
            </div>
            <div className="overflow-hidden flex-1 min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user?.name || 'Usuário'}</p>
              <p className="text-[10px] text-slate-400 truncate font-mono">{user?.email || 'Sem email'}</p>
            </div>
          </div>

          <div className="flex gap-2">
            {isGuestOrLocal && onGoogleLogin && (
              <button
                type="button"
                onClick={() => { onGoogleLogin(); setIsMobileDrawerOpen(false); }}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-2 bg-indigo-900/50 hover:bg-indigo-800 border border-indigo-700 text-indigo-200 rounded-lg text-xs font-medium"
              >
                <span>Google</span>
              </button>
            )}
            <button 
              type="button" 
              onClick={() => { onLogout(); setIsMobileDrawerOpen(false); }} 
              className="flex-1 flex items-center justify-center gap-1.5 py-2 px-2 bg-rose-950/40 hover:bg-rose-900 border border-rose-800 text-rose-300 rounded-lg text-xs font-semibold"
            >
              Sair
            </button>
          </div>
        </div>
      </div>

      {/* Desktop Sidebar (hidden on mobile) */}
            <div className="hidden md:block relative w-20 shrink-0 h-full z-40">
            <aside ref={sidebarRef} aria-label="Menu lateral"
                className={`absolute inset-y-0 left-0 flex flex-col overflow-hidden border-r border-slate-800 bg-dark-900 select-none transition-[width] duration-200 ease-out motion-reduce:transition-none ${isCollapsed ? 'w-20' : 'w-64 shadow-2xl shadow-black/50'}`}>
                <button ref={toggleRef} type="button" aria-controls="desktop-navigation" aria-expanded={!isCollapsed}
                    aria-label={isCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
                    title={isCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
                    onClick={() => setIsCollapsed(previous => !previous)}
                    className="flex h-16 shrink-0 w-full items-center border-b border-slate-800 px-3 text-slate-300 hover:bg-slate-800/60 hover:text-white focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400">
                    <span className="ml-1 w-8 h-8 shrink-0 bg-gradient-to-tr from-indigo-500 via-indigo-600 to-emerald-400 rounded-xl shadow-lg shadow-indigo-500/25 flex items-center justify-center font-black text-white">N</span>
                    <span className={`flex-1 min-w-0 overflow-hidden whitespace-nowrap text-left transition-opacity duration-150 motion-reduce:transition-none ${isCollapsed ? 'opacity-0' : 'opacity-100 delay-75'}`}>
                        <span className="block pl-3 text-lg font-bold text-white leading-tight">Nexus</span>
                        <span className="block pl-3 text-[10px] text-indigo-400 font-mono tracking-wider uppercase">Project Cloud</span>
                    </span>
                    <IconChevronLeft strokeWidth={2.5} className={`w-4 h-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${isCollapsed ? 'rotate-180' : ''}`} />
                </button>

        {/* Navigation items with min-h-0 and scrollbar */}
        <nav id="desktop-navigation" aria-label="Navegação principal" className="flex-1 min-h-0 p-3 space-y-1 overflow-y-auto custom-scrollbar">
          {menuItems.map(item => {
            const isActive = location.pathname === item.path;
            return (
              <button 
                key={item.path} 
                            aria-current={isActive ? 'page' : undefined}
                            aria-label={item.label}
                            onClick={() => { setIsCollapsed(true); navigate(item.path); }}
                title={isCollapsed ? item.label : ''} 
                className={`w-full flex items-center overflow-hidden py-2.5 rounded-xl transition-colors duration-150 group text-sm cursor-pointer ${
                  isActive 
                    ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 font-semibold' 
                    : 'text-slate-400 hover:bg-dark-800/70 hover:text-slate-100'
                            }`}
              >
                <span className="shrink-0 w-[54px] flex justify-center">{item.icon}</span>
                                <span className={`min-w-0 truncate text-left transition-opacity duration-150 motion-reduce:transition-none ${isCollapsed ? 'opacity-0' : 'opacity-100 delay-75'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* User profile & Logout */}
        <div className="p-3 border-t border-slate-800/80 bg-dark-950/90 shrink-0 space-y-2">
                    <button type="button" aria-label="Abrir meu perfil"
                        onClick={() => { setIsCollapsed(true); navigate('/profile'); }}
                        className="flex items-center w-full overflow-hidden px-2 py-2 text-left rounded-xl cursor-pointer hover:bg-dark-800/70 transition-colors border border-slate-800/60 hover:border-slate-700/80 group"
            title="Clique para abrir Meu Perfil e Configurações"
          >
            <div className="w-9 h-9 rounded-full bg-slate-800 border-2 border-indigo-500/60 flex items-center justify-center text-xs font-bold text-indigo-300 overflow-hidden shrink-0 shadow-sm group-hover:border-indigo-400 transition-colors">
              {user?.avatar ? (
                <img src={user.avatar} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                (user?.name || 'U').substring(0, 2).toUpperCase()
              )}
            </div>
                        <div className={`overflow-hidden flex-1 min-w-0 transition-opacity duration-150 motion-reduce:transition-none ${isCollapsed ? 'opacity-0' : 'opacity-100 delay-75 ml-2'}`}>
                <p className="text-xs font-semibold text-white truncate group-hover:text-indigo-300 transition-colors">
                  {user?.name || 'Usuário'}
                </p>
                <p className="text-[10px] text-slate-400 truncate font-mono">
                  {user?.email || 'Sem email'}
                </p>
              </div>
                    </button>

          <div className={`flex gap-1.5 ${isCollapsed ? 'flex-col items-center' : 'items-center'}`}>
            {isGuestOrLocal && onGoogleLogin && !isCollapsed && (
              <button
                type="button"
                onClick={onGoogleLogin}
                className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/60 text-slate-200 rounded-lg text-[11px] font-medium transition-colors cursor-pointer"
                title="Conectar Conta Google"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <span>Google</span>
              </button>
            )}

            <button 
              type="button" 
              onClick={onLogout} 
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/50 text-rose-300 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${isCollapsed ? 'w-full' : (isGuestOrLocal ? 'flex-1' : 'w-full')}`} 
              title="Sair / Desconectar e voltar para a tela de Login"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5 shrink-0">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" />
              </svg>
              {!isCollapsed && <span>Sair</span>}
            </button>
          </div>
        </div>
            </aside>
            </div>

      {/* Main Content Area */}
      <main className="flex-1 overflow-hidden relative flex flex-col">
        {/* Top Navbar */}
        <header className="h-16 bg-dark-900/80 backdrop-blur-xl flex items-center justify-between px-3 sm:px-6 lg:px-8 z-30 sticky top-0 border-b border-slate-800/80 shrink-0 gap-2">
          {/* Left: Mobile Hamburger & Desktop Title / Cloud Status */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Hamburger Button on Mobile */}
            <button
              type="button"
                        onClick={openMobileMenu}
                        aria-controls="mobile-navigation" aria-expanded={isMobileDrawerOpen}
              className="md:hidden p-2 -ml-1 text-slate-300 hover:text-white hover:bg-dark-800/80 rounded-xl transition-colors cursor-pointer"
              title="Abrir menu lateral"
            >
              <IconMenu className="w-5 h-5" />
            </button>

            {/* Mobile Brand indicator */}
            <div className="md:hidden flex items-center gap-2">
              <div className="w-7 h-7 bg-gradient-to-tr from-indigo-500 via-indigo-600 to-emerald-400 rounded-lg flex items-center justify-center font-black text-white text-xs shadow-md">
                N
              </div>
            </div>

            {/* Desktop Active View Title + Cloud Status Badge */}
            <div className="hidden md:flex items-center gap-2.5">
              <span className="text-white font-bold text-sm tracking-tight">
                {menuItems.find(m => m.path === location.pathname)?.label || 'Dashboard'}
              </span>
              <span className="text-slate-700 text-xs">•</span>
              {isGuestOrLocal ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-400 bg-amber-950/60 border border-amber-500/30 px-2.5 py-0.5 rounded-full shadow-sm whitespace-nowrap" title="Operando com armazenamento local persistente (Modo Demonstração)">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                  <span className="font-mono">Modo Local (Visitante)</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-2.5 py-0.5 rounded-full shadow-sm whitespace-nowrap" title="Sincronização em tempo real ativa com Firestore">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span className="font-mono">Nuvem Conectada</span>
                </span>
              )}
            </div>

            {/* Mobile Cloud Status Badge */}
            {isGuestOrLocal ? (
              <span className="md:hidden inline-flex items-center gap-1.5 text-[10px] font-medium text-amber-400 bg-amber-950/60 border border-amber-500/30 px-2 py-0.5 rounded-full shadow-sm whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                <span className="font-mono">Local (Demo)</span>
              </span>
            ) : (
              <span className="md:hidden inline-flex items-center gap-1.5 text-[10px] font-medium text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-2 py-0.5 rounded-full shadow-sm whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <span className="font-mono">Nuvem</span>
              </span>
            )}
          </div>

          {/* Right Area: Action Buttons + Profile Chip + Google / Logout Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-3 flex-shrink-0">
            <ThemeTools />
            <div className="pointer-events-auto flex items-center">
              {headerContent}
            </div>

            {/* Notification Bell Button */}
            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                className="relative h-9 w-9 sm:w-auto sm:px-2.5 flex items-center justify-center gap-1.5 bg-dark-800/90 hover:bg-dark-750 border border-slate-700/80 text-slate-200 rounded-xl text-xs font-medium transition-colors cursor-pointer shadow-sm group"
                title="Central de Notificações: Agendamentos de Hoje e Prazos Próximos"
                aria-label="Abrir Notificações"
              >
                <div className="relative flex items-center justify-center">
                  <IconBell className="w-4 h-4 text-slate-300 group-hover:text-indigo-400 transition-colors" />
                  {unreadNotificationsCount > 0 && (
                    <span className={`absolute -top-1.5 -right-2 min-w-[17px] h-[17px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center text-white border-2 border-dark-900 shadow-md ${
                      hasCriticalNotifications ? 'bg-rose-500 animate-pulse' : 'bg-indigo-600'
                    }`}>
                      {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                    </span>
                  )}
                </div>
                <span className="hidden xl:inline text-xs font-semibold text-slate-300 group-hover:text-white">
                  Lembretes
                </span>
              </button>
            )}

            {/* Profile Avatar Button */}
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="h-9 flex items-center gap-2 bg-dark-800/90 hover:bg-dark-750 border border-slate-700/80 text-slate-200 px-2 sm:px-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer shadow-sm"
              title="Abrir Meu Perfil e Configurações"
            >
              <div className="w-6 h-6 rounded-full bg-indigo-600 border border-indigo-400/50 flex items-center justify-center text-[10px] font-bold text-white overflow-hidden shrink-0">
                {user?.avatar ? (
                  <img src={user.avatar} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  (user?.name || 'U').substring(0, 2).toUpperCase()
                )}
              </div>
              <span className="hidden lg:inline font-semibold">{user?.name?.split(' ')[0] || 'Perfil'}</span>
            </button>
          </div>
        </header>

        {/* Ambient Gradient Background */}
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-950/20 via-dark-900 to-slate-950 pointer-events-none" />

        {/* Main Content Viewport */}
        <div className="flex-1 overflow-auto p-3.5 sm:p-5 md:p-6 lg:p-8 pb-24 md:pb-8 z-10 relative">
          {children}
        </div>

        {/* Mobile Bottom Navigation Dock (Pinned to screen bottom on mobile) */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-dark-900/95 backdrop-blur-2xl border-t border-slate-800/90 px-1.5 py-1 flex items-center justify-around shadow-2xl pb-[max(env(safe-area-inset-bottom),0.35rem)]">
          <button
            type="button"
            onClick={() => navigate('/')}
            className={`flex-1 flex flex-col items-center justify-center py-1 min-h-[44px] rounded-lg transition-colors cursor-pointer ${
              location.pathname === '/' ? 'text-indigo-400 font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <IconHome className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 tracking-tight font-medium">Início</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/projects')}
            className={`flex-1 flex flex-col items-center justify-center py-1 min-h-[44px] rounded-lg transition-colors cursor-pointer ${
              location.pathname === '/projects' ? 'text-indigo-400 font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <IconProject className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 tracking-tight font-medium">Projetos</span>
          </button>

          {/* Central Elevated Floating Action Button (+ Demanda) */}
          <div className="flex-1 flex items-center justify-center -mt-5">
            <button
              type="button"
              onClick={onCreateTask}
              className="w-12 h-12 rounded-full bg-gradient-to-tr from-indigo-600 to-emerald-500 text-white flex items-center justify-center shadow-lg shadow-indigo-600/40 hover:scale-105 active:scale-95 transition-transform border-2 border-dark-900 cursor-pointer"
              title="Nova Demanda"
            >
              <IconPlus className="w-6 h-6 stroke-[2.5]" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/kanban')}
            className={`flex-1 flex flex-col items-center justify-center py-1 min-h-[44px] rounded-lg transition-colors cursor-pointer ${
              location.pathname === '/kanban' ? 'text-indigo-400 font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <IconKanban className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 tracking-tight font-medium">Kanban</span>
          </button>

          <button
            type="button"
                        onClick={openMobileMenu}
                        aria-controls="mobile-navigation" aria-expanded={isMobileDrawerOpen}
            className="flex-1 flex flex-col items-center justify-center py-1 min-h-[44px] rounded-lg transition-colors cursor-pointer text-slate-400 hover:text-slate-200"
          >
            <IconMenu className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 tracking-tight font-medium">Menu</span>
          </button>
        </nav>
      </main>
    </div>
    </Appearance.Provider>
  );
};

const AuthPage = ({ onLogin }: { onLogin: (user: User) => void }) => {
    const [authMode, setAuthMode] = useState<'login' | 'first-access'>('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [name, setName] = useState('');
    const [error, setError] = useState('');
    const [successMessage, setSuccessMessage] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [showHelpModal, setShowHelpModal] = useState(false);

    const handleGoogleLogin = async () => {
        setError('');
        setSuccessMessage('');
        setIsLoading(true);
        try {
            const user = await FirebaseService.loginWithGoogle();
            StorageService.clearAllMemory();
            StorageService.updateUser(user);
            onLogin(user);
        } catch (err: any) {
            console.error('Google login failed:', err);
            if (err.code === 'auth/popup-closed-by-user') {
                setError('A janela de login do Google foi fechada antes de concluir.');
            } else if (err.code === 'auth/cancelled-popup-request') {
                setError('Operação cancelada.');
            } else if (err.code === 'auth/unauthorized-domain') {
                setError(`Domínio não autorizado no Firebase (${window.location.hostname}). Adicione este domínio no Firebase Console > Authentication > Settings > Authorized domains.`);
            } else {
                setError(err.message || 'Falha ao autenticar com Google.');
            }
        } finally {
            setIsLoading(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSuccessMessage('');
        setIsLoading(true);

        try {
            if (authMode === 'first-access') {
                const cleanName = name.trim();
                const cleanEmail = email.trim().toLowerCase();

                if (!cleanEmail || !password || !cleanName || !confirmPassword) {
                    setError('Todos os campos são obrigatórios.');
                    setIsLoading(false);
                    return;
                }
                if (password.length < 6) {
                    setError('A senha deve ter no mínimo 6 caracteres.');
                    setIsLoading(false);
                    return;
                }
                if (password !== confirmPassword) {
                    setError('A confirmação de senha não coincide com a senha informada.');
                    setIsLoading(false);
                    return;
                }

                try {
                    const fbUser = await FirebaseService.registerWithEmail(cleanEmail, password, cleanName);
                    StorageService.clearAllMemory();
                    StorageService.updateUser(fbUser);

                    // Send Firebase email verification link cleanly; accessRequests require emailVerified == true
                    let verificationEmailFailed = false;
                    if (!fbUser.emailVerified) {
                        try {
                            await FirebaseService.sendVerificationEmail();
                        } catch (verifyErr) {
                            verificationEmailFailed = true;
                            console.warn('Notice: Could not send verification email immediately:', verifyErr);
                        }
                    }

                    // Reload user state before routing in case provider already verified email
                    const hydratedUser = (await FirebaseService.reloadCurrentUser().catch(() => null)) || fbUser;
                    StorageService.updateUser(hydratedUser);

                    if (hydratedUser.emailVerified) {
                        try {
                            await FirebaseService.saveAccessRequest(NEXUS_OWNER_UID, {
                                id: hydratedUser.id,
                                uid: hydratedUser.id,
                                email: cleanEmail,
                                name: cleanName,
                                department: `Primeiro Acesso Concluído (UID: ${hydratedUser.id})`,
                                devNameHint: cleanName,
                                requestedAt: new Date().toISOString(),
                                status: 'pending'
                            });
                        } catch (queueErr) {
                            console.warn('Notice: Could not auto-queue access request immediately (PendingAccessScreen will retry):', queueErr);
                        }
                    }

                    setSuccessMessage(
                        hydratedUser.emailVerified
                            ? 'Conta criada! Sua solicitação autenticada foi encaminhada ao Administrador.'
                            : verificationEmailFailed
                            ? 'Conta criada! Não foi possível enviar o e-mail automaticamente — use "Reenviar E-mail de Verificação" na próxima tela.'
                            : 'Conta criada! Verifique o link enviado para o seu e-mail para registrar sua solicitação automaticamente.'
                    );
                    setTimeout(() => {
                        onLogin(hydratedUser);
                    }, 300);
                } catch (fbErr: any) {
                    if (fbErr.code === 'auth/email-already-in-use') {
                        setError('Este e-mail já possui conta criada. Utilize a aba "Entrar" (inclusive se o ADM forneceu uma senha temporária) ou solicite ajuda ao administrador.');
                    } else if (fbErr.code === 'auth/weak-password') {
                        setError('A senha fornecida é muito fraca. Utilize uma combinação mais segura.');
                    } else if (fbErr.code === 'auth/invalid-email') {
                        setError('Formato de e-mail inválido.');
                    } else {
                        setError(fbErr.message || 'Erro ao registrar credencial no Firebase Auth.');
                    }
                }
            } else {
                const cleanEmail = email.trim().toLowerCase();
                if (!cleanEmail || !password) {
                    setError('Preencha seu e-mail e senha do Nexus.');
                    setIsLoading(false);
                    return;
                }
                try {
                    const fbUser = await FirebaseService.loginWithEmail(cleanEmail, password);
                    StorageService.clearAllMemory();
                    StorageService.updateUser(fbUser);
                    onLogin(fbUser);
                } catch (fbErr: any) {
                    if (fbErr.code === 'auth/invalid-credential' || fbErr.code === 'auth/user-not-found' || fbErr.code === 'auth/wrong-password') {
                        setError('E-mail ou senha incorretos. Se ainda não cadastrou sua senha, utilize a aba "Primeiro Acesso / Ativar Conta".');
                    } else {
                        setError(fbErr.message || 'Credenciais inválidas.');
                    }
                }
            }
        } finally {
            setIsLoading(false);
        }
    };

    const handleGuestLogin = async () => {
        setIsLoading(true);
        try {
            const guestUser = await FirebaseService.loginAsGuest();
            StorageService.clearAllMemory();
            StorageService.updateUser(guestUser);
            onLogin(guestUser);
        } catch {
            const localGuest: User = { id: 'guest-' + Date.now(), name: 'Visitante', email: 'convidado@nexus.app' };
            StorageService.clearAllMemory();
            StorageService.updateUser(localGuest);
            onLogin(localGuest);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="h-screen flex items-center justify-center bg-dark-900 relative overflow-hidden">
            <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-20"></div>
            <div className="absolute top-[-20%] left-[-10%] w-[500px] h-[500px] bg-indigo-600/20 rounded-full blur-[120px]"></div>
            <div className="absolute bottom-[-20%] right-[-10%] w-[500px] h-[500px] bg-emerald-600/10 rounded-full blur-[120px]"></div>
            
            <div className="w-full max-w-md p-6 md:p-8 bg-dark-850/90 backdrop-blur-2xl border border-slate-800/90 rounded-3xl shadow-2xl shadow-black/50 z-10 relative">
                <div className="flex justify-center mb-4">
                    <div className="w-14 h-14 bg-gradient-to-tr from-indigo-500 to-emerald-500 rounded-2xl shadow-2xl shadow-indigo-500/40 flex items-center justify-center">
                        <span className="text-2xl text-white font-bold tracking-wider">N</span>
                    </div>
                </div>
                
                <h2 className="text-xl md:text-2xl font-black text-center text-white mb-1 tracking-tight">Nexus Workspace</h2>
                <p className="text-center text-slate-400 mb-5 text-xs">
                    {authMode === 'first-access' 
                        ? 'Ative seu acesso criando sua senha pessoal exclusiva para o Nexus' 
                        : 'Acesse suas demandas, projetos e sprints com segurança'}
                </p>

                {/* Sub-Tabs: Entrar vs Primeiro Acesso */}
                <div className="grid grid-cols-2 p-1 bg-dark-900/90 border border-slate-800 rounded-xl mb-5">
                    <button
                        type="button"
                        onClick={() => { setAuthMode('login'); setError(''); setSuccessMessage(''); }}
                        className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                            authMode === 'login'
                                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-950/60'
                                : 'text-slate-400 hover:text-white'
                        }`}
                    >
                        Entrar
                    </button>
                    <button
                        type="button"
                        onClick={() => { setAuthMode('first-access'); setError(''); setSuccessMessage(''); }}
                        className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                            authMode === 'first-access'
                                ? 'bg-gradient-to-r from-indigo-600 to-emerald-600 text-white shadow-md shadow-indigo-950/60'
                                : 'text-slate-400 hover:text-white'
                        }`}
                    >
                        Primeiro Acesso / Ativar
                    </button>
                </div>

                {/* Google Sign In Button (Available in login tab) */}
                {authMode === 'login' && (
                    <>
                        <button
                            type="button"
                            onClick={handleGoogleLogin}
                            disabled={isLoading}
                            className="w-full flex items-center justify-center gap-3 bg-white hover:bg-slate-100 text-slate-900 font-semibold py-2.5 px-4 rounded-xl shadow-md transition-all duration-200 active:scale-[0.98] mb-4 disabled:opacity-50 cursor-pointer text-xs"
                        >
                            <svg className="w-4 h-4" viewBox="0 0 24 24">
                                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                            </svg>
                            <span>Entrar com Google</span>
                        </button>

                        <div className="relative flex py-1 items-center mb-4">
                            <div className="flex-grow border-t border-slate-800"></div>
                            <span className="flex-shrink mx-3 text-slate-500 text-[10px] uppercase tracking-wider font-mono">ou com e-mail corporativo / pessoal</span>
                            <div className="flex-grow border-t border-slate-800"></div>
                        </div>
                    </>
                )}

                <form onSubmit={handleSubmit} className="space-y-3.5">
                    {authMode === 'first-access' && (
                        <div>
                            <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                                Nome Completo <span className="text-rose-400">*</span>
                            </label>
                            <input 
                                type="text" 
                                value={name} 
                                onChange={(e) => setName(e.target.value)} 
                                className="w-full bg-dark-900/90 border border-slate-700/80 rounded-xl px-3.5 py-2 text-slate-200 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 outline-none transition-all text-xs placeholder-slate-500" 
                                placeholder="Seu nome completo" 
                                required
                            />
                        </div>
                    )}

                    <div>
                        <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                            E-mail {authMode === 'first-access' && '(o mesmo pré-autorizado pelo ADM)'} <span className="text-rose-400">*</span>
                        </label>
                        <input 
                            type="email" 
                            value={email} 
                            onChange={(e) => setEmail(e.target.value)} 
                            className="w-full bg-dark-900/90 border border-slate-700/80 rounded-xl px-3.5 py-2 text-slate-200 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 outline-none transition-all text-xs placeholder-slate-500 font-mono" 
                            placeholder="seu.email@empresa.com" 
                            required
                        />
                    </div>

                    <div>
                        <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                            Senha do Nexus <span className="text-rose-400">*</span>
                        </label>
                        <input 
                            type="password" 
                            value={password} 
                            onChange={(e) => setPassword(e.target.value)} 
                            className="w-full bg-dark-900/90 border border-slate-700/80 rounded-xl px-3.5 py-2 text-slate-200 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 outline-none transition-all text-xs placeholder-slate-500" 
                            placeholder="••••••••" 
                            required
                        />
                    </div>

                    {authMode === 'first-access' && (
                        <div>
                            <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                                Confirmar Senha do Nexus <span className="text-rose-400">*</span>
                            </label>
                            <input 
                                type="password" 
                                value={confirmPassword} 
                                onChange={(e) => setConfirmPassword(e.target.value)} 
                                className="w-full bg-dark-900/90 border border-slate-700/80 rounded-xl px-3.5 py-2 text-slate-200 focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 outline-none transition-all text-xs placeholder-slate-500" 
                                placeholder="••••••••" 
                                required
                            />
                            <p className="text-[11px] text-amber-300/90 mt-2 leading-relaxed bg-amber-950/30 p-2.5 rounded-xl border border-amber-500/30">
                                🔒 <strong>Atenção:</strong> Crie uma senha pessoal exclusiva para o Nexus (mínimo 6 caracteres). <strong>Não utilize</strong> sua senha de rede corporativa do Windows ou Outlook (o Nexus não utiliza SSO da Microsoft).
                            </p>
                        </div>
                    )}

                    {authMode === 'login' && (
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                            Entre com seu e-mail e sua senha pessoal do Nexus (ou com a senha temporária criada pelo ADM para definir sua nova senha no primeiro login).
                        </p>
                    )}

                    {error && (
                        <div className="bg-rose-950/60 border border-rose-500/40 p-2.5 rounded-xl text-rose-300 text-xs text-center font-medium animate-fade-in">
                            {error}
                        </div>
                    )}

                    {successMessage && (
                        <div className="bg-emerald-950/60 border border-emerald-500/40 p-2.5 rounded-xl text-emerald-300 text-xs text-center font-medium animate-fade-in">
                            {successMessage}
                        </div>
                    )}

                    <Button 
                        type="submit" 
                        disabled={isLoading}
                        className="w-full justify-center py-2.5 text-xs font-bold shadow-lg shadow-indigo-500/30 hover:shadow-indigo-500/50 cursor-pointer"
                    >
                        {isLoading ? 'Conectando...' : (authMode === 'first-access' ? 'Ativar Conta / Concluir Cadastro' : 'Entrar no Nexus')}
                    </Button>

                    <div className="flex flex-col gap-2 pt-2 text-center">
                        {authMode === 'login' ? (
                            <button 
                                type="button" 
                                onClick={() => { setAuthMode('first-access'); setError(''); }} 
                                className="text-xs text-slate-400 hover:text-indigo-300 transition-colors cursor-pointer"
                            >
                                Primeiro acesso? <span className="text-indigo-400 underline font-semibold">Ative sua conta e cadastre sua senha</span>
                            </button>
                        ) : (
                            <button 
                                type="button" 
                                onClick={() => { setAuthMode('login'); setError(''); }} 
                                className="text-xs text-slate-400 hover:text-indigo-300 transition-colors cursor-pointer"
                            >
                                Já cadastrou sua senha? <span className="text-indigo-400 underline font-semibold">Clique para Entrar</span>
                            </button>
                        )}

                        <button 
                            type="button" 
                            onClick={() => setShowHelpModal(true)}
                            className="text-xs text-indigo-400 hover:text-indigo-300 underline transition-colors cursor-pointer pt-0.5"
                        >
                            Esqueceu a senha ou precisa de liberação? Solicitar ajuda ao administrador
                        </button>

                        <button 
                            type="button" 
                            onClick={handleGuestLogin}
                            className="text-xs text-slate-500 hover:text-slate-300 transition-colors mt-1 cursor-pointer"
                        >
                            Continuar como Visitante (Modo Demonstração)
                        </button>
                    </div>
                </form>

                <AccountHelpModal
                    isOpen={showHelpModal}
                    onClose={() => setShowHelpModal(false)}
                    defaultEmail={email}
                    defaultName={name}
                />
            </div>
        </div>
    );
};

type StoryOption = { id: string; feature: string; title: string };
const storySearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const StoryPicker = ({ kind, value, choose }: { kind: string; value: string; choose: (id: string) => void }) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [options, setOptions] = useState<StoryOption[]>([]);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [revision, refresh] = useState(0);
    useEffect(() => { setOptions([]); setQuery(''); setError(''); }, [kind]);
    const epic = kind === 'Nova Automação';
    const category = epic ? 'Epic' : kind === 'Incidente' || kind === 'Agendamento de Execução' ? 'Sustentação' : 'Melhoria';
    const searchLabel = epic ? 'Nome ou ID da Epic' : 'Nome da Feature ou ID da User Story';
    useEffect(() => {
        if (!open) return;
        const controller = new AbortController();
        let timer: number;
        const load = async () => {
            setLoading(true);
            setError('');
            try {
                const { isActive, organization, project, pat } = StorageService.getDevOpsConfig();
                if (!isActive || !organization || !project || !pat) throw new Error();
                const user = auth.currentUser;
                const token = pat.includes('••••') ? await user?.getIdToken() : undefined;
                const result = await fetch('/api/devops/story-options', {
                    method: 'POST', cache: 'no-store', signal: controller.signal,
                    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
                    body: JSON.stringify({ organization, project, pat, kind, uid: user?.uid })
                });
                if (!result.ok) throw new Error();
                const rows = await result.json();
                if (!Array.isArray(rows)) throw new Error();
                if (!controller.signal.aborted) setOptions(rows);
            } catch {
                if (!controller.signal.aborted) {
                    setOptions([]);
                    setError('Não foi possível consultar o DevOps. Tente atualizar ou digite o ID manualmente.');
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                    timer = window.setTimeout(load, 60000);
                }
            }
        };
        void load();
        return () => { controller.abort(); window.clearTimeout(timer); };
    }, [kind, open, revision]);

    const selected = options.find(row => row.id === value);
    const needle = storySearch(query);
    const matches = options.filter(row => storySearch(row.id + ' ' + row.feature + ' ' + row.title).includes(needle));
    return (
        <div className="mb-3 space-y-2 text-xs">
            <button type="button" aria-expanded={open} aria-controls="devops-options"
                className="w-full flex justify-between gap-2 rounded-lg border border-sky-800 bg-sky-950/40 p-3 text-left text-sky-200"
                onClick={() => { setQuery(''); setLoading(true); setOpen(!open); }}>
                <span className="break-words">{selected ? '#' + selected.id + ' · ' + selected.feature : epic ? 'Buscar Epic por nome ou ID' : 'Buscar Feature · ' + category}</span>
                <span aria-hidden="true">{open ? '▴' : '▾'}</span>
            </button>
            {open && <div id="devops-options" className="rounded-lg border border-slate-700 bg-slate-950 p-2 space-y-2"
                onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } }}>
                <div className="flex gap-2">
                    <input autoFocus type="search" aria-label={searchLabel}
                        className="min-w-0 flex-1 rounded bg-slate-800 p-2 text-white" placeholder={searchLabel}
                        value={query} onChange={e => setQuery(e.target.value)} />
                    <button type="button" disabled={loading} onClick={() => refresh(n => n + 1)} className="text-sky-300 px-1">Atualizar</button>
                </div>
                <p role="status" className="text-slate-400">{loading ? 'Consultando o Azure DevOps…' : error ||
                    (matches.length ? matches.length + ' opções · ' + category : 'Nenhum resultado. Digite o ID manualmente abaixo.')}</p>
                {!loading && matches.length > 0 && <ul className="max-h-52 overflow-y-auto divide-y divide-slate-800">
                    {matches.map(row => <li key={row.id}>
                        <button type="button" className="w-full rounded p-2 text-left hover:bg-slate-800 focus:bg-slate-800 break-words"
                            onClick={() => { choose(row.id); setOpen(false); }}>
                            <strong className="text-sky-300">#{row.id}</strong> · {row.feature}
                            {!epic && <span className="block text-slate-400">{row.title}</span>}
                        </button>
                    </li>)}
                </ul>}
            </div>}
        </div>
    );
};

const TaskModal = ({ onScheduleQa, task, developers, allTasks, onClose, onSave, onDelete, workflowConfig, onOpenManageDevs, canEdit = true, canDelete = true }: any) => {
    const [formData, setFormData] = useState<Task>(task ? { ...task, status: normalizeStatus(task.status) } : { id: '', type: 'Incidente', summary: '', description: '', requester: '', priority: '3 - Moderada', status: 'Novo', assignee: null, estimatedTime: '', actualTime: '', startDate: '', endDate: '', projectPath: '', automationName: '', managementArea: '', fteValue: undefined, blocker: '', projectData: { currentPhaseId: workflowConfig[0]?.id || '1', phaseStatus: 'Não Iniciado', completedActivities: [] } });
    const [isSyncing, setIsSyncing] = useState(false);
    const [syncLog, setSyncLog] = useState<string[]>([]);
    const [syncError, setSyncError] = useState<string | null>(null);
    const taskHistory = normalizeTaskHistory(formData.history);

    // Called only by the editor, after the parent validates the ticket against all tasks.
    const prepareDevOps = async (draft: Task) => {
        const config = StorageService.getDevOpsConfig();
        const linked = draft.devopsFeatureId?.trim();
        const automation = draft.type === 'Nova Automação';
        const parentId = (automation ? draft.devopsEpicId : draft.devopsUserStoryId)?.trim();
        const label = automation ? 'Epic' : 'User Story';
        setSyncError(null);
        if (!linked && !parentId) {
            if (!window.confirm('O ID da ' + label + ' está em branco. Deseja salvar apenas no Nexus, sem sincronizar com o Azure DevOps?')) {
                document.getElementById(automation ? 'task-devopsEpicId' : 'task-devopsUserStoryId')?.focus();
                return null;
            }
            return { task: draft, skipSync: true };
        }
        if (!config.isActive || !config.pat || !config.organization || !config.project) {
            return window.confirm('Integração do Azure DevOps inativa ou incompleta. Deseja salvar apenas no Nexus, sem sincronizar?')
                ? { task: draft, skipSync: true } : null;
        }
        if (linked) return { task: draft, skipSync: false };
        if (!parentId || !/^[1-9]\d*$/.test(parentId)) {
            setSyncError('Informe um ID numérico válido para a ' + label + '.');
            return null;
        }
        const formData = { ...draft, ...(automation ? { devopsEpicId: parentId } : { devopsUserStoryId: parentId }) };
        const rememberLink = (id: unknown) => {
            const devopsFeatureId = String(id);
            if (!/^[1-9]\d*$/.test(devopsFeatureId)) throw new Error('O DevOps não retornou um ID válido.');
            // Keep the link for retries if the subsequent Nexus write fails.
            setFormData(prev => ({ ...prev, devopsFeatureId }));
            return { task: { ...formData, devopsFeatureId }, skipSync: false };
        };
        setIsSyncing(true);
        setSyncLog(["Iniciando integração com o Azure DevOps..."]);

        try {
            if (formData.type === 'Nova Automação') {
                if (!formData.devopsEpicId) {
                    throw new Error("Por favor, preencha o ID da Epic antes de iniciar a criação.");
                }
                setSyncLog(prev => [...prev, `Conectando ao Azure DevOps (${config.organization}/${config.project})...`, `Criando estrutura completa de Feature baseada na Epic ID ${formData.devopsEpicId}...`]);
                
                const res = await fetch('/api/devops/create-structure', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        organization: config.organization,
                        project: config.project,
                        pat: config.pat,
                        epicId: formData.devopsEpicId,
                        projectName: formData.automationName?.trim() || formData.summary || "RPA Automação",
                        iterationPath: formData.iterationPath || config.defaultIterationPath || undefined
                    })
                });

                const responseText = await res.text();
                let data: any;
                try {
                    data = JSON.parse(responseText);
                } catch (e) {
                    if (responseText.includes("FUNCTION_INVOCATION_FAILED")) {
                        throw new Error(`Falha de inicialização na função do servidor (Status 500 FUNCTION_INVOCATION_FAILED). Assegure-se de que o deploy contenha as correções recentes.`);
                    }
                    throw new Error(`Resposta do servidor não pôde ser interpretada como JSON (Status ${res.status}): ${responseText.substring(0, 200)}...`);
                }

                if (!res.ok) {
                    throw new Error(data.error || "Erro ao criar estrutura no Azure DevOps.");
                }
                setSyncLog(prev => [
                    ...prev,
                    `✔ Feature criada com sucesso | ID ${data.featureId} | N/A | ${formData.automationName || formData.summary}`,
                    formData.iterationPath ? `✔ Iteration Path aplicado: ${formData.iterationPath}` : '',
                    `✔ User Story 'Preparação Comitê CoE' criada | ID ${data.userStories?.coe}`,
                    `✔ User Story 'Fluxograma do Processo' criada | ID ${data.userStories?.flowchart}`,
                    `✔ User Story 'Especificação do Processo' criada | ID ${data.userStories?.specification}`,
                    `✔ User Story 'Desenvolvimento' criada | ID ${data.userStories?.development}`,
                    `✔ User Story 'QA Homologação' criada | ID ${data.userStories?.qa}`,
                    `✔ User Story 'Sustentação' criada | ID ${data.userStories?.sustentation}`,
                    `✔ User Story 'Melhoria' criada | ID ${data.userStories?.improvement}`,
                    `🎉 Estrutura de Ciclo de Vida do Projeto criada e vinculada com sucesso no DevOps!`
                ].filter(Boolean));

                return rememberLink(data.featureId);
            } else {
                // Incidente ou Melhoria
                if (!formData.devopsUserStoryId) {
                    throw new Error("Por favor, preencha o ID da User Story antes de criar a Task.");
                }
                setSyncLog(prev => [...prev, `Criando Task vinculada à User Story ID ${formData.devopsUserStoryId}...`]);
                
                const hoursValue = formData.estimatedTime ? roundPlanningHours(parseDuration(formData.estimatedTime)) : undefined;
                const actualValue = formData.actualTime ? roundPlanningHours(parseDuration(formData.actualTime)) : undefined;
                const tag = formData.type === 'Incidente' || formData.type === 'Agendamento de Execução' ? 'Sustentação' : 'Melhoria';

                const res = await fetch('/api/devops/create-task', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        organization: config.organization,
                        project: config.project,
                        pat: config.pat,
                        userStoryId: formData.devopsUserStoryId,
                        title: `${formData.id || 'N/A'} - ${formData.summary}`,
                        estimate: hoursValue !== undefined ? hoursValue : 0,
                        ...(actualValue !== undefined && actualValue > 0 ? { completed: actualValue } : {}),
                        ...(formData.startDate ? { startDate: formData.startDate } : {}),
                        ...(formData.endDate ? { endDate: formData.endDate } : {}),
                        ...(config.startDateField ? { startDateField: config.startDateField } : {}),
                        ...(config.targetDateField ? { targetDateField: config.targetDateField } : {}),
                        tag: tag,
                        iterationPath: formData.iterationPath || config.defaultIterationPath || undefined
                    })
                });

                const responseText = await res.text();
                let data: any;
                try {
                    data = JSON.parse(responseText);
                } catch (e) {
                    if (responseText.includes("FUNCTION_INVOCATION_FAILED")) {
                        throw new Error(`Falha de inicialização na função do servidor (Status 500 FUNCTION_INVOCATION_FAILED). Assegure-se de que o deploy contenha as correções recentes.`);
                    }
                    throw new Error(`Resposta do servidor não pôde ser interpretada como JSON (Status ${res.status}): ${responseText.substring(0, 200)}...`);
                }

                if (!res.ok) {
                    throw new Error(data.error || "Erro ao criar Task no Azure DevOps.");
                }
                setSyncLog(prev => [
                    ...prev,
                    `✔ Task criada com sucesso (ID ${data.id}) | Estimativa: ${hoursValue ?? 0}h${actualValue ? ` | Realizado: ${actualValue}h` : ''} | Tag: [${tag}]`,
                    ...(Array.isArray(data.appliedDateFields) && data.appliedDateFields.length > 0 ? [`✔ Datas sincronizadas nos campos: ${data.appliedDateFields.join(', ')}`] : []),
                    ...(data.warning ? [`⚠ ${data.warning}`] : []),
                    `🎉 Task vinculada ao Azure DevOps com sucesso!`
                ]);

                return rememberLink(data.id);
            }
        } catch (err: any) {
            setSyncError((err.message || 'Falha na criação.') + ' A demanda não foi salva. Confira o DevOps antes de tentar novamente.');
            return null;
        } finally {
            setIsSyncing(false);
        }
    };


    const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});
    const [planningDriver, setPlanningDriver] = useState<PlanningDriver | undefined>(undefined);
    const [planningNotice, setPlanningNotice] = useState<{ type: 'info' | 'warning'; message: string } | null>(null);

    useEffect(() => { if (!formData.projectData) setFormData(prev => ({ ...prev, projectData: { currentPhaseId: workflowConfig[0]?.id || '1', phaseStatus: 'Não Iniciado', completedActivities: [] } })); }, []);

    const handlePlanningFieldChange = (field: 'startDate' | 'endDate' | 'estimatedTime' | 'actualTime', value: string) => {
        const outcome = applyPlanningFieldChange(
            {
                startDate: formData.startDate,
                endDate: formData.endDate,
                estimatedTime: formData.estimatedTime,
                actualTime: formData.actualTime
            },
            field,
            value,
            DEFAULT_PLANNING_CONFIG,
            planningDriver
        );
        setPlanningDriver(outcome.driver);
        setPlanningNotice(outcome.notice || null);
        setFormErrors(prev => {
            const next = { ...prev };
            delete next.startDate;
            delete next.endDate;
            delete next.estimatedTime;
            delete next.actualTime;
            if (outcome.errors.startDate) next.startDate = outcome.errors.startDate;
            if (outcome.errors.endDate) next.endDate = outcome.errors.endDate;
            if (outcome.errors.estimatedTime) next.estimatedTime = outcome.errors.estimatedTime;
            if (outcome.errors.actualTime) next.actualTime = outcome.errors.actualTime;
            return next;
        });
        setFormData(prev => ({
            ...prev,
            startDate: outcome.nextState.startDate,
            endDate: outcome.nextState.endDate,
            estimatedTime: outcome.nextState.estimatedTime,
            actualTime: outcome.nextState.actualTime
        }));
    };

    const handleChange = (e: any) => { 
        const { name, value } = e.target; 
        if (name === 'startDate' || name === 'endDate' || name === 'estimatedTime' || name === 'actualTime') {
            handlePlanningFieldChange(name, value);
            return;
        }
        if (formErrors[name]) {
            setFormErrors(prev => {
                const next = { ...prev };
                delete next[name];
                return next;
            });
        }
        if (name === 'assignee' && value && allTasks) { 
            const currentHours = getDevWorkload(value, allTasks, task.id); 
            if (currentHours > 40) alert(`NOTA: ${value} já possui ${formatDuration(currentHours)} em tarefas pendentes (Acima de 40h).`); 
        } 
        let finalValue = value; 
        if (name === 'fteValue') finalValue = value === '' ? undefined : parseFloat(value); 
        if (name === 'hasCost') finalValue = value === 'true' || value === true;
        if (name === 'dispatchCount') finalValue = value === '' ? undefined : parseInt(value, 10);
        if (name === 'costValue') finalValue = value === '' ? undefined : parseFloat(value);
        setFormData(prev => ({
            ...prev, [name]: finalValue,
            ...(name === 'type' && value !== prev.type && !prev.devopsFeatureId ? { devopsUserStoryId: undefined, devopsEpicId: undefined } : {})
        })); 
    };
    const handleProjectDataChange = (key: string, value: any) => { setFormData(prev => ({ ...prev, projectData: { ...prev.projectData!, [key]: value } })); };
    const toggleActivity = (activity: string) => { const currentActivities = formData.projectData?.completedActivities || []; if (currentActivities.includes(activity)) handleProjectDataChange('completedActivities', currentActivities.filter(a => a !== activity)); else handleProjectDataChange('completedActivities', [...currentActivities, activity]); };
    const isNewTask = !task.createdAt || task.id === ''; const isProject = formData.type === 'Melhoria' || formData.type === 'Nova Automação'; const currentPhase = workflowConfig.find((w: WorkflowPhase) => w.id === formData.projectData?.currentPhaseId) || workflowConfig[0];
    
    const duplicateTask = useMemo(() => {
        const clean = (formData.id || '').trim().toLowerCase();
        if (!clean) return null;
        return (allTasks || []).find((t: Task) => 
            (t.id || '').trim().toLowerCase() === clean &&
            (isNewTask || (t.id || '').trim().toLowerCase() !== (task.id || '').trim().toLowerCase())
        );
    }, [formData.id, allTasks, isNewTask, task?.id]);

    const rpaSuggestions = useMemo(() => {
        const set = new Set<string>();
        (allTasks || []).forEach((t: Task) => {
            if (t.automationName && t.automationName.trim()) {
                set.add(t.automationName.trim());
            }
        });
        try {
            StorageService.getRobots().forEach((r: Robot) => {
                if (r.name && r.name.trim()) {
                    set.add(r.name.trim());
                }
            });
        } catch (e) {
            // ignore if robots not accessible
        }
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [allTasks]);

    const validateTaskForm = (): boolean => {
        const errs: { [key: string]: string } = {};
        const cleanId = (formData.id || '').trim();
        if (!cleanId) {
            errs.id = 'O número do chamado (ID) é obrigatório.';
        } else {
            const existing = (allTasks || []).find((t: Task) => 
                (t.id || '').trim().toLowerCase() === cleanId.toLowerCase() &&
                (isNewTask || (t.id || '').trim().toLowerCase() !== (task.id || '').trim().toLowerCase())
            );
            if (existing) {
                errs.id = `Número de chamado duplicado: O ID "${cleanId}" já está cadastrado na demanda "${existing.summary}". Por favor, informe um número de chamado único.`;
            }
        }

        const cleanSummary = (formData.summary || '').trim();
        if (!cleanSummary) {
            errs.summary = 'A descrição da solicitação é obrigatória.';
        }

        if (formData.startDate && formData.endDate) {
            if (formData.endDate < formData.startDate) {
                errs.endDate = 'A data final (prevista) não pode ser anterior à data de início.';
            }
        }

        if (formData.fteValue !== undefined && formData.fteValue !== null) {
            const fteNum = Number(formData.fteValue);
            if (!isNaN(fteNum) && fteNum < 0) {
                errs.fteValue = 'O valor FTE não pode ser negativo.';
            }
        }

        // Validation for Agendamento de Execução cost fields
        if (formData.type === 'Agendamento de Execução') {
            if (formData.hasCost === undefined || formData.hasCost === null) {
                errs.hasCost = 'Selecione se houve custo ou não (Sim ou Não) para este agendamento de execução.';
            } else if (formData.hasCost === true) {
                const count = formData.dispatchCount !== undefined && formData.dispatchCount !== null && String(formData.dispatchCount).trim() !== '' ? Number(formData.dispatchCount) : NaN;
                if (isNaN(count) || count <= 0) {
                    errs.dispatchCount = 'A quantidade de envios é obrigatória e deve ser maior que zero quando houver custo.';
                }
                const cost = formData.costValue !== undefined && formData.costValue !== null && String(formData.costValue).trim() !== '' ? Number(formData.costValue) : NaN;
                if (isNaN(cost) || cost < 0) {
                    errs.costValue = 'O valor do custo é obrigatório quando houver custo.';
                }
            }
        }

        if (formData.estimatedTime && String(formData.estimatedTime).trim() !== '') {
            const rawEst = String(formData.estimatedTime).trim();
            if (rawEst.startsWith('-')) {
                errs.estimatedTime = 'O tempo estimado não pode ser negativo.';
            } else if (!isValidDurationString(rawEst)) {
                errs.estimatedTime = 'Formato de tempo estimado inválido. Use horas ou dias (ex: 8h, 2d, 1.5h ou 02:30).';
            }
        }

        if (formData.actualTime && String(formData.actualTime).trim() !== '') {
            const rawAct = String(formData.actualTime).trim();
            if (rawAct.startsWith('-')) {
                errs.actualTime = 'O tempo real não pode ser negativo.';
            } else if (!isValidDurationString(rawAct)) {
                errs.actualTime = 'Formato de tempo real inválido. Use horas ou dias (ex: 2h, 4.5h ou 01:30).';
            }
        }

        setFormErrors(errs);
        return Object.keys(errs).length === 0;
    };

    const [isSavingTask, setIsSavingTask] = useState(false);
    const savingTask = useRef(false);
    const handleSaveTask = async () => {
        if (savingTask.current) return;
        if (duplicateTask) {
            setFormErrors(prev => ({
                ...prev,
                id: `Número de chamado repetido: O ID "${(formData.id || '').trim()}" já está cadastrado na demanda "${duplicateTask.summary}". Escolha um ID único para salvar.`
            }));
            return;
        }
        if (!validateTaskForm()) {
            return;
        }
        savingTask.current = true;
        setIsSavingTask(true);
        try {
            await onSave({
                ...formData,
                id: (formData.id || '').trim(),
                summary: (formData.summary || '').trim()
            }, prepareDevOps);
        } finally {
            savingTask.current = false;
            setIsSavingTask(false);
        }
    };
    
    const handleAddSubTask = () => {
        const newSubTask: SubTask = {
            id: `sub-${Date.now()}`,
            title: '',
            assignee: formData.assignee,
            estimatedHours: 0,
            actualHours: 0,
            status: 'Pendente',
            phase: formData.projectData?.currentPhaseId || workflowConfig[0]?.id || '1'
        };
        setFormData(prev => ({ ...prev, subTasks: [...(prev.subTasks || []), newSubTask] }));
    };

    const handleUpdateSubTask = (id: string, field: keyof SubTask, value: any) => {
        setFormData(prev => {
            const updatedSubTasks = (prev.subTasks || []).map(st => st.id === id ? { ...st, [field]: value } : st);
            
            // Auto-calculate hours from subtasks
            const totalEst = roundPlanningHours(updatedSubTasks.reduce((acc, st) => acc + (st.estimatedHours || 0), 0));
            const totalAct = roundPlanningHours(updatedSubTasks.reduce((acc, st) => acc + (st.actualHours || 0), 0));
            const estLabel = formatHoursAsDuration(totalEst) || '0h';
            const actLabel = formatHoursAsDuration(totalAct) || '0h';

            let nextEndDate = prev.endDate;
            if (prev.startDate && totalEst > 0) {
                const endCalc = calculateEndDateFromHours(prev.startDate, totalEst, DEFAULT_PLANNING_CONFIG);
                if (endCalc.valid && endCalc.endDate) {
                    nextEndDate = endCalc.endDate;
                }
            }
            
            return { 
                ...prev, 
                subTasks: updatedSubTasks,
                estimatedTime: estLabel,
                actualTime: actLabel,
                endDate: nextEndDate
            };
        });
    };

    const handleDeleteSubTask = (id: string) => {
        setFormData(prev => {
            const updatedSubTasks = (prev.subTasks || []).filter(st => st.id !== id);
            
            // Auto-calculate hours
            const totalEst = roundPlanningHours(updatedSubTasks.reduce((acc, st) => acc + (st.estimatedHours || 0), 0));
            const totalAct = roundPlanningHours(updatedSubTasks.reduce((acc, st) => acc + (st.actualHours || 0), 0));
            const estLabel = updatedSubTasks.length > 0 ? (formatHoursAsDuration(totalEst) || '0h') : prev.estimatedTime;
            const actLabel = updatedSubTasks.length > 0 ? (formatHoursAsDuration(totalAct) || '0h') : prev.actualTime;

            let nextEndDate = prev.endDate;
            if (updatedSubTasks.length > 0 && prev.startDate && totalEst > 0) {
                const endCalc = calculateEndDateFromHours(prev.startDate, totalEst, DEFAULT_PLANNING_CONFIG);
                if (endCalc.valid && endCalc.endDate) {
                    nextEndDate = endCalc.endDate;
                }
            }

            return { 
                ...prev, 
                subTasks: updatedSubTasks,
                estimatedTime: estLabel,
                actualTime: actLabel,
                endDate: nextEndDate
            };
        });
    };

    return (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4">
            <div className="bg-slate-900 rounded-2xl border border-slate-700 w-full max-w-2xl shadow-2xl shadow-black/60 flex flex-col max-h-[92vh] overflow-hidden animate-fade-in">
                <div className="p-4 sm:p-5 border-b border-slate-800 flex justify-between items-center bg-slate-900/90 rounded-t-2xl">
                    <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">{isNewTask ? 'Nova Demanda' : 'Editar Demanda'}</h3>
                    <button onClick={onClose} disabled={isSavingTask} className="text-slate-400 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer">✕</button>
                </div>
                
                <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain custom-scrollbar">
                    <fieldset disabled={isSavingTask} className="min-w-0 p-4 sm:p-6 space-y-5">
                    {/* Error Banner if validation fails */}
                    {Object.keys(formErrors).length > 0 && (
                        <div className="p-3 bg-rose-950/60 border border-rose-500/50 rounded-xl text-rose-300 text-xs space-y-1">
                            <p className="font-bold flex items-center gap-1.5">
                                <span>⚠️</span> Por favor, corrija os erros abaixo antes de salvar:
                            </p>
                            <ul className="list-disc list-inside space-y-0.5 text-[11px] text-rose-300/90 pl-1">
                                {Object.values(formErrors).map((msg, idx) => (
                                    <li key={idx}>{msg}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                            <div>
                                <div className="flex items-center justify-between mb-1.5">
                                    <label htmlFor="task-id" className="block text-xs text-slate-400 font-medium uppercase tracking-wider">
                                        Número do Chamado (ID) <span className="text-rose-400">*</span>
                                    </label>
                                    {duplicateTask && (
                                        <span className="text-[11px] text-rose-400 font-bold flex items-center gap-1 bg-rose-950/70 px-2 py-0.5 rounded-md border border-rose-800/80">
                                            ⚠️ ID Já Cadastrado
                                        </span>
                                    )}
                                    {!duplicateTask && (formData.id || '').trim().length > 0 && (
                                        <span className="text-[11px] text-emerald-400 font-medium flex items-center gap-1 bg-emerald-950/70 px-2 py-0.5 rounded-md border border-emerald-800/80">
                                            ✓ ID Disponível
                                        </span>
                                    )}
                                </div>
                                <div className="relative">
                                    <input 
                                        id="task-id"
                                        name="id" 
                                        value={formData.id} 
                                        onChange={handleChange} 
                                        placeholder="Ex: INC0012345" 
                                        className={`w-full bg-slate-950/90 border rounded-xl px-3.5 py-2.5 text-white focus:ring-2 outline-none transition-all font-mono text-sm ${
                                            duplicateTask 
                                                ? 'border-rose-500 ring-2 ring-rose-500/30 bg-rose-950/20' 
                                                : formErrors.id 
                                                ? 'border-rose-500' 
                                                : (formData.id || '').trim() 
                                                ? 'border-emerald-500/70 focus:border-emerald-500 focus:ring-emerald-500/30' 
                                                : 'border-slate-700 focus:ring-indigo-500/40 focus:border-indigo-500'
                                        }`} 
                                    />
                                    {duplicateTask && (
                                        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-rose-400 text-sm pointer-events-none font-bold">
                                            ✕
                                        </div>
                                    )}
                                    {!duplicateTask && (formData.id || '').trim().length > 0 && (
                                        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-400 text-sm pointer-events-none font-bold">
                                            ✓
                                        </div>
                                    )}
                                </div>

                                {/* Persistent, animated notification alert when duplicate ID is detected */}
                                {duplicateTask && (
                                    <div className="mt-2 p-3 bg-rose-950/85 border border-rose-500/80 rounded-xl text-rose-200 text-xs shadow-lg shadow-rose-950/40 animate-fade-in flex items-start gap-2.5">
                                        <span className="text-base text-rose-400 leading-none shrink-0 mt-0.5">⚠️</span>
                                        <div className="flex-1 min-w-0">
                                            <p className="font-bold text-rose-300">
                                                Número de chamado repetido não permitido!
                                            </p>
                                            <p className="text-[11px] text-rose-200/90 mt-1">
                                                Já existe um chamado cadastrado com o ID <span className="font-mono font-bold text-white bg-rose-900/80 px-1.5 py-0.5 rounded border border-rose-700/60">{(formData.id || '').trim()}</span>:
                                            </p>
                                            <div className="mt-1.5 p-2 bg-dark-950/90 rounded-lg border border-rose-900/80 text-[11px] text-white">
                                                <p className="font-semibold text-rose-200 truncate">"{duplicateTask.summary}"</p>
                                                <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-400">
                                                    <span>Tipo: <strong className="text-slate-200">{duplicateTask.type}</strong></span>
                                                    <span>•</span>
                                                    <span>Status: <strong className="text-slate-200">{duplicateTask.status}</strong></span>
                                                    {duplicateTask.assignee && (
                                                        <>
                                                            <span>•</span>
                                                            <span>Dev: <strong className="text-indigo-300">{duplicateTask.assignee}</strong></span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                            <p className="text-[11px] text-rose-400 mt-1.5 font-medium">
                                                Por favor, informe um número de chamado único para prosseguir.
                                            </p>
                                        </div>
                                    </div>
                                )}
                                {!duplicateTask && formErrors.id && (
                                    <p className="text-rose-400 text-xs mt-1.5 font-semibold flex items-center gap-1">
                                        <span>⚠️</span> {formErrors.id}
                                    </p>
                                )}
                            </div>
                            <div>
                                <label htmlFor="task-requester" className="block text-xs text-slate-400 mb-1.5 font-medium uppercase tracking-wider">
                                    Solicitante
                                </label>
                                <input 
                                    id="task-requester"
                                    name="requester" 
                                    value={formData.requester || ''} 
                                    onChange={handleChange} 
                                    placeholder="Nome do Solicitante" 
                                    className="w-full bg-slate-950/90 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 outline-none transition-all text-sm" 
                                />
                            </div>
                        </div>

                        <div>
                            <label htmlFor="task-summary" className="block text-xs text-slate-400 mb-1.5 font-medium uppercase tracking-wider">
                                Descrição da Solicitação <span className="text-rose-400">*</span>
                            </label>
                            <textarea 
                                id="task-summary"
                                name="summary" 
                                value={formData.summary} 
                                onChange={handleChange} 
                                rows={3} 
                                placeholder="Informe o objetivo ou descrição desta demanda..."
                                className={`w-full bg-slate-950/90 border rounded-xl px-3.5 py-2.5 text-white focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 outline-none transition-all resize-none text-sm ${
                                    formErrors.summary ? 'border-rose-500' : 'border-slate-700'
                                }`} 
                            />
                            {formErrors.summary && <p className="text-rose-400 text-xs mt-1 font-semibold">{formErrors.summary}</p>}
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label htmlFor="task-automationName" className="text-xs text-slate-400 font-medium uppercase tracking-wider flex items-center gap-1.5">
                                    <IconRobot className="w-3.5 h-3.5 text-indigo-400" />
                                    Nome do RPA / Projeto
                                </label>
                                <span className="text-[11px] text-slate-500 font-normal">
                                    Identificador nos Relatórios & BI
                                </span>
                            </div>
                            <div className="relative">
                                <input 
                                    id="task-automationName"
                                    name="automationName" 
                                    list="rpa-project-suggestions-list"
                                    value={formData.automationName || ''} 
                                    onChange={handleChange} 
                                    placeholder="Ex: Robô Faturamento, RPA Pagamentos SAP, Automação Conciliação..." 
                                    className="w-full bg-slate-950/90 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 outline-none transition-all text-sm placeholder:text-slate-600 font-medium" 
                                />
                                <datalist id="rpa-project-suggestions-list">
                                    {rpaSuggestions.map((name: string) => (
                                        <option key={name} value={name} />
                                    ))}
                                </datalist>
                            </div>
                            <p className="text-[11px] text-slate-400/90 mt-1">
                                Informe o robô, processo ou projeto RPA correspondente. Essencial para que os gráficos, relatórios executivos e BI saibam exatamente a qual robô/projeto a demanda se refere.
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                        <div>
                            <label htmlFor="task-type" className="block text-xs text-slate-400 mb-1.5 font-medium uppercase tracking-wider">Tipo</label>
                            <select 
                                id="task-type"
                                name="type" 
                                value={formData.type} 
                                onChange={handleChange} 
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 text-sm"
                            >
                                <option value="Incidente">Incidente</option>
                                <option value="Melhoria">Melhoria</option>
                                <option value="Nova Automação">Nova Automação</option>
                                <option value="Agendamento de Execução">Agendamento de Execução</option>
                                <option value="Demanda Interna">Demanda Interna</option>
                            </select>
                        </div>
                        <div>
                            <label htmlFor="task-priority" className="block text-xs text-slate-400 mb-1.5 font-medium uppercase tracking-wider">Prioridade</label>
                            <select 
                                id="task-priority"
                                name="priority" 
                                value={formData.priority} 
                                onChange={handleChange} 
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 text-sm"
                            >
                                <option value="1 - Crítica">1 - Crítica</option>
                                <option value="2 - Alta">2 - Alta</option>
                                <option value="3 - Moderada">3 - Moderada</option>
                                <option value="4 - Baixa">4 - Baixa</option>
                            </select>
                        </div>
                    </div>

                    {/* Execution Scheduling Cost & Dispatch Management Section */}
                    {formData.type === 'Agendamento de Execução' && (
                      <div className="p-4 sm:p-5 bg-gradient-to-br from-amber-950/40 via-slate-900 to-amber-950/20 border-2 border-amber-500/50 rounded-2xl shadow-xl space-y-4 animate-fade-in">
                        <div className="flex items-center justify-between border-b border-amber-500/30 pb-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 text-lg shadow-sm shrink-0">
                              ⏱️
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-sm font-bold text-white tracking-tight">
                                  Gestão de Custos & Envios
                                </h4>
                                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                  Agendamento de Execução
                                </span>
                              </div>
                              <p className="text-xs text-slate-300 mt-0.5">
                                Informe se esta demanda gerou custo financeiro e a volumetria de envios para controle gerencial.
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Campo: Houve custo Sim / Não */}
                        <div>
                          <label className="block text-xs text-amber-200 font-bold uppercase tracking-wider mb-2">
                            Houve custo neste agendamento? <span className="text-rose-400">*</span>
                          </label>
                          <div className="grid grid-cols-2 gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setFormData(prev => ({ ...prev, hasCost: true }));
                                if (formErrors.hasCost) {
                                  setFormErrors(prev => { const n = { ...prev }; delete n.hasCost; return n; });
                                }
                              }}
                              className={`py-3 px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                                formData.hasCost === true
                                  ? 'bg-amber-600 text-white border-amber-400 shadow-lg shadow-amber-950/60 scale-[1.02]'
                                  : 'bg-slate-950/80 text-slate-300 border-slate-700 hover:border-slate-600 hover:bg-slate-800'
                              }`}
                            >
                              <span>💰 Sim, houve custo</span>
                              {formData.hasCost === true && <span className="text-white font-bold">✓</span>}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFormData(prev => ({ 
                                  ...prev, 
                                  hasCost: false,
                                  dispatchCount: undefined,
                                  costValue: undefined 
                                }));
                                setFormErrors(prev => { 
                                  const n = { ...prev }; 
                                  delete n.dispatchCount; 
                                  delete n.costValue; 
                                  return n; 
                                });
                              }}
                              className={`py-3 px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                                formData.hasCost === false
                                  ? 'bg-slate-700 text-white border-slate-500 shadow-md shadow-black/40 scale-[1.02]'
                                  : 'bg-slate-950/80 text-slate-300 border-slate-700 hover:border-slate-600 hover:bg-slate-800'
                              }`}
                            >
                              <span>🚫 Não, sem custo</span>
                              {formData.hasCost === false && <span className="text-white font-bold">✓</span>}
                            </button>
                          </div>
                          {formErrors.hasCost && (
                            <p className="text-rose-400 text-xs mt-2 font-semibold flex items-center gap-1 bg-rose-950/40 p-2 rounded-lg border border-rose-500/30">
                              <span>⚠️</span> {formErrors.hasCost}
                            </p>
                          )}
                        </div>

                        {/* Se Sim: Campos obrigatórios da quantidade de envios e do valor */}
                        {formData.hasCost === true && (
                          <div className="pt-3 border-t border-amber-500/25 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 animate-fade-in">
                            <div>
                              <div className="flex items-center justify-between mb-1.5">
                                <label htmlFor="task-dispatchCount" className="block text-xs text-amber-200 font-bold uppercase tracking-wider">
                                  Quantidade de Envios <span className="text-rose-400">*</span>
                                </label>
                                <span className="text-[10px] bg-rose-950/80 border border-rose-500/50 text-rose-300 px-2 py-0.5 rounded font-semibold">
                                  Obrigatório
                                </span>
                              </div>
                              <input 
                                id="task-dispatchCount"
                                name="dispatchCount"
                                type="number"
                                min="1"
                                step="1"
                                value={formData.dispatchCount !== undefined && formData.dispatchCount !== null ? formData.dispatchCount : ''}
                                onChange={handleChange}
                                placeholder="Ex: 5000 (total de envios/disparos)"
                                className={`w-full bg-slate-950 border rounded-xl px-3.5 py-2.5 text-white font-mono text-sm outline-none transition-all ${
                                  formErrors.dispatchCount 
                                    ? 'border-rose-500 ring-2 ring-rose-500/30' 
                                    : 'border-amber-500/60 focus:border-amber-400 focus:ring-2 focus:ring-amber-500/40'
                                }`}
                              />
                              {formErrors.dispatchCount && (
                                <p className="text-rose-400 text-xs mt-1.5 font-semibold flex items-center gap-1">
                                  <span>⚠️</span> {formErrors.dispatchCount}
                                </p>
                              )}
                              <p className="text-[11px] text-slate-400 mt-1">
                                Número total de envios, disparos de mensagens, e-mails ou execuções.
                              </p>
                            </div>

                            <div>
                              <div className="flex items-center justify-between mb-1.5">
                                <label htmlFor="task-costValue" className="block text-xs text-amber-200 font-bold uppercase tracking-wider">
                                  Valor do Custo (R$) <span className="text-rose-400">*</span>
                                </label>
                                <span className="text-[10px] bg-rose-950/80 border border-rose-500/50 text-rose-300 px-2 py-0.5 rounded font-semibold">
                                  Obrigatório
                                </span>
                              </div>
                              <div className="relative">
                                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-amber-400 font-mono text-xs font-bold pointer-events-none">
                                  R$
                                </span>
                                <input 
                                  id="task-costValue"
                                  name="costValue"
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={formData.costValue !== undefined && formData.costValue !== null ? formData.costValue : ''}
                                  onChange={handleChange}
                                  placeholder="0,00"
                                  className={`w-full bg-slate-950 border rounded-xl pl-11 pr-3.5 py-2.5 text-white font-mono text-sm outline-none transition-all ${
                                    formErrors.costValue 
                                      ? 'border-rose-500 ring-2 ring-rose-500/30' 
                                      : 'border-amber-500/60 focus:border-amber-400 focus:ring-2 focus:ring-amber-500/40'
                                  }`}
                                />
                              </div>
                              {formErrors.costValue && (
                                <p className="text-rose-400 text-xs mt-1.5 font-semibold flex items-center gap-1">
                                  <span>⚠️</span> {formErrors.costValue}
                                </p>
                              )}
                              {formData.dispatchCount && Number(formData.dispatchCount) > 0 && formData.costValue && Number(formData.costValue) > 0 ? (
                                <p className="text-[11px] text-emerald-400 mt-1 font-mono font-medium flex items-center gap-1">
                                  <span>🏷️</span>
                                  <span>
                                    Custo unitário: R$ {(Number(formData.costValue) / Number(formData.dispatchCount)).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} por envio
                                  </span>
                                </p>
                              ) : (
                                <p className="text-[11px] text-slate-400 mt-1">
                                  Valor total faturado/cobrado pelo agendamento.
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label htmlFor="task-assignee" className="block text-xs text-slate-400 font-medium uppercase tracking-wider">Desenvolvedor</label>
                                {onOpenManageDevs && (
                                    <button
                                        type="button"
                                        onClick={onOpenManageDevs}
                                        className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium hover:underline flex items-center gap-1 cursor-pointer"
                                        title="Gerenciar equipe de desenvolvedores"
                                    >
                                        <IconUsers className="w-3 h-3" /> Gerenciar
                                    </button>
                                )}
                            </div>
                            <select 
                                id="task-assignee"
                                name="assignee" 
                                value={formData.assignee || ''} 
                                onChange={handleChange} 
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 text-sm"
                            >
                                <option value="">Sem Atribuição</option>
                                {developers.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="task-status" className="block text-xs text-slate-400 mb-1.5 font-medium uppercase tracking-wider">Status</label>
                            <select 
                                id="task-status"
                                name="status" 
                                value={formData.status} 
                                onChange={handleChange} 
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 text-sm"
                            >
                                <option value="Novo">Novo</option>
                                <option value="Backlog">Backlog</option>
                                <option value="Pendente">Pendente</option>
                                <option value="Em Atendimento">Em Atendimento</option>
                                <option value="Em Progresso">Em Progresso</option>
                                <option value="Resolvido">Resolvido</option>
                                <option value="Fechado">Fechado</option>
                                <option value="Aguardando">Aguardando</option>
                                <option value="Concluído">Concluído</option>
                                <option value="Cancelado">Cancelado</option>
                            </select>
                        </div>
                    </div>

                    {(formData.status === 'Aguardando' || formData.status === 'Pendente') && (
                        <div className="col-span-1 sm:col-span-2 bg-rose-950/40 border border-rose-500/30 p-3 sm:p-4 rounded-xl animate-fade-in">
                            <label htmlFor="task-blocker" className="block text-xs text-rose-300 mb-1 font-bold uppercase tracking-wider">Motivo do Bloqueio / Pendência</label>
                            <input 
                                id="task-blocker"
                                name="blocker" 
                                value={formData.blocker || ''} 
                                onChange={handleChange} 
                                placeholder="Descreva o que está impedindo o avanço..." 
                                className="w-full bg-slate-950 border border-rose-500/50 rounded-xl px-3.5 py-2.5 text-white focus:ring-2 focus:ring-rose-500 outline-none transition-all text-sm" 
                            />
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 bg-slate-950/40 p-3.5 rounded-xl border border-slate-800">
                        <div>
                            <label htmlFor="task-managementArea" className="block text-xs text-slate-400 mb-1.5 font-medium uppercase tracking-wider">Gerência / Área</label>
                            <input 
                                id="task-managementArea"
                                name="managementArea" 
                                value={formData.managementArea || ''} 
                                onChange={handleChange} 
                                placeholder="Ex: Financeiro, RH" 
                                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-white focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 outline-none transition-all font-mono text-xs" 
                            />
                        </div>
                        <div>
                            <label htmlFor="task-fteValue" className="block text-xs text-slate-400 mb-1.5 font-medium uppercase tracking-wider">Valor FTE (Nº)</label>
                            <input 
                                id="task-fteValue"
                                type="number" 
                                step="0.01" 
                                min="0"
                                name="fteValue" 
                                value={formData.fteValue !== undefined && formData.fteValue !== null ? formData.fteValue : ''} 
                                onChange={handleChange} 
                                placeholder="0.00" 
                                className={`w-full bg-slate-950 border rounded-xl px-3.5 py-2 text-white focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 outline-none transition-all font-mono text-xs ${
                                    formErrors.fteValue ? 'border-rose-500' : 'border-slate-700'
                                }`} 
                            />
                            {formErrors.fteValue && <p className="text-rose-400 text-xs mt-1 font-semibold">{formErrors.fteValue}</p>}
                        </div>
                    </div>

                    <div>
                        <label htmlFor="task-projectPath" className="block text-xs text-slate-400 mb-1.5 font-medium uppercase tracking-wider">Caminho da Pasta / Repositório (Drive / Rede / Git)</label>
                        <input 
                            id="task-projectPath"
                            name="projectPath" 
                            value={formData.projectPath || ''} 
                            onChange={handleChange} 
                            placeholder="Ex: G:\Projetos\RPA_Financeiro ou https://github.com/empresa/rpa..." 
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-white focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 outline-none transition-all font-mono text-xs" 
                        />
                    </div>

        {/* Azure DevOps Integration Card */}
        <div className="bg-slate-900/40 p-4 rounded-xl border border-slate-700/60 space-y-4">
            <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-sky-400 flex items-center gap-2">
                    <IconTerminal className="w-4 h-4 text-sky-400 animate-pulse" />
                    Vínculo Azure DevOps
                </h4>
                {StorageService.getDevOpsConfig().isActive ? (
                    <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider">Ativo</span>
                ) : (
                    <span className="bg-slate-800 text-slate-500 text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider">Inativo</span>
                )}
            </div>

            {formData.devopsFeatureId ? (
                <div className="space-y-3">
                    <div className="bg-emerald-950/20 border border-emerald-500/20 p-3.5 rounded-lg text-xs space-y-3">
                        <div className="flex items-center gap-2 justify-between">
                            <span className="text-emerald-400 font-medium flex items-center gap-1.5 font-bold">
                                <IconCheck className="w-4 h-4 text-emerald-400" /> Vinculado ao Azure DevOps!
                            </span>
                            <span className="font-mono text-white text-xs bg-emerald-900/40 px-2 py-0.5 rounded border border-emerald-600/30 font-bold">
                                Work Item ID: {formData.devopsFeatureId}
                            </span>
                        </div>
                        <p className="text-[11px] text-slate-400">
                                Ao salvar as alterações, o Nexus atualizará este item no Azure DevOps.
                        </p>
                        <div className="flex gap-2">
                            <Button 
                                onClick={() => { if (window.confirm("Deseja desvincular o ID atual? Se fizer isso, poderá vincular a uma nova User Story/Epic.")) setFormData(p => ({ ...p, devopsFeatureId: undefined, devopsEpicId: undefined, devopsUserStoryId: undefined })); }}
                                variant="danger" 
                                className="text-xs px-2 py-2 bg-rose-950 hover:bg-rose-900 text-rose-300 border-none flex items-center justify-center"
                                title="Desvincular item"
                            >
                                Desvincular
                            </Button>
                        </div>
                    </div>
                </div>
            ) : formData.type === 'Nova Automação' ? (
                <div className="space-y-3">
                    <div>
                        <StoryPicker kind={formData.type} value={formData.devopsEpicId || ''}
                            choose={id => setFormData(prev => ({ ...prev, devopsEpicId: id }))} />
                        <label htmlFor="task-devopsEpicId" className="block text-[11px] text-slate-400 mb-1 font-bold uppercase tracking-wider">ID da Epic · seleção ou digitação manual</label>
                        <div className="flex gap-2">
                            <input 
                                id="task-devopsEpicId"
                                name="devopsEpicId" 
                                aria-label="ID da Epic (Azure DevOps)"
                                value={formData.devopsEpicId || ''} 
                                onChange={handleChange} 
                                placeholder="Insira o ID da Epic (ex: 2841)" 
                                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-white focus:ring-2 focus:ring-indigo-500 outline-none font-mono" 
                            />
                        </div>
                            <p className="mt-2 text-xs text-slate-400">Ao salvar com o ID da Epic, o Nexus criará 1 Feature, 7 User Stories e 26 Tasks no Azure DevOps.</p>
                    </div>
                </div>
            ) : (
                <div className="space-y-3">
                    <div>
                        <StoryPicker kind={formData.type} value={formData.devopsUserStoryId || ''}
                            choose={id => setFormData(prev => ({ ...prev, devopsUserStoryId: id }))} />
                        <label htmlFor="task-devopsUserStoryId" className="block text-[11px] text-slate-400 mb-1 font-bold uppercase tracking-wider">ID da User Story · seleção ou digitação manual</label>
                        <div className="flex gap-2">
                            <input 
                                id="task-devopsUserStoryId"
                                name="devopsUserStoryId" 
                                aria-label="ID da User Story Parent (Azure DevOps)"
                                value={formData.devopsUserStoryId || ''} 
                                onChange={handleChange} 
                                placeholder="Insira o ID da User Story (ex: 2950)" 
                                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-white focus:ring-2 focus:ring-indigo-500 outline-none font-mono" 
                            />
                        </div>
                            <p className="mt-2 text-xs text-slate-400">Ao salvar com o ID da User Story, o Nexus criará e vinculará a Task.</p>
                    </div>
                </div>
            )}

            {/* Iteration Path (Azure DevOps) Input Field */}
            <div className="pt-2 border-t border-slate-800/80">
                <label htmlFor="task-iterationPath" className="block text-[11px] text-slate-400 mb-1 font-bold uppercase tracking-wider">
                    Iteration Path (Caminho da Iteração / Sprint no Azure DevOps)
                </label>
                <input 
                    id="task-iterationPath"
                    name="iterationPath" 
                    aria-label="Iteration Path (Azure DevOps)"
                    list="nexus-iteration-paths-list"
                    value={formData.iterationPath || ''} 
                    onChange={handleChange} 
                    placeholder="Ex: Hyperautomation\Sprint Semana 3 e 4 - Nov-2026" 
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-white focus:ring-2 focus:ring-sky-500 outline-none font-mono" 
                />
                <datalist id="nexus-iteration-paths-list">
                    {collectRegisteredIterationPaths(StorageService.getDevOpsConfig(), StorageService.getSprints()).map(p => (
                        <option key={p} value={p} />
                    ))}
                </datalist>
                <p className="text-[10px] text-slate-500 mt-1">
                    Caminho da Iteração no Azure DevOps (campo <code className="text-sky-300">System.IterationPath</code>). Enviado automaticamente durante a integração ou sincronização.
                </p>
            </div>

            {syncLog.length > 0 && (
                <div className="bg-slate-950/90 p-3 rounded-lg border border-slate-800 text-[10px] font-mono text-slate-300 max-h-36 overflow-y-auto custom-scrollbar space-y-1 block max-w-full">
                    <div className="text-sky-400 border-b border-slate-800 pb-1 mb-1 font-bold tracking-wider uppercase">Logs de Integração DevOps:</div>
                    {syncLog.map((log, i) => (
                        <div key={i} className={log.startsWith('❌') ? 'text-rose-400' : log.startsWith('✔') ? 'text-emerald-400' : log.startsWith('🎉') ? 'text-sky-300 font-bold' : 'text-slate-400'}>{log}</div>
                    ))}
                </div>
            )}

        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-900/50 p-4 rounded-xl border border-slate-700">
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2">
                    <IconClock className="w-4 h-4 text-indigo-400" />
                    <span className="text-xs text-indigo-300 font-bold">Planejamento & Prazos</span>
                </div>
                <span className="text-[10px] text-slate-400">Dias úteis (seg–sex) • jornada de 8h/dia</span>
            </div>
            <div>
                <label htmlFor="task-startDate" className="block text-xs text-slate-400 mb-1 font-medium uppercase tracking-wider">Data Início</label>
                <input 
                    id="task-startDate"
                    type="date" 
                    name="startDate" 
                    value={formData.startDate || ''} 
                    onChange={handleChange} 
                    className={`w-full bg-slate-800 border rounded-xl p-2.5 text-slate-200 focus:ring-2 focus:ring-indigo-500 outline-none text-sm ${
                        formErrors.startDate ? 'border-rose-500' : 'border-slate-600'
                    }`} 
                />
                {formErrors.startDate && <p className="text-rose-400 text-xs mt-1 font-semibold">{formErrors.startDate}</p>}
            </div>
            <div>
                <label htmlFor="task-endDate" className="block text-xs text-slate-400 mb-1 font-medium uppercase tracking-wider">Data Fim (Prevista)</label>
                <input 
                    id="task-endDate"
                    type="date" 
                    name="endDate" 
                    value={formData.endDate || ''} 
                    onChange={handleChange} 
                    className={`w-full bg-slate-800 border rounded-xl p-2.5 text-slate-200 focus:ring-2 focus:ring-indigo-500 outline-none text-sm ${
                        formErrors.endDate ? 'border-rose-500' : 'border-slate-600'
                    }`} 
                />
                {formErrors.endDate && <p className="text-rose-400 text-xs mt-1 font-semibold">{formErrors.endDate}</p>}
            </div>
            <div>
                <label htmlFor="task-estimatedTime" className="block text-xs text-slate-400 mb-1 font-medium uppercase tracking-wider">Tempo Estimado</label>
                <input 
                    id="task-estimatedTime"
                    name="estimatedTime" 
                    value={formData.estimatedTime || ''} 
                    onChange={handleChange} 
                    disabled={formData.subTasks && formData.subTasks.length > 0} 
                    className={`w-full bg-slate-800 border rounded-xl p-2.5 text-slate-200 focus:ring-2 focus:ring-indigo-500 outline-none text-sm ${
                        formErrors.estimatedTime ? 'border-rose-500' : 'border-slate-600'
                    } ${formData.subTasks && formData.subTasks.length > 0 ? 'opacity-50 cursor-not-allowed' : ''}`} 
                    placeholder="ex: 8h, 16h, 2d" 
                />
                {formErrors.estimatedTime && <p className="text-rose-400 text-xs mt-1 font-semibold">{formErrors.estimatedTime}</p>}
                {formData.subTasks && formData.subTasks.length > 0 && <p className="text-[10px] text-indigo-400 mt-1">Calculado automaticamente via subtarefas</p>}
            </div>
            <div>
                <label htmlFor="task-actualTime" className="block text-xs text-slate-400 mb-1 font-medium uppercase tracking-wider text-emerald-400">Tempo Real (Usado)</label>
                <input 
                    id="task-actualTime"
                    name="actualTime" 
                    value={formData.actualTime || ''} 
                    onChange={handleChange} 
                    disabled={formData.subTasks && formData.subTasks.length > 0} 
                    className={`w-full bg-slate-800 border rounded-xl p-2.5 text-slate-200 focus:ring-2 focus:ring-emerald-500 outline-none text-sm ${
                        formErrors.actualTime ? 'border-rose-500' : 'border-emerald-500/50'
                    } ${formData.subTasks && formData.subTasks.length > 0 ? 'opacity-50 cursor-not-allowed' : ''}`} 
                    placeholder="ex: 2h" 
                />
                {formErrors.actualTime && <p className="text-rose-400 text-xs mt-1 font-semibold">{formErrors.actualTime}</p>}
                {formData.subTasks && formData.subTasks.length > 0 && <p className="text-[10px] text-emerald-400 mt-1">Calculado automaticamente via subtarefas</p>}
            </div>
            {planningNotice && (
                <div className={`sm:col-span-2 text-[11px] px-3 py-1.5 rounded-lg border ${
                    planningNotice.type === 'warning'
                        ? 'bg-rose-950/50 border-rose-500/40 text-rose-300'
                        : 'bg-indigo-950/40 border-indigo-500/30 text-indigo-300'
                }`}>
                    {planningNotice.message}
                </div>
            )}
        </div>{isProject && (
    <div className="bg-indigo-900/10 border border-indigo-500/30 p-4 rounded-lg space-y-4">
        <h4 className="text-sm font-bold text-indigo-300 flex items-center gap-2"><IconProject className="w-4 h-4" /> Ciclo de Vida do Projeto & Subtarefas</h4>
        {inQa(task, workflowConfig) && inQa(formData, workflowConfig) && (
            <button type="button" className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
                onClick={() => onScheduleQa(task)}>Agendar reunião no Teams</button>
        )}
        <div className="grid grid-cols-2 gap-4">
            <div>
                <label className="block text-xs text-slate-400 mb-1 font-medium uppercase tracking-wider">Fase Atual</label>
                <select className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:ring-2 focus:ring-indigo-500" value={formData.projectData?.currentPhaseId} onChange={(e) => { handleProjectDataChange('currentPhaseId', e.target.value); const newPhase = workflowConfig.find((w:any) => w.id === e.target.value); if (newPhase) handleProjectDataChange('phaseStatus', newPhase.statuses[0]); }}>
                    {workflowConfig.map((p: WorkflowPhase) => (<option key={p.id} value={p.id}>{p.name}</option>))}
                </select>
            </div>
            <div>
                <label className="block text-xs text-slate-400 mb-1 font-medium uppercase tracking-wider">Status da Fase</label>
                <select className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white outline-none focus:ring-2 focus:ring-indigo-500" value={formData.projectData?.phaseStatus} onChange={(e) => handleProjectDataChange('phaseStatus', e.target.value)}>
                    {currentPhase.statuses.map((s: string) => (<option key={s} value={s}>{s}</option>))}
                </select>
            </div>
        </div>
        
        <div className="pt-2 border-t border-indigo-500/20">
            <div className="flex justify-between items-center mb-3">
                <label className="block text-xs text-slate-400 font-medium uppercase tracking-wider">Subtarefas / Etapas de Desenvolvimento</label>
                <Button onClick={handleAddSubTask} variant="success" className="text-[10px] py-1 px-2"><IconPlus className="w-3 h-3" /> Adicionar Etapa</Button>
            </div>
            <div className="space-y-3">
                {(formData.subTasks || []).map(st => (
                    <div key={st.id} className="bg-slate-900 p-3 rounded-lg border border-slate-700 flex flex-col gap-3 hover:border-indigo-500/50 transition-colors">
                        <div className="flex gap-2 items-start">
                            <input 
                                value={st.title} 
                                onChange={e => handleUpdateSubTask(st.id, 'title', e.target.value)} 
                                placeholder="Nome da etapa (ex: Assessment, AS-IS, TO-BE)..." 
                                className="flex-1 bg-slate-800 border border-slate-600 rounded p-2 text-xs text-white outline-none focus:border-indigo-500"
                            />
                            <button onClick={() => handleDeleteSubTask(st.id)} className="text-rose-500 hover:text-rose-400 p-2 bg-slate-800 rounded border border-slate-600 hover:border-rose-500 transition-colors">✕</button>
                        </div>
                        <div className="grid grid-cols-4 gap-3">
                            <div>
                                <label className="text-[10px] text-slate-500 mb-1 block">Responsável</label>
                                <select 
                                    value={st.assignee || ''} 
                                    onChange={e => handleUpdateSubTask(st.id, 'assignee', e.target.value)}
                                    className="w-full bg-slate-800 border border-slate-600 rounded p-1.5 text-xs text-white outline-none focus:border-indigo-500"
                                >
                                    <option value="">Sem Atribuição</option>
                                    {developers.map((d: any) => <option key={d.id} value={d.name}>{d.name}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="text-[10px] text-slate-500 mb-1 block">Est. (h)</label>
                                <input 
                                    type="number" 
                                    value={st.estimatedHours} 
                                    onChange={e => handleUpdateSubTask(st.id, 'estimatedHours', parseFloat(e.target.value) || 0)}
                                    className="w-full bg-slate-800 border border-slate-600 rounded p-1.5 text-xs text-white outline-none focus:border-indigo-500"
                                />
                            </div>
                            <div>
                                <label className="text-[10px] text-slate-500 mb-1 block">Real (h)</label>
                                <input 
                                    type="number" 
                                    value={st.actualHours} 
                                    onChange={e => handleUpdateSubTask(st.id, 'actualHours', parseFloat(e.target.value) || 0)}
                                    className="w-full bg-slate-800 border border-slate-600 rounded p-1.5 text-xs text-white outline-none focus:border-indigo-500"
                                />
                            </div>
                            <div>
                                <label className="text-[10px] text-slate-500 mb-1 block">Status</label>
                                <select 
                                    value={st.status} 
                                    onChange={e => handleUpdateSubTask(st.id, 'status', e.target.value)}
                                    className="w-full bg-slate-800 border border-slate-600 rounded p-1.5 text-xs text-white outline-none focus:border-indigo-500"
                                >
                                    <option value="Pendente">Pendente</option>
                                    <option value="Em Andamento">Em Andamento</option>
                                    <option value="Concluído">Concluído</option>
                                </select>
                            </div>
                        </div>
                    </div>
                ))}
                {(!formData.subTasks || formData.subTasks.length === 0) && (
                    <div className="text-xs text-slate-500 text-center py-4 bg-slate-900/50 rounded border border-slate-700 border-dashed">
                        Nenhuma etapa de desenvolvimento cadastrada. Clique em "Adicionar Etapa" para começar.
                    </div>
                )}
            </div>
        </div>
    </div>
)}
{taskHistory.length > 0 && (
    <div className="mt-6 border-t border-slate-800/80 pt-4">
        <h4 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
            <IconClock className="w-4 h-4 text-indigo-400" /> Histórico de Alterações
        </h4>
        <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar pr-2">
            {taskHistory.reverse().map(entry => (
                <div key={entry.id} className="text-xs bg-dark-900/60 p-3 rounded-xl border border-slate-800/60 hover:border-slate-750 transition-colors">
                    <div className="flex justify-between text-slate-500 mb-1">
                        <span className="font-mono">{entry.date ? new Date(entry.date).toLocaleString() : 'Data não informada'}</span>
                        <span className="font-medium text-indigo-400">{entry.user}</span>
                    </div>
                    <p className="text-slate-300">{entry.action}</p>
                </div>
            ))}
        </div>
    </div>
)}
                    </fieldset>
                </div>
            {syncError && <p role="alert" className="px-5 pb-3 text-sm text-rose-400">{syncError}</p>}
{Object.keys(formErrors).length > 0 && (
    <p role="alert" className="px-5 pb-3 text-sm text-rose-400">{Object.values(formErrors)[0]}</p>
)}
<div className="p-4 sm:p-5 border-t border-slate-800/90 flex justify-between bg-dark-900/90 rounded-b-2xl">
    {canDelete && (
        <Button variant="danger" onClick={() => onDelete(formData.id)} disabled={isSavingTask}>
            Excluir
        </Button>
    )}
    <div className="flex gap-2.5 ml-auto">
        <Button variant="secondary" onClick={onClose} disabled={isSavingTask}>
            Cancelar
        </Button>
        {canEdit && (
            <Button onClick={handleSaveTask} disabled={isSavingTask}>
                {isSyncing ? 'Criando no DevOps…' : isSavingTask ? 'Salvando…' : 'Salvar Alterações'}
            </Button>
        )}
    </div>
</div>
</div>
</div>
);
};

const PowerBIDataView = () => {
    const loggedUser = StorageService.getUser();
    const [activeTab, setActiveTab] = useState<'guide' | 'query' | 'setup'>('guide');
    const [sessionStatus, setSessionStatus] = useState<any>(null);
    const [isConnecting, setIsConnecting] = useState(false);
    const [connectionFeedback, setConnectionFeedback] = useState<string | null>(null);
    const [copiedUid, setCopiedUid] = useState(false);

    // QA-only manual Firebase credential copy state
    const [isOwnerVerified, setIsOwnerVerified] = useState<boolean>(false);
    const [isSecretModalOpen, setIsSecretModalOpen] = useState(false);
    const [hasConfirmedSecretCopy, setHasConfirmedSecretCopy] = useState(false);
    const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

    const currentUid = auth.currentUser?.uid || loggedUser?.id || '';
    const currentEmail = auth.currentUser?.email || loggedUser?.email || '';

    const fetchStatus = async () => {
        try {
            const res = await fetch('/api/powerbi/session-status');
            if (res.ok) {
                const data = await res.json();
                setSessionStatus(data);
            }
        } catch (e) {
            console.warn("Could not check Power BI session status:", e);
        }
    };

    useEffect(() => {
        fetchStatus();
        const checkOwner = async () => {
            if (!auth.currentUser) {
                setIsOwnerVerified(false);
                return;
            }
            try {
                const idToken = await auth.currentUser.getIdToken();
                const res = await fetch('/api/powerbi/session-bridge', {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${idToken}` }
                });
                if (res.ok) {
                    setIsOwnerVerified(true);
                    fetchStatus();
                } else {
                    setIsOwnerVerified(false);
                }
            } catch {
                setIsOwnerVerified(false);
            }
        };
        checkOwner();
    }, [auth.currentUser]);

    const handleCopyFirebaseCredential = async () => {
        if (!hasConfirmedSecretCopy) {
            alert("É necessário marcar a confirmação explícita de segurança antes de copiar.");
            return;
        }

        const user = auth.currentUser;
        if (!user) {
            setCopyFeedback("Usuário não autenticado.");
            return;
        }

        try {
            // Access public official Firebase Auth currentUser.refreshToken strictly on manual user action
            const token = (user as any).refreshToken;
            if (!token || typeof token !== 'string') {
                throw new Error("Não foi possível obter o refresh token da sessão ativa do Firebase Auth.");
            }

            if (!navigator.clipboard || !navigator.clipboard.writeText) {
                setCopyFeedback("A API de área de transferência não está disponível neste navegador/contexto.");
                return;
            }

            await navigator.clipboard.writeText(token);
            setCopyFeedback("Copiado");
            setIsSecretModalOpen(false);
            setHasConfirmedSecretCopy(false);
            setTimeout(() => setCopyFeedback(null), 5000);
        } catch (err: any) {
            setCopyFeedback(
                "A permissão de área de transferência (clipboard) foi bloqueada pelo navegador/iframe. Para permitir a cópia segura, abra a aplicação em aba independente ou autorize o acesso à área de transferência nas permissões do navegador."
            );
        }
    };

    const handleConnectSession = async () => {
        if (!auth.currentUser) {
            alert("É necessário estar autenticado com a conta do proprietário para conectar a sessão ao Power BI.");
            return;
        }

        setIsConnecting(true);
        setConnectionFeedback(null);
        try {
            const idToken = await auth.currentUser.getIdToken(true);
            const res = await fetch('/api/powerbi/session-bridge', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${idToken}`
                }
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Falha ao conectar sessão ao Power BI.");
            }

            setConnectionFeedback("✔ Sessão do Power BI conectada e ativa no servidor!");
            fetchStatus();
            setTimeout(() => setConnectionFeedback(null), 6000);
        } catch (err: any) {
            setConnectionFeedback(`❌ ${err.message}`);
        } finally {
            setIsConnecting(false);
        }
    };

    const handleCopyUid = () => {
        if (!currentUid) {
            alert("Nenhum usuário logado para obter o UID.");
            return;
        }
        navigator.clipboard.writeText(currentUid);
        setCopiedUid(true);
        setTimeout(() => setCopiedUid(false), 3000);
    };

    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://seu-dominio.com';

    const powerQueryMCode = `let
    // Configuração oficial segura do Nexus Project para Microsoft Power BI
    // Use autenticação Básica: usuário powerbi; senha = chave da API do servidor
    Fonte = Json.Document(Web.Contents("${origin}/api/powerbi-data", [Timeout = #duration(0, 0, 2, 0)])),
    Dados = Fonte[data],
    Tarefas = Table.FromList(Dados[tasks], Splitter.SplitByNothing(), null, null, ExtraValues.Error),
    TarefasExpandidas = Table.ExpandRecordColumn(Tarefas, "Column1", 
        {"id", "type", "summary", "status", "priority", "assignee", "startDate", "endDate", "automationName", "managementArea", "fteValue"}, 
        {"ID", "Tipo", "Descricao", "Status", "Prioridade", "Responsavel", "DataInicio", "DataFim", "NomeRPA", "Gerencia", "FTE"}
    )
in
    TarefasExpandidas`;

    return (
        <div className="min-h-screen bg-slate-950 text-slate-200 flex flex-col font-sans">
            {/* Top Navigation */}
            <div className="bg-slate-900 border-b border-slate-800 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400">
                        <IconChartBar className="w-5 h-5" />
                    </div>
                    <div>
                        <h2 className="text-base font-bold text-white flex items-center gap-2">
                            Integração Microsoft Power BI & Relatórios Externos
                            <span className="text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-500/30 px-2 py-0.5 rounded-full font-mono font-medium">
                                REST API v2.6
                            </span>
                        </h2>
                        <p className="text-xs text-slate-400">Leitura em tempo real do banco Firestore isolado sob as regras do proprietário</p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-0.5 flex">
                        <button 
                            onClick={() => setActiveTab('guide')}
                            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                                activeTab === 'guide' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                            }`}
                        >
                            Guia & Conexão
                        </button>
                        <button 
                            onClick={() => setActiveTab('query')}
                            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                                activeTab === 'query' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                            }`}
                        >
                            Power Query (Código M)
                        </button>
                        <button 
                            onClick={() => setActiveTab('setup')}
                            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                                activeTab === 'setup' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                            }`}
                        >
                            Status & Configuração
                        </button>
                    </div>

                    <a 
                        href="#/totem" 
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-lg text-xs font-semibold transition-colors"
                    >
                        ← Voltar ao Totem
                    </a>
                </div>
            </div>

            <div className="p-6 max-w-5xl mx-auto w-full space-y-6 flex-1 overflow-auto custom-scrollbar">
                {/* Session Bridge Status Card */}
                <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950/40 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className={`w-3.5 h-3.5 rounded-full ${
                                sessionStatus?.sessionActive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                            }`} />
                            <div>
                                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                                    Estado da Conexão Power BI:
                                    <span className={sessionStatus?.sessionActive ? 'text-emerald-400' : sessionStatus?.mode === 'ready-to-test' ? 'text-sky-400 font-semibold' : 'text-amber-400 font-semibold'}>
                                        {sessionStatus?.sessionActive 
                                            ? `Conexão Validada (Expira em ~${Math.round((sessionStatus.expiresInSeconds || 0) / 60)} min)` 
                                            : sessionStatus?.mode === 'ready-to-test'
                                            ? 'Secret Configurada (Pronto para 1ª Consulta / Validação)'
                                            : 'Sessão Não Conectada / Expirada'}
                                    </span>
                                </h3>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    {sessionStatus?.sessionActive 
                                        ? (sessionStatus.authStrategy === 'refresh-token' ? 'Modo autônomo validado via FIREBASE_REFRESH_TOKEN.' : 'Ponte de sessão ativa em memória (QA / Sandbox).')
                                        : sessionStatus?.mode === 'ready-to-test'
                                        ? 'A Secret de autenticação está presente no servidor; a conexão será ativada e validada na primeira requisição do Power BI.'
                                        : 'A leitura do Firestore pelo Power BI exige que o administrador conecte sua sessão ativa do Nexus ou configure a Secret autônoma.'}
                                </p>
                            </div>
                        </div>

                        <button 
                            onClick={handleConnectSession}
                            disabled={isConnecting || !auth.currentUser}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-2 ${
                                isConnecting 
                                    ? 'bg-slate-800 text-slate-400 cursor-wait'
                                    : sessionStatus?.sessionActive
                                    ? 'bg-indigo-600/80 hover:bg-indigo-600 text-white'
                                    : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/40 animate-bounce'
                            }`}
                        >
                            <span>⚡</span>
                            {isConnecting 
                                ? 'Validando Token...' 
                                : sessionStatus?.sessionActive 
                                ? 'Renovar Conexão do BI' 
                                : 'Conectar Sessão ao Power BI'}
                        </button>
                    </div>

                    {connectionFeedback && (
                        <div className={`p-3 rounded-xl text-xs font-semibold border ${
                            connectionFeedback.startsWith('✔') 
                                ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200' 
                                : 'bg-rose-950/70 border-rose-500/40 text-rose-200'
                        }`}>
                            {connectionFeedback}
                        </div>
                    )}
                </div>

                {activeTab === 'guide' && (
                    <div className="space-y-6">
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
                            <h3 className="text-base font-bold text-white flex items-center gap-2">
                                📊 Como Conectar no Microsoft Power BI Desktop
                            </h3>
                            <p className="text-xs text-slate-300 leading-relaxed">
                                Use a URL estática do endpoint e autenticação Básica, disponível no Power BI Desktop e no Service. Informe o usuário powerbi e use a chave da API como senha nas credenciais da fonte.
                            </p>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                                    <div className="text-xs font-bold text-indigo-400 uppercase tracking-wider flex items-center gap-1.5">
                                        <span>1️⃣</span> URL Base do Servidor
                                    </div>
                                    <div className="flex items-center justify-between gap-2 bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                                        <code className="text-xs font-mono text-slate-200 truncate">{origin}</code>
                                        <button 
                                            onClick={() => {
                                                navigator.clipboard.writeText(origin);
                                                alert("URL copiada!");
                                            }}
                                            className="text-xs text-indigo-400 hover:text-white px-2 py-1 rounded bg-slate-800"
                                        >
                                            Copiar
                                        </button>
                                    </div>
                                    <p className="text-[11px] text-slate-400">
                                        URL estática da aplicação. O Power BI armazena o nível de privacidade nesta URL base.
                                    </p>
                                </div>

                                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                                    <div className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                                        <span>2️⃣</span> Endpoint autenticado
                                    </div>
                                    <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                                        <code className="text-xs font-mono text-emerald-300">api/powerbi-data</code>
                                    </div>
                                    <p className="text-[11px] text-slate-400">
                                        Endpoint exclusivo de somente leitura que entrega <code className="text-slate-200">tasks</code>, <code className="text-slate-200">robots</code> e <code className="text-slate-200">developers</code>.
                                    </p>
                                </div>
                            </div>

                            <div className="pt-2">
                                <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-2">Passo a Passo no Power BI Desktop:</h4>
                                <ol className="text-xs text-slate-300 space-y-2.5 list-decimal list-inside leading-relaxed bg-slate-950 p-4 rounded-xl border border-slate-800">
                                    <li>Abra o <strong>Power BI Desktop</strong>.</li>
                                    <li>Clique em <strong>Obter Dados</strong> &gt; <strong>Consulta em Branco</strong>.</li>
                                    <li>Na faixa de opções, clique em <strong>Editor Avançado</strong>.</li>
                                    <li>Vá na aba <strong>Power Query (Código M)</strong> nesta tela, copie o código e cole no Editor Avançado.</li>
                                    <li>Ao confirmar, o Power BI solicitará as <strong>Credenciais de Acesso à Web</strong>.</li>
                                    <li>Selecione <strong>Básico</strong>, informe o usuário <strong>powerbi</strong> e use a chave secreta cadastrada no servidor como senha. No Service, configure novamente as credenciais dessa fonte e o nível de privacidade Organizacional.</li>
                                    <li>O Power BI carregará os dados em tempo real diretamente do banco Firestore.</li>
                                </ol>
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'query' && (
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold text-white flex items-center gap-2">
                                💻 Código Power Query M (Editor Avançado)
                            </h3>
                            <button 
                                onClick={() => {
                                    navigator.clipboard.writeText(powerQueryMCode);
                                    alert("Código M copiado para a área de transferência!");
                                }}
                                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5"
                            >
                                📋 Copiar Código M
                            </button>
                        </div>
                        <p className="text-xs text-slate-400">
                            Este script usa uma URL estática e autenticação Básica. Configure o usuário powerbi e a chave da API como senha nas credenciais do Power BI; não inclua a chave no código M.
                        </p>
                        <pre className="p-4 bg-slate-950 border border-slate-800 rounded-xl text-emerald-400 font-mono text-xs overflow-x-auto custom-scrollbar leading-relaxed">
                            {powerQueryMCode}
                        </pre>
                    </div>
                )}

                {activeTab === 'setup' && (
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
                        <div>
                            <h3 className="text-base font-bold text-white flex items-center gap-2">
                                ⚙️ Parâmetros do Servidor & Identificação do Proprietário
                            </h3>
                            <p className="text-xs text-slate-400 mt-1">
                                Para proteger contra invasão de escopo e garantir isolamento, o servidor exige a definição de <code className="text-sky-300">POWERBI_OWNER_UID</code> e <code className="text-sky-300">POWERBI_API_KEY</code>.
                            </p>
                        </div>

                        {/* Current User UID Copy Box */}
                        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">Seu UID de Usuário Atual (Firebase):</span>
                                <span className="text-[11px] text-slate-500">{currentEmail || 'Usuário Autenticado'}</span>
                            </div>
                            <div className="flex items-center justify-between gap-3 bg-slate-900 px-3 py-2.5 rounded-lg border border-slate-800">
                                <code className="text-xs text-sky-300 font-mono select-all truncate">
                                    {currentUid || 'Não autenticado no momento'}
                                </code>
                                <button 
                                    onClick={handleCopyUid}
                                    disabled={!currentUid}
                                    className="px-3 py-1 bg-sky-950 hover:bg-sky-900 text-sky-300 border border-sky-800 rounded text-xs font-semibold transition-colors shrink-0"
                                >
                                    {copiedUid ? '✔ Copiado!' : 'Copiar UID'}
                                </button>
                            </div>
                            <p className="text-[11px] text-slate-400">
                                Configure a variável de ambiente <code className="text-sky-300 font-mono">POWERBI_OWNER_UID={currentUid}</code> no servidor ou nas configurações para vincular o Power BI à sua conta de dados.
                            </p>
                        </div>

                        {/* Status Diagnostics */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                                <span className="text-xs text-slate-400 font-bold uppercase tracking-wider block">Configuração do Servidor:</span>
                                <div className="flex items-center gap-2">
                                    <span className={`w-2 h-2 rounded-full ${sessionStatus?.configured ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                                    <span className="text-xs font-semibold text-white">
                                        {sessionStatus?.configured ? 'Servidor Configurado (Variáveis Ativas)' : 'Servidor Incompleto (Defina POWERBI_OWNER_UID e POWERBI_API_KEY)'}
                                    </span>
                                </div>
                            </div>

                            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                                <span className="text-xs text-slate-400 font-bold uppercase tracking-wider block">Estratégia de Autenticação & Modo:</span>
                                <div className="flex items-center gap-2">
                                    <span className={`w-2 h-2 rounded-full ${sessionStatus?.sessionActive ? 'bg-emerald-400' : sessionStatus?.mode === 'ready-to-test' ? 'bg-sky-400' : 'bg-amber-400'}`} />
                                    <span className="text-xs font-mono text-slate-300 truncate">
                                        {sessionStatus?.authStrategy === 'refresh-token'
                                            ? (sessionStatus.sessionActive ? 'Autônomo Validado (Vercel PRD)' : 'Secret Configurada / Pronto para Teste (Vercel PRD)')
                                            : sessionStatus?.sessionActive
                                            ? 'Sessão Volátil em RAM (QA / Sandbox)'
                                            : 'Aguardando Sessão ou Secret'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Vercel PRD Secrets Checklist */}
                        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                            <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                                🚀 Secrets Necessárias no Painel Vercel (Produção - PRD)
                            </h4>
                            <p className="text-xs text-slate-400">
                                Para que as Serverless Functions da Vercel atendam o Power BI 24/7 sem exigir aba do navegador aberta, configure as variáveis de ambiente no dashboard da Vercel:
                            </p>
                            <div className="space-y-2 text-xs font-mono">
                                <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between">
                                    <span className="text-indigo-300 font-bold">POWERBI_OWNER_UID</span>
                                    <span className="text-slate-400 font-sans text-[11px]">UID da conta do proprietário no Firebase</span>
                                </div>
                                <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between">
                                    <span className="text-indigo-300 font-bold">POWERBI_API_KEY</span>
                                    <span className="text-slate-400 font-sans text-[11px]">Chave secreta de no mínimo 32 caracteres</span>
                                </div>
                                <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between">
                                    <span className="text-amber-300 font-bold">FIREBASE_REFRESH_TOKEN</span>
                                    <span className="text-slate-400 font-sans text-[11px]">Refresh token persistente do proprietário para renovação autônoma</span>
                                </div>
                            </div>

                            {/* QA-Only Manual Firebase Credential Copy (Never rendered in PRD) */}
                            {Boolean(import.meta.env.DEV && !import.meta.env.PROD && auth.currentUser && isOwnerVerified) && (
                                <div className="mt-3 p-3 bg-amber-950/30 border border-amber-500/40 rounded-xl space-y-2">
                                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                                        <div>
                                            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400 block">
                                                🛠️ Configuração Manual de Produção (Apenas Ambiente QA)
                                            </span>
                                            <p className="text-[11px] text-slate-300">
                                                Opção restrita ao proprietário verificado para copiar a credencial diretamente para o Secret da Vercel.
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setIsSecretModalOpen(true);
                                                setHasConfirmedSecretCopy(false);
                                            }}
                                            className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-bold transition-all shrink-0 shadow-sm cursor-pointer"
                                        >
                                            Copiar credencial Firebase para Vercel
                                        </button>
                                    </div>
                                    {copyFeedback && (
                                        <div className={`p-2.5 rounded-lg text-xs font-semibold ${
                                            copyFeedback === "Copiado"
                                                ? "bg-emerald-950/80 border border-emerald-500/50 text-emerald-200"
                                                : "bg-rose-950/80 border border-rose-500/50 text-rose-200"
                                        }`}>
                                            {copyFeedback === "Copiado" ? "✔ Copiado" : `⚠️ ${copyFeedback}`}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Modal de Confirmação Explícita para Cópia Segura (Apenas QA) */}
                        {Boolean(import.meta.env.DEV && !import.meta.env.PROD && isSecretModalOpen) && (
                            <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                                <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
                                    <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
                                        <div className="p-2 bg-amber-500/20 text-amber-400 rounded-xl text-xl">
                                            ⚠️
                                        </div>
                                        <div>
                                            <h3 className="text-sm font-bold text-white">
                                                Confirmação de Cópia de Credencial Sensível
                                            </h3>
                                            <p className="text-xs text-slate-400">
                                                Projeto gestor-de-lobby na Vercel
                                            </p>
                                        </div>
                                    </div>

                                    <div className="text-xs text-slate-300 space-y-3 leading-relaxed">
                                        <p className="p-3 bg-rose-950/40 border border-rose-500/30 rounded-xl text-rose-200 font-medium">
                                            <strong>Atenção de Segurança:</strong> Esta é uma credencial altamente sensível com as permissões Firebase da sua conta de proprietário.
                                        </p>
                                        <p>
                                            Ela é destinada <strong>exclusivamente</strong> para configurar o Secret <code className="text-amber-300 font-mono font-bold">FIREBASE_REFRESH_TOKEN</code> do projeto <strong className="text-white">gestor-de-lobby</strong> no painel de Environment Variables da <strong className="text-white">Vercel</strong>.
                                        </p>
                                        <p className="text-slate-400">
                                            • Jamais compartilhe este valor, não envie por e-mail ou canais de chat, e não o insira em repositórios públicos.<br />
                                            • O token será transferido diretamente para a sua área de transferência local apenas após a sua confirmação manual, sem ser renderizado na tela ou trafegado pelo servidor.
                                        </p>
                                    </div>

                                    <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                                        <label className="flex items-start gap-2.5 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={hasConfirmedSecretCopy}
                                                onChange={(e) => setHasConfirmedSecretCopy(e.target.checked)}
                                                className="mt-0.5 rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500"
                                            />
                                            <span className="text-xs text-slate-200 font-medium select-none">
                                                Confirmo que sou o administrador proprietário e que utilizarei esta credencial exclusivamente para o Secret FIREBASE_REFRESH_TOKEN do projeto gestor-de-lobby na Vercel.
                                            </span>
                                        </label>
                                    </div>

                                    <div className="flex items-center justify-end gap-3 pt-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setIsSecretModalOpen(false);
                                                setHasConfirmedSecretCopy(false);
                                            }}
                                            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                                        >
                                            Cancelar
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleCopyFirebaseCredential}
                                            disabled={!hasConfirmedSecretCopy}
                                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-md ${
                                                hasConfirmedSecretCopy
                                                    ? "bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-950/40 cursor-pointer"
                                                    : "bg-slate-800 text-slate-500 cursor-not-allowed"
                                            }`}
                                        >
                                            Confirmar e Copiar Credencial
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="p-4 bg-indigo-950/20 border border-indigo-500/20 rounded-xl space-y-2">
                            <h4 className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
                                ℹ️ Arquitetura de Ambientes (QA vs PRD):
                            </h4>
                            <p className="text-[11px] text-slate-400 leading-relaxed">
                                • <strong>Produção (Vercel):</strong> Utiliza a Secret <code>FIREBASE_REFRESH_TOKEN</code> no servidor para trocar autonomamente por ID Tokens de curta duração via endpoint oficial do Google, sem necessidade de sessão ativa no navegador.<br />
                                • <strong>Homologação (AI Studio / QA):</strong> Permite validar o fluxo através da ponte de sessão ativa em RAM caso o refresh token ainda não tenha sido configurado no servidor.
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default function App() {
  const [user, setUser] = useState<User | null>(StorageService.getUser());
  const [firebaseAuthUid, setFirebaseAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [tasks, setTasks] = useState<Task[]>(() => StorageService.getTasks());
  const [devs, setDevs] = useState<Developer[]>(() => StorageService.getDevs());
  const [robots, setRobots] = useState<Robot[]>(() => StorageService.getRobots());
  const [sprints, setSprints] = useState<Sprint[]>(() => StorageService.getSprints());
  const [workflowConfig, setWorkflowConfig] = useState<WorkflowPhase[]>(() => StorageService.getWorkflowConfig(DEFAULT_WORKFLOW));
  const [qaTask, setQaTask] = useState<Task | null>(null);
  const offerQa = (before: Task | undefined, after: Task) => {
      if (!inQa(before, workflowConfig) && inQa(after, workflowConfig)) setQaTask(after);
  };
  const [documentsConfig, setDocumentsConfig] = useState<DocumentConfig[]>(() => StorageService.getDocumentsConfig(DEFAULT_DOCS));
  const [isInitialDataLoaded, setIsInitialDataLoaded] = useState(false);

  const syncTaskWithSprints = (task: Task, currentSprints: Sprint[]) => {
    let newSprints = [...currentSprints];
    let changed = false;

    // 1. Explicit user assignment: if sprintId is set, respect it and do not overwrite with date calculation
    if (task.sprintId) {
      const explicitSprint = newSprints.find(s => s.id === task.sprintId);
      if (explicitSprint) {
        // Remove from all other sprints
        newSprints = newSprints.map(s => {
          if (s.id !== task.sprintId && s.tasks.some(st => st.taskId === task.id)) {
            changed = true;
            return {
              ...s,
              tasks: s.tasks.filter(st => st.taskId !== task.id)
            };
          }
          return s;
        });

        // Ensure task is present in target sprint with up-to-date hours/status
        newSprints = newSprints.map(s => {
          if (s.id === task.sprintId) {
            const sprintTask: SprintTask = {
              taskId: task.id,
              plannedHours: parseDuration(task.estimatedTime || '0h'),
              actualHours: parseDuration(task.actualTime || '0h'),
              status: isCompletedStatus(task.status) ? 'Concluído' : 'Em Progresso'
            };
            const existingIdx = s.tasks.findIndex(st => st.taskId === task.id);
            if (existingIdx >= 0) {
              const current = s.tasks[existingIdx];
              if (current.plannedHours !== sprintTask.plannedHours || current.actualHours !== sprintTask.actualHours || current.status !== sprintTask.status) {
                changed = true;
                const updatedTasks = [...s.tasks];
                updatedTasks[existingIdx] = sprintTask;
                return { ...s, tasks: updatedTasks };
              }
              return s;
            } else {
              changed = true;
              return { ...s, tasks: [...s.tasks, sprintTask] };
            }
          }
          return s;
        });

        return { newSprints, changed };
      }
    }

    // 2. Explicit removal: if sprintId is explicitly null, remove from all sprints and don't re-assign
    if (task.sprintId === null) {
      const wasInAnySprint = newSprints.some(s => s.tasks.some(st => st.taskId === task.id));
      if (wasInAnySprint) {
        newSprints = newSprints.map(s => ({
          ...s,
          tasks: s.tasks.filter(st => st.taskId !== task.id)
        }));
        return { newSprints, changed: true };
      }
      return { newSprints, changed: false };
    }

    // 3. Fallback automated sprint alignment by phase/date for tasks without explicit sprintId
    const phaseId = task.projectData?.currentPhaseId || workflowConfig[0]?.id || '1';
    const phaseStatus = task.projectData?.phaseStatus || 'Não iniciado';
    
    const currentPhaseIndex = workflowConfig.findIndex(w => w.id === phaseId);
    const devPhaseIndex = workflowConfig.findIndex(w => w.id === '4');
    
    const devStarted = currentPhaseIndex > devPhaseIndex || 
                      (currentPhaseIndex === devPhaseIndex && phaseStatus.toLowerCase() !== 'não iniciado');

    if (!devStarted) {
        const wasInAnySprint = newSprints.some(s => s.tasks.some(st => st.taskId === task.id));
        if (wasInAnySprint) {
            newSprints = newSprints.map(s => ({
                ...s,
                tasks: s.tasks.filter(st => st.taskId !== task.id)
            }));
            return { newSprints, changed: true };
        }
        return { newSprints, changed: false };
    }

    // Determine target date
    // If 100% done, use endDate (completion date).
    // Otherwise, use today's date to keep it moving with current sprints.
    const progress = calculateTaskProgress(task, workflowConfig);
    const is100PercentDone = progress === 100;
    const today = new Date().toISOString().split('T')[0];
    const targetDate = is100PercentDone ? (task.endDate || today) : today;
    
    const sprintName = getSprintNameFromDate(targetDate);

    // 1. Remove from all existing sprints to avoid duplicates or stale assignments
    // but only if it's NOT already in the correct sprint with the correct data
    const wasInAnySprint = newSprints.some(s => s.tasks.some(st => st.taskId === task.id));
    const alreadyInCorrectSprint = newSprints.some(s => s.name === sprintName && s.tasks.some(st => st.taskId === task.id));
    
    if (wasInAnySprint && !alreadyInCorrectSprint) {
        newSprints = newSprints.map(s => ({
            ...s,
            tasks: s.tasks.filter(st => st.taskId !== task.id)
        }));
        changed = true;
    }

    if (sprintName) {
        let targetSprint = newSprints.find(s => s.name === sprintName);
        if (!targetSprint) {
            const date = new Date(targetDate);
            const day = date.getDay();
            const diffToMon = date.getDate() - day + (day === 0 ? -6 : 1);
            const monday = new Date(date);
            monday.setDate(diffToMon);
            const friday = new Date(monday);
            friday.setDate(monday.getDate() + 4);

            targetSprint = {
                id: `sprint-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
                name: sprintName,
                iterationPath: sprintName,
                startDate: monday.toISOString().split('T')[0],
                endDate: friday.toISOString().split('T')[0],
                status: 'Planejada',
                tasks: []
            };
            newSprints.push(targetSprint);
            changed = true;
        }

        const sprintTask: SprintTask = {
            taskId: task.id,
            plannedHours: parseDuration(task.estimatedTime || '0h'),
            actualHours: parseDuration(task.actualTime || '0h'),
            status: is100PercentDone ? 'Concluído' : 'Em Progresso'
        };

        const existingTaskInSprint = targetSprint.tasks.find(st => st.taskId === task.id);
        
        if (!existingTaskInSprint) {
            newSprints = newSprints.map(s => {
                if (s.name === sprintName) {
                    return { ...s, tasks: [...s.tasks, sprintTask] };
                }
                return s;
            });
            changed = true;
        } else {
            // Update if data changed
            if (existingTaskInSprint.plannedHours !== sprintTask.plannedHours || 
                existingTaskInSprint.actualHours !== sprintTask.actualHours || 
                existingTaskInSprint.status !== sprintTask.status) {
                newSprints = newSprints.map(s => {
                    if (s.name === sprintName) {
                        return { 
                            ...s, 
                            tasks: s.tasks.map(st => st.taskId === task.id ? sprintTask : st)
                        };
                    }
                    return s;
                });
                changed = true;
            }
        }
    }

    return { newSprints, changed };
  };

  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [showPendingHelpModal, setShowPendingHelpModal] = useState(false);

  // Automatic Sprint Status Management
  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];
    let changed = false;
    const updatedSprints = sprints.map(s => {
      // Validate dates order: only transition if startDate <= endDate
      if (s.startDate && s.endDate && s.startDate <= s.endDate) {
        // If sprint ended, mark as Concluída
        if (s.endDate < today && s.status !== 'Concluída') {
          changed = true;
          return { ...s, status: 'Concluída' as const };
        }
        // If sprint should be active, mark as Em Execução
        if (s.startDate <= today && s.endDate >= today && s.status === 'Planejada') {
          changed = true;
          return { ...s, status: 'Em Execução' as const };
        }
      }
      return s;
    });

    if (changed) {
      setSprints(updatedSprints);
      StorageService.saveSprints(updatedSprints);
    }
  }, [sprints]);


  useEffect(() => {
    // Run daily backup check
    BackupService.checkAndRunDailyBackup();

    if (tasks.length > 0) {
        let currentSprints = [...sprints];
        let anySprintChanged = false;
        tasks.forEach(task => {
            const { newSprints, changed } = syncTaskWithSprints(task, currentSprints);
            if (changed) {
                currentSprints = newSprints;
                anySprintChanged = true;
            }
        });

        if (anySprintChanged) {
            setSprints(currentSprints);
            StorageService.saveSprints(currentSprints);
        }
    }
  }, []);

  // Listen for pipeline config updates across the tool
  useEffect(() => {
    const handleWorkflowUpdated = (e: any) => {
      if (e.detail && Array.isArray(e.detail) && e.detail.length > 0) {
        setWorkflowConfig(e.detail);
      }
    };
    const handleDocsUpdated = (e: any) => {
      if (e.detail && Array.isArray(e.detail) && e.detail.length > 0) {
        setDocumentsConfig(e.detail);
      }
    };
    const handleSprintsUpdated = (e: any) => {
      if (e.detail && Array.isArray(e.detail)) {
        setSprints(e.detail);
      }
    };
    const handleTasksUpdated = (e: any) => {
      if (e.detail && Array.isArray(e.detail)) {
        setTasks(e.detail);
      }
    };
    window.addEventListener('nexus-workflow-config-updated', handleWorkflowUpdated);
    window.addEventListener('nexus-documents-config-updated', handleDocsUpdated);
    window.addEventListener('nexus-sprints-updated', handleSprintsUpdated);
    window.addEventListener('nexus-tasks-updated', handleTasksUpdated);
    return () => {
      window.removeEventListener('nexus-workflow-config-updated', handleWorkflowUpdated);
      window.removeEventListener('nexus-documents-config-updated', handleDocsUpdated);
      window.removeEventListener('nexus-sprints-updated', handleSprintsUpdated);
      window.removeEventListener('nexus-tasks-updated', handleTasksUpdated);
    };
  }, []);

  // Firebase Auth State Listener (hydrates authoritative member record from Firestore)
  useEffect(() => {
    let active = true;
    const unsubAuth = FirebaseService.onAuthChange(async (fbUser) => {
      if (!active) return;
      setFirebaseAuthUid(fbUser ? fbUser.id : null);
      if (fbUser) {
        let currentUserSnapshot = fbUser;
        if (fbUser.id !== NEXUS_OWNER_UID && !fbUser.id.startsWith('guest-') && !fbUser.emailVerified) {
          currentUserSnapshot = (await FirebaseService.reloadCurrentUser().catch(() => fbUser)) || fbUser;
        }
        if (!active) return;
        let memberDoc: WorkspaceMember | null = null;
        if (currentUserSnapshot.id !== NEXUS_OWNER_UID && !currentUserSnapshot.id.startsWith('guest-')) {
          try {
            memberDoc = await FirebaseService.fetchMyMemberRecord(NEXUS_OWNER_UID, currentUserSnapshot.id);
          } catch (e) {
            console.warn('Notice reading member record on auth change:', e);
          }
        }
        if (!active) return;
        const resolved = StorageService.resolveUserMembership(currentUserSnapshot, memberDoc);
        setUser(resolved);
        StorageService.updateUser(resolved);
      }
    });
    return () => {
      active = false;
      unsubAuth();
    };
  }, []);

  // Real-time listener for current user's own member record (transitions pending -> mustChangePassword -> active)
  useEffect(() => {
    if (!user || !user.id || isOwnerUser(user) || user.id.startsWith('guest-')) {
      return;
    }

    const unsubMyMember = FirebaseService.subscribeMyMemberRecord(
      NEXUS_OWNER_UID,
      user.id,
      (memberDoc) => {
        setUser(prev => {
          if (!prev || prev.id !== user.id) return prev;
          const next = StorageService.resolveUserMembership(prev, memberDoc);
          StorageService.updateUser(next);
          return next;
        });
      },
      (err) => {
        console.warn('MyMember subscription error:', err);
      }
    );

    return () => unsubMyMember();
  }, [user?.id]);

  // Firebase Firestore Real-Time Sync across devices directly with Database
  useEffect(() => {
    if (!user || !user.id) {
      setTasks([]);
      setDevs([]);
      setRobots([]);
      setSprints([]);
      return;
    }

    // Dual Security Gate: Accounts requiring password change, pending, or inactive NEVER load workspace records!
    const isOwner = isOwnerUser(user);
    if ((user.mustChangePassword && !isOwner) || (!isOwner && (user.status === 'pending' || user.status === 'inactive'))) {
      setTasks([]);
      setDevs([]);
      setRobots([]);
      setSprints([]);
      setIsInitialDataLoaded(true);
      return;
    }

    const isAdmin = isUserAdmin(user);
    // Canonical workspace owner UID is strictly NEXUS_OWNER_UID (pM6ApHmKYfW2nMFRmUFGCtfjCEx1)
    const workspaceUid = user.workspaceOwnerUid || (isOwner ? NEXUS_OWNER_UID : (user.id || NEXUS_OWNER_UID));
    StorageService.setCurrentUserId(workspaceUid);

    // If ADM, subscribe to members registry on canonical owner workspace
    let unsubMembers = () => {};
    if (isAdmin) {
      unsubMembers = FirebaseService.subscribeMembers(
        NEXUS_OWNER_UID,
        (remoteMembers) => {
          if (remoteMembers && remoteMembers.length > 0) {
            StorageService.setMembersInMemory(remoteMembers);
          }
        },
        (err) => {
          console.warn('Members subscription error:', err);
        }
      );
    }

    // Migration of legacy data if needed (strictly for root owner UID)
    if (isOwner) {
      FirebaseService.migrateLegacyDataIfNeeded(user);
    }

    // Load workflow & documents settings with smart conflict resolution
    StorageService.syncWorkflowFromServerAndCloud(workspaceUid).then(resolved => {
      if (resolved && Array.isArray(resolved) && resolved.length > 0) {
        setWorkflowConfig(resolved);
      }
    }).catch(e => console.warn('Workflow cloud/server sync notice:', e));

    StorageService.syncDocumentsFromServerAndCloud(workspaceUid).then(resolved => {
      if (resolved && Array.isArray(resolved) && resolved.length > 0) {
        setDocumentsConfig(resolved);
      }
    }).catch(e => console.warn('Documents cloud/server sync notice:', e));

    // Azure DevOps Cloud Sync
    StorageService.syncDevOpsFromCloud(NEXUS_OWNER_UID).catch(e => {
      console.warn('DevOps cloud sync notice:', e);
    });

    // Subscribe to Firestore tasks: ADM scans workspace; Collaborator subscribes strictly to UID-authorized queries!
    const unsubTasks = isAdmin
      ? FirebaseService.subscribeTasks(
          (remoteTasks) => {
            const activeRemoteTasks = (remoteTasks || []).filter(t => !StorageService.isTaskDeleted(t.id));
            (remoteTasks || []).forEach(t => {
              if (StorageService.isTaskDeleted(t.id)) {
                FirebaseService.deleteTask(t.id, workspaceUid).catch(() => {});
              }
            });

            if (activeRemoteTasks.length > 0) {
              setTasks(activeRemoteTasks);
              StorageService.setTasksInMemory(activeRemoteTasks);
            } else {
              const localTasks = StorageService.getTasks();
              if (localTasks.length > 0) {
                FirebaseService.saveTasksBatch(localTasks, workspaceUid, true).catch(e =>
                  console.warn('Sync local tasks to Firestore notice:', e)
                );
                setTasks(localTasks);
              } else {
                setTasks([]);
              }
            }
            setIsInitialDataLoaded(true);
          },
          workspaceUid,
          (err) => {
            showToast('error', `Falha ao sincronizar demandas do Firestore: ${err?.message || 'permissão ou rede'}`);
          }
        )
      : FirebaseService.subscribeAuthorizedTasks(
          workspaceUid,
          user.id,
          (remoteTasks) => {
            const activeRemoteTasks = (remoteTasks || []).filter(
              t => !StorageService.isTaskDeleted(t.id) && isTaskAuthorized(t, user)
            );
            setTasks(activeRemoteTasks);
            StorageService.setTasksInMemory(activeRemoteTasks);
            setIsInitialDataLoaded(true);
          },
          (err) => {
            setIsInitialDataLoaded(true);
            showToast(
              'error',
              `Erro ao ler suas demandas autorizadas no Firestore: ${err?.message || 'verifique permissões com o ADM.'}`,
              'Acesso Restrito / Erro de Leitura'
            );
          }
        );

    const unsubDevs = FirebaseService.subscribeDevs((remoteDevs) => {
      const cleanDevs = remoteDevs || [];
      setDevs(cleanDevs);
      StorageService.setDevsInMemory(cleanDevs);
    }, workspaceUid);

    const unsubRobots = FirebaseService.subscribeRobots((remoteRobots) => {
      const cleanRobots = remoteRobots || [];
      if (cleanRobots.length > 0) {
        setRobots(cleanRobots);
        StorageService.setRobotsInMemory(cleanRobots);
      } else {
        const localRobots = StorageService.getRobots();
        if (localRobots.length > 0 && isAdmin) {
          FirebaseService.saveRobots(localRobots, workspaceUid).catch(e => console.warn('Sync local robots notice:', e));
        } else {
          setRobots([]);
        }
      }
    }, workspaceUid);

    const unsubSprints = FirebaseService.subscribeSprints((remoteSprints) => {
      const cleanSprints = remoteSprints || [];
      if (cleanSprints.length > 0) {
        setSprints(cleanSprints);
        StorageService.setSprintsInMemory(cleanSprints);
      } else {
        const localSprints = StorageService.getSprints();
        if (localSprints.length > 0 && isAdmin) {
          FirebaseService.saveSprints(localSprints, workspaceUid).catch(e => console.warn('Sync local sprints notice:', e));
        } else {
          setSprints([]);
        }
      }
    }, workspaceUid);

    return () => {
      unsubTasks();
      unsubDevs();
      unsubRobots();
      unsubSprints();
      unsubMembers();
    };
  }, [user?.id, user?.status, user?.mustChangePassword, firebaseAuthUid]);

  const [isManageDevsOpen, setIsManageDevsOpen] = useState(false);
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState(false);
  const [isAIAgentApiModalOpen, setIsAIAgentApiModalOpen] = useState(false);
  const [readNotificationIds, setReadNotificationIds] = useState<Set<string>>(() => {
    return NotificationService.getReadNotificationIds(user?.id);
  });

  // Sync client state with server AI Agent store (includes deletedTaskIds)
  useEffect(() => {
    if (isInitialDataLoaded) {
      fetch('/api/ai/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          tasks, 
          devs, 
          robots,
          deletedTaskIds: Array.from(StorageService.getDeletedTaskIds())
        })
      }).catch(() => {});
    }
  }, [tasks, devs, robots, isInitialDataLoaded]);

  // Pull tasks created or modified by external AI Agents
  const syncFromAIAgentStore = useCallback(async () => {
    if (!user || !user.id || !isInitialDataLoaded) return;
    try {
      const res = await fetch('/api/ai/sync');
      if (res.ok) {
        const data = await res.json();
        if (data.tasks && data.tasks.length > 0) {
          const currentMap = new Map(tasks.map(t => [String(t.id).trim().toLowerCase(), t]));
          let hasNewTasks = false;
          const merged = [...tasks];
          data.tasks.forEach((serverTask: Task) => {
            const cleanServerId = String(serverTask.id || '').trim().toLowerCase();
            
            // If task was deleted by the user, prune it from server disk and NEVER re-add
            if (StorageService.isTaskDeleted(serverTask.id)) {
              fetch(`/client/tasks/${encodeURIComponent(serverTask.id)}`, { method: 'DELETE' }).catch(() => {});
              return;
            }

            // Only merge if genuinely created by an AI agent and not already present
            const isAiAgentTask = serverTask.requester === 'Agente de IA' || 
              (serverTask.history && serverTask.history.some((h: any) => h.user === 'Agente de IA'));

            if (!currentMap.has(cleanServerId) && isAiAgentTask) {
              merged.unshift(serverTask);
              hasNewTasks = true;
            }
          });

          if (hasNewTasks) {
            setTasks(merged);
            StorageService.saveTasks(merged);
            if (user?.id) {
              FirebaseService.saveTasksBatch(merged, user.id).catch(() => {});
            }
            showToast('info', 'Novas demandas criadas por Agente de IA foram sincronizadas no painel.');
          }
        }
      }
    } catch {}
  }, [tasks, user?.id, isInitialDataLoaded]);

  useEffect(() => {
    if (isInitialDataLoaded) {
      syncFromAIAgentStore();
    }
  }, [isInitialDataLoaded]);

  // Keep readNotificationIds in sync when user changes
  useEffect(() => {
    setReadNotificationIds(NotificationService.getReadNotificationIds(user?.id));
  }, [user?.id]);

  const isAdmin = isUserAdmin(user);
  const userPermissions = getUserPermissions(user);

  // Scoped tasks: Collaborators can ONLY see tasks authorized or assigned to them
  const visibleTasks = useMemo(() => {
    if (isAdmin) return tasks;
    return tasks.filter(t => isTaskAuthorized(t, user));
  }, [tasks, isAdmin, user]);

  // Live calculated notifications from authorized tasks
  const notifications = useMemo(() => {
    return NotificationService.calculateNotifications(visibleTasks, readNotificationIds);
  }, [visibleTasks, readNotificationIds]);

  const unreadNotificationsCount = useMemo(() => {
    return notifications.filter(n => !n.isRead).length;
  }, [notifications]);

  const hasCriticalNotifications = useMemo(() => {
    return notifications.some(n => !n.isRead && (n.category === 'DEADLINE_TODAY' || n.category === 'SCHEDULE_TODAY' || n.category === 'OVERDUE'));
  }, [notifications]);

  const handleMarkNotificationAsRead = useCallback((id: string) => {
    const updated = NotificationService.markAsRead(id, user?.id);
    setReadNotificationIds(new Set(updated));
  }, [user?.id]);

  const handleMarkAllNotificationsAsRead = useCallback(() => {
    const ids = notifications.map(n => n.id);
    const updated = NotificationService.markAllAsRead(ids, user?.id);
    setReadNotificationIds(new Set(updated));
  }, [notifications, user?.id]);

  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [uploadFiles, setUploadFiles] = useState<{ [key: string]: File | null }>({ 'Incidente': null, 'Melhoria': null, 'Nova Automação': null, 'Agendamento de Execução': null, 'Demanda Interna': null });
  const [backupExcelFile, setBackupExcelFile] = useState<File | null>(null);
  const [isProcessingBackupExcel, setIsProcessingBackupExcel] = useState(false);
  const [uploadFeedback, setUploadFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [appToast, setAppToast] = useState<{ type: 'error' | 'success' | 'info'; title?: string; message: string } | null>(null);

  const showToast = useCallback((type: 'error' | 'success' | 'info', message: string, title?: string) => {
    setAppToast({ type, message, title });
    setTimeout(() => {
      setAppToast(prev => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);
  const [excelBackupPreview, setExcelBackupPreview] = useState<{
    file: File;
    snapshot: any;
    stats: any;
  } | null>(null);

  // Sync state whenever backup restoration completes anywhere in the application
  useEffect(() => {
    const handleDataRestored = (e: any) => {
      const payload = e.detail;
      if (payload?.TASKS) setTasks(payload.TASKS);
      if (payload?.DEVS && payload.DEVS.length > 0) setDevs(payload.DEVS);
      if (payload?.ROBOTS && payload.ROBOTS.length > 0) setRobots(payload.ROBOTS);
      if (payload?.SPRINTS && payload.SPRINTS.length > 0) setSprints(payload.SPRINTS);
    };
    window.addEventListener('nexus-data-restored', handleDataRestored);
    return () => window.removeEventListener('nexus-data-restored', handleDataRestored);
  }, []);
  const handleLogin = async (loggedInUser: User) => {
    StorageService.clearAllMemory();
    setTasks([]);
    setDevs([]);
    setRobots([]);
    setSprints([]);
    setIsInitialDataLoaded(false);

    let memberDoc: WorkspaceMember | null = null;
    if (loggedInUser.id !== NEXUS_OWNER_UID && !loggedInUser.id.startsWith('guest-')) {
      try {
        memberDoc = await FirebaseService.fetchMyMemberRecord(NEXUS_OWNER_UID, loggedInUser.id);
      } catch (e) {
        console.warn('Notice reading member record after login:', e);
      }
    }

    const resolved = StorageService.resolveUserMembership(loggedInUser, memberDoc);
    StorageService.updateUser(resolved);
    setUser(resolved);
  };
  const handleLogout = async () => { 
    try {
      await FirebaseService.logout();
    } catch (e) {
      console.warn('Firebase logout warning:', e);
    }
    StorageService.logout(); 
    setUser(null); 
    setTasks([]);
    setDevs([]);
    setRobots([]);
    setSprints([]);
  };
  const handleGoogleLoginDirect = async () => {
    try {
      const fbUser = await FirebaseService.loginWithGoogle();
      await handleLogin(fbUser);
    } catch (err: any) {
      console.error('Google login failed:', err);
      if (err.code === 'auth/unauthorized-domain') {
        alert(`Domínio não autorizado no Firebase (${window.location.hostname}). Acesse o Firebase Console -> Authentication -> Settings -> Authorized domains e adicione "${window.location.hostname}".`);
      } else if (err.code !== 'auth/popup-closed-by-user') {
        alert(`Erro ao autenticar com Google: ${err.message || err}`);
      }
    }
  };
  const processNewTasks = (newTasks: Task[], typeName: string) => { 
    const merged = StorageService.mergeTasks(newTasks); 
    setTasks(merged); 
    
    // Sync with sprints
    let currentSprints = [...sprints];
    let anySprintChanged = false;
    merged.forEach(task => {
        const { newSprints, changed } = syncTaskWithSprints(task, currentSprints);
        if (changed) {
            currentSprints = newSprints;
            anySprintChanged = true;
        }
    });

    if (anySprintChanged) {
        setSprints(currentSprints);
        StorageService.saveSprints(currentSprints);
    }

    const uniqueAssignees = new Set(newTasks.map(t => t.assignee).filter(Boolean)); 
    const currentDevNames = new Set(devs.map(d => d.name)); 
    const newDevsToAdd: Developer[] = []; 
    uniqueAssignees.forEach(name => { if (name && !currentDevNames.has(name as string)) newDevsToAdd.push({ id: `dev-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`, name: name as string }); }); 
    if (newDevsToAdd.length > 0) { const updatedDevs = [...devs, ...newDevsToAdd]; setDevs(updatedDevs); StorageService.saveDevs(updatedDevs); } 
  };
  const handleSelectBackupExcel = async (file: File | null) => {
    setBackupExcelFile(file);
    setUploadFeedback(null);
    if (!file) {
      setExcelBackupPreview(null);
      return;
    }
    setIsProcessingBackupExcel(true);
    try {
      const res = await BackupService.importSnapshotFromExcel(file);
      if (res.success && res.snapshot) {
        setExcelBackupPreview({
          file,
          snapshot: res.snapshot,
          stats: res.stats
        });
      } else {
        setUploadFeedback({ type: 'error', message: res.error || "Não foi possível reconhecer as colunas da planilha. Verifique o cabeçalho." });
      }
    } catch (err: any) {
      setUploadFeedback({ type: 'error', message: `Erro ao processar planilha: ${err.message || err}` });
    } finally {
      setIsProcessingBackupExcel(false);
    }
  };

  const handleApplyExcelBackup = (mode: 'replace' | 'merge') => {
    if (!excelBackupPreview) return;
    const { snapshot, stats } = excelBackupPreview;
    const newTasks = snapshot.dataPayload?.TASKS || [];
    const newDevs = snapshot.dataPayload?.DEVS || [];
    const newRobots = snapshot.dataPayload?.ROBOTS || [];

    if (mode === 'replace') {
      // 1. Immediately update in-memory React state
      setTasks(newTasks);
      if (newDevs.length > 0) setDevs(newDevs);
      if (newRobots.length > 0) setRobots(newRobots);

      // 2. Persist to storage service and cloud firestore
      BackupService.restoreSnapshot(snapshot);

      setUploadFeedback({
        type: 'success',
        message: `✔ Restauração Concluída! ${stats.tasksCount} demandas (${stats.incidentsCount} Incid., ${stats.improvementsCount} Melh., ${stats.automationsCount} Auto.) sincronizadas com sucesso!`
      });
    } else {
      // Merge mode
      const merged = StorageService.mergeTasks(newTasks);
      setTasks(merged);

      if (newDevs.length > 0) {
        const currentDevs = StorageService.getDevs();
        const currentNames = new Set(currentDevs.map(d => d.name));
        const toAdd = newDevs.filter(d => !currentNames.has(d.name));
        if (toAdd.length > 0) {
          const updatedDevs = [...currentDevs, ...toAdd];
          setDevs(updatedDevs);
          StorageService.saveDevs(updatedDevs);
        }
      }

      if (newRobots.length > 0) {
        const currentRobots = StorageService.getRobots();
        const currentNames = new Set(currentRobots.map(r => r.name.toLowerCase()));
        const toAdd = newRobots.filter(r => !currentNames.has(r.name.toLowerCase()));
        if (toAdd.length > 0) {
          const updatedRobots = [...currentRobots, ...toAdd];
          setRobots(updatedRobots);
          StorageService.saveRobots(updatedRobots);
        }
      }

      setUploadFeedback({
        type: 'success',
        message: `✔ Mesclagem Concluída! ${stats.tasksCount} demandas integradas à base existente!`
      });
    }

    setTimeout(() => {
      setIsUploadModalOpen(false);
      setBackupExcelFile(null);
      setExcelBackupPreview(null);
      setUploadFeedback(null);
    }, 1800);
  };

  const handleProcessAllUploads = async () => { 
    let allNewTasks: Task[] = []; 
    try { 
      if (uploadFiles['Incidente']) allNewTasks = [...allNewTasks, ...await ExcelService.parseFile(uploadFiles['Incidente'], 'Incidente')]; 
      if (uploadFiles['Melhoria']) allNewTasks = [...allNewTasks, ...await ExcelService.parseFile(uploadFiles['Melhoria'], 'Melhoria')]; 
      if (uploadFiles['Nova Automação']) allNewTasks = [...allNewTasks, ...await ExcelService.parseFile(uploadFiles['Nova Automação'], 'Nova Automação')]; 
      if (uploadFiles['Agendamento de Execução']) allNewTasks = [...allNewTasks, ...await ExcelService.parseFile(uploadFiles['Agendamento de Execução'], 'Agendamento de Execução')]; 
      if (uploadFiles['Demanda Interna']) allNewTasks = [...allNewTasks, ...await ExcelService.parseFile(uploadFiles['Demanda Interna'], 'Demanda Interna')]; 
      
      if (allNewTasks.length === 0) {
        setUploadFeedback({ type: 'error', message: "Nenhuma demanda válida foi encontrada nos arquivos selecionados. Verifique as colunas das planilhas." });
        return;
      }

      processNewTasks(allNewTasks, 'Todas'); 
      setUploadFeedback({ type: 'success', message: `✔ ${allNewTasks.length} demandas processadas e sincronizadas com sucesso!` });
      setTimeout(() => { 
        setIsUploadModalOpen(false); 
        setUploadFeedback(null); 
      }, 1500);
    } catch (e) { 
      setUploadFeedback({ type: 'error', message: "Erro ao processar arquivos de planilha." }); 
    } 
  };

  const handleProcessSingleUpload = async (type: TaskType) => { 
    const file = uploadFiles[type]; 
    if (!file) return; 
    try { 
      const newTasks = await ExcelService.parseFile(file, type); 
      if (newTasks.length === 0) {
        setUploadFeedback({ type: 'error', message: `Nenhuma demanda válida encontrada no arquivo de ${type}. Verifique o formato.` });
        return;
      }
      processNewTasks(newTasks, type); 
      setUploadFeedback({ type: 'success', message: `✔ ${newTasks.length} demandas de ${type} processadas com sucesso!` });
      setUploadFiles(prev => ({ ...prev, [type]: null })); 
    } catch (e) { 
      setUploadFeedback({ type: 'error', message: `Erro ao processar ${type}.` }); 
    } 
  };
  const handleAddDev = (name: string): { success: boolean; message: string } => {
    const trimmed = (name || '').trim();
    if (!trimmed) {
      return { success: false, message: 'O nome do desenvolvedor é obrigatório.' };
    }
    const alreadyExists = devs.some(d => d.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (alreadyExists) {
      return { success: false, message: `Já existe um desenvolvedor cadastrado com o nome "${trimmed}".` };
    }

    const newDev: Developer = {
      id: `dev-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: trimmed
    };
    const updatedDevs = [...devs, newDev];
    setDevs(updatedDevs);
    StorageService.saveDevs(updatedDevs);
    if (user?.id) {
      FirebaseService.saveDevs(updatedDevs, user.id).catch(e => console.warn('Firebase saveDevs notice:', e));
    }
    return { success: true, message: `Desenvolvedor "${trimmed}" cadastrado com sucesso!` };
  };

  const handleEditDev = (id: string, newName: string): { success: boolean; message: string } => {
    const trimmed = (newName || '').trim();
    if (!trimmed) {
      return { success: false, message: 'O nome do desenvolvedor não pode ficar vazio.' };
    }
    const cleanId = String(id || '').trim();
    const targetClean = cleanId.toLowerCase();
    const targetDev = devs.find(d => 
      (cleanId && d.id && String(d.id).trim() === cleanId) || 
      d.name.trim().toLowerCase() === targetClean
    );
    if (!targetDev) {
      return { success: false, message: 'Desenvolvedor não encontrado.' };
    }
    if (targetDev.name.trim() === trimmed) {
      return { success: true, message: 'Nome mantido sem alterações.' };
    }
    const targetDevId = targetDev.id || `dev-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const nameConflict = devs.some(d => 
      ((d.id && String(d.id).trim() !== String(targetDevId).trim()) || (!d.id && d !== targetDev)) && 
      d.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (nameConflict) {
      return { success: false, message: `Já existe outro desenvolvedor com o nome "${trimmed}".` };
    }

    const oldName = targetDev.name;
    const updatedDevs = devs.map(d => {
      const isTarget = (cleanId && d.id && String(d.id).trim() === cleanId) || 
                       d.name.trim().toLowerCase() === oldName.trim().toLowerCase();
      return isTarget ? { ...d, id: d.id || targetDevId, name: trimmed } : d;
    });
    setDevs(updatedDevs);
    StorageService.updateDev(targetDevId, trimmed);
    StorageService.saveDevs(updatedDevs);
    if (user?.id) {
      FirebaseService.saveDevs(updatedDevs, user.id).catch(e => console.warn('Firebase update dev notice:', e));
    }

    // Cascade update to tasks assigned to this developer
    const assignedTasks = tasks.filter(t => (t.assignee || '').trim().toLowerCase() === oldName.trim().toLowerCase());
    if (assignedTasks.length > 0) {
      const updatedTasks = tasks.map(t => 
        (t.assignee || '').trim().toLowerCase() === oldName.trim().toLowerCase() ? { ...t, assignee: trimmed } : t
      );
      setTasks(updatedTasks);
      StorageService.saveTasks(updatedTasks);
      if (user?.id) {
        FirebaseService.saveTasksBatch(updatedTasks, user.id).catch(e => console.warn('Cascade dev rename tasks error:', e));
      }
      showToast('success', `Desenvolvedor atualizado para "${trimmed}" (${assignedTasks.length} demanda(s) vinculada(s) sincronizada(s)).`);
      return { 
        success: true, 
        message: `Desenvolvedor atualizado para "${trimmed}" com sucesso! (${assignedTasks.length} demanda(s) vinculada(s) atualizada(s)).` 
      };
    }

    showToast('success', `Desenvolvedor atualizado para "${trimmed}" com sucesso!`);
    return { success: true, message: `Nome do desenvolvedor alterado para "${trimmed}" com sucesso!` };
  };

  const handleDeleteDev = (id: string): { success: boolean; message: string } => {
    const cleanId = String(id || '').trim();
    const targetClean = cleanId.toLowerCase();
    const devToDelete = devs.find(d => 
      (cleanId && d.id && String(d.id).trim() === cleanId) || 
      d.name.trim().toLowerCase() === targetClean
    );
    if (!devToDelete) {
      return { success: false, message: 'Desenvolvedor não encontrado.' };
    }

    const devName = devToDelete.name;
    const devId = devToDelete.id || devName;
    const updatedDevs = devs.filter(d => {
      const isTarget = (cleanId && d.id && String(d.id).trim() === cleanId) || 
                       d.name.trim().toLowerCase() === devName.trim().toLowerCase();
      return !isTarget;
    });
    setDevs(updatedDevs);
    StorageService.deleteDev(devId);
    StorageService.saveDevs(updatedDevs);
    if (user?.id) {
      FirebaseService.deleteDev(devId, user.id).catch(e => console.warn('Firebase deleteDev notice:', e));
      FirebaseService.saveDevs(updatedDevs, user.id).catch(e => console.warn('Firebase saveDevs after delete notice:', e));
    }

    // Unassign tasks assigned to the removed developer
    const affectedTasks = tasks.filter(t => (t.assignee || '').trim().toLowerCase() === devName.trim().toLowerCase());
    if (affectedTasks.length > 0) {
      const updatedTasks = tasks.map(t => 
        (t.assignee || '').trim().toLowerCase() === devName.trim().toLowerCase() ? { ...t, assignee: null } : t
      );
      setTasks(updatedTasks);
      StorageService.saveTasks(updatedTasks);
      if (user?.id) {
        FirebaseService.saveTasksBatch(updatedTasks, user.id).catch(e => console.warn('Unassign tasks on dev delete error:', e));
      }
    }

    showToast('success', `Desenvolvedor "${devName}" excluído com sucesso da equipe.`);
    return { 
      success: true, 
      message: `Desenvolvedor "${devName}" excluído com sucesso da equipe.` 
    };
  };
  const handleCreateTask = () => setEditingTask({ id: '', type: 'Incidente', summary: '', description: '', priority: '3 - Moderada', status: 'Novo', assignee: null, estimatedTime: '', actualTime: '', startDate: '', endDate: '', projectPath: '', automationName: '', managementArea: '', fteValue: undefined, createdAt: '', requester: user?.name || 'Manual', projectData: { currentPhaseId: workflowConfig[0]?.id || '1', phaseStatus: 'Não Iniciado', completedActivities: [] }, blocker: '', hasCost: false, dispatchCount: undefined, costValue: undefined });
  const handleTaskUpdate = async (
    updatedTask: Task,
    prepareDevOps?: (draft: Task) => Promise<{ task: Task; skipSync: boolean } | null>
  ) => {
    if (!user) return; 
    const cleanId = (updatedTask.id || '').trim();
    if (!cleanId) { 
      showToast('error', 'O número do chamado (ID) é obrigatório.', 'Campo Obrigatório');
      return; 
    } 
    const cleanSummary = (updatedTask.summary || '').trim();
    if (!cleanSummary) { 
      showToast('error', 'A descrição da solicitação é obrigatória.', 'Campo Obrigatório');
      return; 
    }

    if (updatedTask.estimatedTime && !isValidDurationString(updatedTask.estimatedTime)) {
      showToast('error', 'Formato de tempo estimado inválido (ex: 8h, 2d ou 02:30).', 'Formato Inválido');
      return;
    }

    if (updatedTask.actualTime && !isValidDurationString(updatedTask.actualTime)) {
      showToast('error', 'Formato de tempo real inválido (ex: 8h, 2d ou 02:30).', 'Formato Inválido');
      return;
    }

    const existingByCleanId = tasks.find(t => t.id.trim().toLowerCase() === cleanId.toLowerCase());
    const isCreating = editingTask
      ? (!editingTask.id || editingTask.id.trim() === '')
      : !existingByCleanId;
    const oldId = editingTask?.id ? editingTask.id.trim() : (existingByCleanId?.id?.trim() || '');

    // Verify duplicate ticket ID across all tasks
    const duplicate = tasks.find(t => 
      t.id.trim().toLowerCase() === cleanId.toLowerCase() &&
      (isCreating || t.id.trim().toLowerCase() !== oldId.toLowerCase())
    );

    if (duplicate) {
      showToast(
        'error',
        `O número de chamado (ID) "${cleanId}" já está cadastrado na demanda "${duplicate.summary}". Não é permitido duplicar o número de chamado. Por favor, informe um ID único.`,
        'Número de Chamado Repetido!'
      );
      console.warn(`Tentativa de cadastrar chamado com ID duplicado "${cleanId}". Operação bloqueada.`);
      return;
    }

    let finalTask = { ...updatedTask, id: cleanId, summary: cleanSummary }; 

    // Auto-populate UID ACLs when ADM assigns/edits a task for a provisioned Developer
    if (isAdmin) {
      if (finalTask.assignee) {
        const cleanAssignee = finalTask.assignee.trim().toLowerCase();
        const matchingMember = StorageService.getMembers().find(
          m =>
            m.uid &&
            ((m.linkedDevName && m.linkedDevName.trim().toLowerCase() === cleanAssignee) ||
              (m.name && m.name.trim().toLowerCase() === cleanAssignee))
        );
        const matchingDev = devs.find(d => d.name.trim().toLowerCase() === cleanAssignee && d.linkedUid);
        const targetUid = matchingMember?.uid || matchingDev?.linkedUid;
        if (targetUid) {
          finalTask.assignedUid = targetUid;
          finalTask.allowedUids = Array.from(new Set([...(finalTask.allowedUids || []), targetUid]));
        }
      }
    } else if (isCreating) {
      finalTask.assignedUid = user.id;
      finalTask.allowedUids = Array.from(new Set([...(finalTask.allowedUids || []), user.id]));
      finalTask.createdByUid = user.id;
    }

    // Set endDate if 100% complete
    const progress = calculateTaskProgress(finalTask, workflowConfig);
    if (progress === 100 && !finalTask.endDate) {
        finalTask.endDate = new Date().toISOString().split('T')[0];
    }

    const workspaceUid = user.workspaceOwnerUid || (isOwnerUser(user) ? NEXUS_OWNER_UID : user.id);
    const isLocalGuest = user.id.startsWith('guest-');
    let robotToCreate: Robot | undefined;

    if (!isCreating) { 
        const oldTask = tasks.find(t => t.id.trim().toLowerCase() === oldId.toLowerCase()) || tasks.find(t => t.id.trim().toLowerCase() === cleanId.toLowerCase()); 
        if (oldTask) { 
            const history = detectChanges(oldTask, finalTask, user); 
            if (history.length > 0 || oldTask.history !== undefined) {
                finalTask.history = [...normalizeTaskHistory(oldTask.history), ...history];
            }
            
            const isAutomation = finalTask.type === 'Nova Automação'; 
            const isDone = isCompletedStatus(finalTask.status); 
            const wasNotDone = !isCompletedStatus(oldTask.status); 
            
            if (isAutomation && isDone && wasNotDone) { 
                const robotName = finalTask.automationName || finalTask.summary; 
                if (!robots.some(r => r.name.toLowerCase() === robotName.toLowerCase()) && robotName) { 
                    robotToCreate = { id: `rpa-auto-${Date.now()}`, name: robotName, area: finalTask.managementArea || 'N/A', developer: finalTask.assignee || 'N/A', folder: finalTask.projectPath || 'N/A', owners: finalTask.requester || 'N/A', status: 'ATIVO', ticketNumber: finalTask.id, fte: finalTask.fteValue || 0 };
                    finalTask.history = [...normalizeTaskHistory(finalTask.history), { id: Math.random().toString(36).substr(2, 9), date: new Date().toISOString(), user: 'Sistema', action: `Robô '${robotName}' cadastrado automaticamente na base RPA.` }]; 
                } 
            } 
        } 
    } else { 
        finalTask.createdAt = new Date().toISOString();
        finalTask.history = [{ id: Math.random().toString(36).substr(2, 9), date: new Date().toISOString(), user: user.name, action: 'Tarefa criada manualmente' }]; 
    } 

    let skipSync = false;
    if (prepareDevOps) {
        const prepared = await prepareDevOps(finalTask);
        if (!prepared) return;
        finalTask = prepared.task;
        skipSync = prepared.skipSync;
    }
    try {
        const savedTasks = await StorageService.saveTask(finalTask, workspaceUid, oldId || undefined, isLocalGuest);
        setTasks(savedTasks);
    } catch (error) {
        console.error('Erro ao salvar demanda:', error);
        const code = (error as { code?: string })?.code;
        const message = code === 'permission-denied'
            ? 'Sua conta não tem permissão para gravar esta alteração.'
            : 'Não foi possível gravar a demanda. Tente novamente.';
        showToast('error', message, 'Erro ao salvar demanda');
        return;
    }

    offerQa(editingTask?.id ? editingTask : existingByCleanId, finalTask);
    setEditingTask(currentTask => currentTask === editingTask ? null : currentTask);

    if (robotToCreate) {
        const updatedRobots = [...StorageService.getRobots(), robotToCreate];
        setRobots(updatedRobots);
        StorageService.saveRobots(updatedRobots);
    }

    // Sync with sprints
    const { newSprints, changed } = syncTaskWithSprints(finalTask, StorageService.getSprints());
    if (changed) {
        setSprints(newSprints);
        StorageService.saveSprints(newSprints);
    }

    // Sync with Azure DevOps if linked
    if (!skipSync && finalTask.devopsFeatureId) {
        const config = StorageService.getDevOpsConfig();
        if (config.isActive && config.pat && config.organization && config.project) {
            const estHours = roundPlanningHours(parseDuration(finalTask.estimatedTime || '0h'));
            const actHours = roundPlanningHours(parseDuration(finalTask.actualTime || '0h'));

            const devopsUpdatePayload = JSON.stringify({
                organization: config.organization,
                project: config.project,
                pat: config.pat,
                id: finalTask.devopsFeatureId,
                title: finalTask.type === 'Nova Automação'
                    ? `N/A | ${finalTask.automationName?.trim() || finalTask.summary}`
                    : `${finalTask.id || 'N/A'} - ${finalTask.summary}`,
                status: finalTask.status,
                estimate: estHours,
                completed: actHours,
                ...(finalTask.startDate ? { startDate: finalTask.startDate } : {}),
                ...(finalTask.endDate ? { endDate: finalTask.endDate } : {}),
                ...(config.startDateField ? { startDateField: config.startDateField } : {}),
                ...(config.targetDateField ? { targetDateField: config.targetDateField } : {}),
                assignee: finalTask.assignee || undefined,
                iterationPath: finalTask.iterationPath || config.defaultIterationPath || undefined
            });

            const sendDevOpsUpdate = async (attempt = 0): Promise<Response> => {
                try {
                    return await fetch('/api/devops/update-task', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: devopsUpdatePayload
                    });
                } catch (err) {
                    if (attempt < 1) {
                        await new Promise(resolve => setTimeout(resolve, 400));
                        return sendDevOpsUpdate(attempt + 1);
                    }
                    throw err;
                }
            };

            sendDevOpsUpdate().then(async (res) => {
                const text = await res.text();
                let payload: any = null;
                try { payload = JSON.parse(text); } catch {}
                if (res.ok) {
                    console.log(`[DevOps Sync] Sincronização automática bem-sucedida para o ID: ${finalTask.devopsFeatureId}`);
                    if (payload?.warning) {
                        showToast('info', payload.warning, 'Aviso Azure DevOps');
                    }
                } else {
                    const errMsg = payload?.error || text || `HTTP ${res.status}`;
                    console.warn(`[DevOps Sync] Sincronização automática falhou:`, errMsg);
                    showToast('error', `Alteração salva no Nexus, mas falhou no Azure DevOps: ${errMsg}`, 'Falha no Azure DevOps');
                }
            }).catch(err => {
                console.warn(`[DevOps Sync] Falha de conexão na sincronização automática:`, err?.message || err);
                showToast('error', `Alteração salva no Nexus, mas houve erro de conexão ao sincronizar com o Azure DevOps.`, 'Falha no Azure DevOps');
            });
        }
    }

  };
  const handleTaskDelete = async (id: string) => { 
    if (window.confirm("Tem certeza que deseja excluir esta demanda definitivamente?")) { 
        const cleanId = String(id || '').trim();
        const cleanLower = cleanId.toLowerCase();

        // 1. Permanently delete from StorageService (records tombstone in deletedTaskIds, updates localStorage and memory)
        StorageService.deleteTask(cleanId, user?.id);

        // 2. Update React tasks state
        const newTasks = tasks.filter(t => String(t.id).trim().toLowerCase() !== cleanLower); 
        setTasks(newTasks); 

        // 3. Remove from sprints
        const newSprints = sprints.map(s => ({
            ...s,
            tasks: s.tasks.filter(st => String(st.taskId).trim().toLowerCase() !== cleanLower)
        }));
        setSprints(newSprints);
        StorageService.saveSprints(newSprints);
        
        // 4. Close modal
        setEditingTask(null); 

        // 5. Delete directly and thoroughly from Firestore (both user-scoped and global collections)
        try {
          await FirebaseService.deleteTask(cleanId, user?.id);
        } catch (err) {
          console.warn('Firebase deleteTask warning:', err);
        }

        // 6. Delete from server AI Agent disk store (nexus-store.json)
        try {
          await fetch(`/client/tasks/${encodeURIComponent(cleanId)}`, { method: 'DELETE' });
        } catch (e) {
          console.warn('Backend client deleteTask warning:', e);
        }

        // 7. Push updated task list and tombstones to /api/ai/sync
        try {
          await fetch('/api/ai/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              tasks: newTasks, 
              devs, 
              robots,
              deletedTaskIds: Array.from(StorageService.getDeletedTaskIds())
            })
          });
        } catch (e) {
          console.warn('Sync post-delete warning:', e);
        }

        showToast('success', `Demanda "${cleanId}" excluída permanentemente.`);
    } 
  };
  const handleResetData = async () => {
    try {
      // 1. Generate preventive safety snapshot before wiping
      BackupService.createSnapshot("Backup Preventivo Pré-Reset Geral", true);

      // 2. Wipe all collections from Firestore and in-memory storage
      await StorageService.resetEverything();

      // 3. Reset in-memory React states
      setTasks([]);
      setDevs([]);
      setRobots([]);
      setSprints([]);
      setWorkflowConfig(DEFAULT_WORKFLOW);
      setDocumentsConfig(DEFAULT_DOCS);

      return true;
    } catch (error: any) {
      console.error('Error during full reset:', error);
      throw error;
    }
  };
  const refreshUserAccess = async () => {
    if (!user) return;
    let baseUser: User = user;
    if (!user.id.startsWith('guest-')) {
      const reloaded = await FirebaseService.reloadCurrentUser();
      if (reloaded) {
        baseUser = reloaded;
      }
    }
    let memberDoc: WorkspaceMember | null = null;
    if (baseUser.id !== NEXUS_OWNER_UID && !baseUser.id.startsWith('guest-')) {
      memberDoc = await FirebaseService.fetchMyMemberRecord(NEXUS_OWNER_UID, baseUser.id);
    }
    const fresh = StorageService.resolveUserMembership(baseUser, memberDoc);
    StorageService.updateUser(fresh);
    setUser(fresh);
  };

  const isPowerBiRoute = window.location.hash.includes('powerbi-data');
  if (!user && !isPowerBiRoute) return <AuthPage onLogin={handleLogin} />;

  // Barrier 1: Mandatory First-Access Password Change BEFORE any data subscriptions/routes
  if (user && user.mustChangePassword && !isOwnerUser(user) && !isPowerBiRoute) {
    return (
      <ForcePasswordChangeScreen
        user={user}
        onPasswordChanged={(updatedMember) => {
          const fresh = StorageService.resolveUserMembership(user, updatedMember);
          StorageService.updateUser(fresh);
          setUser(fresh);
        }}
        onLogout={handleLogout}
      />
    );
  }

  // Barrier 2: Block pending and inactive accounts from accessing data or workspace
  if (user && !isOwnerUser(user) && (user.status === 'pending' || user.status === 'inactive') && !isPowerBiRoute) {
    return (
      <>
        <PendingAccessScreen
          user={user}
          onRefresh={refreshUserAccess}
          onLogout={handleLogout}
          onRequestHelp={() => setShowPendingHelpModal(true)}
        />
        <AccountHelpModal
          isOpen={showPendingHelpModal}
          onClose={() => setShowPendingHelpModal(false)}
          defaultEmail={user.email}
          defaultName={user.name}
        />
      </>
    );
  }

  const headerActions = (
    <div className="flex items-center gap-1.5 sm:gap-2 bg-dark-850/90 p-1 sm:p-1.5 rounded-2xl backdrop-blur-md border border-slate-800/90 shadow-lg shadow-black/20">
      {(isAdmin || userPermissions.actions.create) && (
        <Button 
          onClick={handleCreateTask} 
          variant="primary" 
          className="h-9 px-3 sm:px-3.5 text-xs font-bold gap-1.5 whitespace-nowrap shadow-sm shadow-indigo-950/50"
          title="Criar nova demanda ou chamado"
        >
          <IconPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" /> 
          <span className="hidden sm:inline">Nova Demanda</span>
          <span className="sm:hidden">+ Demanda</span>
        </Button>
      )}

      {isAdmin && <div className="w-px bg-slate-800 h-5 self-center hidden sm:block"></div>}

      {isAdmin && (
        <Button
          onClick={() => setIsUploadModalOpen(true)} 
          variant="success"
          className="h-9 px-2.5 sm:px-3 text-xs font-bold gap-1.5 whitespace-nowrap shadow-sm shadow-emerald-950/40"
          title="Subir Planilha Excel de Backup ou Demandas (.xlsx, .xls, .csv)"
        >
          <IconUpload className="w-3.5 h-3.5 text-white" /> 
          <span className="hidden md:inline">Importar Planilha</span>
          <span className="md:hidden">Upload</span>
        </Button>
      )}

      {(isAdmin || userPermissions.actions.export) && (
        <Button
          onClick={() => ExcelService.exportBackupExcel(visibleTasks, robots, devs)} 
          variant="secondary"
          className="hidden lg:inline-flex h-9 px-3 text-xs font-semibold gap-1.5 whitespace-nowrap"
          title="Exportar planilha Excel com demandas autorizadas"
        >
          <IconDownload className="w-3.5 h-3.5 text-slate-300" /> 
          <span>Exportar Excel</span>
        </Button>
      )}

      {isAdmin && (
        <Button 
          onClick={() => setIsManageDevsOpen(true)} 
          variant="ghost" 
          className="h-9 px-2.5 text-xs font-medium gap-1.5 text-slate-300 hover:text-white hover:bg-dark-800/80 border border-slate-800/80"
          title="Gerenciar lista de desenvolvedores da equipe"
        >
          <IconUsers className="w-3.5 h-3.5 text-indigo-400" /> Devs
        </Button>
      )}
    </div>
  );
  return (<HashRouter><Layout user={user || {id:'0',name:'Guest',email:''}} onLogout={handleLogout} onGoogleLogin={handleGoogleLoginDirect} headerContent={headerActions} onCreateTask={handleCreateTask} onOpenUpload={() => setIsUploadModalOpen(true)} onOpenManageDevs={() => setIsManageDevsOpen(true)} onOpenNotifications={() => setIsNotificationCenterOpen(true)} unreadNotificationsCount={unreadNotificationsCount} hasCriticalNotifications={hasCriticalNotifications}>{isUploadModalOpen && (
  <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4">
    <div className="bg-slate-900 p-5 sm:p-7 rounded-2xl border border-slate-700 max-w-2xl w-full shadow-2xl shadow-black/60 max-h-[92vh] overflow-y-auto custom-scrollbar">
      <div className="flex justify-between items-center mb-4 border-b border-slate-700 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-emerald-600/20 rounded-xl border border-emerald-500/30 text-emerald-400">
            <IconUpload className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-white">Importar Planilhas & Backups</h3>
            <p className="text-xs text-slate-400">Suporte a arquivos Excel (.xlsx, .xls) e CSV (.csv)</p>
          </div>
        </div>
        <button 
          onClick={() => { setIsUploadModalOpen(false); setExcelBackupPreview(null); setUploadFeedback(null); }} 
          className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-700/60 transition-colors"
        >
          ✕
        </button>
      </div>

      {/* Real-time Notification Banner */}
      {uploadFeedback && (
        <div className={`p-3.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 mb-4 animate-fade-in border ${
          uploadFeedback.type === 'success' 
            ? 'bg-emerald-950/80 border-emerald-500 text-emerald-300' 
            : uploadFeedback.type === 'error'
            ? 'bg-rose-950/80 border-rose-500 text-rose-300'
            : 'bg-indigo-950/80 border-indigo-500 text-indigo-300'
        }`}>
          {uploadFeedback.type === 'success' ? <IconCheck className="w-5 h-5 shrink-0 text-emerald-400" /> : <span className="text-base shrink-0">ℹ</span>}
          <span>{uploadFeedback.message}</span>
        </div>
      )}

      {/* Primary Section: Consolidated Backup Spreadsheet */}
      <div className="bg-gradient-to-r from-emerald-950/70 via-slate-900 to-slate-900 border-2 border-emerald-500/50 rounded-2xl p-4 sm:p-5 mb-5 space-y-4 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-emerald-600/20 text-emerald-400 rounded-xl border border-emerald-500/30 flex-shrink-0 mt-0.5">
              <IconShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-sm sm:text-base font-bold text-white">Planilha Consolidada (Auto Reconhecimento)</h4>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  .xlsx, .xls, .csv
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1">
                Reconhece automaticamente todas as colunas (ID, Resumo, Tipo, Status, Responsável, FTE, Robôs, etc.).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => ExcelService.downloadTemplateExcel()}
            className="text-[11px] text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1 underline whitespace-nowrap cursor-pointer shrink-0"
            title="Baixar planilha de exemplo com as colunas recomendadas"
          >
            <IconDownload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Baixar Modelo</span>
          </button>
        </div>

        {/* File Picker / Drag Drop Area */}
        {!excelBackupPreview ? (
          <div className="space-y-2">
            <div 
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const droppedFile = e.dataTransfer.files?.[0];
                if (droppedFile) handleSelectBackupExcel(droppedFile);
              }}
              className="border-2 border-dashed border-emerald-500/40 hover:border-emerald-400 rounded-xl p-5 text-center bg-slate-950/40 hover:bg-slate-950/60 transition-all cursor-pointer group"
              onClick={() => document.getElementById('excelBackupFileInput')?.click()}
            >
              <input 
                id="excelBackupFileInput"
                type="file" 
                accept=".xlsx, .xls, .csv" 
                disabled={isProcessingBackupExcel}
                onChange={(e) => handleSelectBackupExcel(e.target.files?.[0] || null)}
                className="hidden"
              />
              <IconUpload className="w-8 h-8 text-emerald-400 mx-auto mb-2 group-hover:scale-110 transition-transform" />
              <p className="text-xs sm:text-sm font-bold text-white">
                Clique para selecionar ou arraste sua planilha aqui
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Formatos aceitos: Microsoft Excel (.xlsx, .xls) ou CSV (.csv)
              </p>
            </div>

            {isProcessingBackupExcel && (
              <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-xl flex items-center justify-center gap-2 text-xs text-emerald-300 font-bold animate-pulse">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span>
                <span>Analisando e reconhecendo colunas da planilha...</span>
              </div>
            )}
          </div>
        ) : (
          /* Preview and Confirmation Box */
          <div className="bg-slate-950/80 border border-emerald-500/50 rounded-xl p-4 space-y-3.5 animate-fade-in">
            <div className="flex justify-between items-center border-b border-slate-700/60 pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
                <span className="text-xs sm:text-sm font-bold text-white truncate max-w-[320px]">
                  {excelBackupPreview.file.name}
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  ({Math.round(excelBackupPreview.file.size / 1024)} KB)
                </span>
              </div>
              <button 
                onClick={() => { setExcelBackupPreview(null); setBackupExcelFile(null); }}
                className="text-xs text-slate-400 hover:text-rose-400 font-semibold underline cursor-pointer"
              >
                Trocar arquivo
              </button>
            </div>

            {/* Badges Count */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-center">
              <div className="bg-slate-800/90 p-2.5 rounded-lg border border-slate-700">
                <span className="block text-[10px] text-slate-400 uppercase font-semibold">Total Demandas</span>
                <span className="text-lg font-bold text-white">{excelBackupPreview.stats.tasksCount}</span>
              </div>
              <div className="bg-rose-950/30 p-2.5 rounded-lg border border-rose-500/30">
                <span className="block text-[10px] text-rose-300 uppercase font-semibold">Incidentes</span>
                <span className="text-lg font-bold text-rose-400">{excelBackupPreview.stats.incidentsCount}</span>
              </div>
              <div className="bg-emerald-950/30 p-2.5 rounded-lg border border-emerald-500/30">
                <span className="block text-[10px] text-emerald-300 uppercase font-semibold">Melhorias</span>
                <span className="text-lg font-bold text-emerald-400">{excelBackupPreview.stats.improvementsCount}</span>
              </div>
              <div className="bg-indigo-950/30 p-2.5 rounded-lg border border-indigo-500/30">
                <span className="block text-[10px] text-indigo-300 uppercase font-semibold">Automações</span>
                <span className="text-lg font-bold text-indigo-400">{excelBackupPreview.stats.automationsCount}</span>
              </div>
              <div className="bg-cyan-950/30 p-2.5 rounded-lg border border-cyan-500/30">
                <span className="block text-[10px] text-cyan-300 uppercase font-semibold">Dem. Internas</span>
                <span className="text-lg font-bold text-cyan-400">{excelBackupPreview.stats.internalDemandsCount || 0}</span>
              </div>
              <div className="bg-slate-800/90 p-2.5 rounded-lg border border-slate-700">
                <span className="block text-[10px] text-slate-400 uppercase font-semibold">Devs Detectados</span>
                <span className="text-lg font-bold text-slate-200">{excelBackupPreview.stats.devsCount}</span>
              </div>
              <div className="bg-slate-800/90 p-2.5 rounded-lg border border-slate-700">
                <span className="block text-[10px] text-slate-400 uppercase font-semibold">Robôs RPA</span>
                <span className="text-lg font-bold text-slate-200">{excelBackupPreview.stats.robotsCount}</span>
              </div>
            </div>

            {/* Category Override Control */}
            <div className="bg-dark-900/90 p-3 rounded-xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <span className="text-xs text-slate-300 font-semibold flex items-center gap-1.5">
                <span className="text-base">🏷️</span> Categoria da Planilha:
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">Classificar todas como:</span>
                <select
                  className="bg-slate-800 text-xs font-semibold text-slate-100 rounded-lg px-2.5 py-1.5 border border-slate-700 outline-none focus:border-indigo-500 cursor-pointer"
                  onChange={(e) => {
                    const chosen = e.target.value as TaskType | 'auto';
                    if (!excelBackupPreview?.snapshot?.dataPayload?.TASKS) return;
                    let updatedTasks = [...excelBackupPreview.snapshot.dataPayload.TASKS];
                    if (chosen !== 'auto') {
                      updatedTasks = updatedTasks.map(t => ({ ...t, type: chosen }));
                    }
                    const newStats = {
                      ...excelBackupPreview.stats,
                      incidentsCount: updatedTasks.filter(t => t.type === 'Incidente').length,
                      improvementsCount: updatedTasks.filter(t => t.type === 'Melhoria').length,
                      automationsCount: updatedTasks.filter(t => t.type === 'Nova Automação').length,
                      schedulingsCount: updatedTasks.filter(t => t.type === 'Agendamento de Execução').length,
                      internalDemandsCount: updatedTasks.filter(t => t.type === 'Demanda Interna').length,
                    };
                    setExcelBackupPreview({
                      ...excelBackupPreview,
                      snapshot: {
                        ...excelBackupPreview.snapshot,
                        dataPayload: {
                          ...excelBackupPreview.snapshot.dataPayload,
                          TASKS: updatedTasks
                        }
                      },
                      stats: newStats
                    });
                  }}
                  defaultValue="auto"
                >
                  <option value="auto">Detecção Automática (Recomendado)</option>
                  <option value="Melhoria">Forçar todas como Melhoria</option>
                  <option value="Nova Automação">Forçar todas como Nova Automação</option>
                  <option value="Incidente">Forçar todas como Incidente</option>
                  <option value="Agendamento de Execução">Forçar todas como Agendamento de Execução</option>
                  <option value="Demanda Interna">Forçar todas como Demanda Interna</option>
                </select>
              </div>
            </div>

            {/* Visual Sample Preview Table */}
            {excelBackupPreview.snapshot?.dataPayload?.TASKS?.length > 0 && (
              <div className="bg-slate-900/90 border border-slate-700/80 rounded-xl p-3 space-y-2">
                <div className="flex justify-between items-center text-[11px] text-slate-300">
                  <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <IconCheck className="w-3.5 h-3.5" /> Prévia dos Registros Reconhecidos:
                  </span>
                  <span className="text-slate-400 font-mono text-[10px]">
                    Mostrando até 6 de {excelBackupPreview.stats.tasksCount} demandas
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead>
                      <tr className="text-slate-400 border-b border-slate-800">
                        <th className="pb-1.5 pr-2">ID</th>
                        <th className="pb-1.5 px-2">Tipo</th>
                        <th className="pb-1.5 px-2">Resumo</th>
                        <th className="pb-1.5 px-2">Status</th>
                        <th className="pb-1.5 pl-2">Responsável</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-slate-200">
                      {excelBackupPreview.snapshot.dataPayload.TASKS.slice(0, 6).map((t: any, i: number) => (
                        <tr key={t.id || i} className="hover:bg-slate-800/40">
                          <td className="py-1.5 pr-2 font-mono text-indigo-300 font-bold whitespace-nowrap">{t.id}</td>
                          <td className="py-1.5 px-2 whitespace-nowrap">
                            <select
                              value={t.type}
                              onChange={(e) => {
                                const newType = e.target.value as TaskType;
                                const updatedTasks = excelBackupPreview.snapshot.dataPayload.TASKS.map((task: any, idx: number) => 
                                  (task.id === t.id || idx === i) ? { ...task, type: newType } : task
                                );
                                const newStats = {
                                  ...excelBackupPreview.stats,
                                  incidentsCount: updatedTasks.filter((task: any) => task.type === 'Incidente').length,
                                  improvementsCount: updatedTasks.filter((task: any) => task.type === 'Melhoria').length,
                                  automationsCount: updatedTasks.filter((task: any) => task.type === 'Nova Automação').length,
                                  schedulingsCount: updatedTasks.filter((task: any) => task.type === 'Agendamento de Execução').length,
                                  internalDemandsCount: updatedTasks.filter((task: any) => task.type === 'Demanda Interna').length,
                                };
                                setExcelBackupPreview({
                                  ...excelBackupPreview,
                                  snapshot: {
                                    ...excelBackupPreview.snapshot,
                                    dataPayload: {
                                      ...excelBackupPreview.snapshot.dataPayload,
                                      TASKS: updatedTasks
                                    }
                                  },
                                  stats: newStats
                                });
                              }}
                              className={`text-[10px] font-bold rounded px-1.5 py-0.5 border outline-none cursor-pointer ${
                                t.type === 'Melhoria'
                                  ? 'bg-emerald-950/80 text-emerald-300 border-emerald-600/50'
                                  : t.type === 'Nova Automação'
                                  ? 'bg-indigo-950/80 text-indigo-300 border-indigo-600/50'
                                  : t.type === 'Agendamento de Execução'
                                  ? 'bg-amber-950/80 text-amber-300 border-amber-600/50'
                                  : t.type === 'Demanda Interna'
                                  ? 'bg-cyan-950/80 text-cyan-300 border-cyan-600/50'
                                  : 'bg-rose-950/80 text-rose-300 border-rose-600/50'
                              }`}
                            >
                              <option value="Melhoria">Melhoria</option>
                              <option value="Nova Automação">Nova Automação</option>
                              <option value="Incidente">Incidente</option>
                              <option value="Agendamento de Execução">Agendamento de Execução</option>
                              <option value="Demanda Interna">Demanda Interna</option>
                            </select>
                          </td>
                          <td className="py-1.5 px-2 truncate max-w-[200px]" title={t.summary}>{t.summary}</td>
                          <td className="py-1.5 px-2 whitespace-nowrap"><span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300">{t.status}</span></td>
                          <td className="py-1.5 pl-2 text-slate-400 whitespace-nowrap">{t.assignee || 'Sem Dev'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Button 
                onClick={() => handleApplyExcelBackup('replace')} 
                className="flex-1 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 shadow-lg shadow-emerald-950/50 cursor-pointer active:scale-95 transition-all"
              >
                ✔ Substituir Banco ({excelBackupPreview.stats.tasksCount} demandas)
              </Button>
              <Button 
                onClick={() => handleApplyExcelBackup('merge')} 
                variant="secondary"
                className="flex-1 text-xs font-semibold py-2.5 cursor-pointer active:scale-95 transition-all"
              >
                ➕ Mesclar com Existentes
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Quick Fix helper for recently miscategorized demands */}
      {tasks.some(t => t.type === 'Nova Automação') && (
        <div className="bg-amber-950/30 border border-amber-500/40 rounded-xl p-3 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-md">
          <div className="flex items-start sm:items-center gap-2.5">
            <span className="text-amber-400 font-bold text-base shrink-0 mt-0.5 sm:mt-0">💡</span>
            <div>
              <span className="text-amber-200 font-semibold block">
                Subiu demandas que foram para "Nova Automação" por engano?
              </span>
              <span className="text-amber-300/80 text-[11px]">
                Você pode converter as últimas demandas cadastradas diretamente para "Melhoria" com um clique.
              </span>
            </div>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              const autoTasks = tasks.filter(t => t.type === 'Nova Automação');
              if (autoTasks.length === 0) return;
              const countToConvert = Math.min(autoTasks.length, 9);
              const lastAutoTasks = autoTasks.slice(-countToConvert);
              const lastIds = new Set(lastAutoTasks.map(t => t.id));
              const updatedTasks = tasks.map(t => lastIds.has(t.id) ? { ...t, type: 'Melhoria' as TaskType } : t);
              setTasks(updatedTasks);
              StorageService.saveTasks(updatedTasks);
              setUploadFeedback({
                type: 'success',
                message: `✔ ${countToConvert} demandas convertidas com sucesso para "Melhoria"!`
              });
            }}
            className="text-[11px] py-1.5 px-3 font-bold whitespace-nowrap bg-amber-600 hover:bg-amber-500 text-white border-0 shadow-md shrink-0 cursor-pointer"
          >
            Converter últimas {Math.min(tasks.filter(t => t.type === 'Nova Automação').length, 9)} para Melhoria
          </Button>
        </div>
      )}

      <div className="flex items-center gap-3 mb-4">
        <div className="h-px bg-slate-700 flex-1"></div>
        <span className="text-xs text-slate-400 font-medium">Ou importar planilhas por tipo individual:</span>
        <div className="h-px bg-slate-700 flex-1"></div>
      </div>

      <div className="space-y-3">
        {[
          { type: 'Melhoria' as TaskType, desc: 'Evolutivas, melhorias em robôs/processos e novas features', badgeColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30' },
          { type: 'Nova Automação' as TaskType, desc: 'Projetos de criação e implantação de novos robôs RPA', badgeColor: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/30' },
          { type: 'Incidente' as TaskType, desc: 'Chamados técnicos, erros, falhas e correções', badgeColor: 'text-rose-400 bg-rose-500/10 border-rose-500/30' },
          { type: 'Agendamento de Execução' as TaskType, desc: 'Agendamentos e disparos periódicos de robôs e rotinas', badgeColor: 'text-amber-400 bg-amber-500/10 border-amber-500/30' },
          { type: 'Demanda Interna' as TaskType, desc: 'Atividades internas da equipe, governança, documentação e suporte interno', badgeColor: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30' }
        ].map(({ type, desc, badgeColor }) => (
          <div key={type} className="flex flex-col sm:flex-row sm:items-end gap-2 sm:gap-3 bg-slate-900/50 p-3 rounded-xl border border-slate-700/60">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <label className="text-xs font-bold text-slate-200">{type}</label>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badgeColor}`}>
                  {type}
                </span>
                {uploadFiles[type] && (
                  <span className="text-[10px] text-emerald-400 font-semibold truncate max-w-[180px]">
                    ✔ {uploadFiles[type]?.name}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mb-1.5">{desc}</p>
              <input 
                type="file" 
                accept=".xlsx, .xls, .csv" 
                onChange={(e) => setUploadFiles({...uploadFiles, [type]: e.target.files?.[0] || null})} 
                className="block w-full text-xs text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-700 file:text-white hover:file:bg-slate-600 cursor-pointer border border-slate-600 rounded-lg" 
              />
            </div>
            <Button 
              onClick={() => handleProcessSingleUpload(type)} 
              disabled={!uploadFiles[type]} 
              className={`h-8 sm:h-9 text-xs whitespace-nowrap self-end sm:self-auto cursor-pointer ${
                type === 'Melhoria' ? 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold' : ''
              }`} 
              variant={type === 'Melhoria' ? 'primary' : 'secondary'}
            >
              Processar {type}
            </Button>
          </div>
        ))}
      </div>

      <div className="mt-5 flex justify-between items-center border-t border-slate-700 pt-3">
        <Button variant="secondary" onClick={() => { setIsUploadModalOpen(false); setExcelBackupPreview(null); setUploadFeedback(null); }}>
          Fechar
        </Button>
        <Button 
          onClick={handleProcessAllUploads} 
          disabled={!Object.values(uploadFiles).some(f => f !== null)}
          className="text-xs cursor-pointer"
        >
          Processar Todos os Tipos
        </Button>
      </div>
    </div>
  </div>
)}
{qaTask && <QaMeetingDialog task={qaTask} devs={devs} close={() => setQaTask(null)} />}
{editingTask && (
  <TaskModal onScheduleQa={setQaTask}
    task={editingTask} 
    developers={devs} 
    allTasks={visibleTasks} 
    workflowConfig={workflowConfig} 
    onClose={() => setEditingTask(null)} 
    onSave={handleTaskUpdate} 
    onDelete={handleTaskDelete}
    onOpenManageDevs={() => setIsManageDevsOpen(true)}
    canEdit={isAdmin || userPermissions.actions.edit}
    canDelete={isAdmin}
  />
)}
{appToast && (
  <div 
    className="fixed top-5 right-5 z-[100] max-w-md w-full animate-fade-in p-4 rounded-2xl shadow-2xl backdrop-blur-md border flex items-start gap-3 transition-all"
    style={{
      backgroundColor: appToast.type === 'error' ? 'rgba(69, 10, 10, 0.95)' : appToast.type === 'success' ? 'rgba(6, 78, 59, 0.95)' : 'rgba(15, 23, 42, 0.95)',
      borderColor: appToast.type === 'error' ? 'rgba(239, 68, 68, 0.8)' : appToast.type === 'success' ? 'rgba(16, 185, 129, 0.8)' : 'rgba(99, 102, 241, 0.8)',
    }}
    role="alert"
  >
    <span className="text-xl shrink-0 mt-0.5">
      {appToast.type === 'error' ? '⚠️' : appToast.type === 'success' ? '✅' : 'ℹ️'}
    </span>
    <div className="flex-1 min-w-0">
      {appToast.title && (
        <h4 className="font-bold text-sm text-white leading-snug">
          {appToast.title}
        </h4>
      )}
      <p className="text-xs text-slate-200 mt-0.5 leading-relaxed">
        {appToast.message}
      </p>
    </div>
    <button 
      type="button" 
      onClick={() => setAppToast(null)}
      className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
      aria-label="Fechar notificação"
    >
      ✕
    </button>
  </div>
)}
<DeveloperManagementModal
  isOpen={isManageDevsOpen}
  onClose={() => setIsManageDevsOpen(false)}
  developers={devs}
  tasks={tasks}
  onAddDev={handleAddDev}
  onEditDev={handleEditDev}
  onDeleteDev={handleDeleteDev}
/>
<NotificationCenter
  isOpen={isNotificationCenterOpen}
  onClose={() => setIsNotificationCenterOpen(false)}
  tasks={visibleTasks}
  user={user || { id: '0', name: 'Usuário', email: '' }}
  onEditTask={setEditingTask}
  readNotificationIds={readNotificationIds}
  onMarkAsRead={handleMarkNotificationAsRead}
  onMarkAllAsRead={handleMarkAllNotificationsAsRead}
/>
<AIAgentApiModal
  isOpen={isAIAgentApiModalOpen}
  onClose={() => setIsAIAgentApiModalOpen(false)}
  onRefreshData={syncFromAIAgentStore}
/>
{(() => {
  const canAccessModule = (moduleKey: keyof UserPermissions['modules']): boolean =>
    isAdmin || Boolean(userPermissions.modules?.[moduleKey]);

  const moduleRoutes: Array<{ key: keyof UserPermissions['modules']; path: string }> = [
    { key: 'dashboard', path: '/' },
    { key: 'list', path: '/list' },
    { key: 'kanban', path: '/kanban' },
    { key: 'projects', path: '/projects' },
    { key: 'esteira', path: '/esteira' },
    { key: 'sprints', path: '/sprints' },
    { key: 'projectReport', path: '/project-report' },
    { key: 'gantt', path: '/gantt' },
    { key: 'robots', path: '/robots' },
    { key: 'totem', path: '/totem' },
    { key: 'reports', path: '/reports' }
  ];

  const defaultAllowedPath = isAdmin
    ? '/'
    : moduleRoutes.find(r => Boolean(userPermissions.modules?.[r.key]))?.path || '/profile';

  return (
    <Routes>
      <Route path="/" element={canAccessModule('dashboard') ? <DashboardChoice tasks={visibleTasks} phases={workflowConfig} progress={calculateTaskProgress} edit={setEditingTask} reports={canAccessModule('reports')}><DashboardView tasks={visibleTasks} devs={devs} onEditTask={setEditingTask} onUpdateTask={handleTaskUpdate} onOpenUpload={() => setIsUploadModalOpen(true)} onCreateTask={handleCreateTask} onOpenNotifications={() => setIsNotificationCenterOpen(true)} user={user!} /></DashboardChoice> : <Navigate to={defaultAllowedPath} replace />} />
      <Route path="/projects" element={canAccessModule('projects') ? <ProjectFlowView offerQa={offerQa} tasks={visibleTasks} setTasks={setTasks} devs={devs} onEditTask={setEditingTask} user={user!} workflowConfig={workflowConfig} setWorkflowConfig={setWorkflowConfig} sprints={sprints} setSprints={setSprints} syncTaskWithSprints={syncTaskWithSprints} showToast={showToast} /> : <Navigate to={defaultAllowedPath} replace />} />
      <Route path="/esteira" element={canAccessModule('esteira') ? <DocumentPipelineView tasks={visibleTasks} setTasks={setTasks} devs={devs} documentsConfig={documentsConfig} setDocumentsConfig={setDocumentsConfig} user={user!} /> : <Navigate to={defaultAllowedPath} replace />} />
      <Route path="/sprints" element={canAccessModule('sprints') ? <SprintsView tasks={visibleTasks} setTasks={setTasks} sprints={sprints} setSprints={setSprints} devs={devs} user={user!} onEditTask={setEditingTask} showToast={showToast} /> : <Navigate to={defaultAllowedPath} replace />} />
      <Route path="/project-report" element={canAccessModule('projectReport') ? <ProjectReportView tasks={visibleTasks} workflowConfig={workflowConfig} devs={devs} sprints={sprints} /> : <Navigate to={defaultAllowedPath} replace />} />
      <Route path="/kanban" element={canAccessModule('kanban') ? <KanbanView tasks={visibleTasks} setTasks={setTasks} devs={devs} onEditTask={setEditingTask} user={user!} /> : <Navigate to={defaultAllowedPath} replace />} />
      <Route path="/list" element={canAccessModule('list') ? <ListView tasks={visibleTasks} setTasks={setTasks} devs={devs} onEditTask={setEditingTask} user={user!} sprints={sprints} setSprints={setSprints} showToast={showToast} /> : <Navigate to={defaultAllowedPath} replace />} />
      <Route path="/gantt" element={canAccessModule('gantt') ? <GanttView tasks={visibleTasks} devs={devs} onEditTask={setEditingTask} onUpdateTask={handleTaskUpdate} /> : <Navigate to={defaultAllowedPath} replace />} />
      <Route path="/robots" element={canAccessModule('robots') ? <RobotManagementView robots={robots} setRobots={setRobots} /> : <Navigate to={defaultAllowedPath} replace />} />
      <Route path="/totem" element={canAccessModule('totem') ? <AutomationTotemView tasks={visibleTasks} setTasks={setTasks} robots={robots} /> : <Navigate to={defaultAllowedPath} replace />} />
      <Route path="/reports" element={canAccessModule('reports') ? <ReportsView tasks={visibleTasks} devs={devs} robots={robots} workflowConfig={workflowConfig} docsConfig={documentsConfig} onEditTask={setEditingTask} onCreateTask={handleCreateTask} onUpdateTask={handleTaskUpdate} /> : <Navigate to={defaultAllowedPath} replace />} />
      <Route path="/admin" element={isAdmin ? <AdminUserManagementView currentUser={user!} tasks={tasks} devs={devs} onMembersUpdated={refreshUserAccess} /> : <Navigate to={defaultAllowedPath} replace />} />
      <Route path="/profile" element={<UserProfile user={user!} setUser={setUser} onResetData={handleResetData} onOpenAIAgentApi={() => setIsAIAgentApiModalOpen(true)} tasks={visibleTasks} setTasks={setTasks} sprints={sprints} setSprints={setSprints} showToast={showToast} />} />
      <Route path="/powerbi-data" element={<PowerBIDataView />} />
      <Route path="*" element={<Navigate to={defaultAllowedPath} replace />} />
    </Routes>
  );
})()}
</Layout></HashRouter>);
}
