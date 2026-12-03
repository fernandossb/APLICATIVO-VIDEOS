export function exigeObservacoes(inspecao) {
  return [inspecao.causaPrincipal, ...(inspecao.causasAdicionais || [])]
    .some((causa) => String(causa || "").trim().toLocaleLowerCase("pt-BR") === "outro");
}

export function faltaObservacaoParaOutro(inspecao) {
  return exigeObservacoes(inspecao) && !String(inspecao.observacoes || "").trim();
}
