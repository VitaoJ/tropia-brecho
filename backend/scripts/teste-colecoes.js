// Teste das coleções, da ordem da home e das tags.
//
//   1. suba a API:  npm run dev
//   2. em outro terminal:  npm run teste:colecoes
//
// O .env aponta para o banco de produção. O teste cria coleções descartáveis
// ("teste-col-…"), põe uma delas na capa por alguns segundos e devolve tudo no
// fim — inclusive se quebrar no meio (bloco finally). Com a loja no ar, quem
// abrir a home nesses segundos pode ver a coleção de teste entre as capas.
import dotenv from 'dotenv'
import { pool } from '../src/db.js'
import { tokenDeTeste } from './tokenDeTeste.js'
dotenv.config()

const API = 'http://localhost:3001/api'
const token = await tokenDeTeste()
const admin = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

let passou = 0, falhou = 0
function checar(nome, condicao, extra = '') {
  if (condicao) { passou++; console.log(`  ok   ${nome}`) }
  else { falhou++; console.log(`  FALHA ${nome} ${extra}`) }
}

const chamar = (metodo, rota, corpo, headers = admin) =>
  fetch(API + rota, { method: metodo, headers, body: corpo ? JSON.stringify(corpo) : undefined })
    .then(async r => ({ status: r.status, corpo: await r.json().catch(() => ({})) }))
const home = () => chamar('GET', '/colecoes/home', null, {}).then(r => r.corpo)

// ── preparo: o estado para devolver no fim ─────────────────────────
const { rows: capasOriginais } = await pool.query('SELECT id, capa_posicao FROM collections WHERE na_capa ORDER BY capa_posicao, created_at')
const { rows: ordemOriginal } = await pool.query('SELECT id, posicao, visivel FROM home_secoes')
const { rows: disponiveis } = await pool.query(
  `SELECT id, name, tags, gender, category_id FROM products WHERE sold = FALSE AND cardinality(images) > 0
    ORDER BY created_at DESC LIMIT 2`)
if (disponiveis.length < 2) { console.error('Precisa de 2 peças disponíveis com foto'); process.exit(1) }
const [a, b] = disponiveis
const nome = `teste-col-${Date.now()}`
const FOTO = 'https://res.cloudinary.com/mvsuquav/image/upload/v1788724160/tropia/site/hero-vintage.jpg'

