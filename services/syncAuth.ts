import crypto from "crypto";

export function validSyncReadKey(provided: string, expected: string): boolean {
  if (!provided || expected.trim().length < 32) return false;
  const a = Buffer.from(provided.trim());
  const b = Buffer.from(expected.trim());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function syncSourceErrorCode(err: any): string {
  if (typeof err?.code === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(err.code)) return err.code;
  const known: Record<string, string> = {
    "Resposta inválida da consulta Firestore.": "SYNC_FIRESTORE_INVALID_RESPONSE",
    "Página Firestore excedeu o limite solicitado.": "SYNC_FIRESTORE_PAGE_TOO_LARGE",
    "Documento Firestore fora do escopo permitido.": "SYNC_FIRESTORE_SCOPE_MISMATCH",
    "Ciclo de paginação detectado na API do Firestore.": "SYNC_FIRESTORE_CURSOR_INVALID",
    "Limite de paginação atingido ao consultar o Firestore.": "SYNC_FIRESTORE_PAGE_LIMIT",
    "O token de autenticação Firebase está expirado.": "SYNC_SOURCE_TOKEN_EXPIRED",
    "Acesso negado: o token fornecido não pertence ao proprietário configurado.": "SYNC_SOURCE_OWNER_MISMATCH",
    "Chave pública correspondente ao token não foi encontrada.": "SYNC_SOURCE_CERT_NOT_FOUND",
    "Assinatura criptográfica do token Firebase é inválida.": "SYNC_SOURCE_TOKEN_SIGNATURE_INVALID",
    "fetch failed": "SYNC_SOURCE_NETWORK_ERROR"
  };
  if (typeof err?.message === "string" && err.message.startsWith("Não foi possível validar as chaves públicas do Google:")) return "SYNC_SOURCE_CERT_UNAVAILABLE";
  return known[err?.message] || "SYNC_SOURCE_UNAVAILABLE";
}
