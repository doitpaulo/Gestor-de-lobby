import test from 'node:test';
import assert from 'node:assert/strict';
import { PowerBIService, sanitizeSyncTask, sanitizeTask } from './services/powerbiService.ts';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { validSyncReadKey, syncSourceErrorCode } from './services/syncAuth.js';

test('Diagnóstico só retorna códigos conhecidos, sem mensagens ou segredos', () => {
  assert.equal(syncSourceErrorCode(new Error('Documento Firestore fora do escopo permitido.')), 'SYNC_FIRESTORE_SCOPE_MISMATCH');
  assert.equal(syncSourceErrorCode(new Error('SECRET-private-data')), 'SYNC_SOURCE_UNAVAILABLE');
  assert.equal(syncSourceErrorCode({code:'invalid-secret-value',message:'private'}), 'SYNC_SOURCE_UNAVAILABLE');
});

test('Chave exclusiva de leitura exige segredo forte e comparação exata', () => {
  const key = 'sync-test-'.repeat(5);
  assert.equal(validSyncReadKey(key, key), true);
  assert.equal(validSyncReadKey('', key), false);
  assert.equal(validSyncReadKey('other', key), false);
  assert.equal(validSyncReadKey('x'.repeat(key.length), key), false);
  assert.equal(validSyncReadKey('short', 'short'), false);
});

test('Sync inclui somente os campos necessários e preserva o contrato Power BI', () => {
  const task = { id: 'RITM1', summary: 'Texto completo', managementArea: 'Financeiro',
    secret: 'never-export', allowedUids: ['private'], projectData: { currentPhaseId: 'bg', phaseStatus: 'Backlog Dev', private: 'hidden' },
    history: [{ date: '2026-12-07T12:00:00Z', action: 'Alterou Status', user: 'private', token: 'secret' }] };
  const sync = sanitizeSyncTask(task);
  assert.equal(sync.projectData.phaseStatus, 'Backlog Dev');
  assert.deepEqual(Object.keys(sync.history[0]).sort(), ['action', 'date']);
  assert.equal(sync.secret, undefined);
  assert.equal(sync.allowedUids, undefined);
  assert.equal(sync.projectData.private, undefined);
  assert.equal(sanitizeTask(task).history, undefined);
  assert.equal(sanitizeTask(task).projectData, undefined);
});

test('Fonte atual, paginação completa, autenticação e falhas sem dados antigos', async () => {
  const oldEnv = { key: process.env.POWERBI_API_KEY, uid: process.env.POWERBI_OWNER_UID, refresh: process.env.FIREBASE_REFRESH_TOKEN };
  const oldExchange = PowerBIService.exchangeRefreshTokenForIdToken;
  const oldSyncKey = process.env.NEXUS_SYNC_API_KEY;
  delete process.env.NEXUS_SYNC_API_KEY;
  process.env.POWERBI_API_KEY = 'x'.repeat(40);
  process.env.POWERBI_OWNER_UID = 'test-owner';
  process.env.FIREBASE_REFRESH_TOKEN = 'test-refresh';
  PowerBIService.exchangeRefreshTokenForIdToken = async () => 'test-id-token';
  const prefix = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/users/test-owner`;
  let taskPages = 0;
  const field = (x: any): any => Array.isArray(x) ? { arrayValue: { values: x.map(field) } }
    : x && typeof x === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k,v]) => [k,field(v)])) } }
    : { stringValue: String(x) };
  const document = (name: string, obj: any) => ({ name, fields: field(obj).mapValue.fields });
  PowerBIService.__setMockFirestoreFetch(async (url: string, init: any) => {
    assert.equal(init.headers.Authorization, 'Bearer test-id-token');
    if (url.endsWith('/settings/workflow')) return { ok: true, json: async () => document(prefix+'/settings/workflow', {value: [{id:'bg',name:'Backlog'}]}) };
    const q = JSON.parse(init.body).structuredQuery;
    if (q.from[0].collectionId !== 'tasks') return {ok:true,json:async()=>[]};
    taskPages++;
    const start = q.startAt ? 100 : 0;
    const count = start === 0 ? 100 : 1;
    return {ok:true,json:async()=>Array.from({length:count}, (_,i)=>({document:document(prefix+'/tasks/'+String(start+i).padStart(4,'0'), {
      id:'RITM'+(start+i), summary:'Demanda '+(start+i), projectData:{currentPhaseId:'bg',phaseStatus:'Backlog Dev'},
      history:[{date:'2026-12-07T12:00:00Z',action:'Alterou Status'}]})}))};
  });
  try {
    await assert.rejects(PowerBIService.getLivePowerBIData('', true), (err: any)=>err.status===401);
    await assert.rejects(PowerBIService.getLivePowerBIData('wrong', true), (err: any)=>err.status===401);
    assert.equal(taskPages, 0);
    const data = await PowerBIService.getLivePowerBIData('x'.repeat(40), true);
    assert.equal(data.count, 101);
    assert.equal(taskPages, 2);
    assert.equal(data.metadata.source, 'firestore-live');
    assert.equal(data.metadata.complete, true);
    assert.equal(data.data.tasks[100].projectData.phaseStatus, 'Backlog Dev');
    assert.equal(data.data.workflow[0].name, 'Backlog');
    // A chave exclusiva não pode depender do tamanho/configuração da chave Power BI.
    process.env.NEXUS_SYNC_API_KEY = 'rpa-key-'.repeat(6);
    process.env.POWERBI_API_KEY = 'legacy-short';
    const independent = await PowerBIService.getLivePowerBIData('rpa-key-'.repeat(6), true);
    assert.equal(independent.count, 101);
    await assert.rejects(PowerBIService.getLivePowerBIData('legacy-short', true), (err: any)=>err.status===401);
    await assert.rejects(PowerBIService.getLivePowerBIData('legacy-short', false), (err: any)=>err.status===503);
    delete process.env.NEXUS_SYNC_API_KEY;
    process.env.POWERBI_API_KEY = 'x'.repeat(40);
    PowerBIService.__setMockFirestoreFetch(async () => ({ok:false,status:403}));
    await assert.rejects(PowerBIService.getLivePowerBIData('x'.repeat(40), true));
  } finally {
    PowerBIService.exchangeRefreshTokenForIdToken = oldExchange;
    PowerBIService.__setMockFirestoreFetch(null);
    if (oldSyncKey === undefined) delete process.env.NEXUS_SYNC_API_KEY; else process.env.NEXUS_SYNC_API_KEY = oldSyncKey;
    for (const [name,value] of Object.entries({POWERBI_API_KEY:oldEnv.key,POWERBI_OWNER_UID:oldEnv.uid,FIREBASE_REFRESH_TOKEN:oldEnv.refresh})) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});
