// Adaptador de arquivo JSON (desenvolvimento e testes). Escrita atômica (arquivo temporário + rename) e em fila.
// Na Vercel o único diretório gravável é /tmp, que some entre instâncias: use Supabase em produção.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

const EMPTY = () => ({ usuarios: [], config_admin: {}, videos: [], auditoria: [], dados: {} });

export function jsonStore(file) {
  let db = null;
  let queue = Promise.resolve();
  const load = async () => {
    if (db) return db;
    try {
      db = { ...EMPTY(), ...JSON.parse(await readFile(file, 'utf8')) };
    } catch {
      db = EMPTY();
    }
    return db;
  };
  const save = () => {
    queue = queue.then(async () => {
      await mkdir(dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(db));
      await rename(tmp, file);
    });
    return queue;
  };
  const now = () => new Date().toISOString();
  const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));

  return {
    tipo: 'arquivo',
    persistente: !file.startsWith('/tmp/'),
    // ---------- usuários ----------
    async createUser({ nome, senha_hash }) {
      await load();
      if (db.usuarios.some((u) => u.nome === nome)) throw Object.assign(new Error('nome em uso'), { code: 'conflito' });
      const u = { id: randomUUID(), nome, senha_hash, status: 'pendente', criado_em: now(), aprovado_em: null, ultimo_acesso: null };
      db.usuarios.push(u);
      await save();
      return clone(u);
    },
    async getUserByName(nome) {
      await load();
      return clone(db.usuarios.find((u) => u.nome === nome) || null);
    },
    async getUserById(id) {
      await load();
      return clone(db.usuarios.find((u) => u.id === id) || null);
    },
    async listUsers() {
      await load();
      return clone([...db.usuarios].sort((a, b) => b.criado_em.localeCompare(a.criado_em)));
    },
    async updateUser(id, patch) {
      await load();
      const u = db.usuarios.find((x) => x.id === id);
      if (!u) return null;
      Object.assign(u, patch);
      await save();
      return clone(u);
    },
    async deleteUser(id) {
      await load();
      db.usuarios = db.usuarios.filter((u) => u.id !== id);
      await save();
    },
    // ---------- configuração do admin ----------
    async getConfig(chave) {
      await load();
      return clone(db.config_admin[chave]?.valor ?? null);
    },
    async setConfig(chave, valor) {
      await load();
      db.config_admin[chave] = { valor: clone(valor), atualizado_em: now() };
      await save();
    },
    // ---------- vídeos ----------
    async listVideos() {
      await load();
      return clone(
        [...db.videos].sort(
          (a, b) => String(b.data_exibicao).localeCompare(String(a.data_exibicao)) || b.criado_em.localeCompare(a.criado_em),
        ),
      );
    },
    async createVideo(v) {
      await load();
      const row = {
        id: randomUUID(),
        titulo: v.titulo,
        caminho: v.caminho,
        data_exibicao: v.data_exibicao,
        pulavel: Boolean(v.pulavel),
        criado_em: now(),
      };
      db.videos.push(row);
      await save();
      return clone(row);
    },
    async updateVideo(id, patch) {
      await load();
      const v = db.videos.find((x) => x.id === id);
      if (!v) return null;
      Object.assign(v, patch);
      await save();
      return clone(v);
    },
    async deleteVideo(id) {
      await load();
      const v = db.videos.find((x) => x.id === id);
      db.videos = db.videos.filter((x) => x.id !== id);
      await save();
      return clone(v || null);
    },
    // ---------- auditoria ----------
    async audit(ator, acao, detalhe = null) {
      await load();
      db.auditoria.push({ id: db.auditoria.length + 1, quando: now(), ator, acao, detalhe: clone(detalhe) });
      if (db.auditoria.length > 5000) db.auditoria = db.auditoria.slice(-5000);
      await save();
    },
    async listAudit(limit = 200) {
      await load();
      return clone(db.auditoria.slice(-limit).reverse());
    },
    // ---------- dados por usuário (conta demo, cérebro, diário) ----------
    async getData(usuario, chave) {
      await load();
      return clone(db.dados[`${usuario}:${chave}`]?.valor ?? null);
    },
    async setData(usuario, chave, valor) {
      await load();
      db.dados[`${usuario}:${chave}`] = { valor: clone(valor), atualizado_em: now() };
      await save();
    },
    async flush() {
      await queue;
    },
  };
}
