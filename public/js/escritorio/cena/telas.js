// O que aparece escrito nas telas da cena 3D. Cada função só pinta a superfície recebida ({ ctx, cv, tex }).

// placa com o número e o nome do andar
export function pintarPlaca({ ctx: c }, p) {
  c.fillStyle = '#061419';
  c.fillRect(0, 0, 512, 160);
  c.fillStyle = p.cor;
  c.fillRect(0, 0, 10, 160);
  c.font = '700 92px Archivo, system-ui, sans-serif';
  c.fillText(p.num, 34, 112);
  c.fillStyle = '#e2ecef';
  c.font = '700 40px Archivo, system-ui, sans-serif';
  c.fillText(p.titulo.toUpperCase(), 150, 78);
  c.fillStyle = '#7d939a';
  c.font = '600 28px Archivo, system-ui, sans-serif';
  c.fillText(p.nome, 150, 120);
}

// telão com o resultado do dia e a curva
export function pintarTelao({ ctx, cv, tex }, { titulo, valor, positivo, curva, linhas }) {
  ctx.fillStyle = '#04181d';
  ctx.fillRect(0, 0, cv.width, cv.height);
  const grd = ctx.createLinearGradient(0, 0, 0, cv.height);
  grd.addColorStop(0, 'rgba(56,191,209,.10)');
  grd.addColorStop(1, 'rgba(56,191,209,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#7d939a';
  ctx.font = '600 34px Archivo, system-ui, sans-serif';
  ctx.fillText(titulo.toUpperCase(), 40, 62);
  ctx.fillStyle = positivo ? '#3ccf91' : '#f0727a';
  ctx.font = '700 104px Archivo, system-ui, sans-serif';
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = 24;
  ctx.fillText(valor, 40, 170);
  ctx.shadowBlur = 0;
  // curva do dia
  const x0 = 40;
  const x1 = 980;
  const y0 = 220;
  const y1 = 470;
  if (curva.length > 1) {
    const vs = curva.map((p) => p.v);
    const mn = Math.min(0, ...vs);
    const mx = Math.max(0, ...vs);
    const t0 = curva[0].t;
    const t1 = curva.at(-1).t || t0 + 1;
    const px = (t) => x0 + ((t - t0) / (t1 - t0 || 1)) * (x1 - x0);
    const py = (v) => y1 - ((v - mn) / (mx - mn || 1)) * (y1 - y0);
    ctx.strokeStyle = 'rgba(125,147,154,.35)';
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(x0, py(0));
    ctx.lineTo(x1, py(0));
    ctx.stroke();
    ctx.setLineDash([]);
    const area = ctx.createLinearGradient(0, y0, 0, y1);
    area.addColorStop(0, positivo ? 'rgba(60,207,145,.45)' : 'rgba(240,114,122,.4)');
    area.addColorStop(1, 'rgba(4,24,29,0)');
    ctx.beginPath();
    ctx.moveTo(px(curva[0].t), py(0));
    let prev = curva[0];
    for (const p of curva) {
      ctx.lineTo(px(p.t), py(prev.v));
      ctx.lineTo(px(p.t), py(p.v));
      prev = p;
    }
    ctx.lineTo(x1, py(prev.v));
    ctx.lineTo(x1, py(0));
    ctx.closePath();
    ctx.fillStyle = area;
    ctx.fill();
    ctx.beginPath();
    prev = curva[0];
    ctx.moveTo(px(curva[0].t), py(curva[0].v));
    for (const p of curva) {
      ctx.lineTo(px(p.t), py(prev.v));
      ctx.lineTo(px(p.t), py(p.v));
      prev = p;
    }
    ctx.lineTo(x1, py(prev.v));
    ctx.strokeStyle = positivo ? '#3ccf91' : '#f0727a';
    ctx.lineWidth = 5;
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.shadowBlur = 0;
  } else {
    ctx.fillStyle = '#7d939a';
    ctx.font = '500 34px Archivo, system-ui, sans-serif';
    ctx.fillText('Sem operações fechadas hoje ainda.', x0, 340);
  }
  // painel lateral
  ctx.fillStyle = 'rgba(15,44,54,.85)';
  ctx.fillRect(1030, 30, 470, 450);
  ctx.font = '600 30px Archivo, system-ui, sans-serif';
  linhas.forEach(([k, v, c], i) => {
    ctx.fillStyle = '#a3b5bb';
    ctx.fillText(k, 1060, 92 + i * 72);
    ctx.fillStyle = c || '#e2ecef';
    ctx.font = '700 40px Archivo, system-ui, sans-serif';
    ctx.fillText(v, 1060, 132 + i * 72);
    ctx.font = '600 30px Archivo, system-ui, sans-serif';
  });
  tex.needsUpdate = true;
}

// faixa de cotações que corre
export function pintarFaixa({ ctx, cv, tex }, itens) {
  ctx.fillStyle = '#06161b';
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.font = '600 44px Archivo, system-ui, sans-serif';
  let x = 20;
  for (const it of itens) {
    ctx.fillStyle = '#a3b5bb';
    ctx.fillText(it.nome, x, 64);
    x += ctx.measureText(it.nome).width + 16;
    ctx.fillStyle = it.v >= 0 ? '#3ccf91' : '#f0727a';
    ctx.fillText(it.valor, x, 64);
    x += ctx.measureText(it.valor).width + 60;
  }
  tex.needsUpdate = true;
}

// TV do lounge
export function pintarTv({ ctx, cv, tex }, t) {
  ctx.fillStyle = '#0b3d2a';
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.strokeStyle = 'rgba(255,255,255,.7)';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, cv.width - 28, cv.height - 28);
  ctx.beginPath();
  ctx.moveTo(cv.width / 2, 14);
  ctx.lineTo(cv.width / 2, cv.height - 14);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cv.width / 2, cv.height / 2, 40, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i < 5 ? '#e2ad4f' : '#38bfd1';
    const x = cv.width / 2 + Math.sin(t * 0.0006 + i * 1.7) * 200 * (i < 5 ? -0.8 : 0.8) + (i < 5 ? -40 : 40);
    const y = cv.height / 2 + Math.cos(t * 0.0008 + i * 2.3) * 100;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  tex.needsUpdate = true;
}

