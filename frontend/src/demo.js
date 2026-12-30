// SÓ NESTA BRANCH, que serve de prévia e não vai para a loja.
//
// A prévia abre com as peças de verdade, lidas uma vez da API, e a partir daí
// responde tudo aqui mesmo no navegador: nada do que se faz nela chega ao
// servidor, ao banco ou ao Cloudinary. Fica só nesta aba; fechou, recomeça do zero.
const API = import.meta.env.VITE_API_URL || 'https://tropia-brecho-production.up.railway.app'
const real = window.fetch.bind(window)
const ler = (r) => real(`${API}/api${r}`).then(x => { if (!x.ok) throw new Error(r); return x.json() })
const VINTAGE = 'https://res.cloudinary.com/mvsuquav/image/upload/v1788724160/tropia/site/hero-vintage.jpg'

localStorage.setItem('tropia_admin_token', 'previa')
navigator.sendBeacon = () => true

let estado
const abrir = () => estado ??= (async () => {
  const guardado = sessionStorage.getItem('previa')
  if (guardado) return JSON.parse(guardado)
  const [{ produtos }, home, { categorias }, { avaliacoes }] = await Promise.all([
    ler('/produtos?limite=100'), ler('/colecoes/home'), ler('/categorias'), ler('/avaliacoes')])
  let n = 0
  const novo = (c) => ({ id: `c${++n}`, slug: c.nome.toLowerCase(), chamada: null, foto_capa: null, foto_capa_celular: null,
    peca_destaque_id: null, na_capa: false, capa_posicao: 0, arquivada: false, created_at: String(n), pecas: [], ...c })
  const colecoes = home.secoes.filter(s => s.tipo === 'colecao')
    .map(s => novo({ nome: s.nome, slug: s.slug, chamada: s.chamada, pecas: s.pecas.map(p => p.id) }))
  const antiga = home.capa
  if (antiga && !colecoes.some(c => c.slug === antiga.slug)) colecoes.push(novo({ nome: antiga.nome, slug: antiga.slug, chamada: antiga.chamada }))
  const atual = colecoes.find(c => c.slug === antiga?.slug)
  if (atual) Object.assign(atual, { na_capa: true, capa_posicao: 1, foto_capa: antiga.foto, peca_destaque_id: antiga.destaque?.id ?? null })
  let vintage = colecoes.find(c => c.slug === 'vintage')
  if (!vintage) colecoes.push(vintage = novo({ nome: 'vintage', chamada: 'Alfaiataria, malha e jeans garimpados',
    pecas: produtos.filter(p => p.gender !== 'feminino').map(p => p.id) }))
  Object.assign(vintage, { na_capa: true, capa_posicao: 0, foto_capa: vintage.foto_capa ?? VINTAGE })
  const secoes = home.secoes.map((s, i) => ({ id: `s${i}`, tipo: s.tipo, visivel: true,
    collection_id: s.tipo === 'colecao' ? colecoes.find(c => c.slug === s.slug).id : null }))
  const ig = (home.secoes.find(s => s.tipo === 'instagram')?.posts ?? []).map((p, i) => ({ id: `i${i}`, ...p }))
  return { produtos, colecoes, secoes, categorias, avaliacoes, ig, n: 100 }
})()

const erro = (status, texto) => ({ status, corpo: { erro: texto } })
const ordenar = (l) => [...l].sort((a, b) => a.capa_posicao - b.capa_posicao)

