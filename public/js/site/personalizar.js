// Tela Personalizar: blocos do Painel, predefinições e ajustes da Mesa.
import { PRESETS, applyPreset, BLOCKS, moveBlock, setWidth, toggleBlock, saveLayout, presetMatching } from '../comum/prefs.js';
import { esc, $ } from '../comum/util.js';
import { toast } from './avisos.js';
import { blockAllowed } from './config-admin.js';
import { state, store } from './estado.js';
import { placeBlocks } from './navegacao.js';

const ICON_UP =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>';

const ICON_DOWN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

export function setupPersonalize() {
  document.querySelector('.presets').innerHTML = Object.entries(PRESETS)
    .map(([k, p]) => `<button type="button" data-preset="${k}" aria-pressed="false">${esc(p.nome)}</button>`)
    .join('');
  document.querySelector('.presets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]');
    if (!b) return;
    commitLayout(applyPreset(b.dataset.preset), `Predefinição ${PRESETS[b.dataset.preset].nome} aplicada.`);
  });
  $('resetLayout').onclick = () => commitLayout(applyPreset('completo'), 'Layout padrão restaurado.');
  $('blockList').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const id = b.closest('li').dataset.id;
    const nome = BLOCKS.find((x) => x.id === id).nome;
    if (b.dataset.act === 'up' || b.dataset.act === 'down') {
      commitLayout(
        moveBlock(state.layout, id, b.dataset.act),
        `${nome} ${b.dataset.act === 'up' ? 'subiu' : 'desceu'}.`,
        `[data-id="${id}"] [data-act="${b.dataset.act}"]`,
      );
    } else if (b.dataset.act === 'width') {
      commitLayout(
        setWidth(state.layout, id, b.dataset.w),
        `${nome} com largura ${b.dataset.w}.`,
        `[data-id="${id}"] [data-w="${b.dataset.w}"]`,
      );
    }
  });
  $('blockList').addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox') return;
    const id = e.target.closest('li').dataset.id;
    commitLayout(
      toggleBlock(state.layout, id, e.target.checked),
      `${BLOCKS.find((x) => x.id === id).nome} ${e.target.checked ? 'visível' : 'oculto'} no Painel.`,
      `[data-id="${id}"] input`,
    );
  });
}

export function commitLayout(layout, msg, refocus) {
  state.layout = layout;
  saveLayout(store, layout);
  renderPersonalize();
  placeBlocks();
  $('persStatus').textContent = msg;
  if (refocus) {
    const el = document.querySelector(`#blockList ${refocus}`);
    if (el && !el.disabled) el.focus();
    else document.querySelector(`#blockList ${refocus.split(' ')[0]} input`)?.focus();
  }
}

export function renderPersonalize() {
  const current = presetMatching(state.layout);
  document.querySelectorAll('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preset === current)));
  const n = state.layout.order.length;
  $('blockList').innerHTML = state.layout.order
    .map((id, i) => {
      const b = BLOCKS.find((x) => x.id === id);
      const liberado = blockAllowed(id);
      const on = state.layout.visible[id] && liberado;
      const w = state.layout.width[id];
      return `<li data-id="${id}" class="${on ? '' : 'is-off'}">
        <input type="checkbox" id="vis-${id}" ${on ? 'checked' : ''} ${liberado ? '' : 'disabled'} aria-describedby="desc-${id}" />
        <label for="vis-${id}"><span class="bname">${esc(b.nome)}</span><br /><span class="bdesc" id="desc-${id}">${liberado ? esc(b.descricao) : 'Desligado pelo administrador.'}</span></label>
        <div class="wsel" role="group" aria-label="Largura de ${esc(b.nome)}">
          <button type="button" data-act="width" data-w="normal" aria-pressed="${w === 'normal'}">Normal</button>
          <button type="button" data-act="width" data-w="larga" aria-pressed="${w === 'larga'}">Larga</button>
        </div>
        <div class="moves">
          <button type="button" data-act="up" aria-label="Subir ${esc(b.nome)}" ${i === 0 ? 'disabled' : ''}>${ICON_UP}</button>
          <button type="button" data-act="down" aria-label="Descer ${esc(b.nome)}" ${i === n - 1 ? 'disabled' : ''}>${ICON_DOWN}</button>
        </div>
      </li>`;
    })
    .join('');
}

// ---------- Ajustes da Mesa (tela Personalizar) ----------
export async function setupMesaCfg() {
  const { loadMesaCfg, saveMesaCfg } = await import('../mesa/index.js');
  const f = $('mesaCfg');
  const cfg = loadMesaCfg();
  for (const k of ['lista', 'bot', 'gavetaAberta', 'confirmar']) f.querySelector(`[name="${k}"]`).checked = cfg[k] !== false;
  f.querySelector('[name="graficos"]').value = String(cfg.graficos);
  f.querySelector('[name="riscoPct"]').value = cfg.riscoPct;
  f.onchange = () => {
    const novo = { ...loadMesaCfg() };
    for (const k of ['lista', 'bot', 'gavetaAberta', 'confirmar']) novo[k] = f.querySelector(`[name="${k}"]`).checked;
    novo.graficos = Number(f.querySelector('[name="graficos"]').value);
    novo.riscoPct = Math.max(0.1, Math.min(5, Number(f.querySelector('[name="riscoPct"]').value) || 1));
    saveMesaCfg(novo);
    $('persStatus').textContent = 'Ajustes da Mesa salvos.';
    toast('Ajustes da Mesa salvos.', 'info');
  };
}