// debate altista x baixista (sala de research)
export function pintarDebate({ ctx, cv, tex }, d) {
  ctx.fillStyle = '#04181d';
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#7d939a';
  ctx.font = '600 30px Archivo, system-ui, sans-serif';
  ctx.fillText(d ? `DEBATE · ${d.symbol}` : 'DEBATE ALTISTA X BAIXISTA', 36, 54);
  if (!d) {
    ctx.font = '500 30px Archivo, system-ui, sans-serif';
    ctx.fillText('Esperando a próxima vela fechada.', 36, 260);
    tex.needsUpdate = true;
    return;
  }
  const lado = (x, nome, cor, v, args) => {
    ctx.fillStyle = cor;
    ctx.font = '700 40px Archivo, system-ui, sans-serif';
    ctx.fillText(nome, x, 112);
    ctx.font = '700 96px Archivo, system-ui, sans-serif';
    ctx.fillText(String(v), x, 210);
    ctx.fillStyle = 'rgba(255,255,255,.08)';
    ctx.fillRect(x, 230, 440, 16);
    ctx.fillStyle = cor;
    ctx.fillRect(x, 230, 4.4 * v, 16);
    ctx.fillStyle = '#c5d3d7';
    ctx.font = '500 24px Archivo, system-ui, sans-serif';
    (args || []).slice(0, 4).forEach((a, i) => ctx.fillText(`• ${String(a.texto).slice(0, 34)}`, x, 290 + i * 40));
  };
  lado(36, 'ALTISTA', '#3ccf91', d.altista.conviccao, d.altista.args);
  lado(548, 'BAIXISTA', '#f0727a', d.baixista.conviccao, d.baixista.args);
  ctx.fillStyle = '#e2ecef';
  ctx.font = '700 28px Archivo, system-ui, sans-serif';
  ctx.fillText(d.vencedor === 'empate' ? 'Empate: o estrategista decide' : `Vence o ${d.vencedor}`, 36, 490);
  tex.needsUpdate = true;
}

