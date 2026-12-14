import firebaseConfig from "../firebase-applet-config.json" with { type: "json" };
import express from "express";
import fs from "fs";
import path from "path";
import { PowerBIService } from "../services/powerbiService.js";
import { powerBiBasicKey } from "../services/powerbiAuth.js";
import { validSyncReadKey, syncSourceErrorCode } from "../services/syncAuth.js";

let adminProvisioningServicePromise:
  | Promise<(typeof import("../services/adminProvisioningService.js"))["AdminProvisioningService"]>
  | null = null;

async function getAdminProvisioningService() {
  if (!adminProvisioningServicePromise) {
    adminProvisioningServicePromise = import("../services/adminProvisioningService.js")
      .then((mod) => mod.AdminProvisioningService)
      .catch((err) => {
        adminProvisioningServicePromise = null;
        throw err;
      });
  }
  return adminProvisioningServicePromise;
}

const app = express();

// Enable CORS
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Nexus-API-Key, X-API-Key");
  if (req.method === "OPTIONS") {
    res.sendStatus(200);
    return;
  }
  next();
});

// Middleware to support JSON request bodies
app.use(express.json({ limit: "25mb" }));

// Path normalizer for serverless environments (Vercel rewrites & direct invocations)
app.use((req, res, next) => {
  // Never intercept non-API frontend routes (like /, /index.html, vite assets, etc.)
  if (!req.url.startsWith("/api")) {
    return next();
  }

  const forwardedUri = (req.headers["x-forwarded-uri"] as string) || (req.headers["x-original-url"] as string);
  const matchedPath = req.headers["x-matched-path"] as string;

  if (req.url === "/api/index" || req.url.startsWith("/api/index?") || req.url.startsWith("/api/index/")) {
    if (forwardedUri && typeof forwardedUri === "string" && forwardedUri !== "/api/index" && forwardedUri.startsWith("/api")) {
      req.url = forwardedUri;
    } else if (matchedPath && typeof matchedPath === "string" && matchedPath.startsWith("/api") && matchedPath !== "/api/index") {
      req.url = matchedPath;
    } else if (req.query && req.query.path) {
      const rawSubPath = Array.isArray(req.query.path) ? req.query.path.join("/") : String(req.query.path);
      const cleanSubPath = rawSubPath.startsWith("/") ? rawSubPath : `/${rawSubPath}`;
      const finalPath = cleanSubPath.startsWith("/api") ? cleanSubPath : `/api${cleanSubPath}`;
      const queryIdx = req.url.indexOf("?");
      const queryStr = queryIdx >= 0 ? req.url.substring(queryIdx) : "";
      req.url = `${finalPath}${queryStr}`;
    } else {
      req.url = "/api";
    }
  } else if (forwardedUri && typeof forwardedUri === "string" && forwardedUri.startsWith("/api") && forwardedUri !== "/api/index") {
    req.url = forwardedUri;
  }
  next();
});

// -------------------------------------------------------------
// Server Data Persistence Helpers (Disk-based Store in /data)
// -------------------------------------------------------------
const DATA_DIR = path.join(process.cwd(), "data");
if (!fs.existsSync(DATA_DIR)) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (e) {
    console.warn("Could not create data directory:", e);
  }
}

const STORE_FILE = path.join(DATA_DIR, "nexus-store.json");
const DEVOPS_FILE = path.join(DATA_DIR, "nexus-devops.json");
const AGENT_CONFIG_FILE = path.join(DATA_DIR, "nexus-agent-config.json");
const WORKFLOW_FILE = path.join(DATA_DIR, "nexus-workflow.json");
const TMP_WORKFLOW_FILE = path.join("/tmp", "nexus-workflow.json");
const DOCUMENTS_FILE = path.join(DATA_DIR, "nexus-documents.json");
const TMP_DOCUMENTS_FILE = path.join("/tmp", "nexus-documents.json");

const readWorkflowConfig = () => {
  try {
    if (fs.existsSync(WORKFLOW_FILE)) {
      return JSON.parse(fs.readFileSync(WORKFLOW_FILE, "utf-8"));
    }
  } catch {}
  try {
    if (fs.existsSync(TMP_WORKFLOW_FILE)) {
      return JSON.parse(fs.readFileSync(TMP_WORKFLOW_FILE, "utf-8"));
    }
  } catch {}
  return null;
};

const writeWorkflowConfig = (data: { workflow: any[]; updatedAt: string }) => {
  let written = false;
  try {
    fs.writeFileSync(WORKFLOW_FILE, JSON.stringify(data, null, 2), "utf-8");
    written = true;
  } catch {}
  if (!written) {
    try {
      fs.writeFileSync(TMP_WORKFLOW_FILE, JSON.stringify(data, null, 2), "utf-8");
    } catch (e) {
      console.warn("Error writing fallback tmp workflow config:", e);
    }
  }
};

const readDocumentsConfig = () => {
  try {
    if (fs.existsSync(DOCUMENTS_FILE)) {
      return JSON.parse(fs.readFileSync(DOCUMENTS_FILE, "utf-8"));
    }
  } catch {}
  try {
    if (fs.existsSync(TMP_DOCUMENTS_FILE)) {
      return JSON.parse(fs.readFileSync(TMP_DOCUMENTS_FILE, "utf-8"));
    }
  } catch {}
  return null;
};

const writeDocumentsConfig = (data: { documents: any[]; updatedAt: string }) => {
  let written = false;
  try {
    fs.writeFileSync(DOCUMENTS_FILE, JSON.stringify(data, null, 2), "utf-8");
    written = true;
  } catch {}
  if (!written) {
    try {
      fs.writeFileSync(TMP_DOCUMENTS_FILE, JSON.stringify(data, null, 2), "utf-8");
    } catch (e) {
      console.warn("Error writing fallback tmp documents config:", e);
    }
  }
};

interface ServerStore {
  tasks: any[];
  devs: any[];
  robots: any[];
  lastSyncAt: string;
}

const readServerStore = (): ServerStore => {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf-8");
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn("Error reading nexus-store.json:", e);
  }
  return { tasks: [], devs: [], robots: [], lastSyncAt: new Date().toISOString() };
};

const writeServerStore = (data: Partial<ServerStore>) => {
  try {
    const current = readServerStore();
    const updated: ServerStore = {
      tasks: data.tasks !== undefined ? data.tasks : current.tasks,
      devs: data.devs !== undefined ? data.devs : current.devs,
      robots: data.robots !== undefined ? data.robots : current.robots,
      lastSyncAt: new Date().toISOString()
    };
    fs.writeFileSync(STORE_FILE, JSON.stringify(updated, null, 2), "utf-8");
    return updated;
  } catch (e) {
    console.warn("Error writing nexus-store.json:", e);
    return readServerStore();
  }
};

const TMP_DEVOPS_FILE = path.join("/tmp", "nexus-devops.json");

const readDevOpsConfig = () => {
  try {
    if (fs.existsSync(DEVOPS_FILE)) {
      const raw = fs.readFileSync(DEVOPS_FILE, "utf-8");
      return JSON.parse(raw);
    }
  } catch (e) {
    // Fallback to /tmp in read-only serverless filesystems
  }
  try {
    if (fs.existsSync(TMP_DEVOPS_FILE)) {
      const raw = fs.readFileSync(TMP_DEVOPS_FILE, "utf-8");
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn("Error reading tmp devops file:", e);
  }
  return { organization: "", project: "", pat: "", isActive: false, defaultIterationPath: "", startDateField: "", targetDateField: "", verifiedTaskFields: [] };
};

const writeDevOpsConfig = (config: any) => {
  let written = false;
  try {
    fs.writeFileSync(DEVOPS_FILE, JSON.stringify(config, null, 2), "utf-8");
    written = true;
  } catch (e) {
    // Target directory may be read-only in Vercel
  }
  if (!written) {
    try {
      fs.writeFileSync(TMP_DEVOPS_FILE, JSON.stringify(config, null, 2), "utf-8");
    } catch (e) {
      console.warn("Error writing fallback tmp devops config:", e);
    }
  }
};

const DEFAULT_AGENT_API_KEY = "nexus_agent_sk_live_coe_2025";

const readAgentConfig = () => {
  try {
    if (fs.existsSync(AGENT_CONFIG_FILE)) {
      const raw = fs.readFileSync(AGENT_CONFIG_FILE, "utf-8");
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn("Error reading nexus-agent-config.json:", e);
  }
  return {
    apiKey: DEFAULT_AGENT_API_KEY,
    isEnabled: true,
    allowCreate: true,
    allowUpdate: true,
    allowDelete: true,
    createdAt: new Date().toISOString()
  };
};

const writeAgentConfig = (config: any) => {
  try {
    fs.writeFileSync(AGENT_CONFIG_FILE, JSON.stringify(config, null, 2), "utf-8");
  } catch (e) {
    console.warn("Error writing nexus-agent-config.json:", e);
  }
};

// -------------------------------------------------------------
// Authentication Middleware for AI Agent Endpoints
// -------------------------------------------------------------
const validateAIAgentKey = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const agentConfig = readAgentConfig();
  if (!agentConfig.isEnabled) {
    res.status(403).json({ error: "A API de Agentes de IA está temporariamente desativada nas configurações do Nexus." });
    return;
  }

  const authHeader = req.headers["authorization"] || "";
  const bearerToken = authHeader.replace(/^Bearer\s+/i, "").trim();
  const customHeader = (req.headers["x-nexus-api-key"] || req.headers["x-api-key"] || "") as string;
  const queryToken = (req.query.api_key || req.query.key || "") as string;

  const providedKey = bearerToken || customHeader || queryToken;

  if (!providedKey) {
    res.status(401).json({
      error: "Autenticação necessária para Agente de IA.",
      message: "Envie a Chave de API no cabeçalho 'X-Nexus-API-Key: sua_chave' ou 'Authorization: Bearer sua_chave'.",
      docs: "/api/ai/spec"
    });
    return;
  }

  if (providedKey !== agentConfig.apiKey && providedKey !== DEFAULT_AGENT_API_KEY) {
    res.status(401).json({
      error: "Chave de API de Agente inválida.",
      message: "A chave informada não confere com a chave cadastrada no Nexus. Acesse o menu 'API de Agentes de IA' para visualizar ou gerar uma nova chave."
    });
    return;
  }

  next();
};

const router = express.Router();

const handleHealth = (req: express.Request, res: express.Response) => {
  res.json({
    status: "ok",
    service: "Nexus Project API",
    time: new Date().toISOString(),
    endpoints: {
      health: "/api/health",
      powerbi: "/api/powerbi/extract",
      powerbiData: "/api/powerbi-data",
      recovery: "/api/recovery/request",
      aiSpec: "/api/ai/spec"
    }
  });
};

router.get("/health", handleHealth);
router.get("/index", handleHealth);
router.get("/", handleHealth);
app.get("/api/health", handleHealth);
app.get("/api/index", handleHealth);
app.get("/api", handleHealth);

// Helper to generate Base64 Basic auth header for Azure DevOps
function getDevOpsHeaders(pat: string) {
  const auth = ":" + pat.trim();
  const encoded = Buffer.from(auth).toString("base64");
  return {
    "Content-Type": "application/json-patch+json",
    "Authorization": `Basic ${encoded}`,
    "Accept": "application/json",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36 API-Client"
  };
}

// -------------------------------------------------------------
// Identity & Security Constants
// -------------------------------------------------------------
const NEXUS_OWNER_UID = "pM6ApHmKYfW2nMFRmUFGCtfjCEx1";

// Helper to cryptographically verify Firebase Auth ID Token for Admin/Owner actions
async function verifyAdminAuth(req: express.Request): Promise<{ authenticated: boolean; uid?: string; isOwner: boolean; error?: string }> {
  const authHeader = req.headers["authorization"] || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return { authenticated: false, isOwner: false, error: "Autenticação requerida no cabeçalho Authorization: Bearer <idToken>." };
  }

  try {
    const verified = await PowerBIService.verifyFirebaseIdToken(token, NEXUS_OWNER_UID);
    const isOwner = verified.uid === NEXUS_OWNER_UID;
    return { authenticated: true, uid: verified.uid, isOwner };
  } catch (e: any) {
    return { authenticated: false, isOwner: false, error: e.message || "Token de autenticação inválido ou expirado." };
  }
}

