import { 
  Task, 
  Developer, 
  User, 
  WorkflowPhase, 
  Robot, 
  DocumentConfig, 
  Sprint, 
  SprintTask,
  HistoryEntry,
  normalizeTaskHistory,
  getTaskSprintId,
  DevOpsConfig, 
  WorkspaceMember,
  UserRole,
  UserStatus,
  UserPermissions,
  AccountRecoveryRequest,
  NEXUS_OWNER_UID,
  DEFAULT_ADM_PERMISSIONS,
  DEFAULT_COLLABORATOR_PERMISSIONS,
  normalizeStatus, 
  normalizeTaskType,
  parseDuration,
  isTerminalStatus
} from '../types';
import { BackupService } from './backupService';
import { FirebaseService, auth } from './firebase';
import {
  collectRegisteredIterationPaths,
  convertLegacySprintNameToDevOps,
  extractDevOpsProjectPrefix,
  normalizeIterationPath,
  upsertDevOpsSprintInList
} from './sprintUtils';

// Confirmed owner identity for Nexus ADM (authoritative UID: pM6ApHmKYfW2nMFRmUFGCtfjCEx1)
export const OWNER_UID = NEXUS_OWNER_UID;
// Maintain OWNER_EMAIL alias for backward-compatibility with display badges
export const OWNER_EMAIL = 'paulo.mmartinio@gmail.com';

// Security Helper: verify if user is the immutable root workspace owner
export const isOwnerUser = (user?: User | null): boolean => {
  if (!user || !user.id) return false;
  return user.id === NEXUS_OWNER_UID;
};

// Security Helper: verify if user is confirmed ADM (Owner or active delegated ADM)
export const isUserAdmin = (user?: User | null): boolean => {
  if (!user || !user.id) return false;
  if (user.id === NEXUS_OWNER_UID) return true;
  return user.role === 'ADM' && user.status === 'active';
};

// Security Helper: verify if a task is authorized for a specific user
export const isTaskAuthorized = (task: Task, user?: User | null): boolean => {
  if (!user || !user.id) return false;
  if (user.mustChangePassword && !isOwnerUser(user)) return false;
  if (!isOwnerUser(user) && user.status && user.status !== 'active') return false;
  if (isUserAdmin(user)) return true;

  const targetUserId = String(user.id).trim();
  if (!targetUserId) return false;

  // 1. Direct assigned UID
  if (task.assignedUid && task.assignedUid === targetUserId) return true;

  // 2. Explicitly authorized UIDs array
  if (Array.isArray(task.allowedUids) && task.allowedUids.includes(targetUserId)) return true;

  // 3. User's explicit authorized demands list
  if (Array.isArray(user.assignedTaskIds) && user.assignedTaskIds.includes(task.id)) return true;

  return false;
};

// Resolve effective permissions for a user
export const getUserPermissions = (user?: User | null): UserPermissions => {
  if (!user) return DEFAULT_COLLABORATOR_PERMISSIONS;
  if (isUserAdmin(user)) return DEFAULT_ADM_PERMISSIONS;
  return user.permissions || DEFAULT_COLLABORATOR_PERMISSIONS;
};

// Purge all legacy localStorage data so that nothing is read from or saved to client disk
try {
  const legacyKeys = [
    'nexus_tasks_v2',
    'nexus_devs_v2',
    'nexus_robots_v1',
    'nexus_sprints_v1',
    'nexus_workflow_config_v4',
    'nexus_docs_config_v1',
    'nexus_devops_config_v1',
    'nexus_users_registry',
    'nexus_backup_snapshots_v1',
    'nexus_tasks',
    'nexus_devs'
  ];
  legacyKeys.forEach(k => localStorage.removeItem(k));
} catch (e) {
  console.warn('Error purging legacy localStorage:', e);
}

// Safe persistent workspace cache key for seamless offline & reload survival
const WORKSPACE_CACHE_KEY = 'nexus_workspace_cache_v4';
const MEMBERS_PERSISTENT_KEY = 'nexus_workspace_members_v2';

interface WorkspaceCachePayload {
  tasks: Task[];
  devs: Developer[];
  robots: Robot[];
  sprints: Sprint[];
  workflow: WorkflowPhase[];
  docs: DocumentConfig[];
  devops: DevOpsConfig;
  user: User | null;
  apiKey: string | null;
  members?: WorkspaceMember[];
}

const loadLocalCache = (): WorkspaceCachePayload | null => {
  try {
    const raw = localStorage.getItem(WORKSPACE_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    console.warn('Could not read workspace cache:', e);
    return null;
  }
};

const saveLocalCache = (requirePersistence = false) => {
  try {
    const payload: WorkspaceCachePayload = {
      tasks: inMemoryTasks,
      devs: inMemoryDevs,
      robots: inMemoryRobots,
      sprints: inMemorySprints,
      workflow: inMemoryWorkflow,
      docs: inMemoryDocs,
      devops: inMemoryDevOps,
      user: inMemoryUser,
      apiKey: inMemoryApiKey,
      members: inMemoryMembers
    };
    localStorage.setItem(WORKSPACE_CACHE_KEY, JSON.stringify(payload));
  } catch (e) {
    if (requirePersistence) throw e;
    console.warn('Could not save workspace cache:', e);
  }
};

// Initialize from local cache if present
const initialCache = loadLocalCache();
let currentUserId: string | null = initialCache?.user?.id || null;
let inMemoryTasks: Task[] = initialCache?.tasks || [];
let inMemoryDevs: Developer[] = initialCache?.devs || [];
const DEVOPS_PERSISTENT_KEY = 'nexus_devops_config_saved_v2';

const getSavedDevOpsConfig = (): DevOpsConfig => {
  try {
    const raw = localStorage.getItem(DEVOPS_PERSISTENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          organization: parsed.organization || '',
          project: parsed.project || '',
          pat: parsed.pat || '',
          isActive: Boolean(parsed.isActive),
          defaultIterationPath: parsed.defaultIterationPath || '',
          ...(Array.isArray(parsed.registeredIterationPaths)
            ? { registeredIterationPaths: parsed.registeredIterationPaths.map(String).filter(Boolean) }
            : {}),
          ...(parsed.startDateField !== undefined ? { startDateField: String(parsed.startDateField || '') } : {}),
          ...(parsed.targetDateField !== undefined ? { targetDateField: String(parsed.targetDateField || '') } : {}),
          ...(Array.isArray(parsed.verifiedTaskFields) ? { verifiedTaskFields: parsed.verifiedTaskFields.map(String) } : {})
        };
      }
    }
  } catch (e) {
    console.warn('Error reading persistent DevOps config:', e);
  }
  return initialCache?.devops || { organization: '', project: '', pat: '', isActive: false, defaultIterationPath: '' };
};

const DELETED_TASKS_KEY = 'nexus_deleted_task_ids_v2';

const getStoredDeletedTaskIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DELETED_TASKS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        return new Set(arr.map(id => String(id).trim().toLowerCase()));
      }
    }
  } catch (e) {
    console.warn('Error reading deleted task IDs:', e);
  }
  return new Set();
};

let inMemoryDeletedTaskIds: Set<string> = getStoredDeletedTaskIds();

const saveDeletedTaskIds = () => {
  try {
    localStorage.setItem(DELETED_TASKS_KEY, JSON.stringify(Array.from(inMemoryDeletedTaskIds)));
  } catch (e) {
    console.warn('Error saving deleted task IDs:', e);
  }
};

// Filter out deleted tasks from cache
if (inMemoryTasks.length > 0 && inMemoryDeletedTaskIds.size > 0) {
  inMemoryTasks = inMemoryTasks.filter(t => !inMemoryDeletedTaskIds.has(String(t.id).trim().toLowerCase()));
}

let inMemoryRobots: Robot[] = initialCache?.robots || [];
let inMemorySprints: Sprint[] = initialCache?.sprints || [];

const WORKFLOW_PERSISTENT_KEY = 'nexus_workflow_phases_saved_v2';
const DOCUMENTS_PERSISTENT_KEY = 'nexus_documents_config_saved_v2';

