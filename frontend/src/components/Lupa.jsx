import { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { otimizar } from '../utils/imagem'
import FotosDeslizantes from './FotosDeslizantes'

/**
 * Foto em tela cheia com zoom, no mesmo quadro 1x1 do catálogo.
 *
 * Num brechó a foto é a única forma de conferir costura, desgaste e trama —
 * é o que substitui pegar a peça na mão. Por isso o zoom vai à resolução mais
 * alta que existe, e não a uma versão de vitrine ampliada.
 *
 * Vai para o body por portal, e não fica onde foi escrita: a galeria mora
 * dentro de um `position: sticky`, que cria contexto de empilhamento e prende
 * qualquer `fixed` lá dentro. Sem o portal, as peças similares — que vêm
 * depois no DOM — pintavam por cima da foto aberta, e z-index nenhum resolve.
 *
 * No celular o zoom fica por conta do próprio navegador (pinça), que é mais
 * fluido que qualquer coisa reimplementada em JavaScript. Clicar amplia no
 * ponto do clique, e no desktop o mouse passeia pela foto ampliada.
 *
 * Controlada: quem sabe qual foto está aberta é a galeria da página, e a lupa
 * só pede para mudar (`aoMudar`, com o índice ou uma função do índice atual).
 * Assim a foto de trás é sempre a mesma da frente.
 */
export default function Lupa({ fotos, indice, aoMudar, nome, aoFechar }) {
  const [ampliado, setAmpliado] = useState(false)
  const [origem, setOrigem] = useState({ x: 50, y: 50 })
  const [entrou, setEntrou] = useState(false)   // fundo e foto surgem aos poucos

  // Só depois de montado é que ligamos a opacidade: o navegador precisa
  // pintar o estado inicial uma vez para ter de onde animar.
  //
  // rAF sozinho não serve: ele simplesmente NÃO roda com o documento oculto,
  // e a lupa abriria invisível. O temporizador roda de qualquer jeito, então
  // ele é a garantia e o rAF é só o caminho rápido quando a aba está à vista.
  useEffect(() => {
    const quadro = requestAnimationFrame(() => setEntrou(true))
    const rede = setTimeout(() => setEntrou(true), 80)
    return () => { cancelAnimationFrame(quadro); clearTimeout(rede) }
  }, [])

  const passar = useCallback((d) => aoMudar(atual => atual + d), [aoMudar])

  // Trocar de foto sempre volta ao tamanho normal
  useEffect(() => { setAmpliado(false) }, [indice])

  // Teclado: setas navegam, Esc fecha. Sem isto o modal vira uma armadilha
  // para quem não usa mouse.
  useEffect(() => {
    const aoTeclar = (e) => {
      if (e.key === 'Escape') { ampliado ? setAmpliado(false) : aoFechar() }
      // preventDefault: com o foco na foto, a seta também rolaria o trilho
      if (e.key === 'ArrowLeft') { e.preventDefault(); passar(-1) }
      if (e.key === 'ArrowRight') { e.preventDefault(); passar(1) }
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [ampliado, passar, aoFechar])

  // Trava o rolar da página atrás do modal
  useEffect(() => {
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = antes }
  }, [])

  const mirar = (e) => {
    const r = e.currentTarget.parentElement.getBoundingClientRect()
    setOrigem({
      x: ((e.clientX - r.left) / r.width) * 100,
      y: ((e.clientY - r.top) / r.height) * 100,
    })
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${nome} — foto ${indice + 1} de ${fotos.length}`}
      onClick={aoFechar}
      className={`fixed inset-0 z-[200] flex flex-col bg-[#250000]/80 backdrop-blur-md
        transition-opacity duration-300 ease-out ${entrou ? 'opacity-100' : 'opacity-0'}`}>

      <div className="flex items-center justify-between px-4 h-14 flex-none text-[#eae1d4]">
        <span className="text-[11px] tracking-[0.2em] tabular-nums opacity-80">
          {String(indice + 1).padStart(2, '0')} / {String(fotos.length).padStart(2, '0')}
        </span>
        <button onClick={aoFechar} aria-label="Fechar"
          className="w-10 h-10 -mr-2 flex items-center justify-center text-2xl leading-none hover:opacity-70">
          ×
        </button>
      </div>

      {/* Clicar no fundo em volta da foto fecha. Quem segura o clique é o
          quadro da foto e as setas. */}
      <div className="flex-1 min-h-0 flex items-center justify-center gap-4 pb-2">
        {fotos.length > 1 && <SetaLupa dir={-1} aoClicar={() => passar(-1)} />}
        <div onClick={(e) => e.stopPropagation()} className="flex-none overflow-hidden rounded-sm"
          style={{ width: 'min(100vw, calc(100dvh - 11.5rem))', aspectRatio: '1/1' }}>
          <FotosDeslizantes fotos={fotos} nome={nome} indice={indice} aoMudar={aoMudar}
            larguras={[800, 1200, 1600, 2000]} sizes="100vw"
            foto={(i) => ({
              onMouseMove: ampliado ? mirar : undefined,
              onClick: (e) => { mirar(e); setAmpliado(v => !v) },
              className: ampliado && i === indice ? 'cursor-zoom-out' : 'cursor-zoom-in',
              style: {
                transition: 'transform 300ms ease-out',
                ...(i === indice ? {
                  transform: ampliado ? 'scale(2.2)' : 'none',
                  transformOrigin: `${origem.x}% ${origem.y}%`,
                } : {}),
              },
            })} />
        </div>
        {fotos.length > 1 && <SetaLupa dir={1} aoClicar={() => passar(1)} />}
      </div>

      {fotos.length > 1 && (
        <div className="flex-none flex items-center justify-center gap-2 pb-5 px-4">
          {fotos.map((f, n) => (
            <button key={n} onClick={(e) => { e.stopPropagation(); aoMudar(n) }} aria-label={`Ver foto ${n + 1}`}
              className={`w-11 h-11 rounded-sm overflow-hidden border bg-[#eae1d4] transition-all duration-200
                ${n === indice ? 'border-[#ffc509]' : 'border-transparent opacity-50 hover:opacity-100'}`}>
              <img src={otimizar(f, 160)} alt="" className="w-full h-full object-contain" />
            </button>
          ))}
        </div>
      )}

      <p className="flex-none text-center text-[10px] tracking-[0.16em] text-[#eae1d4]/50 pb-4 md:pb-6">
        <span className="hidden md:inline">CLIQUE NA FOTO PARA AMPLIAR · CLIQUE FORA PARA FECHAR</span>
        <span className="md:hidden">DOIS DEDOS AMPLIAM · TOQUE FORA PARA FECHAR</span>
      </p>
    </div>,
    document.body
  )
}

// Só no desktop: no celular o dedo passa a foto, e a seta cobriria a peça.
function SetaLupa({ dir, aoClicar }) {
  return (
    <button onClick={(e) => { e.stopPropagation(); aoClicar() }}
      aria-label={dir < 0 ? 'Foto anterior' : 'Próxima foto'}
      className="hidden md:flex flex-none w-11 h-11 rounded-full bg-[#eae1d4]/15 text-[#eae1d4] text-2xl
        leading-none items-center justify-center hover:bg-[#eae1d4]/30 transition-colors">
      <span aria-hidden="true" className="-mt-1">{dir < 0 ? '‹' : '›'}</span>
    </button>
  )
}