// -------------------------------------------------------------
// Azure DevOps Configuration Persistence Endpoints (Protected ADM Secrets)
// -------------------------------------------------------------
router.get("/devops/config", async (req: express.Request, res: express.Response) => {
  try {
    const config = readDevOpsConfig();
    const auth = await verifyAdminAuth(req);
    
    // Return sanitized config - do not expose raw secret PAT to unverified clients
    const safeConfig = {
      ...config,
      pat: auth.isOwner ? config.pat : (config.pat ? "••••••••••••" : "")
    };
    res.json(safeConfig);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.post("/devops/config", async (req: express.Request, res: express.Response) => {
  try {
    const auth = await verifyAdminAuth(req);
    if (!auth.authenticated || !auth.isOwner) {
      res.status(403).json({ error: "Apenas o Administrador do workspace pode alterar credenciais do Azure DevOps." });
      return;
    }

    const { organization, project, pat, isActive, defaultIterationPath, registeredIterationPaths, startDateField, targetDateField, verifiedTaskFields } = req.body;
    const current = readDevOpsConfig();
    // If client sent masked pat "••••••••••••", preserve existing PAT
    const finalPat = (pat && pat.includes("••••")) ? current.pat : String(pat || "").trim();

    const cleanRegistered = Array.isArray(registeredIterationPaths)
      ? Array.from(new Set(registeredIterationPaths.map((p: any) => String(p || "").trim()).filter(Boolean)))
      : (Array.isArray(current.registeredIterationPaths) ? current.registeredIterationPaths : []);

    const cleanDefaultIter = String(defaultIterationPath || "").trim();
    if (cleanDefaultIter && !cleanRegistered.some((p: string) => p.toLowerCase() === cleanDefaultIter.toLowerCase())) {
      cleanRegistered.unshift(cleanDefaultIter);
    }

    const config = {
      organization: String(organization || "").trim(),
      project: String(project || "").trim(),
      pat: finalPat,
      isActive: Boolean(isActive),
      defaultIterationPath: cleanDefaultIter,
      registeredIterationPaths: cleanRegistered,
      startDateField: startDateField !== undefined ? String(startDateField || "").trim() : (current.startDateField || ""),
      targetDateField: targetDateField !== undefined ? String(targetDateField || "").trim() : (current.targetDateField || ""),
      verifiedTaskFields: Array.isArray(verifiedTaskFields) ? verifiedTaskFields.map(String) : (current.verifiedTaskFields || []),
      updatedAt: new Date().toISOString()
    };
    writeDevOpsConfig(config);
    res.json({ success: true, config: { ...config, pat: config.pat ? "••••••••••••" : "" } });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// -------------------------------------------------------------
// Workflow Phases & Documents Pipeline Persistence Endpoints
// -------------------------------------------------------------
router.get("/workflow", (req: express.Request, res: express.Response) => {
  try {
    const data = readWorkflowConfig();
    res.json(data || { workflow: null });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/workflow", (req: express.Request, res: express.Response) => {
  try {
    const { workflow, updatedAt } = req.body || {};
    if (!workflow || !Array.isArray(workflow)) {
      res.status(400).json({ error: "Payload inválido para workflow." });
      return;
    }
    const payload = {
      workflow,
      updatedAt: updatedAt || new Date().toISOString()
    };
    writeWorkflowConfig(payload);
    res.json({ success: true, count: workflow.length, updatedAt: payload.updatedAt });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/documents-config", (req: express.Request, res: express.Response) => {
  try {
    const data = readDocumentsConfig();
    res.json(data || { documents: null });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/documents-config", (req: express.Request, res: express.Response) => {
  try {
    const { documents, updatedAt } = req.body || {};
    if (!documents || !Array.isArray(documents)) {
      res.status(400).json({ error: "Payload inválido para documents." });
      return;
    }
    const payload = {
      documents,
      updatedAt: updatedAt || new Date().toISOString()
    };
    writeDocumentsConfig(payload);
    res.json({ success: true, count: documents.length, updatedAt: payload.updatedAt });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// -------------------------------------------------------------
// Account Recovery Queue & Assisted Help Routes
// -------------------------------------------------------------
const recoveryCooldowns = new Map<string, number>();
const RECOVERY_FILE = path.join("/tmp", "nexus-recovery-requests.json");

const readServerRecoveryRequests = (): any[] => {
  try {
    if (fs.existsSync(RECOVERY_FILE)) {
      return JSON.parse(fs.readFileSync(RECOVERY_FILE, "utf-8"));
    }
  } catch {}
  return [];
};

const writeServerRecoveryRequests = (list: any[]) => {
  try {
    fs.writeFileSync(RECOVERY_FILE, JSON.stringify(list, null, 2), "utf-8");
  } catch {}
};

// 1. Public Recovery Request (with rate limiting / cooldown and zero information leakage)
router.post("/recovery/request", (req: express.Request, res: express.Response) => {
  try {
    const { email, name, department } = req.body || {};
    const cleanEmail = String(email || "").trim().toLowerCase();

    if (!cleanEmail || !cleanEmail.includes("@") || cleanEmail.length > 120) {
      res.status(400).json({ error: "E-mail corporativo inválido." });
      return;
    }

    // Cooldown check (15 minutes per email)
    const now = Date.now();
    const existingCooldown = recoveryCooldowns.get(cleanEmail);
    if (existingCooldown && now < existingCooldown) {
      const remainingMinutes = Math.ceil((existingCooldown - now) / (60 * 1000));
      res.status(429).json({ 
        error: "RATE_LIMITED", 
        message: `Uma solicitação recente já foi registrada para este endereço. Aguarde ${remainingMinutes} minuto(s) ou contate o administrador diretamente pelo canal corporativo oficial.` 
      });
      return;
    }

    // Set cooldown
    recoveryCooldowns.set(cleanEmail, now + 15 * 60 * 1000);

    const safeName = String(name || "").trim().substring(0, 60);
    const safeDept = String(department || "").trim().substring(0, 80);

    const newRequest = {
      id: "req_" + Date.now() + "_" + Math.random().toString(36).substr(2, 6),
      email: cleanEmail,
      name: safeName || undefined,
      department: safeDept || undefined,
      requestedAt: new Date().toISOString(),
      status: "pending"
    };

    const currentList = readServerRecoveryRequests();
    currentList.unshift(newRequest);
    writeServerRecoveryRequests(currentList.slice(0, 200));

    // Response never reveals if the email exists in the system
    res.json({
      success: true,
      message: "Solicitação registrada com sucesso. Se o e-mail estiver cadastrado na organização, o administrador analisará o pedido na fila interna. Você também pode contatar o administrador diretamente no canal corporativo oficial."
    });
  } catch (error: any) {
    res.status(500).json({ error: "Erro interno ao processar solicitação de recuperação." });
  }
});

// 2. Protected Recovery Requests List (Admin only)
router.get("/recovery/requests", async (req: express.Request, res: express.Response) => {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    res.status(401).json({ error: auth.error || "Acesso restrito ao Administrador." });
    return;
  }

  const list = readServerRecoveryRequests();
  res.json({ success: true, requests: list });
});

// 3. Protected Recovery Status Update (Admin only)
router.patch("/recovery/status", async (req: express.Request, res: express.Response) => {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    res.status(401).json({ error: auth.error || "Acesso restrito ao Administrador." });
    return;
  }

  const { id, status } = req.body || {};
  if (!id || (status !== "resolved" && status !== "rejected")) {
    res.status(400).json({ error: "Parâmetros inválidos (id e status 'resolved' ou 'rejected' são obrigatórios)." });
    return;
  }

  const list = readServerRecoveryRequests();
  const target = list.find((r: any) => r.id === id);
  if (target) {
    target.status = status;
    target.resolvedAt = new Date().toISOString();
    target.resolvedByUid = auth.uid;
    writeServerRecoveryRequests(list);
  }

  res.json({ success: true, request: target || null });
});

// 4. Protected Admin Password Reset Link Generation (Fail-closed if Admin SDK unconfigured)
router.post("/admin/generate-password-reset-link", async (req: express.Request, res: express.Response) => {
  const auth = await verifyAdminAuth(req);
  if (!auth.authenticated) {
    res.status(401).json({ error: auth.error || "Acesso restrito ao Administrador." });
    return;
  }

  const { targetEmail, targetUid } = req.body || {};
  const cleanTargetEmail = String(targetEmail || "").trim().toLowerCase();

  // Root Owner account is strictly protected from delegated recovery
  if (cleanTargetEmail === "paulo.mmartinio@gmail.com" || targetUid === NEXUS_OWNER_UID) {
    res.status(403).json({
      error: "FORBIDDEN",
      message: "A conta do proprietário do workspace não pode ser redefinida através deste endpoint."
    });
    return;
  }

  // Check if privileged Admin SDK credential is provided in environment
  const hasAdminSdk = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.FIREBASE_SERVICE_ACCOUNT);

  if (!hasAdminSdk) {
    // Fail-closed safely with clear instructions
    res.status(503).json({
      error: "CONFIG_UNAVAILABLE",
      message: "Credencial privilegiada do Firebase Admin SDK não configurada no servidor (fail-closed seguro). O administrador deve orientar o usuário a utilizar o canal corporativo ou o fluxo de redefinição oficial do Firebase Auth."
    });
    return;
  }

  res.status(501).json({
    error: "NOT_IMPLEMENTED",
    message: "Geração delegada via Admin SDK offline."
  });
});

// 5. Server-side Developer Provisioning via Firebase Admin SDK (Verified ADM only)
// Never logs or persists temporary passwords; handles create-with-temp-password and link-existing cleanly.
router.post("/admin/provision-dev", async (req: express.Request, res: express.Response) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const AdminProvisioningService = await getAdminProvisioningService();
    const result = await AdminProvisioningService.provisionDeveloper(
      req.headers["authorization"] as string | undefined,
      req.body
    );
    res.status(200).json(result);
  } catch (err: any) {
    const status = err?.status || 500;
    res.status(status).json({
      success: false,
      error: err?.code || "PROVISION_FAILED",
      code: err?.code || "PROVISION_FAILED",
      message: err?.message || "Falha ao provisionar colaborador.",
      partialFailure: Boolean(err?.partialFailure),
      authCreated: err?.authCreated,
      memberSaved: err?.memberSaved,
      tasksSynced: err?.tasksSynced,
      rollbackSucceeded: err?.rollbackSucceeded,
      createdUid: err?.createdUid,
      existingUid: err?.existingUid,
      member: err?.member
    });
  }
});

// 6. Complete First-Access Password Change Verification (Authenticated Dev)
router.post("/auth/complete-first-password-change", async (req: express.Request, res: express.Response) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const AdminProvisioningService = await getAdminProvisioningService();
    const result = await AdminProvisioningService.completeFirstPasswordChange(
      req.headers["authorization"] as string | undefined
    );
    res.status(200).json(result);
  } catch (err: any) {
    const status = err?.status || 500;
    res.status(status).json({
      success: false,
      error: err?.code || "PASSWORD_CHANGE_VERIFICATION_FAILED",
      code: err?.code || "PASSWORD_CHANGE_VERIFICATION_FAILED",
      message: err?.message || "Não foi possível confirmar a troca de senha."
    });
  }
});

// -------------------------------------------------------------
// Azure DevOps Execution Routes (with Effort, Task Fields Check & Iteration Path)
// -------------------------------------------------------------

interface DevOpsTaskFieldsInspection {
  available: boolean;
  fields: Array<{ referenceName: string; name: string; alwaysRequired?: boolean }>;
  dateFieldCandidates: Array<{ referenceName: string; name: string }>;
  recommendedStartDateField: string | null;
  recommendedTargetDateField: string | null;
  effortFields: {
    hasOriginalEstimate: boolean;
    hasCompletedWork: boolean;
    hasRemainingWork: boolean;
  };
  error?: string;
  cachedAt: number;
}

const devOpsTaskFieldsCache = new Map<string, DevOpsTaskFieldsInspection>();
const DEVOPS_FIELDS_CACHE_TTL_MS = 5 * 60 * 1000;

function formatDevOpsIsoDate(rawDate?: string | null): string | null {
  if (!rawDate) return null;
  const clean = String(rawDate).split("T")[0].trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const y = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const d = parseInt(match[3], 10);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  // Noon UTC ensures civil calendar date remains unchanged across UTC-11..UTC+11 boards
  return `${clean}T12:00:00Z`;
}

async function inspectDevOpsTaskFields(
  org: string,
  proj: string,
  token: string,
  forceRefresh = false
): Promise<DevOpsTaskFieldsInspection> {
  const cacheKey = `${org.toLowerCase()}::${proj.toLowerCase()}`;
  const cached = devOpsTaskFieldsCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.cachedAt < DEVOPS_FIELDS_CACHE_TTL_MS) {
    return cached;
  }

  const url = `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(proj)}/_apis/wit/workitemtypes/Task/fields?api-version=7.0`;
  const auth = ":" + token.trim();
  const encoded = Buffer.from(auth).toString("base64");

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Basic ${encoded}`,
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (Nexus-API-Client)"
      }
    });

    if (!response.ok || response.status === 203) {
      const errText = await response.text().catch(() => "");
      return {
        available: false,
        fields: [],
        dateFieldCandidates: [],
        recommendedStartDateField: null,
        recommendedTargetDateField: null,
        effortFields: { hasOriginalEstimate: false, hasCompletedWork: false, hasRemainingWork: false },
        error: response.status === 203 || errText.includes("signin")
          ? "Falha de autenticação ao consultar campos do Azure DevOps."
          : `HTTP ${response.status} ao consultar campos da Task no Azure DevOps.`,
        cachedAt: Date.now()
      };
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return {
        available: false,
        fields: [],
        dateFieldCandidates: [],
        recommendedStartDateField: null,
        recommendedTargetDateField: null,
        effortFields: { hasOriginalEstimate: false, hasCompletedWork: false, hasRemainingWork: false },
        error: "Resposta não-JSON ao consultar campos da Task no Azure DevOps.",
        cachedAt: Date.now()
      };
    }

    const data = (await response.json()) as { value?: any[] };
    const rawFields = Array.isArray(data?.value) ? data.value : [];
    const fields = rawFields
      .map((f: any) => ({
        referenceName: String(f.referenceName || "").trim(),
        name: String(f.name || f.referenceName || "").trim(),
        alwaysRequired: Boolean(f.alwaysRequired)
      }))
      .filter((f) => f.referenceName.length > 0);

    const refSet = new Set(fields.map((f) => f.referenceName));
    const dateFieldCandidates = fields
      .filter((f) => {
        const lower = f.referenceName.toLowerCase();
        return (
          lower.includes("startdate") ||
          lower.includes("targetdate") ||
          lower.includes("finishdate") ||
          lower.includes("duedate") ||
          (lower.startsWith("microsoft.vsts.scheduling.") && lower.endsWith("date")) ||
          (lower.startsWith("custom.") && lower.includes("date"))
        );
      })
      .map(({ referenceName, name }) => ({ referenceName, name }));

    const recommendedStartDateField =
      (refSet.has("Microsoft.VSTS.Scheduling.StartDate") && "Microsoft.VSTS.Scheduling.StartDate") ||
      dateFieldCandidates.find((f) => f.referenceName.toLowerCase().includes("startdate"))?.referenceName ||
      null;

    const recommendedTargetDateField =
      (refSet.has("Microsoft.VSTS.Scheduling.TargetDate") && "Microsoft.VSTS.Scheduling.TargetDate") ||
      (refSet.has("Microsoft.VSTS.Scheduling.FinishDate") && "Microsoft.VSTS.Scheduling.FinishDate") ||
      (refSet.has("Microsoft.VSTS.Scheduling.DueDate") && "Microsoft.VSTS.Scheduling.DueDate") ||
      dateFieldCandidates.find((f) => /targetdate|finishdate|duedate/i.test(f.referenceName))?.referenceName ||
      null;

    const result: DevOpsTaskFieldsInspection = {
      available: true,
      fields,
      dateFieldCandidates,
      recommendedStartDateField,
      recommendedTargetDateField,
      effortFields: {
        hasOriginalEstimate: refSet.has("Microsoft.VSTS.Scheduling.OriginalEstimate"),
        hasCompletedWork: refSet.has("Microsoft.VSTS.Scheduling.CompletedWork"),
        hasRemainingWork: refSet.has("Microsoft.VSTS.Scheduling.RemainingWork")
      },
      cachedAt: Date.now()
    };

    devOpsTaskFieldsCache.set(cacheKey, result);
    return result;
  } catch (err: any) {
    return {
      available: false,
      fields: [],
      dateFieldCandidates: [],
      recommendedStartDateField: null,
      recommendedTargetDateField: null,
      effortFields: { hasOriginalEstimate: false, hasCompletedWork: false, hasRemainingWork: false },
      error: err?.message || "Erro ao consultar campos da Task no Azure DevOps.",
      cachedAt: Date.now()
    };
  }
}

async function resolveDevOpsDateOperations(params: {
  org: string;
  proj: string;
  token: string;
  startDate?: string | null;
  endDate?: string | null;
  requestedStartDateField?: string;
  requestedTargetDateField?: string;
  savedConfig: any;
}): Promise<{
  operations: Array<{ op: string; path: string; value: string }>;
  appliedDateFields: string[];
  skippedDateFields: string[];
}> {
  const startIso = formatDevOpsIsoDate(params.startDate);
  const endIso = formatDevOpsIsoDate(params.endDate);
  if (!startIso && !endIso) {
    return { operations: [], appliedDateFields: [], skippedDateFields: [] };
  }

  let startField =
    params.requestedStartDateField !== undefined
      ? String(params.requestedStartDateField || "").trim()
      : String(params.savedConfig?.startDateField || "").trim();
  let targetField =
    params.requestedTargetDateField !== undefined
      ? String(params.requestedTargetDateField || "").trim()
      : String(params.savedConfig?.targetDateField || "").trim();

  const needsDiscovery =
    (Boolean(startIso) && startField === "") ||
    (Boolean(endIso) && targetField === "");

  let inspection: DevOpsTaskFieldsInspection | null = null;
  if (needsDiscovery) {
    inspection = await inspectDevOpsTaskFields(params.org, params.proj, params.token);
  }

  const operations: Array<{ op: string; path: string; value: string }> = [];
  const appliedDateFields: string[] = [];
  const skippedDateFields: string[] = [];

  if (startIso) {
    if (startField.toLowerCase() === "none") {
      skippedDateFields.push("startDate (desativado na configuração)");
    } else {
      const resolvedStart = startField || (inspection?.available ? inspection.recommendedStartDateField || "" : "");
      if (resolvedStart) {
        operations.push({ op: "add", path: `/fields/${resolvedStart}`, value: startIso });
        appliedDateFields.push(resolvedStart);
      } else {
        skippedDateFields.push("startDate (campo de data início não disponível no template da Task no DevOps)");
      }
    }
  }

  if (endIso) {
    if (targetField.toLowerCase() === "none") {
      skippedDateFields.push("endDate (desativado na configuração)");
    } else {
      const resolvedEnd = targetField || (inspection?.available ? inspection.recommendedTargetDateField || "" : "");
      if (resolvedEnd) {
        operations.push({ op: "add", path: `/fields/${resolvedEnd}`, value: endIso });
        appliedDateFields.push(resolvedEnd);
      } else {
        skippedDateFields.push("endDate (campo de data prevista não disponível no template da Task no DevOps)");
      }
    }
  }

  return { operations, appliedDateFields, skippedDateFields };
}

// Inspect available Work Item Type 'Task' fields in Azure DevOps project
router.post("/devops/task-fields", async (req: express.Request, res: express.Response) => {
  try {
    const { organization, project, pat, forceRefresh } = req.body || {};
    const savedConfig = readDevOpsConfig();
    const org = String(organization || savedConfig.organization || "").trim();
    const proj = String(project || savedConfig.project || "").trim();
    const token = (pat && !String(pat).includes("••••")) ? String(pat).trim() : String(savedConfig.pat || "").trim();

    if (!org || !proj || !token) {
      res.status(400).json({ error: "Credenciais do Azure DevOps incompletas (organization, project, pat)." });
      return;
    }

    const inspection = await inspectDevOpsTaskFields(org, proj, token, Boolean(forceRefresh));
    if (!inspection.available) {
      res.status(400).json({ success: false, error: inspection.error || "Não foi possível consultar campos do Azure DevOps." });
      return;
    }

    res.json({
      success: true,
      dateFieldCandidates: inspection.dateFieldCandidates,
      recommendedStartDateField: inspection.recommendedStartDateField,
      recommendedTargetDateField: inspection.recommendedTargetDateField,
      effortFields: inspection.effortFields,
      totalFields: inspection.fields.length
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || "Erro interno ao consultar campos do Azure DevOps." });
  }
});

// API Route: Create Task (Incident / Improvement)
router.post("/devops/story-options", async (req: express.Request, res: express.Response) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const { organization, project, pat, kind, uid } = req.body;
    const epic = kind === "Nova Automação";
    const story = kind === "Incidente" || kind === "Agendamento de Execução" ? "Sustentação"
      : kind === "Melhoria" || kind === "Demanda Interna" ? "Melhoria" : "";
    if (!epic && !story) return res.status(400).json({ error: "Tipo inválido." });
    const saved = readDevOpsConfig();
    const shared = !pat || String(pat).includes("••••");
    // A shared credential must never be redirected to a caller-supplied project.
    if (shared) {
      const bearer = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
      if (!bearer || typeof uid !== "string" || !uid || uid.includes("/")) return res.sendStatus(401);
      try {
        const identity = await PowerBIService.verifyFirebaseIdToken(bearer, uid);
        if (identity.uid !== uid) return res.sendStatus(403);
        if (uid !== NEXUS_OWNER_UID) {
          const db = firebaseConfig.firestoreDatabaseId || "(default)";
          const member = await fetch("https://firestore.googleapis.com/v1/projects/" + firebaseConfig.projectId +
            "/databases/" + db + "/documents/users/" + encodeURIComponent(NEXUS_OWNER_UID) + "/members/" + encodeURIComponent(uid),
            { headers: { Authorization: "Bearer " + bearer }, signal: AbortSignal.timeout(8000) });
          if (!member.ok) return res.sendStatus(403);
          const fields = (await member.json()).fields;
          if (fields?.status?.stringValue !== "active" || fields.mustChangePassword?.booleanValue) return res.sendStatus(403);
        }
      } catch { return res.sendStatus(403); }
      if (!saved.isActive || organization !== saved.organization || project !== saved.project) return res.sendStatus(403);
    }
    const token = String(shared ? saved.pat || "" : pat).trim();
    if (!token || !organization || !project) return res.sendStatus(400);
    const base = "https://dev.azure.com/" + encodeURIComponent(organization) + "/" + encodeURIComponent(project) + "/_apis/wit/";
    const post = async (path: string, data: object) => {
      const response = await fetch(base + path, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(":" + token).toString("base64") },
        body: JSON.stringify(data)
      });
      if (!response.ok) throw new Error("Azure");
      return response.json();
    };
    const items = async (ids: number[]) => {
      const result: any[] = [];
      for (let i = 0; i < ids.length; i += 200) {
        const batch = await post("workitemsbatch?api-version=7.1", {
          ids: ids.slice(i, i + 200), errorPolicy: "Omit",
          fields: ["System.Title", "System.WorkItemType", "System.Parent", "System.TeamProject"]
        });
        result.push(...batch.value);
      }
      return result;
    };
    const filter = epic ? "[System.WorkItemType] = 'Epic'"
      : "[System.WorkItemType] = 'User Story' AND [System.Title] CONTAINS '" + story + "'";
    const stories: any[] = [];
    let lastId = 0;
    while (true) {
      const page = await post("wiql?$top=1000&api-version=7.1", {
        query: "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND " +
          filter + " AND [System.Id] > " + lastId + " ORDER BY [System.Id] ASC"
      });
      const ids = page.workItems.map((item: { id: number }) => item.id);
      stories.push(...await items(ids));
      if (ids.length < 1000) break;
      const next = ids[ids.length - 1];
      if (!Number.isSafeInteger(next) || next <= lastId) throw new Error("Page");
      lastId = next;
    }
    if (epic) {
      const options = stories.filter(item => item.fields["System.WorkItemType"] === "Epic")
        .map(item => ({ id: String(item.id), feature: String(item.fields["System.Title"]), title: "" }));
      return res.json(options.sort((a, b) => a.feature.localeCompare(b.feature, "pt-BR", { numeric: true })));
    }
    const parents = [...new Set<number>(stories.map(s => s.fields["System.Parent"]).filter(Number.isSafeInteger))];
    const features = new Map((await items(parents)).filter(f => f.fields["System.WorkItemType"] === "Feature").map(f => [f.id, f.fields]));
    const options = stories.flatMap(s => {
      const parent = features.get(s.fields["System.Parent"]);
      if (!parent || parent["System.TeamProject"] !== s.fields["System.TeamProject"] ||
          s.fields["System.WorkItemType"] !== "User Story" || !s.fields["System.Title"].toLowerCase().includes(story.toLowerCase())) return [];
      return [{ id: String(s.id), title: s.fields["System.Title"], feature: parent["System.Title"] }];
    });
    res.json(options.sort((a, b) => a.feature.localeCompare(b.feature, "pt-BR")));
  } catch {
    res.status(502).json({ error: "Não foi possível consultar as User Stories." });
  }
});

router.post("/devops/create-task", async (req: express.Request, res: express.Response) => {
  try {
    const {
      organization,
      project,
      pat,
      userStoryId,
      title,
      estimate,
      completed,
      tag,
      iterationPath,
      startDate,
      endDate,
      startDateField,
      targetDateField
    } = req.body;

    const savedConfig = readDevOpsConfig();
    const org = String(organization || savedConfig.organization || "").trim();
    const proj = String(project || savedConfig.project || "").trim();
    const token = (pat && !String(pat).includes("••••")) ? String(pat).trim() : String(savedConfig.pat || "").trim();
    const userStory = String(userStoryId || "").trim();

    if (!org || !proj || !token || !userStory || !title) {
      res.status(400).json({ error: "Missing required DevOps fields (organization, project, pat, userStoryId, title)" });
      return;
    }

    const url = `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(proj)}/_apis/wit/workitems/$Task?api-version=7.0`;
    
    const body: any[] = [
      {
        "op": "add",
        "path": "/fields/System.Title",
        "value": title
      }
    ];

    if (estimate !== undefined && estimate !== null && estimate !== "" && !isNaN(Number(estimate)) && Number(estimate) >= 0) {
      body.push({
        "op": "add",
        "path": "/fields/Microsoft.VSTS.Scheduling.OriginalEstimate",
        "value": Number(estimate)
      });
    }

    if (completed !== undefined && completed !== null && completed !== "" && !isNaN(Number(completed)) && Number(completed) >= 0) {
      body.push({
        "op": "add",
        "path": "/fields/Microsoft.VSTS.Scheduling.CompletedWork",
        "value": Number(completed)
      });
    }

    const dateResolution = await resolveDevOpsDateOperations({
      org,
      proj,
      token,
      startDate,
      endDate,
      requestedStartDateField: startDateField,
      requestedTargetDateField: targetDateField,
      savedConfig
    });
    if (dateResolution.operations.length > 0) {
      body.push(...dateResolution.operations);
    }

    if (tag) {
      body.push({
        "op": "add",
        "path": "/fields/System.Tags",
        "value": tag
      });
    }

    // Add Iteration Path if provided
    if (iterationPath && String(iterationPath).trim()) {
      body.push({
        "op": "add",
        "path": "/fields/System.IterationPath",
        "value": String(iterationPath).trim()
      });
    }

    // Add parent relation to User Story
    body.push({
      "op": "add",
      "path": "/relations/-",
      "value": {
        "rel": "System.LinkTypes.Hierarchy-Reverse",
        "url": `https://dev.azure.com/${encodeURIComponent(org)}/_apis/wit/workItems/${userStory}`
      }
    });

    let response = await fetch(url, {
      method: "POST",
      headers: getDevOpsHeaders(token),
      body: JSON.stringify(body)
    });

    let warning: string | undefined;
    let finalAppliedDateFields = [...dateResolution.appliedDateFields];
    const finalSkippedDateFields = [...dateResolution.skippedDateFields];

    if (!response.ok && response.status !== 203 && response.status !== 401 && response.status !== 403 && dateResolution.operations.length > 0) {
      const errPreview = await response.text();
      const datePaths = new Set(dateResolution.operations.map((op) => op.path));
      const withoutDates = body.filter((item) => !datePaths.has(item.path));
      const fallbackRes = await fetch(url, {
        method: "POST",
        headers: getDevOpsHeaders(token),
        body: JSON.stringify(withoutDates)
      });
      if (fallbackRes.ok) {
        response = fallbackRes;
        finalSkippedDateFields.push(...finalAppliedDateFields);
        finalAppliedDateFields = [];
        warning = `Task criada com horas e vínculo à User Story, mas os campos de data (${dateResolution.appliedDateFields.join(", ")}) não foram aceitos pelo projeto no Azure DevOps (${errPreview.slice(0, 120)}).`;
      } else {
        const fallbackErr = await fallbackRes.text();
        res.status(fallbackRes.status).json({ error: `Erro na API do Azure DevOps: ${fallbackErr}` });
        return;
      }
    }

    if (!response.ok || response.status === 203) {
      const errText = await response.text();
      const isAuthError = response.status === 203 || errText.includes("signin") || errText.includes("login") || errText.includes("Object moved");
      if (isAuthError) {
        res.status(401).json({ error: "Erro de Autenticação com o Azure DevOps: O PAT (Personal Access Token) fornecido é inválido, expirou ou a organização/projeto informados estão incorretos." });
      } else {
        res.status(response.status).json({ error: `Erro na API do Azure DevOps: ${errText}` });
      }
      return;
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      res.status(400).json({ error: "Resposta inesperada do Azure DevOps (não-JSON). Verifique se o PAT possui permissões adequadas." });
      return;
    }

    const data = await response.json() as { id: number };
    res.json({
      success: true,
      id: data.id,
      title,
      iterationPath: iterationPath || undefined,
      estimate: estimate !== undefined ? Number(estimate) : undefined,
      completed: completed !== undefined ? Number(completed) : undefined,
      appliedDateFields: finalAppliedDateFields,
      skippedDateFields: finalSkippedDateFields.length > 0 ? finalSkippedDateFields : undefined,
      warning
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || "Internal Server Error" });
  }
});