const getSavedWorkflowConfig = (): WorkflowPhase[] => {
  try {
    const raw = localStorage.getItem(WORKFLOW_PERSISTENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Error reading persistent workflow config:', e);
  }
  if (initialCache?.workflow && Array.isArray(initialCache.workflow) && initialCache.workflow.length > 0) {
    return initialCache.workflow;
  }
  return [];
};

const getSavedDocumentsConfig = (): DocumentConfig[] => {
  try {
    const raw = localStorage.getItem(DOCUMENTS_PERSISTENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Error reading persistent documents config:', e);
  }
  if (initialCache?.docs && Array.isArray(initialCache.docs) && initialCache.docs.length > 0) {
    return initialCache.docs;
  }
  return [];
};

let inMemoryWorkflow: WorkflowPhase[] = getSavedWorkflowConfig();
let inMemoryDocs: DocumentConfig[] = getSavedDocumentsConfig();
let inMemoryDevOps: DevOpsConfig = getSavedDevOpsConfig();
let inMemoryUser: User | null = initialCache?.user || null;
let inMemoryApiKey: string | null = initialCache?.apiKey || null;

const RECOVERY_PERSISTENT_KEY = 'nexus_recovery_requests';

const getInitialMembers = (): WorkspaceMember[] => {
  try {
    const raw = localStorage.getItem(MEMBERS_PERSISTENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  if (initialCache?.members && Array.isArray(initialCache.members)) {
    return initialCache.members;
  }
  return [
    {
      id: 'member_owner_paulo',
      uid: NEXUS_OWNER_UID,
      email: 'paulo.mmartinio@gmail.com',
      name: 'Paulo Martinio (Proprietário)',
      role: 'ADM',
      status: 'active',
      permissions: DEFAULT_ADM_PERMISSIONS,
      assignedTaskIds: [],
      workspaceOwnerUid: NEXUS_OWNER_UID,
      invitedAt: new Date().toISOString()
    }
  ];
};

let inMemoryMembers: WorkspaceMember[] = getInitialMembers();
let inMemoryRecoveryRequests: AccountRecoveryRequest[] = [];

export const StorageService = {
  // --- Workspace Members & Roles ---
  getMembers: (): WorkspaceMember[] => {
    return inMemoryMembers;
  },

  setMembersInMemory: (members: WorkspaceMember[]) => {
    inMemoryMembers = members;
    try {
      localStorage.setItem(MEMBERS_PERSISTENT_KEY, JSON.stringify(members));
    } catch {}
    saveLocalCache();
  },

  saveMember: (member: WorkspaceMember, ownerUid?: string) => {
    const cleanEmail = member.email.trim().toLowerCase();
    const existingIdx = inMemoryMembers.findIndex(m => 
      (m.id && m.id === member.id) || 
      (m.email && m.email.trim().toLowerCase() === cleanEmail) ||
      (member.uid && m.uid && m.uid === member.uid)
    );

    let updatedList: WorkspaceMember[];
    if (existingIdx >= 0) {
      updatedList = [...inMemoryMembers];
      updatedList[existingIdx] = { ...updatedList[existingIdx], ...member };
    } else {
      updatedList = [...inMemoryMembers, member];
    }

    inMemoryMembers = updatedList;
    try {
      localStorage.setItem(MEMBERS_PERSISTENT_KEY, JSON.stringify(updatedList));
    } catch {}
    saveLocalCache();

    const targetOwner = ownerUid || NEXUS_OWNER_UID;
    FirebaseService.saveMember(targetOwner, member).catch(e => console.warn('Firebase saveMember error:', e));
  },

  saveMemberAsync: async (member: WorkspaceMember, ownerUid?: string): Promise<WorkspaceMember> => {
    const targetOwner = ownerUid || NEXUS_OWNER_UID;
    const saved = await FirebaseService.saveMember(targetOwner, member);

    const cleanEmail = saved.email.trim().toLowerCase();
    const existingIdx = inMemoryMembers.findIndex(m =>
      (m.id && m.id === member.id) ||
      (m.id && m.id === saved.id) ||
      (m.email && m.email.trim().toLowerCase() === cleanEmail) ||
      (saved.uid && m.uid && m.uid === saved.uid)
    );

    let updatedList: WorkspaceMember[];
    if (existingIdx >= 0) {
      updatedList = [...inMemoryMembers];
      updatedList[existingIdx] = { ...updatedList[existingIdx], ...saved };
    } else {
      updatedList = [...inMemoryMembers, saved];
    }

    inMemoryMembers = updatedList;
    try {
      localStorage.setItem(MEMBERS_PERSISTENT_KEY, JSON.stringify(updatedList));
    } catch {}
    saveLocalCache();
    return saved;
  },

  deleteMember: (memberId: string, ownerUid?: string) => {
    const updated = inMemoryMembers.filter(m => m.id !== memberId && m.email !== memberId);
    inMemoryMembers = updated;
    try {
      localStorage.setItem(MEMBERS_PERSISTENT_KEY, JSON.stringify(updated));
    } catch {}
    saveLocalCache();

    const targetOwner = ownerUid || NEXUS_OWNER_UID;
    FirebaseService.deleteMember(targetOwner, memberId).catch(e => console.warn('Firebase deleteMember error:', e));
  },

  deleteMemberAsync: async (memberId: string, ownerUid?: string): Promise<void> => {
    const targetOwner = ownerUid || NEXUS_OWNER_UID;
    await FirebaseService.deleteMember(targetOwner, memberId);
    const updated = inMemoryMembers.filter(m => m.id !== memberId && m.uid !== memberId && m.email !== memberId);
    inMemoryMembers = updated;
    try {
      localStorage.setItem(MEMBERS_PERSISTENT_KEY, JSON.stringify(updated));
    } catch {}
    saveLocalCache();
  },

  getMemberByEmail: (email: string): WorkspaceMember | null => {
    if (!email) return null;
    const clean = email.trim().toLowerCase();
    return inMemoryMembers.find(m => m.email.trim().toLowerCase() === clean) || null;
  },

  getMemberByUid: (uid: string): WorkspaceMember | null => {
    if (!uid) return null;
    return inMemoryMembers.find(m => m.uid === uid || m.id === uid) || null;
  },

  resolveUserMembership: (rawUser: User, explicitMember?: WorkspaceMember | null): User => {
    if (!rawUser) return rawUser;

    // 1. Root Workspace Owner verified by exact immutable UID
    if (rawUser.id === NEXUS_OWNER_UID) {
      return {
        ...rawUser,
        role: 'ADM',
        status: 'active',
        permissions: DEFAULT_ADM_PERMISSIONS,
        assignedTaskIds: [],
        workspaceOwnerUid: NEXUS_OWNER_UID,
        mustChangePassword: false
      };
    }

    // 2. Guest demo mode
    const cleanEmail = (rawUser.email || '').trim().toLowerCase();
    if (rawUser.id.startsWith('guest-') || cleanEmail.includes('convidado')) {
      return {
        ...rawUser,
        role: 'Colaborador',
        status: 'active',
        permissions: DEFAULT_COLLABORATOR_PERMISSIONS,
        assignedTaskIds: [],
        workspaceOwnerUid: NEXUS_OWNER_UID,
        mustChangePassword: false
      };
    }

    // 3. Match against canonical member doc from Firestore (explicitMember) or memory by UID
    const memberByUid = explicitMember || (rawUser.id ? StorageService.getMemberByUid(rawUser.id) : null);
    if (memberByUid) {
      const mustChange = Boolean(memberByUid.mustChangePassword === true);
      const pendingReason =
        memberByUid.status === 'inactive'
          ? 'INACTIVE'
          : mustChange
          ? 'MUST_CHANGE_PASSWORD'
          : memberByUid.status === 'pending'
          ? 'UID_UNLINKED'
          : undefined;

      return {
        ...rawUser,
        name: memberByUid.name || rawUser.name,
        role: memberByUid.role,
        status: memberByUid.status,
        permissions:
          memberByUid.permissions ||
          (memberByUid.role === 'ADM' ? DEFAULT_ADM_PERMISSIONS : DEFAULT_COLLABORATOR_PERMISSIONS),
        assignedTaskIds: memberByUid.assignedTaskIds || [],
        workspaceOwnerUid: NEXUS_OWNER_UID,
        linkedDevId: memberByUid.linkedDevId,
        linkedDevName: memberByUid.linkedDevName,
        mustChangePassword: mustChange,
        tempPasswordSetAt: memberByUid.tempPasswordSetAt,
        passwordChangedAt: memberByUid.passwordChangedAt,
        pendingReason
      };
    }

    // 4. Match pre-authorized member by clean email (ADM pre-registered without UID yet)
    const memberByEmail = cleanEmail ? StorageService.getMemberByEmail(cleanEmail) : null;
    if (memberByEmail) {
      const isEmailVerified = Boolean(rawUser.emailVerified);
      return {
        ...rawUser,
        role: memberByEmail.role,
        status: 'pending',
        permissions: memberByEmail.permissions || DEFAULT_COLLABORATOR_PERMISSIONS,
        assignedTaskIds: memberByEmail.assignedTaskIds || [],
        workspaceOwnerUid: NEXUS_OWNER_UID,
        linkedDevId: memberByEmail.linkedDevId,
        linkedDevName: memberByEmail.linkedDevName,
        mustChangePassword: Boolean(memberByEmail.mustChangePassword),
        pendingReason: isEmailVerified ? 'UID_UNLINKED' : 'EMAIL_UNVERIFIED'
      };
    }

    // 5. External registration / unassigned developer: strictly defaults to pending access!
    // Never auto-promoted to ADM, never granted automatic access from devs list.
    return {
      ...rawUser,
      role: 'Colaborador',
      status: 'pending',
      permissions: DEFAULT_COLLABORATOR_PERMISSIONS,
      assignedTaskIds: [],
      workspaceOwnerUid: NEXUS_OWNER_UID,
      mustChangePassword: false,
      pendingReason: rawUser.emailVerified === false ? 'EMAIL_UNVERIFIED' : 'UNAUTHORIZED'
    };
  },

  // Manual UID binding by ADM after confirming collaborator identity
  linkMemberUid: (memberIdOrEmail: string, uid: string, activate: boolean = true): WorkspaceMember | null => {
    const clean = memberIdOrEmail.trim().toLowerCase();
    const cleanUid = uid.trim();
    if (!cleanUid) return null;

    let targetUpdated: WorkspaceMember | null = null;
    inMemoryMembers = inMemoryMembers.map(m => {
      if (m.id === memberIdOrEmail || m.email.trim().toLowerCase() === clean) {
        const updated: WorkspaceMember = {
          ...m,
          id: cleanUid,
          uid: cleanUid,
          status: activate ? 'active' : m.status,
          activatedAt: activate ? (m.activatedAt || new Date().toISOString()) : m.activatedAt
        };
        targetUpdated = updated;
        return updated;
      }
      return m;
    });

    if (targetUpdated) {
      try {
        localStorage.setItem(MEMBERS_PERSISTENT_KEY, JSON.stringify(inMemoryMembers));
      } catch {}
      saveLocalCache();
      FirebaseService.saveMember(NEXUS_OWNER_UID, targetUpdated).catch(e => console.warn('Firebase saveMember notice:', e));
    }

    return targetUpdated;
  },

  linkMemberUidAsync: async (
    memberIdOrEmail: string,
    uid: string,
    activate: boolean = true
  ): Promise<WorkspaceMember> => {
    const clean = memberIdOrEmail.trim().toLowerCase();
    const cleanUid = uid.trim();
    if (!cleanUid) {
      throw new Error('UID inválido para vinculação.');
    }

    const existing = inMemoryMembers.find(
      m => m.id === memberIdOrEmail || m.email.trim().toLowerCase() === clean
    );
    if (!existing) {
      throw new Error('Registro de membro não encontrado.');
    }

    const updatedPayload: WorkspaceMember = {
      ...existing,
      id: cleanUid,
      uid: cleanUid,
      status: activate ? 'active' : existing.status,
      activatedAt: activate ? (existing.activatedAt || new Date().toISOString()) : existing.activatedAt
    };

    const saved = await FirebaseService.saveMember(NEXUS_OWNER_UID, updatedPayload);
    await FirebaseService.syncMemberTaskAuthorization(
      NEXUS_OWNER_UID,
      cleanUid,
      saved.assignedTaskIds || [],
      []
    );

    inMemoryMembers = inMemoryMembers.map(m =>
      m.id === existing.id || m.email.trim().toLowerCase() === clean ? saved : m
    );
    try {
      localStorage.setItem(MEMBERS_PERSISTENT_KEY, JSON.stringify(inMemoryMembers));
    } catch {}
    saveLocalCache();

    return saved;
  },

  // --- Account Recovery Requests ---
  getRecoveryRequests: (): AccountRecoveryRequest[] => {
    return inMemoryRecoveryRequests;
  },

  setRecoveryRequestsInMemory: (requests: AccountRecoveryRequest[]) => {
    inMemoryRecoveryRequests = requests;
    try {
      localStorage.setItem(RECOVERY_PERSISTENT_KEY, JSON.stringify(requests));
    } catch {}
  },

  saveRecoveryRequest: (req: AccountRecoveryRequest) => {
    const existingIdx = inMemoryRecoveryRequests.findIndex(r => r.id === req.id || (r.email === req.email && r.status === 'pending'));
    if (existingIdx >= 0) {
      inMemoryRecoveryRequests[existingIdx] = req;
    } else {
      inMemoryRecoveryRequests.unshift(req);
    }
    try {
      localStorage.setItem(RECOVERY_PERSISTENT_KEY, JSON.stringify(inMemoryRecoveryRequests));
    } catch {}
    FirebaseService.saveRecoveryRequest(NEXUS_OWNER_UID, req).catch(() => {});
  },

  updateRecoveryRequestStatus: (id: string, status: 'resolved' | 'rejected', adminUid?: string) => {
    const target = inMemoryRecoveryRequests.find(r => r.id === id);
    if (target) {
      target.status = status;
      target.resolvedAt = new Date().toISOString();
      target.resolvedByUid = adminUid;
      try {
        localStorage.setItem(RECOVERY_PERSISTENT_KEY, JSON.stringify(inMemoryRecoveryRequests));
      } catch {}
      FirebaseService.saveRecoveryRequest(NEXUS_OWNER_UID, target).catch(() => {});
    }
  },

  setCurrentUserId: (uid: string | null) => {
    currentUserId = uid;
  },

  getCurrentUserId: () => currentUserId,

  // --- Deleted Tasks Tombstones ---
  getDeletedTaskIds: (): Set<string> => {
    return inMemoryDeletedTaskIds;
  },

  isTaskDeleted: (id: string): boolean => {
    if (!id) return false;
    return inMemoryDeletedTaskIds.has(String(id).trim().toLowerCase());
  },

  addDeletedTaskId: (id: string) => {
    if (!id) return;
    const clean = String(id).trim().toLowerCase();
    inMemoryDeletedTaskIds.add(clean);
    saveDeletedTaskIds();
  },

  // Reset user session state in memory (keeps persistent tool credentials like DevOps safe)
  clearAllMemory: () => {
    currentUserId = null;
    inMemoryTasks = [];
    inMemoryDevs = [];
    inMemoryRobots = [];
    inMemorySprints = [];
    // Do NOT wipe inMemoryWorkflow - workflow phases must survive logins, logouts, and reloads!
    // Do NOT wipe inMemoryDocs - document config must survive logins, logouts, and reloads!
    // Do NOT wipe inMemoryDevOps - it must survive logins, logouts, and reloads!
    // Do NOT wipe inMemoryDeletedTaskIds - deleted tasks must stay deleted across logins!
    inMemoryUser = null;
    inMemoryApiKey = null;
    try {
      localStorage.removeItem(WORKSPACE_CACHE_KEY);
    } catch {}
  },

  // --- Tasks ---
  getTasks: (): Task[] => {
    return inMemoryTasks.filter(t => !inMemoryDeletedTaskIds.has(String(t.id).trim().toLowerCase()));
  },

  setTasksInMemory: (tasks: Task[]) => {
    inMemoryTasks = tasks
      .filter(t => !inMemoryDeletedTaskIds.has(String(t.id).trim().toLowerCase()))
      .map(t => ({
        ...t,
        status: normalizeStatus(t.status),
        type: normalizeTaskType(t.type)
      }));
    saveLocalCache();
  },

  saveTask: async (task: Task, workspaceUid: string, previousId?: string, localOnly = false): Promise<Task[]> => {
    if (StorageService.isTaskDeleted(task.id)) {
      throw new Error('Cannot save a deleted task');
    }
    const normalizedTask = {
      ...task,
      status: normalizeStatus(task.status),
      type: normalizeTaskType(task.type)
    };
    if (!localOnly) {
      await FirebaseService.saveTask(normalizedTask, workspaceUid, previousId);
    }
    const updatedId = task.id.trim().toLowerCase();
    const originalId = previousId?.trim().toLowerCase() ?? updatedId;
    const previousTasks = inMemoryTasks;
    const tasks = StorageService.getTasks();
    const index = tasks.findIndex(t => {
      const id = t.id.trim().toLowerCase();
      return id === originalId || id === updatedId;
    });
    if (index < 0) {
      tasks.push(normalizedTask);
    } else {
      tasks[index] = normalizedTask;
    }
    inMemoryTasks = tasks;
    try {
      saveLocalCache(localOnly);
    } catch (error) {
      inMemoryTasks = previousTasks;
      throw error;
    }
    BackupService.triggerAutoBackup("Alteração em Demandas / Tarefas");
    return StorageService.getTasks();
  },

  saveTasks: (tasks: Task[], reconcileWithFirestore: boolean = false) => {
    const sanitized = tasks
      .filter(t => !inMemoryDeletedTaskIds.has(String(t.id).trim().toLowerCase()))
      .map(t => ({
        ...t,
        status: normalizeStatus(t.status),
        type: normalizeTaskType(t.type)
      }));
    inMemoryTasks = sanitized;
    saveLocalCache();
    BackupService.triggerAutoBackup("Alteração em Demandas / Tarefas");
    FirebaseService.saveTasksBatch(sanitized, currentUserId || undefined, reconcileWithFirestore).catch(e => console.warn('Firebase saveTasksBatch error:', e));
  },

  deleteTask: (id: string, userId?: string): Task[] => {
    const cleanId = String(id || '').trim();
    const cleanLower = cleanId.toLowerCase();
    if (!cleanId) return inMemoryTasks;

    // 1. Mark permanently in deleted set
    inMemoryDeletedTaskIds.add(cleanLower);
    saveDeletedTaskIds();

    // 2. Remove from in-memory tasks
    inMemoryTasks = inMemoryTasks.filter(t => String(t.id).trim().toLowerCase() !== cleanLower);
    
    // 3. Remove from in-memory sprints
    inMemorySprints = inMemorySprints.map(s => ({
      ...s,
      tasks: s.tasks.filter(st => String(st.taskId).trim().toLowerCase() !== cleanLower)
    }));
    
    saveLocalCache();
    BackupService.triggerAutoBackup(`Exclusão da Demanda ${cleanId}`);

    // 4. Trigger Firestore deletion across all collections
    const uid = userId || currentUserId || undefined;
    FirebaseService.deleteTask(cleanId, uid).catch(e => console.warn('Firebase deleteTask error:', e));

    return inMemoryTasks;
  },
  
  clearTasks: () => {
    inMemoryTasks.forEach(t => inMemoryDeletedTaskIds.add(String(t.id).trim().toLowerCase()));
    saveDeletedTaskIds();
    inMemoryTasks = [];
    inMemoryRobots = [];
    saveLocalCache();
    BackupService.triggerAutoBackup("Reset / Limpeza de Dados");
    FirebaseService.deleteAllTasks(currentUserId || undefined).catch(e => console.warn('Firebase deleteAllTasks error:', e));
  },

  // --- Developers (starts empty - no pre-seeded default developers) ---
  getDevs: (): Developer[] => {
    return inMemoryDevs;
  },

  setDevsInMemory: (devs: Developer[]) => {
    inMemoryDevs = devs;
    saveLocalCache();
  },

  saveDevs: (devs: Developer[]) => {
    inMemoryDevs = devs;
    saveLocalCache();
    BackupService.triggerAutoBackup("Alteração na Equipe de Desenvolvedores");
    FirebaseService.saveDevs(devs, currentUserId || undefined).catch(e => console.warn('Firebase saveDevs error:', e));
  },

  updateDev: (id: string, newName: string) => {
    const targetClean = String(id || '').trim().toLowerCase();
    inMemoryDevs = inMemoryDevs.map(d => 
      (String(d.id || '').trim() === String(id || '').trim() || d.name.trim().toLowerCase() === targetClean) 
        ? { ...d, name: newName.trim() } 
        : d
    );
    saveLocalCache();
    BackupService.triggerAutoBackup("Atualização de Desenvolvedor");
    FirebaseService.saveDevs(inMemoryDevs, currentUserId || undefined).catch(e => console.warn('Firebase saveDevs error:', e));
    return inMemoryDevs;
  },

  deleteDev: (id: string) => {
    const targetClean = String(id || '').trim().toLowerCase();
    inMemoryDevs = inMemoryDevs.filter(d => 
      String(d.id || '').trim() !== String(id || '').trim() && 
      d.name.trim().toLowerCase() !== targetClean
    );
    saveLocalCache();
    BackupService.triggerAutoBackup("Exclusão de Desenvolvedor");
    FirebaseService.deleteDev(id, currentUserId || undefined).catch(e => console.warn('Firebase deleteDev error:', e));
    FirebaseService.saveDevs(inMemoryDevs, currentUserId || undefined).catch(e => console.warn('Firebase saveDevs error:', e));
    return inMemoryDevs;
  },

  // --- Robots ---
  getRobots: (): Robot[] => {
    return inMemoryRobots;
  },

  setRobotsInMemory: (robots: Robot[]) => {
    inMemoryRobots = robots;
    saveLocalCache();
  },

  saveRobots: (robots: Robot[]) => {
    inMemoryRobots = robots;
    saveLocalCache();
    BackupService.triggerAutoBackup("Alteração nos Robôs RPA");
    FirebaseService.saveRobots(robots, currentUserId || undefined).catch(e => console.warn('Firebase saveRobots error:', e));
  },

  // --- Workflow Config ---
  getWorkflowConfig: (defaultConfig: WorkflowPhase[]): WorkflowPhase[] => {
    if (inMemoryWorkflow && inMemoryWorkflow.length > 0) return inMemoryWorkflow;
    const saved = getSavedWorkflowConfig();
    if (saved && saved.length > 0) {
      inMemoryWorkflow = saved;
      return saved;
    }
    return inMemoryWorkflow.length > 0 ? inMemoryWorkflow : defaultConfig;
  },

  setWorkflowConfigInMemory: (config: WorkflowPhase[]) => {
    if (!config || !Array.isArray(config) || config.length === 0) return;
    inMemoryWorkflow = config;
    try {
      localStorage.setItem(WORKFLOW_PERSISTENT_KEY, JSON.stringify(config));
    } catch {}
    saveLocalCache();
  },

  saveWorkflowConfig: async (config: WorkflowPhase[], userId?: string): Promise<boolean> => {
    if (!config || !Array.isArray(config) || config.length === 0) return false;
    inMemoryWorkflow = config;
    const nowIso = new Date().toISOString();

    // 1. Save locally in dedicated key and metadata
    try {
      localStorage.setItem(WORKFLOW_PERSISTENT_KEY, JSON.stringify(config));
      localStorage.setItem('nexus_workflow_meta_v2', JSON.stringify({
        updatedAt: nowIso,
        count: config.length,
        isCustom: true
      }));
    } catch (e) {
      console.warn('Error saving persistent workflow config to localStorage:', e);
    }
    saveLocalCache();
    window.dispatchEvent(new CustomEvent('nexus-workflow-config-updated', { detail: config }));
    BackupService.triggerAutoBackup("Alteração nas Fases de Projetos / Workflow");

    // 2. Persist to backend server disk for node/server resilience across restarts
    try {
      await fetch('/api/workflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workflow: config, updatedAt: nowIso })
      });
    } catch (e) {
      console.warn('Notice saving workflow to server disk:', e);
    }

    // 3. Persist to Firestore under both targetUid and NEXUS_OWNER_UID so any device/browser loads it
    const targetUid = userId || currentUserId || undefined;
    try {
      await FirebaseService.saveSetting('workflow', config, NEXUS_OWNER_UID);
      if (targetUid && targetUid !== NEXUS_OWNER_UID) {
        await FirebaseService.saveSetting('workflow', config, targetUid);
      }
    } catch (e) {
      console.warn('Firebase saveSetting workflow notice:', e);
    }

    return true;
  },

  // Smart 3-way synchronization (Local Storage + Node Disk + Cloud Firestore)
  // Guarantees user created/edited phases are NEVER overwritten by older/empty defaults!
  syncWorkflowFromServerAndCloud: async (workspaceUid?: string): Promise<WorkflowPhase[] | null> => {
    let localPhases = StorageService.getWorkflowConfig([]);
    let localUpdatedAt = 0;
    try {
      const metaRaw = localStorage.getItem('nexus_workflow_meta_v2');
      if (metaRaw) {
        const parsed = JSON.parse(metaRaw);
        if (parsed?.updatedAt) localUpdatedAt = new Date(parsed.updatedAt).getTime();
      }
    } catch {}

    // A. Check Node Server store
    try {
      const res = await fetch('/api/workflow');
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.workflow) && data.workflow.length > 0) {
          const serverUpdatedAt = data.updatedAt ? new Date(data.updatedAt).getTime() : 0;
          if (serverUpdatedAt > localUpdatedAt || localPhases.length === 0) {
            localPhases = data.workflow;
            inMemoryWorkflow = data.workflow;
            localUpdatedAt = serverUpdatedAt;
            try {
              localStorage.setItem(WORKFLOW_PERSISTENT_KEY, JSON.stringify(data.workflow));
              localStorage.setItem('nexus_workflow_meta_v2', JSON.stringify({
                updatedAt: data.updatedAt || new Date().toISOString(),
                count: data.workflow.length,
                isCustom: true
              }));
            } catch {}
            saveLocalCache();
            window.dispatchEvent(new CustomEvent('nexus-workflow-config-updated', { detail: data.workflow }));
          }
        }
      }
    } catch (e) {
      console.warn('Notice syncing workflow from server:', e);
    }

    // B. Check Cloud Firestore with timestamp metadata
    const targetUid = workspaceUid || currentUserId || NEXUS_OWNER_UID;
    try {
      const remoteMeta = await FirebaseService.getSettingWithMeta<WorkflowPhase[]>('workflow', targetUid);
      if (remoteMeta && Array.isArray(remoteMeta.value) && remoteMeta.value.length > 0) {
        const remoteUpdatedAt = remoteMeta.updatedAt ? new Date(remoteMeta.updatedAt).getTime() : 0;
        if (remoteUpdatedAt > localUpdatedAt) {
          // Cloud is strictly newer
          localPhases = remoteMeta.value;
          inMemoryWorkflow = remoteMeta.value;
          try {
            localStorage.setItem(WORKFLOW_PERSISTENT_KEY, JSON.stringify(remoteMeta.value));
            localStorage.setItem('nexus_workflow_meta_v2', JSON.stringify({
              updatedAt: remoteMeta.updatedAt || new Date().toISOString(),
              count: remoteMeta.value.length,
              isCustom: true
            }));
          } catch {}
          saveLocalCache();
          window.dispatchEvent(new CustomEvent('nexus-workflow-config-updated', { detail: remoteMeta.value }));
          // Also sync to server disk
          fetch('/api/workflow', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ workflow: remoteMeta.value, updatedAt: remoteMeta.updatedAt })
          }).catch(() => {});
        } else if (localUpdatedAt > remoteUpdatedAt && localPhases.length > 0) {
          // Local is newer -> push local to Firestore to heal cloud
          FirebaseService.saveSetting('workflow', localPhases, NEXUS_OWNER_UID).catch(() => {});
          if (targetUid !== NEXUS_OWNER_UID) {
            FirebaseService.saveSetting('workflow', localPhases, targetUid).catch(() => {});
          }
        }
      } else if (localPhases.length > 0) {
        // Cloud has nothing -> push current local phases to Firestore
        FirebaseService.saveSetting('workflow', localPhases, NEXUS_OWNER_UID).catch(() => {});
        if (targetUid !== NEXUS_OWNER_UID) {
          FirebaseService.saveSetting('workflow', localPhases, targetUid).catch(() => {});
        }
      }
    } catch (e) {
      console.warn('Notice syncing workflow from Firestore:', e);
    }

    return localPhases.length > 0 ? localPhases : null;
  },

  // --- Documents Config ---
  getDocumentsConfig: (defaults: DocumentConfig[]): DocumentConfig[] => {
    if (inMemoryDocs && inMemoryDocs.length > 0) return inMemoryDocs;
    const saved = getSavedDocumentsConfig();
    if (saved && saved.length > 0) {
      inMemoryDocs = saved;
      return saved;
    }
    return inMemoryDocs.length > 0 ? inMemoryDocs : defaults;
  },

  setDocumentsConfigInMemory: (config: DocumentConfig[]) => {
    if (!config || !Array.isArray(config) || config.length === 0) return;
    inMemoryDocs = config;
    try {
      localStorage.setItem(DOCUMENTS_PERSISTENT_KEY, JSON.stringify(config));
    } catch {}
    saveLocalCache();
  },

  saveDocumentsConfig: async (config: DocumentConfig[], userId?: string): Promise<boolean> => {
    if (!config || !Array.isArray(config) || config.length === 0) return false;
    inMemoryDocs = config;
    const nowIso = new Date().toISOString();

    // 1. Local storage
    try {
      localStorage.setItem(DOCUMENTS_PERSISTENT_KEY, JSON.stringify(config));
      localStorage.setItem('nexus_documents_meta_v2', JSON.stringify({
        updatedAt: nowIso,
        count: config.length,
        isCustom: true
      }));
    } catch (e) {
      console.warn('Error saving persistent documents config to localStorage:', e);
    }
    saveLocalCache();
    window.dispatchEvent(new CustomEvent('nexus-documents-config-updated', { detail: config }));
    BackupService.triggerAutoBackup("Alteração nos Documentos da Esteira");

    // 2. Server disk
    try {
      await fetch('/api/documents-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documents: config, updatedAt: nowIso })
      });
    } catch (e) {
      console.warn('Notice saving documents config to server:', e);
    }

    // 3. Firestore
    const targetUid = userId || currentUserId || undefined;
    try {
      await FirebaseService.saveSetting('documents', config, NEXUS_OWNER_UID);
      if (targetUid && targetUid !== NEXUS_OWNER_UID) {
        await FirebaseService.saveSetting('documents', config, targetUid);
      }
    } catch (e) {
      console.warn('Firebase saveSetting documents notice:', e);
    }

    return true;
  },

  syncDocumentsFromServerAndCloud: async (workspaceUid?: string): Promise<DocumentConfig[] | null> => {
    let localDocs = StorageService.getDocumentsConfig([]);
    let localUpdatedAt = 0;
    try {
      const metaRaw = localStorage.getItem('nexus_documents_meta_v2');
      if (metaRaw) {
        const parsed = JSON.parse(metaRaw);
        if (parsed?.updatedAt) localUpdatedAt = new Date(parsed.updatedAt).getTime();
      }
    } catch {}

    // A. Check Node Server store
    try {
      const res = await fetch('/api/documents-config');
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.documents) && data.documents.length > 0) {
          const serverUpdatedAt = data.updatedAt ? new Date(data.updatedAt).getTime() : 0;
          if (serverUpdatedAt > localUpdatedAt || localDocs.length === 0) {
            localDocs = data.documents;
            inMemoryDocs = data.documents;
            localUpdatedAt = serverUpdatedAt;
            try {
              localStorage.setItem(DOCUMENTS_PERSISTENT_KEY, JSON.stringify(data.documents));
              localStorage.setItem('nexus_documents_meta_v2', JSON.stringify({
                updatedAt: data.updatedAt || new Date().toISOString(),
                count: data.documents.length,
                isCustom: true
              }));
            } catch {}
            saveLocalCache();
            window.dispatchEvent(new CustomEvent('nexus-documents-config-updated', { detail: data.documents }));
          }
        }
      }
    } catch (e) {
      console.warn('Notice syncing documents from server:', e);
    }

    // B. Check Cloud Firestore
    const targetUid = workspaceUid || currentUserId || NEXUS_OWNER_UID;
    try {
      const remoteMeta = await FirebaseService.getSettingWithMeta<DocumentConfig[]>('documents', targetUid);
      if (remoteMeta && Array.isArray(remoteMeta.value) && remoteMeta.value.length > 0) {
        const remoteUpdatedAt = remoteMeta.updatedAt ? new Date(remoteMeta.updatedAt).getTime() : 0;
        if (remoteUpdatedAt > localUpdatedAt) {
          localDocs = remoteMeta.value;
          inMemoryDocs = remoteMeta.value;
          try {
            localStorage.setItem(DOCUMENTS_PERSISTENT_KEY, JSON.stringify(remoteMeta.value));
            localStorage.setItem('nexus_documents_meta_v2', JSON.stringify({
              updatedAt: remoteMeta.updatedAt || new Date().toISOString(),
              count: remoteMeta.value.length,
              isCustom: true
            }));
          } catch {}
          saveLocalCache();
          window.dispatchEvent(new CustomEvent('nexus-documents-config-updated', { detail: remoteMeta.value }));
          fetch('/api/documents-config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ documents: remoteMeta.value, updatedAt: remoteMeta.updatedAt })
          }).catch(() => {});
        } else if (localUpdatedAt > remoteUpdatedAt && localDocs.length > 0) {
          FirebaseService.saveSetting('documents', localDocs, NEXUS_OWNER_UID).catch(() => {});
          if (targetUid !== NEXUS_OWNER_UID) {
            FirebaseService.saveSetting('documents', localDocs, targetUid).catch(() => {});
          }
        }
      } else if (localDocs.length > 0) {
        FirebaseService.saveSetting('documents', localDocs, NEXUS_OWNER_UID).catch(() => {});
        if (targetUid !== NEXUS_OWNER_UID) {
          FirebaseService.saveSetting('documents', localDocs, targetUid).catch(() => {});
        }
      }
    } catch (e) {
      console.warn('Notice syncing documents from Firestore:', e);
    }

    return localDocs.length > 0 ? localDocs : null;
  },

  // --- Azure DevOps Configuration ---
  getDevOpsConfig: (): DevOpsConfig => {
    if (inMemoryDevOps && (inMemoryDevOps.organization || inMemoryDevOps.pat)) {
      return inMemoryDevOps;
    }
    const saved = getSavedDevOpsConfig();
    if (saved && (saved.organization || saved.pat)) {
      inMemoryDevOps = saved;
      return saved;
    }
    return inMemoryDevOps;
  },

  setDevOpsConfigInMemory: (config: DevOpsConfig) => {
    if (!config) return;
    const cleanDefaultIter = normalizeIterationPath(config.defaultIterationPath);
    const cleanRegistered = collectRegisteredIterationPaths(
      { ...config, defaultIterationPath: cleanDefaultIter },
      []
    );
    inMemoryDevOps = {
      organization: String(config.organization || '').trim(),
      project: String(config.project || '').trim(),
      pat: String(config.pat || '').trim(),
      isActive: Boolean(config.isActive),
      defaultIterationPath: cleanDefaultIter,
      ...(cleanRegistered.length > 0 ? { registeredIterationPaths: cleanRegistered } : {}),
      ...(config.startDateField !== undefined ? { startDateField: String(config.startDateField || '').trim() } : {}),
      ...(config.targetDateField !== undefined ? { targetDateField: String(config.targetDateField || '').trim() } : {}),
      ...(Array.isArray(config.verifiedTaskFields) ? { verifiedTaskFields: config.verifiedTaskFields.map(String) } : {})
    };
    try {
      localStorage.setItem(DEVOPS_PERSISTENT_KEY, JSON.stringify(inMemoryDevOps));
    } catch {}
    saveLocalCache();
    window.dispatchEvent(new CustomEvent('nexus-devops-config-updated', { detail: inMemoryDevOps }));
  },

  saveDevOpsConfig: async (config: DevOpsConfig, userId?: string): Promise<{ success: boolean; error?: string; registeredSprintsCount?: number }> => {
    const cleanDefaultIter = normalizeIterationPath(config.defaultIterationPath);
    const cleanRegistered = collectRegisteredIterationPaths(
      { ...config, defaultIterationPath: cleanDefaultIter },
      []
    );

    inMemoryDevOps = {
      organization: String(config.organization || '').trim(),
      project: String(config.project || '').trim(),
      pat: String(config.pat || '').trim(),
      isActive: Boolean(config.isActive),
      defaultIterationPath: cleanDefaultIter,
      registeredIterationPaths: cleanRegistered,
      ...(config.startDateField !== undefined ? { startDateField: String(config.startDateField || '').trim() } : {}),
      ...(config.targetDateField !== undefined ? { targetDateField: String(config.targetDateField || '').trim() } : {}),
      ...(Array.isArray(config.verifiedTaskFields) ? { verifiedTaskFields: config.verifiedTaskFields.map(String) } : {})
    };

    // 1. Save locally for instantaneous offline availability
    try {
      localStorage.setItem(DEVOPS_PERSISTENT_KEY, JSON.stringify(inMemoryDevOps));
    } catch (e) {
      console.warn('Error saving persistent DevOps config to localStorage:', e);
    }

    // 2. Ensure any newly configured DevOps Iteration Paths are registered as Nexus Sprints automatically
    let nextSprints = [...inMemorySprints];
    let sprintsChanged = false;
    let newlyRegisteredCount = 0;
    cleanRegistered.forEach((iterPath) => {
      if (iterPath && (iterPath.includes('\\') || /sprint/i.test(iterPath))) {
        const res = upsertDevOpsSprintInList(nextSprints, iterPath);
        if (res.created || res.updated) {
          nextSprints = res.nextSprints;
          sprintsChanged = true;
          if (res.created) newlyRegisteredCount++;
        }
      }
    });
    if (sprintsChanged) {
      inMemorySprints = nextSprints;
      window.dispatchEvent(new CustomEvent('nexus-sprints-updated', { detail: inMemorySprints }));
    }

    saveLocalCache();
    window.dispatchEvent(new CustomEvent('nexus-devops-config-updated', { detail: inMemoryDevOps }));
    BackupService.triggerAutoBackup("Alteração nas Configurações do Azure DevOps");

    // 3. Persist to Firestore cloud database under both targetUid and NEXUS_OWNER_UID so any device/browser loads it
    const targetUid = userId || currentUserId || undefined;
    try {
      await FirebaseService.saveDevOpsConfig(inMemoryDevOps, NEXUS_OWNER_UID);
      await FirebaseService.saveSetting('devops', inMemoryDevOps, NEXUS_OWNER_UID);
      if (targetUid && targetUid !== NEXUS_OWNER_UID) {
        await FirebaseService.saveDevOpsConfig(inMemoryDevOps, targetUid);
        await FirebaseService.saveSetting('devops', inMemoryDevOps, targetUid);
      }
      if (sprintsChanged) {
        await FirebaseService.saveSprints(inMemorySprints, currentUserId || targetUid || undefined);
      }
    } catch (e: any) {
      console.warn('Firebase saveDevOpsConfig notice:', e);
    }

    // 4. Persist to backend server store for complete node resilience (with Firebase ID token when available)
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
      await fetch('/api/devops/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {})
        },
        body: JSON.stringify(inMemoryDevOps)
      });
    } catch {}

    return { success: true, registeredSprintsCount: newlyRegisteredCount };
  },

  // Synchronizes Azure DevOps config from Firestore cloud storage across devices
  syncDevOpsFromCloud: async (userId?: string): Promise<DevOpsConfig | null> => {
    const targetUid = userId || currentUserId || NEXUS_OWNER_UID;

    try {
      // 1. Query Firestore cloud storage (try targetUid first, then NEXUS_OWNER_UID canonical)
      let remote = await FirebaseService.getDevOpsConfig(targetUid);
      if (!remote || (!remote.organization && !remote.pat && !remote.project)) {
        remote = await FirebaseService.getDevOpsConfig(NEXUS_OWNER_UID);
      }
      if (remote && (remote.organization || remote.pat || remote.project)) {
        inMemoryDevOps = remote;
        try {
          localStorage.setItem(DEVOPS_PERSISTENT_KEY, JSON.stringify(remote));
        } catch {}
        saveLocalCache();
        window.dispatchEvent(new CustomEvent('nexus-devops-config-updated', { detail: remote }));
        // Keep backend in sync
        const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
        fetch('/api/devops/config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {})
          },
          body: JSON.stringify(remote)
        }).catch(() => {});
        return remote;
      }

      // 2. If remote is not yet populated, but local session has credentials, upload to Firestore!
      if (inMemoryDevOps && (inMemoryDevOps.organization || inMemoryDevOps.pat)) {
        await FirebaseService.saveDevOpsConfig(inMemoryDevOps, targetUid);
        return inMemoryDevOps;
      }

      // 3. Fallback: check backend server endpoint
      const res = await fetch('/api/devops/config').catch(() => null);
      if (res && res.ok) {
        const srv = await res.json().catch(() => null);
        if (srv && (srv.organization || srv.pat)) {
          const cfg: DevOpsConfig = {
            organization: srv.organization || '',
            project: srv.project || '',
            pat: srv.pat || '',
            isActive: Boolean(srv.isActive),
            defaultIterationPath: srv.defaultIterationPath || '',
            ...(Array.isArray(srv.registeredIterationPaths)
              ? { registeredIterationPaths: srv.registeredIterationPaths.map(String).filter(Boolean) }
              : {}),
            ...(srv.startDateField !== undefined ? { startDateField: String(srv.startDateField || '').trim() } : {}),
            ...(srv.targetDateField !== undefined ? { targetDateField: String(srv.targetDateField || '').trim() } : {}),
            ...(Array.isArray(srv.verifiedTaskFields) ? { verifiedTaskFields: srv.verifiedTaskFields.map(String) } : {})
          };
          inMemoryDevOps = cfg;
          try {
            localStorage.setItem(DEVOPS_PERSISTENT_KEY, JSON.stringify(cfg));
          } catch {}
          saveLocalCache();
          window.dispatchEvent(new CustomEvent('nexus-devops-config-updated', { detail: cfg }));
          await FirebaseService.saveDevOpsConfig(cfg, targetUid);
          return cfg;
        }
      }
    } catch (e) {
      console.warn('Error during syncDevOpsFromCloud:', e);
    }
    return inMemoryDevOps;
  },

  // --- API Key / Power BI ---
  getApiKey: (): string | null => {
    return inMemoryApiKey;
  },

  saveApiKey: (key: string) => {
    inMemoryApiKey = key;
    saveLocalCache();
    FirebaseService.saveSetting('apiKey', key, currentUserId || undefined).catch(e => console.warn('Firebase saveSetting apiKey error:', e));
  },

  generateApiKey: (): string => {
    const key = 'nx-' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    StorageService.saveApiKey(key);
    return key;
  },

  // --- User Session ---
  getUser: (): User | null => {
    return inMemoryUser;
  },

  updateUser: (updatedUser: User) => {
    inMemoryUser = updatedUser;
    currentUserId = updatedUser.id;
    saveLocalCache();
  },

  logout: () => {
    StorageService.clearAllMemory();
    FirebaseService.logout().catch(e => console.warn('Firebase logout warning:', e));
  },

  // --- Sprints ---
  getSprints: (): Sprint[] => {
    return inMemorySprints;
  },

  setSprintsInMemory: (sprints: Sprint[]) => {
    inMemorySprints = sprints;
    saveLocalCache();
  },

  saveSprints: (sprints: Sprint[]) => {
    inMemorySprints = sprints;
    saveLocalCache();
    BackupService.triggerAutoBackup("Alteração nas Sprints");
    FirebaseService.saveSprints(sprints, currentUserId || undefined).catch(e => console.warn('Firebase saveSprints error:', e));
  },

  registerDevOpsSprint: async (
    iterationPath: string,
    options?: {
      setAsDefault?: boolean;
      userId?: string;
      startDate?: string;
      endDate?: string;
      status?: Sprint['status'];
      goals?: string;
    }
  ): Promise<{
    sprint: Sprint | null;
    created: boolean;
    updated: boolean;
    sprints: Sprint[];
    devopsConfig: DevOpsConfig;
  }> => {
    const cleanPath = normalizeIterationPath(iterationPath);
    if (!cleanPath) {
      throw new Error('Informe o Iteration Path da Sprint no formato DevOps (ex: Hyperautomation\\Sprint Semana 3 e 4 - Nov-2026).');
    }

    const { nextSprints, sprint, created, updated } = upsertDevOpsSprintInList(inMemorySprints, cleanPath, {
      startDate: options?.startDate,
      endDate: options?.endDate,
      status: options?.status,
      goals: options?.goals
    });

    inMemorySprints = nextSprints;

    const existingList = Array.isArray(inMemoryDevOps.registeredIterationPaths)
      ? [...inMemoryDevOps.registeredIterationPaths]
      : [];
    if (!existingList.some(p => normalizeIterationPath(p).toLowerCase() === cleanPath.toLowerCase())) {
      existingList.unshift(cleanPath);
    }

    const projectFromPath = cleanPath.includes('\\') ? cleanPath.split('\\')[0].trim() : '';
    const nextDevOps: DevOpsConfig = {
      ...inMemoryDevOps,
      project: inMemoryDevOps.project || projectFromPath,
      defaultIterationPath: options?.setAsDefault || !inMemoryDevOps.defaultIterationPath
        ? cleanPath
        : inMemoryDevOps.defaultIterationPath,
      registeredIterationPaths: existingList
    };

    await StorageService.saveDevOpsConfig(nextDevOps, options?.userId);
    if (created || updated) {
      StorageService.saveSprints(inMemorySprints);
      window.dispatchEvent(new CustomEvent('nexus-sprints-updated', { detail: inMemorySprints }));
    }

    return { sprint, created, updated, sprints: inMemorySprints, devopsConfig: inMemoryDevOps };
  },

  alignOpenDemandsAndSprintsToDevOps: async (
    actorUser: User,
    options?: { projectPrefix?: string; onlyOpenSprints?: boolean }
  ): Promise<{ alignedSprintsCount: number; alignedTasksCount: number; updatedTasks: Task[]; updatedSprints: Sprint[] }> => {
    if (!actorUser || !actorUser.id) {
      throw new Error('Operação rejeitada: Usuário não autenticado.');
    }
    const effectiveUser = StorageService.resolveUserMembership(actorUser);
    const isAdmin = isUserAdmin(effectiveUser);
    const perms = getUserPermissions(effectiveUser);
    if (!isAdmin && !(Boolean(perms.canManageSprints) && Boolean(perms.actions?.edit))) {
      throw new Error('Permissão insuficiente para padronizar sprints.');
    }

    const prefix = options?.projectPrefix || extractDevOpsProjectPrefix(inMemoryDevOps);
    const devopsCtx = prefix ? { ...inMemoryDevOps, project: prefix } : inMemoryDevOps;

    let alignedSprintsCount = 0;
    const sprintNameById = new Map<string, string>();
    const updatedSprints = inMemorySprints.map(s => {
      const shouldAlignSprint = options?.onlyOpenSprints === false ? true : s.status !== 'Concluída';
      if (!shouldAlignSprint) {
        sprintNameById.set(s.id, s.iterationPath || s.name);
        return s;
      }
      const converted = convertLegacySprintNameToDevOps(s, devopsCtx);
      const nextName = converted || s.name;
      sprintNameById.set(s.id, nextName);
      if (s.name !== nextName || s.iterationPath !== nextName) {
        alignedSprintsCount++;
        return {
          ...s,
          name: nextName,
          iterationPath: nextName
        };
      }
      return s;
    });

    const sprintById = new Map(updatedSprints.map(s => [s.id, s]));
    let alignedTasksCount = 0;
    const nowIso = new Date().toISOString();
    const updatedTasks = inMemoryTasks.map(task => {
      if (isTerminalStatus(task.status)) return task;
      if (!isTaskAuthorized(task, effectiveUser)) return task;

      const spId = getTaskSprintId(task, updatedSprints);
      const linkedSprint = spId ? sprintById.get(spId) : undefined;
      if (!linkedSprint) return task;

      const targetPath = linkedSprint.iterationPath || linkedSprint.name;
      if (!targetPath) return task;

      if (
        task.sprintId !== linkedSprint.id ||
        normalizeIterationPath(task.iterationPath).toLowerCase() !== normalizeIterationPath(targetPath).toLowerCase()
      ) {
        alignedTasksCount++;
        const entry: HistoryEntry = {
          id: 'hist_' + Math.random().toString(36).substring(2, 11),
          date: nowIso,
          user: `${actorUser.name || actorUser.email || 'Usuário'} (${isAdmin ? 'ADM' : 'Colaborador'})`,
          action: `Padronizou Iteration Path / Sprint para "${targetPath}"`
        };
        return {
          ...task,
          sprintId: linkedSprint.id,
          iterationPath: targetPath,
          history: [...normalizeTaskHistory(task.history), entry]
        };
      }
      return task;
    });

    if (alignedSprintsCount > 0) {
      inMemorySprints = updatedSprints;
      StorageService.saveSprints(inMemorySprints);
      window.dispatchEvent(new CustomEvent('nexus-sprints-updated', { detail: inMemorySprints }));
    }
    if (alignedTasksCount > 0) {
      inMemoryTasks = updatedTasks;
      StorageService.saveTasks(inMemoryTasks);
      window.dispatchEvent(new CustomEvent('nexus-tasks-updated', { detail: inMemoryTasks }));
    }

    return {
      alignedSprintsCount,
      alignedTasksCount,
      updatedTasks: inMemoryTasks,
      updatedSprints: inMemorySprints
    };
  },

  // Mass Sprint assignment or removal: async, pre-validated, atomic batch, keeps sprintId + iterationPath in sync
  updateTasksSprint: async (
    taskIds: string[], 
    targetSprintId: string | null, 
    actorUser: User,
    options?: {
      allowConcludedSprint?: boolean;
      syncDevOps?: boolean;
    }
  ): Promise<{ updatedTasks: Task[]; updatedSprints: Sprint[]; devopsSyncedCount?: number; devopsErrors?: string[] }> => {
    // 1. Validate actor presence and authentication
    if (!actorUser || !actorUser.id) {
      throw new Error('Operação rejeitada: Usuário não autenticado.');
    }

    // 2. Resolve effective user permissions and status
    const effectiveUser = StorageService.resolveUserMembership(actorUser);
    const isOwner = isOwnerUser(actorUser);
    const isAdmin = isUserAdmin(effectiveUser);
    const permissions = getUserPermissions(effectiveUser);

    if (!isOwner && effectiveUser.status !== 'active') {
      throw new Error(`Operação rejeitada: Usuário ${actorUser.email || actorUser.id} não possui acesso ativo na workspace.`);
    }

    const hasSprintPermission = isAdmin || (Boolean(permissions.canManageSprints) && Boolean(permissions.actions?.edit));
    if (!hasSprintPermission) {
      throw new Error('Operação rejeitada: Permissão insuficiente para gerenciar sprints (requer perfil ADM ou permissão delegada canManageSprints com edição).');
    }

    // 3. Validate taskIds parameter & batch size limits
    if (!Array.isArray(taskIds) || taskIds.length === 0) {
      throw new Error('Nenhuma demanda selecionada para alteração de sprint.');
    }
    if (taskIds.length > 250) {
      throw new Error('Limite de lote excedido: máximo de 250 demandas por operação.');
    }

    // 4. Validate existence of ALL tasks and verify per-record ACL before any write
    const taskIdSet = new Set(taskIds);
    const missingIds: string[] = [];
    const unauthorizedIds: string[] = [];
    const tasksToProcess: Task[] = [];

    for (const id of taskIds) {
      const task = inMemoryTasks.find(t => t.id === id);
      if (!task) {
        missingIds.push(id);
      } else {
        tasksToProcess.push(task);
        if (!isTaskAuthorized(task, effectiveUser)) {
          unauthorizedIds.push(task.id);
        }
      }
    }

    if (missingIds.length > 0) {
      throw new Error(`Operação abortada sem alterações: as seguintes demandas não foram encontradas no workspace: ${missingIds.join(', ')}.`);
    }

    if (unauthorizedIds.length > 0) {
      throw new Error(`Operação abortada sem alterações (zero writes): você não possui autorização para editar as demandas: ${unauthorizedIds.join(', ')}.`);
    }

    // 5. Validate target sprint existence & status
    let targetSprint: Sprint | null = null;
    let targetSprintName = 'Sem sprint';
    let targetIterationPath: string | null = null;

    if (targetSprintId !== null && targetSprintId !== '__none__') {
      targetSprint = inMemorySprints.find(s => s.id === targetSprintId) || null;
      if (!targetSprint) {
        throw new Error(`Operação abortada sem alterações: a sprint de destino "${targetSprintId}" não foi encontrada no workspace.`);
      }
      targetSprintName = targetSprint.name;
      targetIterationPath = normalizeIterationPath(targetSprint.iterationPath || targetSprint.name) || targetSprint.name;

      if (targetSprint.status === 'Concluída' && !options?.allowConcludedSprint) {
        throw new Error(`Operação abortada sem alterações: a sprint "${targetSprint.name}" está com status Concluída e exige confirmação explícita de administrador.`);
      }
    }

    const finalTargetSprintId = (targetSprintId === '__none__' || targetSprintId === null) ? null : targetSprintId;

    // 6. Check for changes (sprintId change OR missing/stale iterationPath OR missing sprint task link)
    const tasksActuallyChanging = tasksToProcess.filter(task => {
      const currentCanonical = getTaskSprintId(task, inMemorySprints) || null;
      if (currentCanonical !== finalTargetSprintId) return true;
      if (finalTargetSprintId && targetIterationPath) {
        const currentIter = normalizeIterationPath(task.iterationPath).toLowerCase();
        if (currentIter !== targetIterationPath.toLowerCase()) return true;
        if (targetSprint && !(targetSprint.tasks || []).some(st => st.taskId === task.id)) return true;
      }
      return false;
    });

    if (tasksActuallyChanging.length === 0) {
      // 100% complete NO-OP: no cloud writes, no memory mutation, no history pollution!
      return { updatedTasks: inMemoryTasks, updatedSprints: inMemorySprints };
    }

    const changingIds = new Set(tasksActuallyChanging.map(t => t.id));
    const nowIso = new Date().toISOString();
    const actorRole = isAdmin ? 'ADM' : 'Colaborador';
    const auditUserName = `${actorUser.name || actorUser.email || 'Usuário'} (${actorRole})`;

    // 7. Prepare atomic task patches and updated in-memory projections (WITHOUT mutating memory yet!)
    const taskPatches: Array<{
      id: string;
      sprintId: string | null;
      iterationPath?: string | null;
      historyEntry: HistoryEntry;
    }> = [];

    const updatedTasksProjection = inMemoryTasks.map(task => {
      if (!changingIds.has(task.id)) return task;

      const actionText = finalTargetSprintId 
        ? `Alterou Sprint para "${targetSprintName}"` 
        : 'Removido da Sprint';

      const entry: HistoryEntry = {
        id: 'hist_' + Math.random().toString(36).substring(2, 11),
        date: nowIso,
        user: auditUserName,
        action: actionText
      };

      const nextIter = finalTargetSprintId ? targetIterationPath : null;

      taskPatches.push({
        id: task.id,
        sprintId: finalTargetSprintId,
        iterationPath: nextIter,
        historyEntry: entry
      });

      // Patch sprintId, iterationPath and append history ONLY. Preserve all other fields!
      const updatedTask: Task = {
        ...task,
        sprintId: finalTargetSprintId || undefined,
        iterationPath: finalTargetSprintId && targetIterationPath ? targetIterationPath : undefined,
        history: [...normalizeTaskHistory(task.history), entry]
      };
      if (finalTargetSprintId === null) {
        updatedTask.sprintId = null as any;
      }

      return updatedTask;
    });

    // 8. Prepare Sprints projection (updates target sprint & removes moved tasks from other sprints)
    let updatedSprintsProjection = [...inMemorySprints];
    let targetSprintPatch: { id: string; tasks: SprintTask[] } | null = null;
    const otherSprintPatches: Array<{ id: string; tasks: SprintTask[] }> = [];

    // Clean moved tasks out of previous sprints
    updatedSprintsProjection = updatedSprintsProjection.map(s => {
      if (s.id === finalTargetSprintId) return s;
      const hadMovedTask = (s.tasks || []).some(st => changingIds.has(st.taskId));
      if (!hadMovedTask) return s;
      const remaining = (s.tasks || []).filter(st => !changingIds.has(st.taskId));
      otherSprintPatches.push({ id: s.id, tasks: remaining });
      return { ...s, tasks: remaining };
    });

    if (finalTargetSprintId && targetSprint) {
      const existingTaskMap = new Map((targetSprint.tasks || []).map(st => [st.taskId, st]));
      const newSprintTasks: SprintTask[] = [...(targetSprint.tasks || [])];

      tasksActuallyChanging.forEach(task => {
        if (!existingTaskMap.has(task.id)) {
          const planned = task.estimatedTime ? parseDuration(task.estimatedTime) : 0;
          const actual = task.actualTime ? parseDuration(task.actualTime) : 0;
          const newEntry: SprintTask = {
            taskId: task.id,
            plannedHours: planned,
            actualHours: actual,
            status: task.status || 'Novo'
          };
          newSprintTasks.push(newEntry);
          existingTaskMap.set(task.id, newEntry);
        }
      });

      targetSprintPatch = {
        id: targetSprint.id,
        tasks: newSprintTasks
      };

      updatedSprintsProjection = updatedSprintsProjection.map(s => {
        if (s.id === finalTargetSprintId) {
          return {
            ...s,
            tasks: newSprintTasks
          };
        }
        return s;
      });
    }

    // 9. Commit atomic batch to Firestore Cloud Storage FIRST
    const targetOwnerUid = effectiveUser.workspaceOwnerUid || NEXUS_OWNER_UID;
    const histories = await FirebaseService.updateTasksSprintBatch(targetOwnerUid, taskPatches, targetSprintPatch, otherSprintPatches);
    for (const task of updatedTasksProjection) {
      const committed = histories?.get(task.id);
      if (committed && changingIds.has(task.id)) task.history = committed;
    }

    // 10. Only upon confirmed cloud commit: commit to in-memory state and local cache!
    inMemoryTasks = updatedTasksProjection;
    inMemorySprints = updatedSprintsProjection;
    saveLocalCache();
    BackupService.triggerAutoBackup(`Alteração em Massa de Sprints (${taskPatches.length} demandas)`);

    // 11. Optional live Azure DevOps IterationPath sync for linked demands
    let devopsSyncedCount = 0;
    const devopsErrors: string[] = [];
    if (
      options?.syncDevOps !== false &&
      targetIterationPath &&
      inMemoryDevOps.isActive &&
      inMemoryDevOps.pat &&
      inMemoryDevOps.organization &&
      inMemoryDevOps.project
    ) {
      const linkedChangingTasks = tasksActuallyChanging.filter(t => Boolean(t.devopsFeatureId));
      for (const linkedTask of linkedChangingTasks) {
        try {
          const res = await fetch('/api/devops/update-task', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              organization: inMemoryDevOps.organization,
              project: inMemoryDevOps.project,
              pat: inMemoryDevOps.pat,
              id: linkedTask.devopsFeatureId,
              iterationPath: targetIterationPath
            })
          });
          if (res.ok) {
            devopsSyncedCount++;
          } else {
            const errJson = await res.json().catch(() => null);
            devopsErrors.push(`${linkedTask.id}: ${errJson?.error || `HTTP ${res.status}`}`);
          }
        } catch (err: any) {
          devopsErrors.push(`${linkedTask.id}: ${err?.message || 'Erro de rede'}`);
        }
      }
    }

    return {
      updatedTasks: inMemoryTasks,
      updatedSprints: inMemorySprints,
      devopsSyncedCount,
      ...(devopsErrors.length > 0 ? { devopsErrors } : {})
    };
  },

  // --- Backup & Restore (Full Payload from Database memory) ---
  getFullBackup: () => {
    return {
      TASKS: inMemoryTasks,
      DEVS: inMemoryDevs,
      ROBOTS: inMemoryRobots,
      SPRINTS: inMemorySprints,
      WORKFLOW: inMemoryWorkflow,
      DOCUMENTS: inMemoryDocs,
      DEVOPS_CONFIG: inMemoryDevOps
    };
  },

  restoreBackup: (backup: Record<string, any>) => {
    try {
      if (backup.TASKS && Array.isArray(backup.TASKS)) {
        StorageService.saveTasks(backup.TASKS);
      }
      if (backup.DEVS && Array.isArray(backup.DEVS)) {
        StorageService.saveDevs(backup.DEVS);
      }
      if (backup.ROBOTS && Array.isArray(backup.ROBOTS)) {
        StorageService.saveRobots(backup.ROBOTS);
      }
      if (backup.SPRINTS && Array.isArray(backup.SPRINTS)) {
        StorageService.saveSprints(backup.SPRINTS);
      }
      if (backup.WORKFLOW && Array.isArray(backup.WORKFLOW)) {
        StorageService.saveWorkflowConfig(backup.WORKFLOW);
      }
      if (backup.DOCUMENTS && Array.isArray(backup.DOCUMENTS)) {
        StorageService.saveDocumentsConfig(backup.DOCUMENTS);
      }
      if (backup.DEVOPS_CONFIG && typeof backup.DEVOPS_CONFIG === 'object') {
        StorageService.saveDevOpsConfig(backup.DEVOPS_CONFIG);
      }
      return true;
    } catch (e) {
      console.error("Error restoring backup", e);
      return false;
    }
  },
  
  // Intelligent Merge Logic directly into in-memory store and Firestore
  mergeTasks: (newTasks: Task[]) => {
    const currentTasks = StorageService.getTasks();
    const taskMap = new Map(currentTasks.map(t => [t.id, t]));

    newTasks.forEach(newTask => {
      if (taskMap.has(newTask.id)) {
        const existing = taskMap.get(newTask.id)!;
        
        const mergedTask: Task = {
          ...existing,
          summary: newTask.summary,
          type: normalizeTaskType(newTask.type || existing.type),
          status: normalizeStatus(newTask.status || existing.status), 
          subcategory: newTask.subcategory,
          category: newTask.category || existing.category,
          priority: newTask.priority,
          createdAt: newTask.createdAt,
          requester: newTask.requester,
          assignee: newTask.assignee ? newTask.assignee : existing.assignee,
          
          startDate: existing.startDate,
          endDate: existing.endDate,
          estimatedTime: existing.estimatedTime,
          actualTime: existing.actualTime,
          projectData: existing.projectData,
          projectPath: existing.projectPath,
          automationName: newTask.automationName || existing.automationName,
          fteValue: existing.fteValue,
          managementArea: existing.managementArea,
          blocker: existing.blocker,
          docStatuses: existing.docStatuses,
          subTasks: existing.subTasks
        };

        taskMap.set(newTask.id, mergedTask);
      } else {
        taskMap.set(newTask.id, {
          ...newTask,
          status: normalizeStatus(newTask.status),
          type: normalizeTaskType(newTask.type)
        });
      }
    });

    const merged = Array.from(taskMap.values());
    StorageService.saveTasks(merged);
    return merged;
  },

  // Completely wipe all data across tool and database
  resetEverything: async () => {
    const uid = currentUserId;
    StorageService.clearAllMemory();
    await FirebaseService.resetAllUserData(uid || undefined);
  }
};
