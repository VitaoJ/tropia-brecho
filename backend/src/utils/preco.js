// Regras de preço do lado do servidor.
//
// ATENÇÃO: estes dois valores existem também em frontend/src/utils/preco.js.
// O site usa os de lá só para *mostrar* o valor; quem cobra é este arquivo.
// Se mudar um, mude o outro — e o pedido tem uma trava que avisa alto quando
// os dois discordam (ver `conferirTotal` em routes/pedidos.js).
export const FRETE_FIXO = 14.90
export const DESCONTO_PIX = 0.05

export const FORMAS_PAGAMENTO = ['pix', 'credit_card', 'debit_card']

// Dinheiro em ponto flutuante rende centavo fantasma; arredonda a cada etapa.
export const arredondar = (valor) => Math.round(Number(valor) * 100) / 100

/**
 * Fecha a conta de um pedido a partir dos preços que estão no banco.
 * @param {number[]} precos       preço de cada peça, vindo de products.price
 * @param {number}   percentual   desconto do cupom (0 se não houver)
 * @param {string}   formaPagamento
 * @param {number}   freteEscolhido   preço da opção que o cliente escolheu
 * @param {number}   freteMaisBarato  preço da opção mais barata da cotação
 * @param {boolean}  freteGratis  o cupom dá frete grátis
 */
export function calcularTotais(precos, percentual = 0, formaPagamento = 'pix',
                               freteEscolhido = null, freteMaisBarato = null,
                               freteGratis = false) {
  const subtotal = arredondar(precos.reduce((soma, p) => soma + Number(p), 0))
  const desconto = arredondar(subtotal * (percentual / 100))
  const comCupom = arredondar(subtotal - desconto)

  const frete = calcularFrete(freteEscolhido, freteMaisBarato, freteGratis)

  // Cupom e PIX se acumulam: o PIX incide sobre o valor já com cupom.
  const comPagamento = formaPagamento === 'pix'
    ? arredondar(comCupom * (1 - DESCONTO_PIX))
    : comCupom

  return {
    subtotal,
    desconto,
    frete,
    descontoPix: arredondar(comCupom - comPagamento),
    total: arredondar(comPagamento + frete),
  }
}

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