// API Route: Create Complete Feature Lifecycle Structure for New Automation
async function createAutomationStructure(org: string, proj: string, token: string, epic: string, name: string, cleanIteration?: string) {
    if (!/^[1-9]\d*$/.test(epic)) throw new Error("Informe um ID de Epic válido.");
    const headers = getDevOpsHeaders(token);

    // Helper function to create standard work item
    async function createWorkItem(type: string, title: string, parentId?: string | number, tag?: string) {
      const typeFormatted = encodeURIComponent(type);
      const url = `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(proj)}/_apis/wit/workitems/$${typeFormatted}?api-version=7.0`;

      const body: any[] = [
        {
          "op": "add",
          "path": "/fields/System.Title",
          "value": title
        }
      ];

      if (tag) {
        body.push({
          "op": "add",
          "path": "/fields/System.Tags",
          "value": tag
        });
      }

      // Add Iteration Path to all items in structure if provided
      if (cleanIteration) {
        body.push({
          "op": "add",
          "path": "/fields/System.IterationPath",
          "value": cleanIteration
        });
      }

      if (parentId) {
        body.push({
          "op": "add",
          "path": "/relations/-",
          "value": {
            "rel": "System.LinkTypes.Hierarchy-Reverse",
            "url": `https://dev.azure.com/${encodeURIComponent(org)}/_apis/wit/workItems/${parentId}`
          }
        });
      }

      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body)
      });

      if (!response.ok || response.status === 203) {
        const errText = await response.text();
        const isAuthError = response.status === 203 || errText.includes("signin") || errText.includes("login") || errText.includes("Object moved");
        if (isAuthError) {
          throw new Error("Erro de Autenticação com o Azure DevOps: O PAT informado é inválido ou expirou.");
        }
        throw new Error(`Erro ao criar ${type} (${title}): ${errText}`);
      }

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error("Resposta inesperada do Azure DevOps (não-JSON).");
      }

      const data = await response.json() as { id: number };
      return data.id;
    }

    // Helper function to create User Story and its child Tasks
    async function createUserStory(featureId: number, title: string, tasks: string[]) {
      let tag: string | undefined = undefined;
      const normalizedTitle = title.toLowerCase();
      if (normalizedTitle.includes("sustentação") || normalizedTitle.includes("sustentacao")) {
        tag = "Sustentação";
      } else if (normalizedTitle.includes("melhoria")) {
        tag = "Melhoria";
      }

      const usId = await createWorkItem("User Story", title, featureId, tag);

      for (const task of tasks) {
        await createWorkItem("Task", task, usId, tag);
      }

      return usId;
    }

    // 1. Create Feature under Epic
    const featureId = await createWorkItem("Feature", `N/A | ${name}`, epic);

    // 2. Create User Story structure sequentially
    const us1 = await createUserStory(featureId, "Preparação Comitê CoE", [
      "Reunião com área de negócio",
      "Desenho Macro",
      "Estudo de viabilidade funcional",
      "Estudo de viabilidade técnico",
      "Template CoE",
      "Cerimônia CoE"
    ]);

    const us2 = await createUserStory(featureId, "Fluxograma do Processo", [
      "Elaborar desenho AS IS",
      "Validar desenho AS IS",
      "Elaborar desenho TO BE",
      "Validar desenho TO BE"
    ]);

    const us3 = await createUserStory(featureId, "Especificação do Processo", [
      "Elaborar PDD",
      "Validar PDD",
      "Elaborar DoR",
      "Validar DoR",
      "Elaborar SDD",
      "Validar SDD",
      "Elaborar Plano de Teste QA"
    ]);

    const us4 = await createUserStory(featureId, "Desenvolvimento", [
      "Tarefa Item 6.1",
      "Tarefa Item 6.2",
      "Elaborar DoD",
      "Validar DoD"
    ]);

    const us5 = await createUserStory(featureId, "QA Homologação | Produção | Execução Assistida", [
      "Executar QA Homologação | Produção",
      "Validar QA Homologação | Produção",
      "Acompanhar Primeiras Execuções"
    ]);

    const us6 = await createUserStory(featureId, "Sustentação", [
      "Nº Chamado | Tipo do Incidente"
    ]);

    const us7 = await createUserStory(featureId, "Melhoria", [
      "Nº Chamado | Melhoria da automação"
    ]);

    return {
      success: true,
      featureId,
      iterationPath: cleanIteration || undefined,
      userStories: {
        coe: us1,
        flowchart: us2,
        specification: us3,
        development: us4,
        qa: us5,
        sustentation: us6,
        improvement: us7
      }
    };
}

