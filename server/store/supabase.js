// Adaptador Supabase por REST (PostgREST + Storage), só com fetch, sem SDK.
// Usa a service role (SUPABASE_SERVICE_KEY), que ignora a RLS: por isso as tabelas têm RLS ligada e nenhuma
// política pública, e a chave nunca sai do servidor. Mensagens de erro não incluem a chave.

export function supabaseStore(baseUrl, serviceKey, { fetchFn = (...a) => fetch(...a) } = {}) {
  const base = baseUrl.replace(/\/+$/, '');
  const headers = (extra = {}) => ({
    apikey: serviceKey,
    authorization: `Bearer ${serviceKey}`,
    'content-type': 'application/json',
    ...extra,
  });
  const clean = (t) =>
    String(t || '')
      .split(serviceKey)
      .join('***')
      .slice(0, 300);

  async function rest(method, path, body, extra) {
    const res = await fetchFn(`${base}/rest/v1/${path}`, {
      method,
      headers: headers(extra),
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`Supabase ${method} ${path.split('?')[0]}: HTTP ${res.status} ${clean(text)}`);
      if (res.status === 409 || /duplicate key|23505/.test(text)) err.code = 'conflito';
      throw err;
    }
    return text ? JSON.parse(text) : null;
  }
  const one = (rows) => (Array.isArray(rows) ? rows[0] || null : rows);
  const eq = (v) => `eq.${encodeURIComponent(v)}`;
  const RET = { prefer: 'return=representation' };

  return {
    tipo: 'supabase',
    persistente: true,
    // ---------- usuários ----------
    async createUser({ nome, senha_hash }) {
      return one(await rest('POST', 'usuarios', { nome, senha_hash, status: 'pendente' }, RET));
    },
    async getUserByName(nome) {
      return one(await rest('GET', `usuarios?select=*&nome=${eq(nome)}&limit=1`));
    },
    async getUserById(id) {
      return one(await rest('GET', `usuarios?select=*&id=${eq(id)}&limit=1`));
    },
    async listUsers() {
      return rest('GET', 'usuarios?select=*&order=criado_em.desc');
    },
    async updateUser(id, patch) {
      return one(await rest('PATCH', `usuarios?id=${eq(id)}`, patch, RET));
    },
    async deleteUser(id) {
      await rest('DELETE', `usuarios?id=${eq(id)}`);
    },
    // ---------- configuração ----------
    async getConfig(chave) {
      return one(await rest('GET', `config_admin?select=valor&chave=${eq(chave)}&limit=1`))?.valor ?? null;
    },
    async setConfig(chave, valor) {
      await rest(
        'POST',
        'config_admin?on_conflict=chave',
        { chave, valor, atualizado_em: new Date().toISOString() },
        { prefer: 'resolution=merge-duplicates' },
      );
    },
    // ---------- vídeos ----------
    async listVideos() {
      return rest('GET', 'videos?select=*&order=data_exibicao.desc,criado_em.desc');
    },
    async createVideo(v) {
      return one(
        await rest(
          'POST',
          'videos',
          { titulo: v.titulo, caminho: v.caminho, data_exibicao: v.data_exibicao, pulavel: Boolean(v.pulavel) },
          RET,
        ),
      );
    },
    async updateVideo(id, patch) {
      return one(await rest('PATCH', `videos?id=${eq(id)}`, patch, RET));
    },
    async deleteVideo(id) {
      return one(await rest('DELETE', `videos?id=${eq(id)}`, undefined, RET));
    },
    // ---------- auditoria ----------
    async audit(ator, acao, detalhe = null) {
      await rest('POST', 'auditoria', { ator, acao, detalhe });
    },
    async listAudit(limit = 200) {
      return rest('GET', `auditoria?select=*&order=quando.desc&limit=${Number(limit) || 200}`);
    },
    // ---------- dados por usuário ----------
    async getData(usuario, chave) {
      return one(await rest('GET', `dados_usuario?select=valor&usuario=${eq(usuario)}&chave=${eq(chave)}&limit=1`))?.valor ?? null;
    },
    async setData(usuario, chave, valor) {
      await rest(
        'POST',
        'dados_usuario?on_conflict=usuario,chave',
        { usuario, chave, valor, atualizado_em: new Date().toISOString() },
        { prefer: 'resolution=merge-duplicates' },
      );
    },
    // ---------- Storage (bucket privado "videos") ----------
    // URL assinada para o navegador enviar o arquivo direto ao Storage (não passa pela função da Vercel).
    async signedUploadUrl(caminho) {
      const res = await fetchFn(`${base}/storage/v1/object/upload/sign/videos/${caminho}`, {
        method: 'POST',
        headers: headers(),
        body: '{}',
        signal: AbortSignal.timeout(10000),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.url) throw new Error(`Supabase Storage: não gerou a URL de envio (HTTP ${res.status}).`);
      return `${base}/storage/v1${j.url}`;
    },
    // URL assinada de leitura (o bucket é privado)
    async signedReadUrl(caminho, segundos = 3600) {
      const res = await fetchFn(`${base}/storage/v1/object/sign/videos/${caminho}`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ expiresIn: segundos }),
        signal: AbortSignal.timeout(10000),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !(j.signedURL || j.signedUrl)) throw new Error(`Supabase Storage: não gerou a URL do vídeo (HTTP ${res.status}).`);
      return `${base}/storage/v1${j.signedURL || j.signedUrl}`;
    },
    async removeObject(caminho) {
      await fetchFn(`${base}/storage/v1/object/videos`, {
        method: 'DELETE',
        headers: headers(),
        body: JSON.stringify({ prefixes: [caminho] }),
        signal: AbortSignal.timeout(10000),
      });
    },
    // ---------- objetos binários (bucket privado "tts": cache dos áudios da voz) ----------
    async getObject(bucket, caminho) {
      const res = await fetchFn(`${base}/storage/v1/object/${bucket}/${caminho}`, {
        headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      return Buffer.from(await res.arrayBuffer());
    },
    async putObject(bucket, caminho, buf, tipo) {
      const res = await fetchFn(`${base}/storage/v1/object/${bucket}/${caminho}`, {
        method: 'POST',
        headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, 'content-type': tipo, 'x-upsert': 'true' },
        body: buf,
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`Supabase Storage: não guardou o arquivo (HTTP ${res.status}).`);
    },
    async flush() {},
  };
}
