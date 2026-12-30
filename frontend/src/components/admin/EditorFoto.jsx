import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import {
  fotoDoEditor, lerAjuste, comAjuste, semAjuste,
  ajeitar, limites, larguraCheia, larguraInteira, caixa,
} from '../../utils/edicaoFoto'

const BOTAO = 'h-10 px-3 border border-[#d6c8b3] rounded-sm text-xs text-[#250000] hover:bg-[#eae1d4] disabled:opacity-40'

// Ângulo entre -180 e 180, separado em giro de 90 em 90 e acerto fino.
const normalizar = (a) => { const n = ((a % 360) + 360) % 360; return n > 180 ? n - 360 : n }

/**
 * Posição, zoom e rotação de uma foto, dentro do quadro em que ela aparece no
 * site: arrasta, amplia, gira. Nada é cortado de verdade — o resultado é um
 * link com o ajuste escrito nele (ver utils/edicaoFoto.js), então dá para
 * reabrir e continuar de onde parou, ou voltar à foto original.
 *
 * `quadros`: um ou mais enquadramentos da mesma foto, cada um com
 *   { chave, rotulo, proporcao, valor }. A capa tem dois, computador e celular.
 *   O giro é da foto e vale para todos; posição e zoom são de cada um.
 * `cheia`: a foto cobre o quadro inteiro (capa). Senão pode sobrar a cor do
 *   site em volta, para a peça aparecer inteira.
 * `foco`: onde o enquadramento começa, em fração da altura (0.5 = meio).
 * `legenda(chave)`: o que o site escreve por cima da foto, para não cobrir.
 */