router.post("/devops/create-structure", async (req: express.Request, res: express.Response) => {
  try {
    const { organization, project, pat, epicId, projectName, iterationPath } = req.body;

    const savedConfig = readDevOpsConfig();
    const org = String(organization || savedConfig.organization || "").trim();
    const proj = String(project || savedConfig.project || "").trim();
    const token = (pat && !String(pat).includes("••••")) ? String(pat).trim() : String(savedConfig.pat || "").trim();
    const epic = String(epicId || "").trim();
    const name = String(projectName || "").trim();
    const cleanIteration = iterationPath && String(iterationPath).trim() ? String(iterationPath).trim() : (savedConfig.defaultIterationPath || undefined);

    if (!org || !proj || !token || !epic || !name) {
      res.status(400).json({ error: "Missing required DevOps fields (organization, project, pat, epicId, projectName)" });
      return;
    }

    res.json(await createAutomationStructure(org, proj, token, epic, name, cleanIteration));
  } catch (error: any) {
    res.status(500).json({ error: error.message || "Internal Server Error in Structure Creation" });
  }
});

// API Route: Update Work Item (Task, User Story, Feature, etc.) - accepts PATCH and POST for proxy compatibility
const handleDevOpsUpdateTask = async (req: express.Request, res: express.Response) => {
  try {
    const {
      organization,
      project,
      pat,
      id,
      title,
      status,
      estimate,
      completed,
      assignee,
      iterationPath,
      startDate,
      endDate,
      startDateField,
      targetDateField
    } = req.body;

    const savedConfig = readDevOpsConfig();
    const org = String(organization || savedConfig.organization || "").trim();
    const proj = String(project || savedConfig.project || "").trim();
    const token = (pat && !String(pat).includes("••••")) ? String(pat).trim() : String(savedConfig.pat || "").trim();
    const workItemId = String(id || "").trim();

    if (!org || !proj || !token || !workItemId) {
      res.status(400).json({ error: "Missing required DevOps fields (organization, project, pat, id)" });
      return;
    }

    const url = `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(proj)}/_apis/wit/workitems/${encodeURIComponent(workItemId)}?api-version=7.0`;

    const body: any[] = [];

    if (title !== undefined && title !== null) {
      body.push({
        "op": "add",
        "path": "/fields/System.Title",
        "value": String(title)
      });
    }

    if (status !== undefined && status !== null) {
      const localStatus = String(status);
      const statusMap: Record<string, string> = {
        'Novo': 'New',
        'Pendente': 'New',
        'Backlog': 'New',
        'Em Atendimento': 'Active',
        'Em Progresso': 'Active',
        'Aguardando': 'Active',
        'Resolvido': 'Resolved',
        'Fechado': 'Closed',
        'Concluído': 'Closed',
      };
      const mappedState = statusMap[localStatus] || localStatus;
      
      body.push({
        "op": "add",
        "path": "/fields/System.State",
        "value": mappedState
      });
    }

    if (estimate !== undefined && estimate !== null && estimate !== "" && !isNaN(Number(estimate)) && Number(estimate) >= 0) {
      body.push({
        "op": "add",
        "path": "/fields/Microsoft.VSTS.Scheduling.OriginalEstimate",
        "value": Number(estimate)
      });
    }

    if (completed !== undefined && completed !== null && completed !== "" && !isNaN(Number(completed)) && Number(completed) >= 0) {
      body.push({
        "op": "add",
        "path": "/fields/Microsoft.VSTS.Scheduling.CompletedWork",
        "value": Number(completed)
      });
    }

    const dateResolution = await resolveDevOpsDateOperations({
      org,
      proj,
      token,
      startDate,
      endDate,
      requestedStartDateField: startDateField,
      requestedTargetDateField: targetDateField,
      savedConfig
    });
    if (dateResolution.operations.length > 0) {
      body.push(...dateResolution.operations);
    }

    if (assignee !== undefined && assignee !== null) {
      body.push({
        "op": "add",
        "path": "/fields/System.AssignedTo",
        "value": String(assignee)
      });
    }

    // Update Iteration Path if passed
    if (iterationPath !== undefined && iterationPath !== null && String(iterationPath).trim()) {
      body.push({
        "op": "add",
        "path": "/fields/System.IterationPath",
        "value": String(iterationPath).trim()
      });
    }

    if (body.length === 0) {
      res.status(400).json({ error: "Nenhum campo fornecido para atualização no DevOps." });
      return;
    }

    const response = await fetch(url, {
      method: "PATCH",
      headers: getDevOpsHeaders(token),
      body: JSON.stringify(body)
    });

    if (!response.ok || response.status === 203) {
      const errText = await response.text();
      const warnings: string[] = [];
      let workingBody = [...body];
      let appliedDateFields = [...dateResolution.appliedDateFields];
      const skippedDateFields = [...dateResolution.skippedDateFields];

      const isAuthFailure =
        response.status === 203 ||
        response.status === 401 ||
        response.status === 403 ||
        errText.includes("signin") ||
        errText.includes("login") ||
        errText.includes("Object moved");

      if (!isAuthFailure) {
        const isStateError = errText.toLowerCase().includes("state") || errText.toLowerCase().includes("transição") || errText.toLowerCase().includes("transition");
        if (isStateError && status !== undefined) {
          workingBody = workingBody.filter(item => item.path !== "/fields/System.State");
          warnings.push("o Estado não pôde ser alterado no Azure DevOps");
        }

        if (dateResolution.operations.length > 0) {
          const datePaths = new Set(dateResolution.operations.map(op => op.path));
          const hasDateError =
            dateResolution.appliedDateFields.some(f => errText.toLowerCase().includes(f.toLowerCase())) ||
            errText.toLowerCase().includes("date") ||
            errText.toLowerCase().includes("tf401320") ||
            !isStateError;
          if (hasDateError) {
            workingBody = workingBody.filter(item => !datePaths.has(item.path));
            skippedDateFields.push(...appliedDateFields);
            appliedDateFields = [];
            warnings.push("os campos de data não foram aceitos pelo template do Azure DevOps");
          }
        }
      }

      if (warnings.length > 0 && workingBody.length > 0 && workingBody.length < body.length) {
        const fallbackRes = await fetch(url, {
          method: "PATCH",
          headers: getDevOpsHeaders(token),
          body: JSON.stringify(workingBody)
        });
        if (fallbackRes.ok) {
          res.json({
            success: true,
            id: workItemId,
            appliedDateFields,
            skippedDateFields: skippedDateFields.length > 0 ? skippedDateFields : undefined,
            warning: `Os campos principais/horas/iteração foram atualizados, mas ${warnings.join(" e ")}.`
          });
          return;
        }
      }

      const isAuthError = response.status === 203 || errText.includes("signin") || errText.includes("login") || errText.includes("Object moved");
      if (isAuthError) {
        res.status(401).json({ error: "Erro de Autenticação com o Azure DevOps: O PAT fornecido é inválido ou expirou." });
      } else {
        res.status(response.status).json({ error: `Erro na API do Azure DevOps: ${errText}` });
      }
      return;
    }

    const data = await response.json() as { id: number };
    res.json({
      success: true,
      id: data.id,
      appliedDateFields: dateResolution.appliedDateFields,
      skippedDateFields: dateResolution.skippedDateFields.length > 0 ? dateResolution.skippedDateFields : undefined
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || "Internal Server Error in Update" });
  }
};

