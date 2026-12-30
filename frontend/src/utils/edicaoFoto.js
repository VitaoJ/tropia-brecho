// Posição, recorte e rotação de uma foto, escritos no próprio link dela.
//
// O Cloudinary aplica o ajuste na entrega. O arquivo original fica intacto:
// dá para reabrir o editor, mudar de ideia ou voltar à foto inteira, quantas
// vezes for, sem subir nada de novo e sem perder qualidade a cada passada.
//
// O ajuste são quatro passos, sempre nesta ordem:
//   1. c_limit  → a foto numa medida conhecida (e já em pé, se veio deitada
//                 do celular: a rotação do EXIF entra aqui)
//   2. a_       → gira
//   3. c_lpad   → centraliza num quadrado folgado, na cor do site
//   4. c_crop   → recorta o quadro escolhido
// O passo 3 existe para as contas partirem do centro da foto. Medir a partir
// do canto erraria um ou dois pixels a cada ângulo, e é ele que permite
// deixar sobra em volta da peça.

const LADO = 2400
const FUNDO = 'eae1d4'   // cor do site: a sobra em volta da peça some

const AJUSTE = new RegExp('(/image/upload/)('
  + `c_limit,h_${LADO},w_${LADO}/`
  + 'a_(-?[\\d.]+),b_rgb:[0-9a-f]{6}/'
  + 'b_rgb:[0-9a-f]{6},c_lpad,h_(\\d+),w_\\d+/'
  + 'c_crop,g_north_west,h_(\\d+),w_(\\d+),x_(\\d+),y_(\\d+)/)')

export const ehCloudinary = (url) => typeof url === 'string' && url.includes('/image/upload/')

/** O pedaço do link que guarda o ajuste, ou '' se a foto está como veio. */
export const trechoDoAjuste = (url) => (typeof url === 'string' && url.match(AJUSTE)?.[2]) || ''

/** A foto original, sem ajuste nenhum. */
export const semAjuste = (url) => typeof url === 'string' ? url.replace(AJUSTE, '$1') : url

/** Põe em `url` o mesmo ajuste de `outra` (a foto com o fundo trocado, por exemplo). */
export function comAjusteDe(url, outra) {
  const trecho = trechoDoAjuste(outra)
  return trecho && ehCloudinary(url)
    ? semAjuste(url).replace('/image/upload/', `/image/upload/${trecho}`)
    : url
}

/** A foto que o editor abre: original, na medida em que as contas são feitas. */
export const fotoDoEditor = (url) =>
  semAjuste(url).replace('/image/upload/', `/image/upload/c_limit,h_${LADO},w_${LADO}/f_auto,q_auto/`)

/* ─── Contas ─────────────────────────────────────────────────────
   Um quadro é { w, cx, cy }: a largura da janela de recorte e o centro dela
   em relação ao centro da foto, em pixels da foto. A altura sai da proporção.
   `foto` é { iw, ih }. Ângulo em graus, sentido horário.              */

const rad = (g) => g * Math.PI / 180
const prender = (v, limite) => Math.min(Math.max(v, -limite), limite)

/** Retângulo que envolve a foto girada. */
export function caixa({ iw, ih }, angulo) {
  const c = Math.abs(Math.cos(rad(angulo))), s = Math.abs(Math.sin(rad(angulo)))
  return { bw: iw * c + ih * s, bh: iw * s + ih * c }
}

/** Maior janela em que a foto inteira cabe (sobra vira a cor do site). */
export function larguraInteira(foto, angulo, prop) {
  const { bw, bh } = caixa(foto, angulo)
  return Math.max(bw, bh * prop)
}

/** Maior janela que a foto preenche sem deixar canto vazio. */
export function larguraCheia({ iw, ih }, angulo, prop) {
  const c = Math.abs(Math.cos(rad(angulo))), s = Math.abs(Math.sin(rad(angulo)))
  return Math.min(iw / (c + s / prop), ih / (s + c / prop))
}

export const ZOOM_MAXIMO = 5

/** `cheia`: a foto tem de cobrir a janela toda (capas). Senão pode sobrar fundo. */
export function limites(foto, angulo, prop, cheia) {
  const max = cheia ? larguraCheia(foto, angulo, prop) : larguraInteira(foto, angulo, prop)
  return { max, min: max / ZOOM_MAXIMO }
}

/** Traz o quadro de volta para dentro do que é permitido. */
export function ajeitar(quadro, foto, angulo, prop, cheia) {
  const { min, max } = limites(foto, angulo, prop, cheia)
  const w = Math.min(Math.max(quadro.w, min), max)
  const h = w / prop
  const c = Math.cos(rad(angulo)), s = Math.sin(rad(angulo))

  if (!cheia) {
    // Foto maior que a janela: não descobre além da borda. Menor: passeia
    // dentro da janela sem sair dela.
    const { bw, bh } = caixa(foto, angulo)
    return { w, cx: prender(quadro.cx, Math.abs(bw - w) / 2), cy: prender(quadro.cy, Math.abs(bh - h) / 2) }
  }

  // Com a foto torta, o limite é o da borda dela, e não o da tela: a conta é
  // feita girando o centro para o eixo da foto e desgirando no fim.
  const ux = prender(quadro.cx * c + quadro.cy * s,
    Math.max(0, foto.iw - (w * Math.abs(c) + h * Math.abs(s))) / 2)
  const uy = prender(-quadro.cx * s + quadro.cy * c,
    Math.max(0, foto.ih - (w * Math.abs(s) + h * Math.abs(c))) / 2)
  return { w, cx: ux * c - uy * s, cy: ux * s + uy * c }
}

/** Lê o ajuste do link: { angulo, quadro }, ou null se não tem. */
export function lerAjuste(url) {
  const m = typeof url === 'string' ? url.match(AJUSTE) : null
  if (!m) return null
  const [angulo, lado, h, w, x, y] = m.slice(3).map(Number)
  return { angulo, quadro: { w, cx: x + w / 2 - lado / 2, cy: y + h / 2 - lado / 2 } }
}

/** Monta o link da foto com o ajuste. */
export function comAjuste(url, foto, angulo, { w, cx, cy }, prop) {
  const h = w / prop
  const { bw, bh } = caixa(foto, angulo)
  const lado = 2 * Math.ceil(Math.max(bw / 2 + 1, bh / 2 + 1, Math.abs(cx) + w / 2, Math.abs(cy) + h / 2))
  const W = Math.min(Math.round(w), lado), H = Math.min(Math.round(h), lado)
  const X = Math.min(Math.max(Math.round(lado / 2 + cx - W / 2), 0), lado - W)
  const Y = Math.min(Math.max(Math.round(lado / 2 + cy - H / 2), 0), lado - H)
  const trecho = `c_limit,h_${LADO},w_${LADO}/a_${Math.round(angulo * 10) / 10},b_rgb:${FUNDO}/`
    + `b_rgb:${FUNDO},c_lpad,h_${lado},w_${lado}/`
    + `c_crop,g_north_west,h_${H},w_${W},x_${X},y_${Y}/`
  return semAjuste(url).replace('/image/upload/', `/image/upload/${trecho}`)
}