export default function EditorFoto({ url, quadros, cheia = false, foco = 0.5, titulo, dica, legenda, aoAplicar, aoFechar }) {
  const [foto, setFoto] = useState(null)       // { iw, ih }
  const [erro, setErro] = useState(false)
  const [giro, setGiro] = useState(0)          // -90, 0, 90, 180
  const [fino, setFino] = useState(0)          // -45 a 45
  const [recortes, setRecortes] = useState({}) // chave → { w, cx, cy }
  const [aba, setAba] = useState(quadros[0].chave)
  const [mexendo, setMexendo] = useState(false)
  const moldura = useRef(null)
  const dedos = useRef(new Map())

  const angulo = giro + fino
  const quadro = quadros.find(q => q.chave === aba)
  const r = recortes[aba]

  const inicial = (f, ang, q) => {
    const w = limites(f, ang, q.proporcao, cheia).max
    const { bh } = caixa(f, ang)
    return ajeitar({ w, cx: 0, cy: (foco - 0.5) * (bh - w / q.proporcao) }, f, ang, q.proporcao, cheia)
  }

  function aoCarregar(e) {
    const f = { iw: e.currentTarget.naturalWidth, ih: e.currentTarget.naturalHeight }
    const lidos = quadros.map(q => lerAjuste(q.valor))
    const ang = normalizar(lidos.find(Boolean)?.angulo ?? 0)
    const g = Math.round(ang / 90) * 90
    setGiro(g === -180 ? 180 : g)
    setFino(Math.round((ang - g) * 10) / 10)
    setRecortes(Object.fromEntries(quadros.map((q, i) => [q.chave,
      lidos[i] ? ajeitar(lidos[i].quadro, f, ang, q.proporcao, cheia) : inicial(f, ang, q)])))
    setFoto(f)
  }

  // Muda o quadro da aba aberta, sempre dentro do permitido.
  const mexer = (mudanca) => setRecortes(atual => ({
    ...atual,
    [aba]: ajeitar({ ...atual[aba], ...mudanca(atual[aba]) }, foto, angulo, quadro.proporcao, cheia),
  }))

  function girarPara(novoGiro, novoFino) {
    const novo = novoGiro + novoFino
    const passos = Math.round(normalizar(novoGiro - giro) / 90)
    setRecortes(atual => Object.fromEntries(quadros.map(q => {
      let { w, cx, cy } = atual[q.chave]
      // Quem estava na foto inteira, ou no quadro preenchido, continua assim
      // depois de girar.
      if (w >= limites(foto, angulo, q.proporcao, cheia).max - 1) w = Infinity
      else if (Math.abs(w - larguraCheia(foto, angulo, q.proporcao)) < 1) w = larguraCheia(foto, novo, q.proporcao)
      // Girou 90°: o ponto que estava no meio do quadro gira junto.
      for (let n = 0; n < ((passos % 4) + 4) % 4; n++) [cx, cy] = [-cy, cx]
      return [q.chave, ajeitar({ w, cx, cy }, foto, novo, q.proporcao, cheia)]
    })))
    setGiro(novoGiro)
    setFino(novoFino)
  }
  const girar90 = (sentido) => {
    const g = normalizar(giro + sentido * 90)
    girarPara(g === -180 ? 180 : g, fino)
  }

  /* ── Dedo e mouse: um arrasta, dois ampliam ── */
  const aoDescer = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    setMexendo(true)
  }
  const aoMover = (e) => {
    const antes = dedos.current.get(e.pointerId)
    if (!antes || !foto) return
    const agora = { x: e.clientX, y: e.clientY }
    const largura = moldura.current.getBoundingClientRect().width
    const outros = [...dedos.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p)
    dedos.current.set(e.pointerId, agora)

    if (outros.length === 0) {
      mexer(q => {
        const k = q.w / largura   // pixels da foto por pixel da tela
        return { cx: q.cx - (agora.x - antes.x) * k, cy: q.cy - (agora.y - antes.y) * k }
      })
    } else {
      const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) || 1
      const fator = dist(antes, outros[0]) / dist(agora, outros[0])
      mexer(q => ({ w: q.w * fator }))
    }
  }
  const aoSubir = (e) => {
    dedos.current.delete(e.pointerId)
    if (dedos.current.size === 0) setMexendo(false)
  }

  // Roda do mouse amplia. Fora do React porque ele registra `wheel` como
  // passivo, e aí a página rolaria junto.
  const mexerRef = useRef(mexer)
  mexerRef.current = mexer
  useEffect(() => {
    const el = moldura.current
    if (!el || !foto) return
    const aoRodar = (e) => {
      e.preventDefault()
      mexerRef.current(q => ({ w: q.w * Math.exp(e.deltaY * 0.0015) }))
    }
    el.addEventListener('wheel', aoRodar, { passive: false })
    return () => el.removeEventListener('wheel', aoRodar)
  }, [foto])

  const aoTeclar = (e) => {
    const passo = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!passo || !foto) return
    e.preventDefault()
    mexer(q => ({ cx: q.cx + passo[0] * q.w * 0.01, cy: q.cy + passo[1] * q.w * 0.01 }))
  }

  const lim = foto && limites(foto, angulo, quadro.proporcao, cheia)
  const zoom = r && lim ? lim.max / r.w : 1

  const zerar = () => {
    setGiro(0); setFino(0)
    setRecortes(Object.fromEntries(quadros.map(q => [q.chave, inicial(foto, 0, q)])))
  }
  const centralizar = (largura) =>
    mexer(() => ({ w: largura(foto, angulo, quadro.proporcao), cx: 0, cy: 0 }))

  function aplicar() {
    aoAplicar(Object.fromEntries(quadros.map(q => {
      const x = recortes[q.chave]
      // Foto inteira, reta e centralizada é a original: volta ao link limpo.
      const intacta = !cheia && angulo === 0 && Math.abs(x.cx) < 1 && Math.abs(x.cy) < 1
        && x.w >= larguraInteira(foto, 0, q.proporcao) - 1
      return [q.chave, intacta ? semAjuste(url) : comAjuste(url, foto, angulo, x, q.proporcao)]
    })))
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={titulo}
      className="fixed inset-0 z-[70] bg-black/60 flex items-end md:items-center justify-center md:p-4">
      <div className="bg-[#f2ead9] rounded-t-xl md:rounded-sm p-4 md:p-6 w-full max-w-2xl max-h-[96vh] overflow-y-auto flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg text-[#250000]">{titulo}</h2>
          <button type="button" onClick={zerar} disabled={!foto}
            className="text-xs text-[#654a2b] underline underline-offset-2 min-h-8 disabled:opacity-40">
            Voltar à original
          </button>
        </div>

        {quadros.length > 1 && (
          <div className="flex gap-2" role="tablist">
            {quadros.map(q => (
              <button key={q.chave} type="button" role="tab" aria-selected={aba === q.chave}
                onClick={() => setAba(q.chave)}
                className={`flex-1 h-10 text-xs tracking-[0.1em] rounded-sm border ${aba === q.chave
                  ? 'bg-[#250000] text-[#eae1d4] border-[#250000]' : 'border-[#d6c8b3] text-[#654a2b]'}`}>
                {q.rotulo}
              </button>
            ))}
          </div>
        )}

        {/* O quadro, na mesma proporção em que aparece no site. A foto é
            posicionada em porcentagem dele, então vale em qualquer tela. */}
        <div ref={moldura} tabIndex={0} role="application"
          aria-label="Arraste para posicionar a foto. As setas do teclado também movem."
          onPointerDown={aoDescer} onPointerMove={aoMover} onPointerUp={aoSubir} onPointerCancel={aoSubir}
          onKeyDown={aoTeclar}
          className="relative mx-auto overflow-hidden bg-[#eae1d4] border border-[#d6c8b3] outline-none
            focus-visible:ring-2 focus-visible:ring-[#654a2b] cursor-grab active:cursor-grabbing select-none"
          style={{
            aspectRatio: String(quadro.proporcao),
            width: `min(100%, calc(48vh * ${quadro.proporcao}))`,
            touchAction: 'none',
          }}>
          <img src={fotoDoEditor(url)} alt="" draggable="false"
            onLoad={aoCarregar} onError={() => setErro(true)}
            className={`absolute max-w-none pointer-events-none ${r ? '' : 'opacity-0'}`}
            style={r && foto ? {
              width: `${foto.iw / r.w * 100}%`,
              left: `${50 - r.cx / r.w * 100}%`,
              top: `${50 - r.cy / (r.w / quadro.proporcao) * 100}%`,
              transform: `translate(-50%, -50%) rotate(${angulo}deg)`,
            } : undefined} />

          {legenda?.(aba)}

          {mexendo && (
            <div aria-hidden="true" className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
              {Array.from({ length: 9 }, (_, i) => <span key={i} className="border border-white/40" />)}
            </div>
          )}
          {!foto && (
            <p className="absolute inset-0 flex items-center justify-center text-xs text-[#654a2b] px-4 text-center">
              {erro ? 'Não deu para abrir esta foto.' : 'Abrindo a foto...'}
            </p>
          )}
        </div>
        {dica && <p className="text-[11px] text-[#654a2b] text-center -mt-1">{dica}</p>}

        <label className="flex items-center gap-3 text-xs text-[#654a2b]">
          <span className="w-16 flex-none">Zoom</span>
          {/* Escala logarítmica: o começo da barra é onde se acerta o quadro */}
          <input type="range" min="0" max="100" step="0.5" disabled={!foto}
            value={lim ? Math.log(zoom) / Math.log(lim.max / lim.min) * 100 : 0}
            onChange={(e) => {
              const v = Number(e.target.value) / 100
              mexer(() => ({ w: lim.max / Math.pow(lim.max / lim.min, v) }))
            }}
            className="flex-1 h-8 accent-[#250000]" />
          <span className="w-12 text-right tabular-nums">{Math.round(zoom * 100)}%</span>
        </label>

        <label className="flex items-center gap-3 text-xs text-[#654a2b]">
          <span className="w-16 flex-none">Inclinação</span>
          <input type="range" min="-45" max="45" step="0.5" value={fino} disabled={!foto}
            onChange={(e) => girarPara(giro, Number(e.target.value))}
            className="flex-1 h-8 accent-[#250000]" />
          <span className="w-12 text-right tabular-nums">{fino.toLocaleString('pt-BR')}°</span>
        </label>

        <div className="flex flex-wrap gap-2">
          <button type="button" className={BOTAO} disabled={!foto} onClick={() => girar90(-1)}>↺ Girar 90°</button>
          <button type="button" className={BOTAO} disabled={!foto} onClick={() => girar90(1)}>↻ Girar 90°</button>
          {!cheia && (
            <>
              <button type="button" className={BOTAO} disabled={!foto} onClick={() => centralizar(larguraInteira)}>
                Peça inteira
              </button>
              <button type="button" className={BOTAO} disabled={!foto} onClick={() => centralizar(larguraCheia)}>
                Preencher o quadro
              </button>
            </>
          )}
        </div>

        <div className="flex gap-3 mt-1">
          <button type="button" onClick={aoFechar}
            className="flex-1 h-11 border border-[#d6c8b3] text-[#654a2b] text-xs tracking-[0.14em] rounded-sm">
            CANCELAR
          </button>
          <button type="button" onClick={aplicar} disabled={!foto}
            className="flex-1 h-11 bg-[#250000] text-[#eae1d4] text-xs tracking-[0.14em] rounded-sm disabled:opacity-60">
            APLICAR
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