// painel de risco do andar
export function pintarRisco({ ctx, cv, tex }, r) {
  const mesaParada = Boolean(r?.parada);
  ctx.fillStyle = '#04181d';
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#7d939a';
  ctx.font = '600 30px Archivo, system-ui, sans-serif';
  ctx.fillText(`RISCO · ${r?.titulo || ''}`.toUpperCase(), 36, 54);
  ctx.fillStyle = mesaParada ? '#f0727a' : '#3ccf91';
  ctx.font = '700 60px Archivo, system-ui, sans-serif';
  ctx.fillText(mesaParada ? 'MESA PARADA' : 'MESA LIBERADA', 36, 130);
  const barra = (y, nome, v, lim, txt) => {
    ctx.fillStyle = '#a3b5bb';
    ctx.font = '600 26px Archivo, system-ui, sans-serif';
    ctx.fillText(nome, 36, y);
    ctx.fillStyle = '#e2ecef';
    ctx.textAlign = 'right';
    ctx.fillText(txt, 988, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,.08)';
    ctx.fillRect(36, y + 14, 952, 18);
    const f = Math.max(0, Math.min(1, v / (lim || 1)));
    ctx.fillStyle = f >= 1 ? '#f0727a' : f >= 0.66 ? '#e2ad4f' : '#3ccf91';
    ctx.fillRect(36, y + 14, 952 * f, 18);
  };
  if (r) {
    barra(200, 'Perda do dia x limite de 3%', r.perdaPct, 3, `${r.perdaPct.toFixed(2).replace('.', ',')}% de 3%`);
    barra(290, 'Posições abertas no mercado', r.posicoes, 4, `${r.posicoes} de 4`);
    barra(380, 'Vetos hoje (risco e compliance)', r.vetos, Math.max(4, r.vetos), String(r.vetos));
    ctx.fillStyle = '#7d939a';
    ctx.font = '500 24px Archivo, system-ui, sans-serif';
    ctx.fillText('Dinheiro real: bloqueado até a graduação e a sua dupla confirmação.', 36, 480);
  }
  tex.needsUpdate = true;
}

// chaves da recepção
export function pintarChaves({ ctx, cv, tex }, chaves) {
  ctx.fillStyle = '#04181d';
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#7d939a';
  ctx.font = '600 32px Archivo, system-ui, sans-serif';
  ctx.fillText('PAINEL DE CHAVES', 40, 60);
  ctx.fillStyle = chaves.tudo ? '#3ccf91' : '#f0727a';
  ctx.font = '700 44px Archivo, system-ui, sans-serif';
  ctx.fillText(chaves.tudo ? 'ESCRITÓRIO LIGADO' : 'TUDO DESLIGADO', 40, 118);
  chaves.itens.slice(0, 10).forEach((it, i) => {
    const col = i % 2;
    const lin = Math.floor(i / 2);
    const x = 40 + col * 490;
    const y = 170 + lin * 90;
    ctx.fillStyle = 'rgba(15,44,54,.9)';
    ctx.fillRect(x, y, 460, 74);
    ctx.fillStyle = it.ligado ? '#3ccf91' : '#56676d';
    ctx.beginPath();
    ctx.roundRect(x + 18, y + 18, 76, 38, 19);
    ctx.fill();
    ctx.fillStyle = '#e2ecef';
    ctx.beginPath();
    ctx.arc(it.ligado ? x + 75 : x + 37, y + 37, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = it.ligado ? '#e2ecef' : '#7d939a';
    ctx.font = '600 28px Archivo, system-ui, sans-serif';
    ctx.fillText(it.nome, x + 114, y + 47);
  });
  tex.needsUpdate = true;
}

// quadro de segurança da recepção
export function pintarSeguranca({ ctx, cv, tex }, chaves) {
  ctx.fillStyle = '#04181d';
  ctx.fillRect(0, 0, cv.width, cv.height);
  const linha = (y, k, v, ok) => {
    ctx.fillStyle = '#a3b5bb';
    ctx.font = '600 26px Archivo, system-ui, sans-serif';
    ctx.fillText(k, 30, y);
    ctx.fillStyle = ok ? '#3ccf91' : '#f0727a';
    ctx.font = '700 28px Archivo, system-ui, sans-serif';
    ctx.fillText(v, 400, y);
  };
  ctx.fillStyle = '#7d939a';
  ctx.font = '600 28px Archivo, system-ui, sans-serif';
  ctx.fillText('SEGURANÇA', 30, 50);
  linha(120, 'Conta', 'DEMO', true);
  linha(180, 'Dinheiro real', 'BLOQUEADO', true);
  linha(240, 'Ordens em corretora', 'NUNCA ENVIADAS', true);
  linha(300, 'Turno 24 h', chaves.modo24h ? 'LIGADO' : 'SÓ COM A PÁGINA', chaves.modo24h);
  tex.needsUpdate = true;
}