router.patch("/devops/update-task", handleDevOpsUpdateTask);
router.post("/devops/update-task", handleDevOpsUpdateTask);

// -------------------------------------------------------------
// AI AGENT API (REST & Tool-Calling for Autonomous AI Agents)
// -------------------------------------------------------------

// Open API Spec & Tool Definition for AI Agents (OpenAI, Claude, LangChain, CrewAI)
router.get("/ai/spec", (req: express.Request, res: express.Response) => {
  const host = req.get("host") || "localhost:3000";
  const protocol = req.protocol || "http";
  const baseUrl = `${protocol}://${host}/api/ai`;

  res.json({
    name: "Nexus Project AI Agent API",
    version: "2.5.0",
    description: "API de integração e operação autônoma do Nexus Project para Agentes de Inteligência Artificial.",
    baseUrl,
    authentication: {
      type: "apiKey",
      header: "X-Nexus-API-Key",
      alternativeHeader: "Authorization: Bearer <key>",
      queryParam: "api_key"
    },
    tools: [
      {
        name: "list_tasks",
        description: "Lista todas as demandas cadastradas na plataforma Nexus, com suporte a filtros por status, tipo, desenvolvedor atribuído, prioridade, busca textual e caminho de iteração.",
        parameters: {
          type: "object",
          properties: {
            status: { type: "string", description: "Filtro por status (ex: 'Novo', 'Em Atendimento', 'Aguardando', 'Concluído', 'Pendente')" },
            type: { type: "string", description: "Filtro por tipo de demanda ('Incidente', 'Melhoria', 'Nova Automação', 'Agendamento de Execução', 'Demanda Interna')" },
            assignee: { type: "string", description: "Nome do desenvolvedor responsável" },
            priority: { type: "string", description: "Prioridade ('Baixa', 'Média', 'Alta', 'Crítica')" },
            iterationPath: { type: "string", description: "Caminho da Iteração / Sprint no Azure DevOps" },
            search: { type: "string", description: "Termo de busca textual no resumo, solicitante ou ID" },
            limit: { type: "integer", description: "Quantidade máxima de registros retornados (padrão 100)" }
          }
        }
      },
      {
        name: "get_task",
        description: "Obtém detalhes completos de uma demanda específica pelo seu ID (ex: 'DEM-1001' ou ID alfanumérico).",
        parameters: {
          type: "object",
          required: ["id"],
          properties: {
            id: { type: "string", description: "Identificador único da demanda" }
          }
        }
      },
      {
        name: "create_task",
        description: "Cria uma nova demanda na plataforma Nexus (Nova Automação, Incidente, Melhoria, Agendamento ou Demanda Interna). Opcionalmente dispara sincronização com o Azure DevOps.",
        parameters: {
          type: "object",
          required: ["summary"],
          properties: {
            summary: { type: "string", description: "Título / Resumo da demanda" },
            type: { type: "string", enum: ["Nova Automação", "Incidente", "Melhoria", "Agendamento de Execução", "Demanda Interna"], description: "Tipo da demanda (padrão: 'Nova Automação')" },
            priority: { type: "string", enum: ["Baixa", "Média", "Alta", "Crítica"], description: "Prioridade da demanda (padrão: 'Média')" },
            status: { type: "string", description: "Status inicial (padrão: 'Novo')" },
            assignee: { type: "string", description: "Nome do desenvolvedor responsável" },
            requester: { type: "string", description: "Nome da pessoa ou área solicitante" },
            startDate: { type: "string", description: "Data de início formato YYYY-MM-DD" },
            endDate: { type: "string", description: "Data de término / prazo formato YYYY-MM-DD" },
            estimatedTime: { type: "string", description: "Tempo estimado (ex: '16h', '2d')" },
            fteValue: { type: "number", description: "Ganho estimado de FTE" },
            managementArea: { type: "string", description: "Gerência ou área de negócio" },
            iterationPath: { type: "string", description: "Iteration Path no Azure DevOps (ex: 'Hyperautomation\\Sprint 1')" },
            devopsEpicId: { type: "string", description: "ID da Epic pai no Azure DevOps (para Nova Automação)" },
            devopsUserStoryId: { type: "string", description: "ID da User Story pai no Azure DevOps (para Incidente/Melhoria)" },
            syncDevOps: { type: "boolean", description: "Se true, tenta sincronizar e criar o work item automaticamente no Azure DevOps se as credenciais estiverem ativas" }
          }
        }
      },
      {
        name: "update_task",
        description: "Atualiza uma demanda existente no Nexus (muda status, responsável, horas, datas, blocker, iterationPath, etc.).",
        parameters: {
          type: "object",
          required: ["id"],
          properties: {
            id: { type: "string", description: "ID da demanda a ser atualizada" },
            status: { type: "string", description: "Novo status da demanda" },
            summary: { type: "string", description: "Novo título / resumo" },
            assignee: { type: "string", description: "Novo desenvolvedor responsável" },
            priority: { type: "string", description: "Nova prioridade" },
            actualTime: { type: "string", description: "Horas realizadas (ex: '10h')" },
            estimatedTime: { type: "string", description: "Horas estimadas" },
            iterationPath: { type: "string", description: "Novo Iteration Path no DevOps" },
            blocker: { type: "string", description: "Motivo de impedimento/bloqueio" },
            note: { type: "string", description: "Nota ou comentário a registrar no histórico" },
            syncDevOps: { type: "boolean", description: "Sincronizar alteração no Azure DevOps se vinculado" }
          }
        }
      },
      {
        name: "delete_task",
        description: "Remove uma demanda do Nexus.",
        parameters: {
          type: "object",
          required: ["id"],
          properties: {
            id: { type: "string", description: "ID da demanda a ser excluída" }
          }
        }
      },
      {
        name: "get_metrics",
        description: "Retorna indicadores executivos e KPIs da plataforma Nexus (totais de demandas por status, atrasadas, FTE total, alocação de equipe).",
        parameters: { type: "object", properties: {} }
      },
      {
        name: "list_developers",
        description: "Lista os desenvolvedores da equipe com contagem de demandas ativas e horas alocadas.",
        parameters: { type: "object", properties: {} }
      },
      {
        name: "list_robots",
        description: "Lista todos os robôs RPA cadastrados no Totem/Gestão de Robôs com status e responsável.",
        parameters: { type: "object", properties: {} }
      }
    ]
  });
});

