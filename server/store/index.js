// Escolhe o armazenamento: Supabase quando SUPABASE_URL e SUPABASE_SERVICE_KEY existem, senão arquivo JSON local.
import { join } from 'node:path';
import { ROOT } from '../config.js';
import { jsonStore } from './json.js';
import { supabaseStore } from './supabase.js';

let current = null;

export function getStore() {
  if (current) return current;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (url && key) current = supabaseStore(url, key);
  else current = jsonStore(process.env.STORE_FILE || (process.env.VERCEL ? '/tmp/npt-store.json' : join(ROOT, '.data', 'store.json')));
  return current;
}

// Para testes
export function setStore(s) {
  current = s;
}
