// Regras de preço e frete — mexer aqui muda o site inteiro.

export const FRETE_FIXO = 14.90
export const DESCONTO_PIX = 0.05

export const formatarPreco = (valor) =>
  `R$ ${Number(valor).toFixed(2).replace('.', ',')}`

// A porcentagem é sempre derivada dos dois preços, nunca guardada no banco:
// assim ela não tem como ficar defasada quando o preço muda.
export function calcularDesconto(price, originalPrice) {
  const atual = Number(price)
  const antes = Number(originalPrice)
  if (!originalPrice || !(antes > atual)) return null
  return {
    percentual: Math.round((1 - atual / antes) * 100),
    precoAntes: antes,
  }
}

export const precoComPix = (valor) => Number(valor) * (1 - DESCONTO_PIX)

const arredondar = (v) => Math.round(Number(v) * 100) / 100

/**
 * Quanto o cliente paga de frete: a opção que escolheu, sempre. O único jeito
 * de sair de graça é cupom (`gratis`), e aí a loja cobre o valor da opção MAIS
 * BARATA; quem quiser uma mais rápida paga só a diferença.
 *
 * `escolhida` e `maisBarata` são os preços vindos da cotação. Sem cotação os
 * dois vêm nulos e vale o frete fixo.
 */
export function calcularFrete(escolhida = null, maisBarata = null, gratis = false) {
  const temCotacao = escolhida != null && maisBarata != null
  const cheio = temCotacao ? Number(escolhida) : FRETE_FIXO
  const base  = temCotacao ? Number(maisBarata) : FRETE_FIXO

  return arredondar(gratis ? Math.max(0, cheio - base) : cheio)
}

/** O que o cupom dá, em português: "15% de desconto", "frete grátis" ou os dois. */
export function descreverCupom(cupom) {
  const partes = []
  if (cupom?.discount_percent > 0) partes.push(`${cupom.discount_percent}% de desconto`)
  if (cupom?.free_shipping) partes.push('frete grátis')
  return partes.join(' + ')
}

const DIAS_PARA_DEIXAR_DE_SER_NOVO = 14

// Formato que os cards do site esperam, vindo do formato da API
export function normalizarProduto(p) {
  return {
    id: p.id,
    nome: p.name,
    preco: Number(p.price),
    tamanho: p.size ?? null,
    imagem: p.images?.[0] ?? null,
    // A lista inteira: o card mostra a segunda foto no hover e no arrasto.
    imagens: Array.isArray(p.images) ? p.images : [],
    categoriaSlug: p.categoria_slug ?? null,
    genero: p.gender ?? null,
    vendida: Boolean(p.sold),
    desconto: calcularDesconto(p.price, p.original_price),
    novo: p.created_at
      ? Date.now() - new Date(p.created_at).getTime() < DIAS_PARA_DEIXAR_DE_SER_NOVO * 86400000
      : false,
  }
}