// OpenAPI 3.0 Standard Schema Endpoint
router.get("/ai/openapi.json", (req: express.Request, res: express.Response) => {
  const host = req.get("host") || "localhost:3000";
  const protocol = req.protocol || "http";

  res.json({
    openapi: "3.0.0",
    info: {
      title: "Nexus Project Agent API",
      version: "2.5.0",
      description: "API REST & Tool Calling para Agentes de Inteligência Artificial operarem a plataforma Nexus Project."
    },
    servers: [{ url: `${protocol}://${host}/api` }],
    paths: {
      "/ai/tasks": {
        get: {
          summary: "Listar demandas",
          parameters: [
            { name: "status", in: "query", schema: { type: "string" } },
            { name: "type", in: "query", schema: { type: "string" } },
            { name: "assignee", in: "query", schema: { type: "string" } },
            { name: "priority", in: "query", schema: { type: "string" } },
            { name: "search", in: "query", schema: { type: "string" } }
          ],
          responses: { "200": { description: "Lista de demandas retornada com sucesso" } }
        },
        post: {
          summary: "Criar demanda",
          requestBody: {
            required: true,
            content: { "application/json": { schema: { type: "object", properties: { summary: { type: "string" }, type: { type: "string" } } } } }
          },
          responses: { "201": { description: "Demanda criada com sucesso" } }
        }
      },
      "/ai/tasks/{id}": {
        get: {
          summary: "Obter detalhes de uma demanda",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Detalhes da demanda" } }
        },
        patch: {
          summary: "Atualizar demanda",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Demanda atualizada com sucesso" } }
        },
        delete: {
          summary: "Excluir demanda",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Demanda excluída com sucesso" } }
        }
      },
      "/ai/metrics": {
        get: {
          summary: "Obter métricas e KPIs consolidados",
          responses: { "200": { description: "Métricas retornadas com sucesso" } }
        }
      },
      "/ai/execute-tool": {
        post: {
          summary: "Execução unificada de ferramenta para LLM",
          responses: { "200": { description: "Resultado da ferramenta executada" } }
        }
      }
    }
  });
});

// AI Agent System Status and Health
router.get("/ai/status", (req: express.Request, res: express.Response) => {
  const store = readServerStore();
  const agentConfig = readAgentConfig();

  res.json({
    status: "online",
    system: "Nexus Project",
    version: "2.5.0",
    aiAgentIntegration: {
      enabled: agentConfig.isEnabled,
      activeKeyPrefix: agentConfig.apiKey.substring(0, 8) + "...",
      allowCreate: agentConfig.allowCreate,
      allowUpdate: agentConfig.allowUpdate,
      allowDelete: agentConfig.allowDelete
    },
    dataCounts: {
      tasks: store.tasks.length,
      devs: store.devs.length,
      robots: store.robots.length,
      lastSyncAt: store.lastSyncAt
    },
    message: "Nexus AI Agent API pronta para conexões autônomas de agentes de IA."
  });
});

// API Config (Read & Regenerate API Key)
router.get("/ai/config", (req: express.Request, res: express.Response) => {
  const config = readAgentConfig();
  res.json({
    apiKey: config.apiKey,
    isEnabled: config.isEnabled,
    allowCreate: config.allowCreate,
    allowUpdate: config.allowUpdate,
    allowDelete: config.allowDelete,
    createdAt: config.createdAt
  });
});

