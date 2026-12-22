// Música, efeitos sonoros e foto do escritório (ficam no menu "Mais").
import { estado } from '../estado.js';

export const trocarMusica = () => estado.som.musica(!estado.som.tocando());
export const trocarEfeitos = () => estado.som.efeitos(!estado.som.efeitosLigados());

export function baixarFoto() {
  if (!estado.cena) return;
  const a = document.createElement('a');
  a.href = estado.cena.pngDataUrl();
  a.download = `escritorio-newpurotrader-${estado.plat}.png`;
  a.click();
}
