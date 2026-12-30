import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { otimizar, fontes, MELHOR } from '../utils/imagem'

const ehCor = (f) => f.startsWith('#')

// O arquivo que o navegador escolheu para cada foto. A lupa mostra este, que
// já está baixado, enquanto a versão maior não chega.
const jaBaixadas = new Map()

/**
 * Fotos da peça lado a lado, uma por tela.
 *
 * A foto anda junto do dedo porque quem rola é o próprio navegador. Antes o
 * gesto só contava ao soltar, e a foto seguinte começava a baixar nessa hora:
 * a animação tocava e a imagem chegava depois. Agora:
 *   - as vizinhas são baixadas logo de início, e o resto assim que a primeira
 *     foto termina;
 *   - por baixo de cada uma fica uma versão menor, que aparece na hora.
 *
 * Controlado: quem sabe a foto atual é a galeria (`indice`); rolar com o dedo
 * avisa por `aoMudar`.
 */
export default function FotosDeslizantes({ fotos, nome, indice, aoMudar, larguras, sizes, foto: estiloDaFoto }) {
  const trilho = useRef(null)
  const destino = useRef(null)      // índice para onde estamos rolando
  const atual = useRef(indice)
  const [baixarTudo, setBaixarTudo] = useState(false)

  // Abre já na foto certa, sem passar pelas outras.
  useLayoutEffect(() => {
    const el = trilho.current
    el.scrollLeft = indice * el.clientWidth
    // Girar o celular ou mexer na janela muda a largura: volta para a foto.
    const obs = new ResizeObserver(() => { el.scrollLeft = atual.current * el.clientWidth })
    obs.observe(el)
    return () => obs.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    atual.current = indice
    const el = trilho.current
    const alvo = indice * el.clientWidth
    if (Math.abs(el.scrollLeft - alvo) < el.clientWidth / 2) return   // o dedo já trouxe até aqui
    const parado = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    destino.current = indice
    el.scrollTo({ left: alvo, behavior: parado ? 'auto' : 'smooth' })
    // Se a animação não rodar (aba escondida), chega de uma vez.
    const t = setTimeout(() => {
      if (destino.current === indice) { destino.current = null; el.scrollLeft = alvo }
    }, 900)
    return () => clearTimeout(t)
  }, [indice])

  const aoRolar = () => {
    const el = trilho.current
    const n = Math.round(el.scrollLeft / el.clientWidth)
    if (destino.current !== null) {
      // Passando pelas fotos do meio a caminho da escolhida: não contam.
      if (Math.abs(el.scrollLeft - destino.current * el.clientWidth) < 2) destino.current = null
      return
    }
    if (n !== atual.current && n >= 0 && n < fotos.length) aoMudar(n)
  }
  const assumir = () => { destino.current = null }   // o dedo interrompe a seta

  return (
    <div ref={trilho} onScroll={aoRolar} onPointerDown={assumir} onWheel={assumir}
      className="flex w-full h-full overflow-x-auto overflow-y-hidden snap-x snap-mandatory escondeBarra overscroll-x-contain"
      style={{ touchAction: 'pan-x pan-y pinch-zoom' }}>
      {fotos.map((f, i) => {
        const extra = estiloDaFoto?.(i) ?? {}
        return (
          <div key={`${f}-${i}`} className="relative flex-none w-full h-full snap-center snap-always overflow-hidden"
            style={{ background: ehCor(f) ? f : '#eae1d4' }}>
            {!ehCor(f) && (
              <img
                src={otimizar(f, larguras[Math.floor(larguras.length / 2)], MELHOR)}
                srcSet={fontes(f, larguras, MELHOR)}
                sizes={sizes}
                alt={`${nome} — foto ${i + 1}`}
                draggable="false" decoding="async"
                loading={baixarTudo || Math.abs(i - indice) <= 1 ? 'eager' : 'lazy'}
                onLoad={(e) => {
                  if (!jaBaixadas.has(f)) jaBaixadas.set(f, e.currentTarget.currentSrc)
                  if (i === indice) setBaixarTudo(true)
                }}
                {...extra}
                className={`absolute inset-0 w-full h-full object-contain select-none ${extra.className ?? ''}`}
                style={{
                  backgroundImage: `url("${jaBaixadas.get(f) ?? otimizar(f, 160)}")`,
                  backgroundSize: 'contain', backgroundPosition: 'center', backgroundRepeat: 'no-repeat',
                  ...extra.style,
                }} />
            )}
          </div>
        )
      })}
    </div>
  )
}