router.post("/ai/config", (req: express.Request, res: express.Response) => {
  try {
    const current = readAgentConfig();
    const { apiKey, isEnabled, allowCreate, allowUpdate, allowDelete, regenerate } = req.body;

    let newKey = current.apiKey;
    if (regenerate) {
      const randomSuffix = Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10);
      newKey = `nexus_sk_${randomSuffix}`;
    } else if (apiKey && String(apiKey).trim()) {
      newKey = String(apiKey).trim();
    }

    const updated = {
      apiKey: newKey,
      isEnabled: isEnabled !== undefined ? Boolean(isEnabled) : current.isEnabled,
      allowCreate: allowCreate !== undefined ? Boolean(allowCreate) : current.allowCreate,
      allowUpdate: allowUpdate !== undefined ? Boolean(allowUpdate) : current.allowUpdate,
      allowDelete: allowDelete !== undefined ? Boolean(allowDelete) : current.allowDelete,
      createdAt: current.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    writeAgentConfig(updated);
    res.json({ success: true, config: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Sync endpoint for the Nexus web client to push state to server disk
router.post("/ai/sync", (req: express.Request, res: express.Response) => {
  try {
    const { tasks, devs, robots, deletedTaskIds } = req.body;
    let cleanTasks = tasks;
    if (Array.isArray(deletedTaskIds) && deletedTaskIds.length > 0) {
      const delSet = new Set(deletedTaskIds.map((id: string) => String(id).trim().toLowerCase()));
      if (Array.isArray(cleanTasks)) {
        cleanTasks = cleanTasks.filter((t: any) => !delSet.has(String(t.id).trim().toLowerCase()));
      }
    }
    const updated = writeServerStore({ tasks: cleanTasks, devs, robots });
    res.json({ success: true, count: updated.tasks.length, syncedAt: updated.lastSyncAt });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Direct task deletion endpoint for the web client (prunes instantly from server store)
router.delete("/client/tasks/:id", (req: express.Request, res: express.Response) => {
  try {
    const taskId = String(req.params.id).trim().toLowerCase();
    const store = readServerStore();
    const filtered = store.tasks.filter(t => String(t.id).trim().toLowerCase() !== taskId);
    writeServerStore({ tasks: filtered });
    res.json({ success: true, message: `Demanda ${req.params.id} removida do servidor com sucesso.` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Sync endpoint for web client to pull tasks created/modified by AI agents
router.get("/ai/sync", (req: express.Request, res: express.Response) => {
  const store = readServerStore();
  res.json({
    tasks: store.tasks,
    devs: store.devs,
    robots: store.robots,
    lastSyncAt: store.lastSyncAt
  });
});

// List Tasks (AI Agent Query)
router.get("/ai/tasks", validateAIAgentKey, (req: express.Request, res: express.Response) => {
  try {
    const store = readServerStore();
    let result = [...store.tasks];

    const { status, type, assignee, priority, search, iterationPath, limit, offset } = req.query;

    if (status) {
      const statusList = String(status).split(",").map(s => s.trim().toLowerCase());
      result = result.filter(t => t.status && statusList.includes(t.status.toLowerCase()));
    }

    if (type) {
      const typeStr = String(type).trim().toLowerCase();
      result = result.filter(t => t.type && t.type.toLowerCase() === typeStr);
    }

    if (assignee) {
      const assigneeStr = String(assignee).trim().toLowerCase();
      result = result.filter(t => t.assignee && t.assignee.toLowerCase().includes(assigneeStr));
    }

    if (priority) {
      const priorityStr = String(priority).trim().toLowerCase();
      result = result.filter(t => t.priority && t.priority.toLowerCase() === priorityStr);
    }

    if (iterationPath) {
      const iterStr = String(iterationPath).trim().toLowerCase();
      result = result.filter(t => t.iterationPath && t.iterationPath.toLowerCase().includes(iterStr));
    }

    if (search) {
      const query = String(search).trim().toLowerCase();
      result = result.filter(t => 
        (t.summary && t.summary.toLowerCase().includes(query)) ||
        (t.id && t.id.toLowerCase().includes(query)) ||
        (t.requester && t.requester.toLowerCase().includes(query)) ||
        (t.automationName && t.automationName.toLowerCase().includes(query))
      );
    }

    const total = result.length;
    const start = offset ? parseInt(String(offset), 10) : 0;
    const take = limit ? parseInt(String(limit), 10) : 100;
    const paginated = result.slice(start, start + take);

    res.json({
      success: true,
      total,
      count: paginated.length,
      offset: start,
      limit: take,
      tasks: paginated
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Single Task by ID
router.get("/ai/tasks/:id", validateAIAgentKey, (req: express.Request, res: express.Response) => {
  const store = readServerStore();
  const taskId = String(req.params.id).trim();
  const task = store.tasks.find(t => String(t.id).trim().toLowerCase() === taskId.toLowerCase());

  if (!task) {
    res.status(404).json({ error: `Demanda com ID '${taskId}' não foi encontrada.` });
    return;
  }

  res.json({ success: true, task });
});

// Create Task via AI Agent
router.post("/ai/tasks", validateAIAgentKey, async (req: express.Request, res: express.Response) => {
  try {
    const agentConfig = readAgentConfig();
    if (!agentConfig.allowCreate) {
      res.status(403).json({ error: "A criação de demandas por Agentes de IA foi desativada nas configurações." });
      return;
    }

    const {
      summary,
      type = "Nova Automação",
      priority = "Média",
      status = "Novo",
      assignee = null,
      requester = "Agente de IA",
      startDate,
      endDate,
      estimatedTime = "8h",
      fteValue,
      managementArea,
      iterationPath,
      devopsEpicId,
      devopsUserStoryId,
      syncDevOps = false,
      blocker,
      subTasks
    } = req.body;

    if (!summary || !String(summary).trim()) {
      res.status(400).json({ error: "O campo 'summary' (resumo da demanda) é obrigatório." });
      return;
    }

    const store = readServerStore();
    
    // Auto-generate next ID
    const nextNum = store.tasks.length + 1;
    const generatedId = `DEM-${String(nextNum).padStart(4, "0")}`;

    const newTask: any = {
      id: generatedId,
      summary: String(summary).trim(),
      type: type || "Nova Automação",
      priority: priority || "Média",
      status: status || "Novo",
      assignee: assignee || null,
      requester: requester || "Agente de IA",
      createdAt: new Date().toISOString(),
      startDate: startDate || new Date().toISOString().split("T")[0],
      endDate: endDate || "",
      estimatedTime: estimatedTime || "8h",
      actualTime: "0h",
      fteValue: fteValue ? Number(fteValue) : 0,
      managementArea: managementArea || "",
      iterationPath: iterationPath ? String(iterationPath).trim() : "",
      devopsEpicId: devopsEpicId ? String(devopsEpicId).trim() : undefined,
      devopsUserStoryId: devopsUserStoryId ? String(devopsUserStoryId).trim() : undefined,
      blocker: blocker || undefined,
      subTasks: Array.isArray(subTasks) ? subTasks : [],
      history: [
        {
          id: `hist_${Date.now()}`,
          date: new Date().toISOString(),
          user: "Agente de IA",
          action: `Demanda criada automaticamente via API de Agentes (tipo: ${type}, prioridade: ${priority})`
        }
      ]
    };

    // If Azure DevOps sync is requested and configured
    let devopsSyncResult: any = null;
    if (syncDevOps) {
      const devopsConfig = readDevOpsConfig();
      if (devopsConfig.isActive && devopsConfig.pat && devopsConfig.organization && devopsConfig.project) {
        try {
          if (type === "Nova Automação" && devopsEpicId) {
            const structure = await createAutomationStructure(
              devopsConfig.organization, devopsConfig.project, devopsConfig.pat,
              String(devopsEpicId).trim(), newTask.automationName?.trim() || newTask.summary,
              newTask.iterationPath || devopsConfig.defaultIterationPath || undefined
            );
            newTask.devopsFeatureId = String(structure.featureId);
            devopsSyncResult = structure;
          } else if ((type === "Incidente" || type === "Agendamento de Execução" || type === "Melhoria" || type === "Demanda Interna") && devopsUserStoryId) {
            const taskUrl = `https://dev.azure.com/${devopsConfig.organization}/${devopsConfig.project}/_apis/wit/workitems/$Task?api-version=7.0`;
            const taskBody: any[] = [
              { "op": "add", "path": "/fields/System.Title", "value": `${newTask.id} - ${newTask.summary}` },
              { "op": "add", "path": "/fields/System.Tags", "value": type === "Incidente" || type === "Agendamento de Execução" ? "Sustentação" : "Melhoria" },
              { "op": "add", "path": "/relations/-", "value": { "rel": "System.LinkTypes.Hierarchy-Reverse", "url": `https://dev.azure.com/${devopsConfig.organization}/_apis/wit/workItems/${devopsUserStoryId}` } }
            ];
            if (newTask.iterationPath) {
              taskBody.push({ "op": "add", "path": "/fields/System.IterationPath", "value": newTask.iterationPath });
            }
            const taskRes = await fetch(taskUrl, { method: "POST", headers: getDevOpsHeaders(devopsConfig.pat), body: JSON.stringify(taskBody) });
            if (taskRes.ok) {
              const taskData = await taskRes.json() as { id: number };
              newTask.devopsFeatureId = String(taskData.id);
              devopsSyncResult = { success: true, taskId: taskData.id };
            }
          }
        } catch (e: any) {
          devopsSyncResult = { success: false, error: e.message };
        }
      }
    }

    const updatedTasks = [newTask, ...store.tasks];
    writeServerStore({ tasks: updatedTasks });

    res.status(201).json({
      success: true,
      message: `Demanda ${newTask.id} criada com sucesso pelo Agente de IA.`,
      task: newTask,
      devopsSync: devopsSyncResult
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Update Task via AI Agent
router.patch("/ai/tasks/:id", validateAIAgentKey, async (req: express.Request, res: express.Response) => {
  try {
    const agentConfig = readAgentConfig();
    if (!agentConfig.allowUpdate) {
      res.status(403).json({ error: "A atualização de demandas por Agentes de IA foi desativada nas configurações." });
      return;
    }

    const taskId = String(req.params.id).trim();
    const store = readServerStore();
    const index = store.tasks.findIndex(t => String(t.id).trim().toLowerCase() === taskId.toLowerCase());

    if (index === -1) {
      res.status(404).json({ error: `Demanda com ID '${taskId}' não foi encontrada.` });
      return;
    }

    const current = store.tasks[index];
    const updates = req.body;
    const changedFields: string[] = [];

    const allowed = [
      "summary", "type", "priority", "status", "assignee", "requester",
      "startDate", "endDate", "estimatedTime", "actualTime", "fteValue",
      "managementArea", "iterationPath", "blocker", "subTasks",
      "devopsEpicId", "devopsUserStoryId", "devopsFeatureId"
    ];

    const updatedTask = { ...current };

    for (const key of allowed) {
      if (updates[key] !== undefined && updates[key] !== current[key]) {
        updatedTask[key] = updates[key];
        changedFields.push(`${key}: ${current[key] || "vazio"} -> ${updates[key]}`);
      }
    }

    const note = updates.note ? ` Nota: ${updates.note}` : "";
    const historyEntry = {
      id: `hist_${Date.now()}`,
      date: new Date().toISOString(),
      user: "Agente de IA",
      action: `Atualizado pelo Agente de IA: ${changedFields.join(", ") || "Sem alterações de atributos"}.${note}`
    };

    updatedTask.history = [...(current.history || []), historyEntry];

    // If linked to Azure DevOps, automatically sync changes
    let devopsUpdated = false;
    if (updatedTask.devopsFeatureId && updates.syncDevOps !== false) {
      const devopsConfig = readDevOpsConfig();
      if (devopsConfig.isActive && devopsConfig.pat && devopsConfig.organization && devopsConfig.project) {
        try {
          const devopsUrl = `https://dev.azure.com/${devopsConfig.organization}/${devopsConfig.project}/_apis/wit/workitems/${updatedTask.devopsFeatureId}?api-version=7.0`;
          const patchBody: any[] = [];
          if (updates.summary) patchBody.push({ "op": "add", "path": "/fields/System.Title", "value": String(updatedTask.summary) });
          if (updates.assignee) patchBody.push({ "op": "add", "path": "/fields/System.AssignedTo", "value": String(updatedTask.assignee) });
          if (updates.iterationPath) patchBody.push({ "op": "add", "path": "/fields/System.IterationPath", "value": String(updatedTask.iterationPath).trim() });
          
          if (patchBody.length > 0) {
            await fetch(devopsUrl, {
              method: "PATCH",
              headers: getDevOpsHeaders(devopsConfig.pat),
              body: JSON.stringify(patchBody)
            });
            devopsUpdated = true;
          }
        } catch (e) {
          console.warn("DevOps sync error on AI task update:", e);
        }
      }
    }

    store.tasks[index] = updatedTask;
    writeServerStore({ tasks: store.tasks });

    res.json({
      success: true,
      message: `Demanda ${taskId} atualizada com sucesso pelo Agente de IA.`,
      task: updatedTask,
      devopsUpdated
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete Task via AI Agent
router.delete("/ai/tasks/:id", validateAIAgentKey, (req: express.Request, res: express.Response) => {
  try {
    const agentConfig = readAgentConfig();
    if (!agentConfig.allowDelete) {
      res.status(403).json({ error: "A exclusão de demandas por Agentes de IA foi desativada nas configurações." });
      return;
    }

    const taskId = String(req.params.id).trim();
    const store = readServerStore();
    const beforeCount = store.tasks.length;
    const filtered = store.tasks.filter(t => String(t.id).trim().toLowerCase() !== taskId.toLowerCase());

    if (filtered.length === beforeCount) {
      res.status(404).json({ error: `Demanda com ID '${taskId}' não foi encontrada.` });
      return;
    }

    writeServerStore({ tasks: filtered });
    res.json({ success: true, message: `Demanda ${taskId} excluída com sucesso pelo Agente de IA.` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Developers (List & Workload)
router.get("/ai/devs", validateAIAgentKey, (req: express.Request, res: express.Response) => {
  const store = readServerStore();
  const devsWithWorkload = store.devs.map(d => {
    const devTasks = store.tasks.filter(t => t.assignee && t.assignee.toLowerCase() === d.name.toLowerCase());
    const activeTasks = devTasks.filter(t => {
      const s = (t.status || "").toLowerCase();
      return s !== "concluído" && s !== "concluido" && s !== "resolvido" && s !== "fechado" && s !== "cancelado";
    });
    return {
      id: d.id,
      name: d.name,
      totalAssignedTasks: devTasks.length,
      activeTasksCount: activeTasks.length,
      activeTasksIds: activeTasks.map(t => t.id)
    };
  });

  res.json({ success: true, count: devsWithWorkload.length, developers: devsWithWorkload });
});

// Add Developer via AI Agent
router.post("/ai/devs", validateAIAgentKey, (req: express.Request, res: express.Response) => {
  try {
    const { name } = req.body;
    if (!name || !String(name).trim()) {
      res.status(400).json({ error: "O nome do desenvolvedor é obrigatório." });
      return;
    }

    const store = readServerStore();
    const cleanName = String(name).trim();
    if (store.devs.some(d => d.name.toLowerCase() === cleanName.toLowerCase())) {
      res.status(400).json({ error: `O desenvolvedor '${cleanName}' já existe.` });
      return;
    }

    const newDev = { id: `dev_${Date.now()}`, name: cleanName };
    const updatedDevs = [...store.devs, newDev];
    writeServerStore({ devs: updatedDevs });

    res.status(201).json({ success: true, developer: newDev });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// RPA Robots (List)
router.get("/ai/robots", validateAIAgentKey, (req: express.Request, res: express.Response) => {
  const store = readServerStore();
  res.json({ success: true, count: store.robots.length, robots: store.robots });
});

// Executive Metrics & KPIs for AI reasoning
router.get("/ai/metrics", validateAIAgentKey, (req: express.Request, res: express.Response) => {
  const store = readServerStore();
  const tasks = store.tasks;

  const total = tasks.length;
  const statusCounts: Record<string, number> = {};
  const typeCounts: Record<string, number> = {};
  const priorityCounts: Record<string, number> = {};
  let totalFte = 0;
  let overdueCount = 0;
  let completedCount = 0;
  let inProgressCount = 0;

  const todayStr = new Date().toISOString().split("T")[0];

  tasks.forEach(t => {
    const st = t.status || "Novo";
    statusCounts[st] = (statusCounts[st] || 0) + 1;

    const tp = t.type || "Nova Automação";
    typeCounts[tp] = (typeCounts[tp] || 0) + 1;

    const pr = t.priority || "Média";
    priorityCounts[pr] = (priorityCounts[pr] || 0) + 1;

    if (t.fteValue && !isNaN(Number(t.fteValue))) {
      totalFte += Number(t.fteValue);
    }

    const isDone = ["concluído", "concluido", "resolvido", "fechado"].includes(st.toLowerCase());
    const isCancelled = ["cancelado", "cancelada"].includes(st.toLowerCase());

    if (isDone) {
      completedCount++;
    } else if (!isCancelled) {
      inProgressCount++;
      if (t.endDate && t.endDate < todayStr) {
        overdueCount++;
      }
    }
  });

  res.json({
    success: true,
    timestamp: new Date().toISOString(),
    summary: {
      totalDemands: total,
      activeInProgress: inProgressCount,
      completed: completedCount,
      overdue: overdueCount,
      totalFteSaved: Number(totalFte.toFixed(2)),
      robotsCount: store.robots.length,
      developersCount: store.devs.length
    },
    statusDistribution: statusCounts,
    typeDistribution: typeCounts,
    priorityDistribution: priorityCounts,
    insights: {
      healthScore: total > 0 ? Math.round(((completedCount) / total) * 100) : 100,
      overduePercentage: total > 0 ? Math.round((overdueCount / total) * 100) : 0,
      statusMessage: overdueCount > 0 ? `Atenção: Existem ${overdueCount} demandas com prazo estourado.` : "Todas as demandas ativas estão dentro do prazo previsto."
    }
  });
});

// Unified AI Tool Calling Dispatcher (Single Endpoint for LLMs)
router.post("/ai/execute-tool", validateAIAgentKey, async (req: express.Request, res: express.Response) => {
  try {
    const { tool, arguments: args = {} } = req.body;

    if (!tool) {
      res.status(400).json({ error: "O nome da ferramenta ('tool') é obrigatório." });
      return;
    }

    switch (tool) {
      case "list_tasks": {
        const store = readServerStore();
        let result = [...store.tasks];
        if (args.status) result = result.filter(t => t.status?.toLowerCase() === String(args.status).toLowerCase());
        if (args.type) result = result.filter(t => t.type?.toLowerCase() === String(args.type).toLowerCase());
        if (args.assignee) result = result.filter(t => t.assignee?.toLowerCase().includes(String(args.assignee).toLowerCase()));
        if (args.iterationPath) result = result.filter(t => t.iterationPath?.toLowerCase().includes(String(args.iterationPath).toLowerCase()));
        if (args.search) {
          const q = String(args.search).toLowerCase();
          result = result.filter(t => t.summary?.toLowerCase().includes(q) || t.id?.toLowerCase().includes(q));
        }
        res.json({ tool, success: true, count: result.length, data: result.slice(0, args.limit || 50) });
        break;
      }
      case "get_task": {
        const store = readServerStore();
        const found = store.tasks.find(t => String(t.id).toLowerCase() === String(args.id).toLowerCase());
        if (!found) {
          res.status(404).json({ tool, error: `Demanda com ID '${args.id}' não foi encontrada.` });
          return;
        }
        res.json({ tool, success: true, data: found });
        break;
      }
      case "create_task": {
        const store = readServerStore();
        const nextId = `DEM-${String(store.tasks.length + 1).padStart(4, "0")}`;
        const createdTask = {
          id: nextId,
          summary: args.summary,
          type: args.type || "Nova Automação",
          priority: args.priority || "Média",
          status: args.status || "Novo",
          assignee: args.assignee || null,
          requester: args.requester || "Agente de IA",
          createdAt: new Date().toISOString(),
          startDate: args.startDate || new Date().toISOString().split("T")[0],
          endDate: args.endDate || "",
          estimatedTime: args.estimatedTime || "8h",
          actualTime: "0h",
          fteValue: args.fteValue || 0,
          iterationPath: args.iterationPath || "",
          history: [{ id: `hist_${Date.now()}`, date: new Date().toISOString(), user: "Agente de IA", action: "Criado via Tool Calling" }]
        };
        const updated = [createdTask, ...store.tasks];
        writeServerStore({ tasks: updated });
        res.json({ tool, success: true, message: `Demanda ${nextId} criada com sucesso`, data: createdTask });
        break;
      }
      case "update_task": {
        const store = readServerStore();
        const idx = store.tasks.findIndex(t => String(t.id).toLowerCase() === String(args.id).toLowerCase());
        if (idx === -1) {
          res.status(404).json({ tool, error: `Demanda ${args.id} não encontrada.` });
          return;
        }
        const updated = { ...store.tasks[idx], ...args };
        store.tasks[idx] = updated;
        writeServerStore({ tasks: store.tasks });
        res.json({ tool, success: true, message: `Demanda ${args.id} atualizada com sucesso`, data: updated });
        break;
      }
      case "get_metrics": {
        const store = readServerStore();
        res.json({
          tool,
          success: true,
          data: {
            totalDemands: store.tasks.length,
            devsCount: store.devs.length,
            robotsCount: store.robots.length
          }
        });
        break;
      }
      default:
        res.status(400).json({ error: `Ferramenta desconhecida: '${tool}'. Consulte /api/ai/spec para ferramentas válidas.` });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------------------------------------------------
// Power BI & External RPA Integration Endpoints (Live Firestore)
// -------------------------------------------------------------

// 1. Live Data Endpoint for Power BI (Read-only, strictly authenticated)
const handlePowerBiExtraction = async (req: express.Request, res: express.Response) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Content-Type", "application/json");

  // Basic auth is supported by Power BI Service; keep existing clients compatible.
  const queryKey = (req.query.key || req.query.api_key || "") as string;
  const headerKey = (req.headers["x-api-key"] || req.headers["x-nexus-api-key"] || "") as string;
  const authHeader = (req.headers["authorization"] || "") as string;
  const bearerKey = /^Bearer\s+/i.test(authHeader) ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
  const basicKey = powerBiBasicKey(authHeader);

  const providedKey = queryKey || headerKey || bearerKey || basicKey;

  try {
    const payload = await PowerBIService.getLivePowerBIData(providedKey);
    res.json(payload);
  } catch (err: any) {
    const status = err.status || 500;
    if (status >= 500) {
      const code = typeof err.code === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(err.code)
        ? err.code
        : status === 503 ? "SERVICE_UNAVAILABLE" : "SERVER_ERROR";
      console.error("[powerbi-data] source request failed", { status, code });
    }
    if (status === 401) {
      res.setHeader("WWW-Authenticate", 'Basic realm="Power BI", charset="UTF-8"');
    }
    res.status(status).json({
      error: err.message || "Erro ao consultar dados para o Power BI.",
      code: err.code || (status === 401 ? "UNAUTHORIZED" : status === 503 ? "SERVICE_UNAVAILABLE" : "SERVER_ERROR")
    });
  }
};

router.get("/powerbi-data", handlePowerBiExtraction);
// Read-only material export. Reuses the existing live source and authentication;
// never reads the AI agent disk snapshot and never accepts keys in URLs.
router.get("/sync/snapshot", async (req: express.Request, res: express.Response) => {
  res.setHeader("Cache-Control", "no-store");
  const auth = String(req.headers.authorization || "");
  const key = String(req.headers["x-nexus-api-key"] || req.headers["x-api-key"] ||
    (/^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, "").trim() : ""));
  try {
    const syncKey = (process.env.NEXUS_SYNC_API_KEY || "").trim();
    if (syncKey && !validSyncReadKey(key, syncKey)) {
      res.status(401).json({ error: "Chave de leitura do Sync inválida ou ausente.", code: "UNAUTHORIZED" });
      return;
    }
    // The dedicated key only authorizes this read-only export, never AI writes.
    res.json(await PowerBIService.getLivePowerBIData(key, true));
  } catch (err: any) {
    res.status(err.status || 503).json({ error: "Consulta do Sync indisponível. Confira a chave e a configuração da fonte no servidor.",
      code: err.status === 401 ? "UNAUTHORIZED" :
        syncSourceErrorCode(err) });
  }
});
router.get("/powerbi/extract", handlePowerBiExtraction);
router.get("/extract", handlePowerBiExtraction);
app.get("/api/powerbi-data", handlePowerBiExtraction);
app.get("/api/powerbi/extract", handlePowerBiExtraction);
app.get("/api/extract", handlePowerBiExtraction);

// 2. Session Bridge Endpoint: Connects authenticated web session to Power BI
router.post("/powerbi/session-bridge", async (req: express.Request, res: express.Response) => {
  res.setHeader("Cache-Control", "no-store");

  const authHeader = req.headers["authorization"] || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();

  if (!token) {
    res.status(401).json({
      error: "Token de sessão Firebase ausente. Forneça o token no cabeçalho 'Authorization: Bearer <token>'."
    });
    return;
  }

  const { ownerUid } = PowerBIService.getConfig();
  if (!ownerUid) {
    res.status(503).json({
      error: "O servidor ainda não possui POWERBI_OWNER_UID configurado. Configure o UID do proprietário nas configurações do sistema."
    });
    return;
  }

  try {
    const verified = await PowerBIService.verifyFirebaseIdToken(token, ownerUid);
    const now = Math.floor(Date.now() / 1000);
    const ttlSeconds = Math.max(0, verified.expiresAt - now);

    PowerBIService.setActiveSession(token, verified.uid, verified.email, verified.expiresAt);

    res.json({
      success: true,
      message: "Sessão conectada ao Power BI com sucesso.",
      expiresInSeconds: ttlSeconds,
      connectedAt: new Date().toISOString()
    });
  } catch (err: any) {
    res.status(401).json({
      error: err.message || "Falha na validação do token de autenticação Firebase."
    });
  }
});

// 3. Status Endpoint: Check if server is configured and session is active
router.get("/powerbi/session-status", (req: express.Request, res: express.Response) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const status = PowerBIService.getActiveSessionStatus();
  res.json(status);
});

// Mount the router exclusively on /api so frontend routes (/, /index.html) are untouched
app.use("/api", router);

export default app;
