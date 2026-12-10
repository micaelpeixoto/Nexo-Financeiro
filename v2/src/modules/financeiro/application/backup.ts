import {previewUserId} from './installment-preview.ts';
import {readBudgetRecord, type BudgetRecord} from './budget-store.ts';
import {validatePersistedPreview, type PersistedInstallmentPreview} from './persistent-installment-preview.ts';
import {validateWalletRecord, type WalletRecord} from './wallet-store.ts';
import {projectWallet} from '../domain/wallet.ts';

const BACKUP_MIB = 8;
export const BACKUP_LIMIT = BACKUP_MIB * 1024 * 1024;
export const BACKUP_NODE_LIMIT = 500_000;
export const BACKUP_WALLET_LIMIT = 32_000;
export const BACKUP_BUDGET_LIMIT = 2_400;

export function checkBackupSize(bytes: number) {
  if (bytes > BACKUP_LIMIT) invalid(`O backup excede ${BACKUP_MIB} MiB.`);
}

export interface BackupData {
  wallet: WalletRecord | null;
  budget: BudgetRecord | null;
  preview: PersistedInstallmentPreview | null;
}
type Payload = {format: 'nexo-backup'; version: 1; exportedAt: string; ownerId: string; modules: {financeiro: BackupData}};
export type BackupFile = Payload & {digest: string};

function invalid(message: string): never { throw new Error(message); }

function exactObject(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) {
    invalid('Estrutura do backup incompatível.');
  }
  return value as Record<string, unknown>;
}

/** JSON with sorted object keys, unchanged array order and standard JSON escaping. */
export function canonicalBackupJson(value: unknown): string {
  let nodes = 0;
  function encode(item: unknown, depth: number): string {
    if (++nodes > BACKUP_NODE_LIMIT || depth > 24) invalid('O backup excede o limite de complexidade.');
    if (item === null || typeof item === 'boolean' || typeof item === 'string') return JSON.stringify(item);
    if (typeof item === 'number' && Number.isSafeInteger(item)) return JSON.stringify(item);
    if (Array.isArray(item)) return '[' + Array.from(item, v => encode(v, depth + 1)).join(',') + ']';
    if (item && typeof item === 'object' && Object.getPrototypeOf(item) === Object.prototype) {
      const record = item as Record<string, unknown>;
      return '{' + Object.keys(record).sort().filter(k => record[k] !== undefined)
        .map(k => JSON.stringify(k) + ':' + encode(record[k], depth + 1)).join(',') + '}';
    }
    return invalid('Valor incompatível com o formato JSON do backup.');
  }
  return encode(value, 0);
}

export function validateBackupData(ownerId: string, input: unknown): BackupData {
  const {wallet, budget, preview} = exactObject(input, ['wallet','budget','preview']);
  // Apply cheap limits before replaying the financial histories.
  if (Array.isArray((wallet as WalletRecord | null)?.operations) && (wallet as WalletRecord).operations.length > BACKUP_WALLET_LIMIT ||
      Array.isArray((budget as BudgetRecord | null)?.changes) && (budget as BudgetRecord).changes.length > BACKUP_BUDGET_LIMIT) {
    invalid('O histórico excede o limite de operações do backup.');
  }
  const source = canonicalBackupJson(input);
  checkBackupSize(new TextEncoder().encode(source).length);
  if (budget === undefined) invalid('Registro de orçamento ausente no arquivo.');
  const validBudget = budget === null ? null : readBudgetRecord({userId: ownerId}, budget);
  if (validBudget?.pending) invalid('O backup contém uma tentativa de orçamento não confirmada.');
  const data = {
    wallet: wallet === null ? null : validateWalletRecord(wallet, ownerId),
    budget: validBudget,
    preview: preview === null ? null : validatePersistedPreview(preview, ownerId),
  };
  if (source !== canonicalBackupJson(data)) invalid('Campos inesperados ou registros fora do formato canônico.');
  return data;
}

function serialized(value: unknown) {
  const text = canonicalBackupJson(value);
  checkBackupSize(new TextEncoder().encode(text).length);
  return text;
}

async function sha256(payload: Payload) {
  const result = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(serialized(payload)));
  return Array.from(new Uint8Array(result), value => value.toString(16).padStart(2,'0')).join('');
}

function validExportedAt(value: unknown): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
    invalid('Data do backup inválida.');
  }
  return value;
}

export async function encodeBackup(ownerId: string, data: BackupData, exportedAt = new Date().toISOString()) {
  previewUserId({userId: ownerId});
  const payload: Payload = {format: 'nexo-backup', version: 1, exportedAt: validExportedAt(exportedAt), ownerId,
    modules: {financeiro: validateBackupData(ownerId, data)}};
  return serialized({...payload, digest: await sha256(payload)});
}

export async function decodeBackup(ownerId: string, input: string): Promise<BackupFile> {
  previewUserId({userId: ownerId});
  checkBackupSize(input.length);
  checkBackupSize(new TextEncoder().encode(input).length);
  let raw: unknown;
  try { raw = JSON.parse(input); } catch { return invalid('O arquivo não contém JSON válido.'); }
  const {format, version, exportedAt, ownerId: fileOwner, modules, digest} =
    exactObject(raw, ['format','version','exportedAt','ownerId','modules','digest']);
  if (format !== 'nexo-backup' || version !== 1) invalid('Versão ou formato de backup incompatível.');
  if (fileOwner !== ownerId) invalid('O arquivo pertence a outro contexto.');
  if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) invalid('SHA-256 do backup inválido.');
  const data = validateBackupData(ownerId, exactObject(modules,['financeiro']).financeiro);
  const payload: Payload = {format, version, exportedAt: validExportedAt(exportedAt), ownerId, modules: {financeiro: data}};
  if (digest !== await sha256(payload)) invalid('A verificação SHA-256 do arquivo falhou.');
  return {...payload, digest};
}

export function summarizeBackup(data: BackupData) {
  const wallet = projectWallet(data.wallet?.operations ?? []);
  return {
    operations: data.wallet?.operations.length ?? 0,
    free: wallet.balance, reserve: wallet.reserve, goals: wallet.goals,
    patrimony: wallet.patrimony, budgets: data.budget?.changes.length ?? 0,
    series: wallet.series.length, preview: data.preview !== null,
  };
}