try {
  // ── 1. criar ─────────────────────────────────────────────────────
  console.log('\n1. Criar')
  checar('sem token → 401', (await chamar('POST', '/colecoes', { nome }, { 'Content-Type': 'application/json' })).status === 401)
  checar('nome vazio → 400', (await chamar('POST', '/colecoes', { nome: ' ' })).status === 400)
  checar('peça inválida → 400', (await chamar('POST', '/colecoes', { nome, pecas: ['x'] })).status === 400)

  let r = await chamar('POST', '/colecoes', { nome, chamada: 'chamada de teste', pecas: [a.id, b.id, a.id] })
  checar('cria com 201', r.status === 201, JSON.stringify(r.corpo))
  const col = r.corpo.colecao
  checar('slug vem do nome', col?.slug === nome)
  r = await chamar('POST', '/colecoes', { nome })
  checar('mesmo nome ganha outra URL', r.corpo.colecao?.slug === `${nome}-2`, r.corpo.colecao?.slug)
  const col2 = r.corpo.colecao

  let h = await home()
  const faixa = h.secoes.find(s => s.slug === col.slug)
  checar('coleção nova aparece na home', !!faixa)
  checar('peça repetida entra uma vez só', faixa?.pecas.length === 2, `${faixa?.pecas.length}`)
  checar('coleção sem peça não aparece', !h.secoes.some(s => s.slug === col2.slug))

  r = await chamar('GET', `/produtos?colecao=${col.slug}`, null, {})
  checar('catálogo filtra pela coleção', r.corpo.produtos?.length === 2)
  checar('e manda o nome para o título', r.corpo.colecao?.nome === nome)

  // ── 2. capa ──────────────────────────────────────────────────────
  console.log('\n2. Capa')
  r = await chamar('POST', `/colecoes/${col.id}/capa`)
  checar('sem foto não vai para a capa', r.status === 400)
  await chamar('PUT', `/colecoes/${col.id}`, { foto_capa: FOTO, peca_destaque_id: b.id })
  r = await chamar('POST', `/colecoes/${col.id}/capa`)
  checar('com foto vai', r.status === 200, JSON.stringify(r.corpo))
  h = await home()
  const minhaCapa = (x) => x.capas.find(c => c.slug === col.slug)
  checar('entra no fim da fila, sem tirar as outras',
    h.capas.length === capasOriginais.length + 1 && h.capas.at(-1).slug === col.slug, JSON.stringify(h.capas.map(c => c.slug)))
  checar('cartão mostra a peça escolhida', minhaCapa(h)?.destaque?.id === b.id)
  checar('site antigo continua recebendo uma capa', h.capa?.slug === h.capas[0].slug)
  await chamar('POST', `/colecoes/${col.id}/capa`, { na_capa: true })
  checar('pôr de novo não duplica nem muda de lugar', (await home()).capas.length === h.capas.length)

  await chamar('PUT', '/colecoes/capas/ordem', { ids: [col.id, ...capasOriginais.map(c => c.id)] })
  checar('a ordem das capas vale na home', (await home()).capas[0].slug === col.slug)
  checar('ordem de capas inválida → 400', (await chamar('PUT', '/colecoes/capas/ordem', { ids: ['x'] })).status === 400)

  await chamar('PUT', `/colecoes/${col.id}`, { foto_capa_celular: FOTO })
  checar('foto do celular vai para a home', minhaCapa(await home())?.foto_celular === FOTO)

  await pool.query('UPDATE products SET sold = TRUE WHERE id = $1', [b.id])
  h = await home()
  checar('peça do cartão vendida → cartão troca sozinho', minhaCapa(h)?.destaque?.id === a.id, minhaCapa(h)?.destaque?.nome)
  checar('e ela sai da faixa', !h.secoes.find(s => s.slug === col.slug)?.pecas.some(p => p.id === b.id))
  await pool.query('UPDATE products SET sold = FALSE WHERE id = $1', [b.id])

  checar('capa não pode tirar a foto', (await chamar('PUT', `/colecoes/${col.id}`, { foto_capa: '' })).status === 400)
  checar('capa não pode ser arquivada', (await chamar('POST', `/colecoes/${col.id}/arquivar`, { arquivada: true })).status === 400)
  checar('capa não pode ser excluída', (await chamar('DELETE', `/colecoes/${col.id}`)).status === 400)

  // ── 3. ordem e arquivo ───────────────────────────────────────────
  console.log('\n3. Ordem da home')
  const { corpo: { secoes } } = await chamar('GET', '/colecoes')
  const minha = secoes.find(s => s.collection_id === col.id)
  const nova = [minha, ...secoes.filter(s => s.id !== minha.id)]
  await chamar('PUT', '/colecoes/home/ordem', { secoes: nova.map(s => ({ id: s.id, visivel: s.visivel })) })
  h = await home()
  checar('subir para o topo vale na home', h.secoes[0]?.slug === col.slug, h.secoes[0]?.tipo)
  await chamar('PUT', '/colecoes/home/ordem', { secoes: nova.map(s => ({ id: s.id, visivel: s.id !== minha.id })) })
  checar('esconder tira da home', !(await home()).secoes.some(s => s.slug === col.slug))
  checar('ordem inválida → 400', (await chamar('PUT', '/colecoes/home/ordem', { secoes: [{ id: 'x' }] })).status === 400)

  r = await chamar('POST', `/colecoes/${col.id}/capa`, { na_capa: false })
  checar('sai da capa e as outras ficam', r.status === 200 && (await home()).capas.length === capasOriginais.length)
  if (capasOriginais.length === 1) {
    r = await chamar('POST', `/colecoes/${capasOriginais[0].id}/capa`, { na_capa: false })
    checar('a última capa não sai', r.status === 400, JSON.stringify(r.corpo))
  }
  await chamar('PUT', '/colecoes/home/ordem', { secoes: nova.map(s => ({ id: s.id, visivel: true })) })
  r = await chamar('POST', `/colecoes/${col.id}/arquivar`, { arquivada: true })
  checar('fora da capa, arquiva', r.status === 200)
  checar('arquivada some da home mesmo visível', !(await home()).secoes.some(s => s.slug === col.slug))
  r = await chamar('POST', `/colecoes/${col.id}/capa`)
  checar('arquivada não vai para a capa', r.status === 400)

  // ── 4. tags ──────────────────────────────────────────────────────
  console.log('\n4. Tags')
  r = await chamar('PUT', `/produtos/${a.id}`, { tags: ['Anos 90', 'anos  90', ' #Customizada ', 'x'.repeat(30), 'vestido, Floral'] })
  checar('normaliza: minúscula, sem # nem repetida, sem gigante, vírgula separa',
    JSON.stringify(r.corpo.produto?.tags) === JSON.stringify(['anos 90', 'customizada', 'vestido', 'floral']), JSON.stringify(r.corpo.produto?.tags))
  r = await chamar('GET', `/produtos?tag=${encodeURIComponent('Anos 90')}`, null, {})
  checar('catálogo acha pela tag, em qualquer caixa', r.corpo.produtos?.some(p => p.id === a.id))
  r = await chamar('GET', `/produtos/${a.id}`, null, {})
  checar('página da peça recebe as tags', r.corpo.produto?.tags?.includes('customizada'))

  // ── 4b. unissex ──────────────────────────────────────────────────
  console.log('\n4b. Unissex')
  const { rows: cats } = await pool.query('SELECT id, slug FROM categories')
  const cat = (slug) => cats.find(c => c.slug === slug).id
  const acha = async (filtro, id) => (await chamar('GET', `/produtos?limite=100&${filtro}`, null, {})).corpo.produtos.some(p => p.id === id)
  await pool.query("UPDATE products SET gender = 'unissex', category_id = $1 WHERE id = $2", [cat('masculino'), a.id])
  await pool.query("UPDATE products SET gender = 'masculino', category_id = $1 WHERE id = $2", [cat('masculino'), b.id])
  checar('unissex aparece na categoria feminino', await acha('categoria=feminino', a.id))
  checar('e na masculino', await acha('categoria=masculino', a.id))
  checar('e nos dois gêneros', await acha('genero=feminino', a.id) && await acha('genero=masculino', a.id))
  checar('e continua em unissex', await acha('genero=unissex', a.id))
  checar('mas não em calçados', !(await acha('categoria=calcados', a.id)))
  checar('masculina não vaza para feminino', !(await acha('categoria=feminino', b.id)) && !(await acha('genero=feminino', b.id)))
  checar('nem para unissex', !(await acha('genero=unissex', b.id)))
  checar('com outro filtro junto, os dois valem', !(await acha('categoria=feminino&busca=zzzz', a.id)))

  // ── 5. instagram ─────────────────────────────────────────────────
  console.log('\n5. Instagram')
  checar('post sem imagem não aparece na home', !(await home()).secoes.some(s => s.tipo === 'instagram'))
  r = await chamar('POST', '/instagram', { url: 'https://www.instagram.com/p/TESTEcol123/?img_index=1' })
  checar('link do app vira link limpo', r.corpo.post?.url === 'https://www.instagram.com/p/TESTEcol123/', r.corpo.post?.url)
  const post = r.corpo.post
  checar('mesmo post, com outro sufixo → 409',
    (await chamar('POST', '/instagram', { url: 'https://instagram.com/p/TESTEcol123/?igsh=x' })).status === 409)
  checar('mesmo post, colado sem https → 409',
    (await chamar('POST', '/instagram', { url: 'instagram.com/p/TESTEcol123' })).status === 409)
  checar('link que não é post → 400', (await chamar('POST', '/instagram', { url: 'https://example.com/p/x' })).status === 400)
  checar('imagem do CDN do Instagram → 400',
    (await chamar('PUT', `/instagram/${post.id}`, { imagem: 'https://scontent.cdninstagram.com/v/x.jpg' })).status === 400)
  await chamar('PUT', `/instagram/${post.id}`, { imagem: FOTO })
  h = await home()
  const ig = h.secoes.find(s => s.tipo === 'instagram')
  checar('com imagem, aparece na home', ig?.posts.some(p => p.url === post.url))
  checar('e só os que têm imagem', ig?.posts.every(p => p.imagem))
} finally {
  // ── limpeza: tudo como estava ──────────────────────────────────────
  console.log('\n6. Limpeza')
  await pool.query("DELETE FROM instagram_posts WHERE url LIKE '%/TESTEcol%'")
  await pool.query('UPDATE products SET sold = FALSE WHERE id = ANY($1::uuid[])', [[a.id, b.id]])
  await pool.query('UPDATE products SET tags = $1 WHERE id = $2', [a.tags, a.id])
  for (const p of [a, b]) {
    await pool.query('UPDATE products SET gender = $1, category_id = $2 WHERE id = $3', [p.gender, p.category_id, p.id])
  }
  await pool.query("DELETE FROM collections WHERE nome LIKE 'teste-col-%'")
  for (const c of capasOriginais) {
    await pool.query('UPDATE collections SET na_capa = TRUE, capa_posicao = $1 WHERE id = $2', [c.capa_posicao, c.id])
  }
  for (const s of ordemOriginal) {
    await pool.query('UPDATE home_secoes SET posicao = $1, visivel = $2 WHERE id = $3', [s.posicao, s.visivel, s.id])
  }
  const { rows: [sobra] } = await pool.query(
    `SELECT (SELECT COUNT(*) FROM collections WHERE nome LIKE 'teste-col-%')::int AS colecoes,
            (SELECT ARRAY_AGG(id) FROM collections WHERE na_capa) <@ $1::uuid[]
            AND (SELECT COUNT(*) FROM collections WHERE na_capa) = CARDINALITY($1::uuid[]) AS capa_de_volta`,
    [capasOriginais.map(c => c.id)])
  checar('nada sobrou e as capas voltaram', sobra.colecoes === 0 && sobra.capa_de_volta, JSON.stringify(sobra))
  await pool.end()
}

console.log(`\n${passou} passaram, ${falhou} falharam`)
process.exit(falhou ? 1 : 0)
