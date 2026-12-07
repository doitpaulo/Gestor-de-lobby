# API de leitura para o material Sync

`GET /api/sync/snapshot` retorna um snapshot atual das tarefas do workspace no Firestore, com fase, bloqueios, datas, responsáveis e transições do histórico. Não há POST, PATCH ou DELETE nessa rota.

Autenticação: cabeçalho `X-Nexus-API-Key` com a chave exclusiva configurada em `NEXUS_SYNC_API_KEY` (mínimo de 32 caracteres). Também aceita `X-API-Key` ou `Authorization: Bearer`. Essa chave só habilita a exportação de leitura do Sync, sem acesso às rotas de escrita de agentes ou à API Power BI. Quando a variável exclusiva não existe, mantém compatibilidade com `POWERBI_API_KEY`. Chaves na URL não são aceitas nessa rota. A chave não deve ser adicionada ao Git nem ao PowerPoint.

Pré-requisitos de produção: manter `POWERBI_API_KEY` (mínimo 32 caracteres), `POWERBI_OWNER_UID` e `FIREBASE_REFRESH_TOKEN` nas variáveis secretas do servidor, conforme a integração existente de Power BI. O refresh token é validado contra o UID e projeto e só é utilizado no servidor. A rota não usa o cache de tarefas em disco da API de agentes. Uma credencial revogada exige nova configuração pelo administrador; nunca há fallback para dados antigos.

A configuração atual das fases deve estar salva em `users/{ownerUid}/settings/workflow` (campo `value`), pelo editor da esteira do Nexus. Ausência ou erro de leitura interrompe a exportação, sem inventar nomes das fases.

Resposta: `metadata.schemaVersion=1`, `source=firestore-live`, `complete=true`, `sourceReadAt`, `count` e `data.tasks` / `data.workflow`. Todas as páginas das coleções são consultadas. A API falha caso a leitura de qualquer página falhe. As datas de início/fim continuam sendo as cadastradas, sem cálculo de prazo ou progresso. O histórico exporta somente data e ação; nomes de usuários, credenciais e campos de autorização são omitidos. Não há cache HTTP. A consulta a várias coleções não é uma transação: representa a leitura feita durante a requisição.

No Python, definir `nexus_transporte` como `api` em `config.run.json`. `nexus_api_url` deve ser `https://gestor-de-lobby.vercel.app/api/sync/snapshot`. A chave pode vir de `NEXUS_SYNC_API_KEY` ou ser informada uma vez no terminal, ficando protegida pelo DPAPI do Windows, fora do OneDrive. Não há login interativo no Nexus em cada execução. O download da planilha Microsoft continua com sua própria autenticação.

Validação local sem dependências externas: `node --experimental-strip-types --test test-sync-api.mts`. Os testes usam uma fonte simulada, sem dados ou credenciais de produção. A implantação e a validação autenticada em produção são etapas separadas.