function responder(e, metodo, rota, q, b) {
  const [, area, id, acao] = rota.split('/')
  const vivas = e.produtos.filter(p => !p.sold)
  const daColecao = (c) => vivas.filter(p => c.pecas.includes(p.id))
  if (area === 'auth') return id === 'login' ? { corpo: { token: 'previa', admin: { email: b.email } } } : { corpo: { admin: { email: 'prévia' } } }
  if (area === 'categorias') return { corpo: { categorias: e.categorias } }
  if (area === 'avaliacoes') return metodo === 'GET' ? { corpo: { avaliacoes: e.avaliacoes } } : erro(400, 'Na prévia não dá para mudar avaliações')

  if (area === 'produtos') {
    const comCat = (p) => { const c = e.categorias.find(x => x.id === p.category_id); return { ...p, categoria: c?.name, categoria_slug: c?.slug } }
    if (metodo === 'POST') { const p = { sold: false, images: [], tags: [], ...b, id: `p${++e.n}`, created_at: new Date().toISOString() }; e.produtos.unshift(p); return { status: 201, corpo: { produto: p } } }
    if (metodo === 'PUT') { const p = e.produtos.find(x => x.id === id); Object.assign(p, b); return { corpo: { produto: p } } }
    if (metodo === 'DELETE') { e.produtos = e.produtos.filter(x => x.id !== id); return { corpo: {} } }
    if (id === 'filtros') return { corpo: { generos: [...new Set(vivas.map(p => p.gender).filter(Boolean))].sort(), tamanhos: [] } }
    if (id) {
      const p = e.produtos.find(x => x.id === id)
      return p ? { corpo: { produto: comCat(p), similares: vivas.filter(x => x.id !== id && x.category_id === p.category_id && x.gender === p.gender).slice(0, 6) } }
        : erro(404, 'Produto não encontrado')
    }
    const uni = (v, p) => ['feminino', 'masculino'].includes(v) && p.gender === 'unissex'
    let l = (q.get('vendidas') ? e.produtos : vivas).map(comCat)
    const col = e.colecoes.find(c => c.slug === q.get('colecao'))
    if (q.get('colecao')) l = l.filter(p => col?.pecas.includes(p.id))
    if (q.get('categoria')) l = l.filter(p => p.categoria_slug === q.get('categoria') || uni(q.get('categoria'), p))
    if (q.get('genero')) l = l.filter(p => p.gender === q.get('genero') || uni(q.get('genero'), p))
    if (q.get('tamanho')) l = l.filter(p => (p.size ?? '').trim().toUpperCase() === q.get('tamanho').toUpperCase())
    if (q.get('condicao')) l = l.filter(p => p.condition === q.get('condicao'))
    if (q.get('tag')) l = l.filter(p => p.tags?.includes(q.get('tag')))
    if (q.get('busca')) l = l.filter(p => `${p.name} ${p.description}`.toLowerCase().includes(q.get('busca').toLowerCase()))
    const lim = Number(q.get('limite') ?? 20), pag = Number(q.get('pagina') ?? 1)
    return { corpo: { produtos: l.slice((pag - 1) * lim, pag * lim), colecao: col ?? null } }
  }

  if (area === 'colecoes') {
    const c = e.colecoes.find(x => x.id === id)
    const capas = e.colecoes.filter(x => x.na_capa)
    if (rota === '/colecoes/home' ) return { corpo: {
      capas: ordenar(capas).map(x => {
        const d = vivas.find(p => p.id === x.peca_destaque_id) ?? daColecao(x).find(p => p.images?.length)
        return { nome: x.nome, slug: x.slug, chamada: x.chamada, foto: x.foto_capa, foto_celular: x.foto_capa_celular,
          total: daColecao(x).length, destaque: d ? { id: d.id, nome: d.name, imagem: d.images[0] } : null }
      }),
      secoes: e.secoes.filter(s => s.visivel).map(s => {
        const x = e.colecoes.find(k => k.id === s.collection_id)
        return s.tipo === 'instagram' ? { tipo: s.tipo, posts: e.ig.filter(p => p.imagem) }
          : s.tipo !== 'colecao' ? { tipo: s.tipo }
          : { tipo: s.tipo, nome: x.nome, slug: x.slug, chamada: x.chamada, pecas: x.arquivada ? [] : daColecao(x).slice(0, 8) }
      }).filter(s => (s.pecas ?? s.posts ?? [1]).length),
    } }
    if (metodo === 'GET') return { corpo: { colecoes: e.colecoes, secoes: e.secoes } }
    if (id === 'home') { e.secoes = b.secoes.map(s => ({ ...e.secoes.find(x => x.id === s.id), visivel: s.visivel })); return { corpo: {} } }
    if (id === 'capas') { b.ids.forEach((k, i) => { e.colecoes.find(x => x.id === k).capa_posicao = i }); return { corpo: {} } }
    if (acao === 'capa') {
      if (b?.na_capa === false && capas.length === 1) return erro(400, 'A home precisa de pelo menos uma capa. Ponha outra antes de tirar esta.')
      if (b?.na_capa !== false && !c.foto_capa) return erro(400, 'Coloque uma foto de fundo antes de levar para a capa')
      Object.assign(c, { na_capa: b?.na_capa !== false, capa_posicao: Math.max(-1, ...capas.map(x => x.capa_posicao)) + 1 }); return { corpo: {} }
    }
    if (acao === 'arquivar') { c.arquivada = b.arquivada; return { corpo: {} } }
    if (metodo === 'DELETE') { e.colecoes = e.colecoes.filter(x => x !== c); e.secoes = e.secoes.filter(s => s.collection_id !== id); return { corpo: {} } }
    if (metodo === 'PUT') { Object.assign(c, b); return { corpo: {} } }
    const nova = { id: `c${++e.n}`, slug: b.nome.toLowerCase(), na_capa: false, capa_posicao: 0, arquivada: false, created_at: String(e.n), ...b }
    e.colecoes.push(nova); e.secoes.push({ id: `s${e.n}`, tipo: 'colecao', visivel: true, collection_id: nova.id })
    return { status: 201, corpo: { colecao: nova } }
  }

  if (area === 'instagram') {
    if (metodo === 'GET') return { corpo: { posts: e.ig } }
    if (id === 'ordem') { e.ig = b.ids.map(k => e.ig.find(p => p.id === k)); return { corpo: {} } }
    if (metodo === 'PUT') { Object.assign(e.ig.find(p => p.id === id), b); return { corpo: { post: {} } } }
    if (metodo === 'DELETE') { e.ig = e.ig.filter(p => p.id !== id); return { corpo: {} } }
    const p = { id: `i${++e.n}`, url: b.url, imagem: null }; e.ig.push(p); return { status: 201, corpo: { post: p } }
  }
  if (area === 'upload') return id === 'config' ? { corpo: { configurado: true } } : erro(503, 'Na prévia não dá para subir foto nem tirar fundo. Na loja publicada continua como hoje.')
  if (area === 'cupons') {
    if (id !== 'validar') return metodo === 'GET' ? { corpo: { cupons: [] } } : erro(400, 'Na prévia não dá para mudar cupons')
    return /^FRETE$/i.test(b.code.trim()) ? { corpo: { cupom: { code: 'FRETE', discount_percent: 0, free_shipping: true } } } : erro(400, 'Na prévia só existe o cupom FRETE')
  }
  if (area === 'relatorios' || area === 'pedidos' && metodo === 'GET') return erro(400, 'Pedidos e relatórios ficam desligados na prévia. Abra Estoque ou Coleções.')
  if (area === 'reservas') return { corpo: { ok: true, expira_em: new Date(Date.now() + 6e5).toISOString() } }
  if (area === 'frete') return { corpo: { opcoes: [{ id: 1, nome: 'Exemplo econômico', preco: 18.5, prazoDias: 7 }, { id: 2, nome: 'Exemplo rápido', preco: 32.9, prazoDias: 3 }], estimado: false } }
  return erro(400, 'Esta parte fica desligada na prévia')
}

window.fetch = async (alvo, op = {}) => {
  const url = new URL(typeof alvo === 'string' ? alvo : alvo.url, location.href)
  if (!url.pathname.startsWith('/api/')) return real(alvo, op)
  const e = await abrir()
  const r = responder(e, op.method ?? 'GET', url.pathname.slice(4), url.searchParams, op.body ? JSON.parse(op.body) : null)
  if (op.method && op.method !== 'GET') sessionStorage.setItem('previa', JSON.stringify(e))
  return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200, headers: { 'Content-Type': 'application/json' } })
}

const faixa = document.createElement('a')
const rotular = () => {
  const noPainel = location.pathname.startsWith('/admin')
  faixa.href = noPainel ? '/' : '/admin/dashboard'
  faixa.textContent = `PRÉVIA · nada aqui muda a loja · ${noPainel ? 'ver a loja' : 'abrir o painel'}`
}
rotular()
setInterval(rotular, 1000)
faixa.style.cssText = 'position:fixed;left:8px;bottom:70px;z-index:55;background:#ffc509;color:#250000;font:500 11px system-ui;padding:6px 10px;border-radius:99px;text-decoration:none'
document.body.append(faixa)
