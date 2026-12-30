import { useState, useEffect, useRef, useCallback, Children } from 'react'

const semAnimacao = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Fila que anda de lado, com uma seta em cada ponta.
 *
 * Quem rola é o navegador (scroll-snap): dedo, trackpad e teclado funcionam
 * sem nada reimplementado, e as setas só empurram esse scroll. Elas ficam na
 * altura do meio da foto e somem quando não há mais o que ver daquele lado.
 *
 * `larguraItem` são as classes de largura de cada item; `proporcao` é a da
 * foto dele (1 = quadrada), para centralizar as setas nela, e não no cartão
 * inteiro com nome e preço.
 */
export default function Trilho({ rotulo, larguraItem, proporcao = 1, children }) {
  const trilho = useRef(null)
  const [pode, setPode] = useState({ antes: false, depois: false })
  const [meio, setMeio] = useState(null)

  const medir = useCallback(() => {
    const el = trilho.current
    if (!el) return
    const fim = el.scrollWidth - el.clientWidth
    const antes = el.scrollLeft > 8, depois = el.scrollLeft < fim - 8
    setPode(p => p.antes === antes && p.depois === depois ? p : { antes, depois })
    const item = el.firstElementChild
    if (item) setMeio(item.getBoundingClientRect().width / proporcao / 2)
  }, [proporcao])

  const quantos = Children.count(children)
  useEffect(() => {
    medir()
    const el = trilho.current
    const obs = new ResizeObserver(medir)
    obs.observe(el)
    return () => obs.disconnect()
  }, [medir, quantos])

  // Anda uma tela de itens por clique, contando só os que aparecem inteiros:
  // o que estava cortado na ponta vira o primeiro, e nenhum é pulado.
  const andar = (dir) => {
    const el = trilho.current
    const [a, b] = el.children
    if (!b) return
    const passo = b.offsetLeft - a.offsetLeft
    const vao = passo - a.offsetWidth
    const cabem = Math.max(1, Math.floor((el.clientWidth + vao + 1) / passo))
    const parado = el.scrollLeft
    const alvo = parado + dir * cabem * passo
    el.scrollTo({ left: alvo, behavior: semAnimacao() ? 'auto' : 'smooth' })
    // Animação pode não rodar (aba em segundo plano): aí vai de uma vez, para
    // a seta nunca parecer quebrada.
    setTimeout(() => { if (el.scrollLeft === parado) el.scrollLeft = alvo; medir() }, 250)
  }

  const seta = (dir) => {
    const ativa = dir < 0 ? pode.antes : pode.depois
    return (
      <button type="button" onClick={() => andar(dir)} disabled={!ativa}
        aria-label={dir < 0 ? `${rotulo}: anteriores` : `${rotulo}: próximas`}
        className={`absolute z-10 -translate-y-1/2 w-10 h-10 md:w-11 md:h-11 rounded-full
          bg-[#eae1d4]/90 border border-[#d6c8b3] text-[#250000] text-2xl leading-none
          flex items-center justify-center transition-opacity hover:bg-[#f2ead9]
          ${dir < 0 ? '-left-2 md:-left-5' : '-right-2 md:-right-5'}
          ${ativa ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        style={{ top: meio ?? '40%' }}>
        <span aria-hidden="true" className="-mt-1">{dir < 0 ? '‹' : '›'}</span>
      </button>
    )
  }

  return (
    <div className="relative">
      <ul ref={trilho} onScroll={medir}
        className="flex gap-3 md:gap-6 overflow-x-auto snap-x snap-proximity escondeBarra
          -mx-4 px-4 scroll-px-4 md:mx-0 md:px-0 md:scroll-px-0">
        {Children.map(children, item => (
          <li className={`flex-none snap-start ${larguraItem}`}>{item}</li>
        ))}
      </ul>
      {seta(-1)}
      {seta(1)}
    </div>
  )
}

// Peças: duas e um pedaço no celular (o pedaço avisa que há mais), três no
// tablet e quatro no computador, como na grade de antes.
export const LARGURA_PECA = 'w-[42vw] md:w-[calc((100%-3rem)/3)] lg:w-[calc((100%-4.5rem)/4)]'
