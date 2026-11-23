export function dadosAutomaticosInspecao(usuario, agora = new Date()) {
  const dataInspecao = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-${String(agora.getDate()).padStart(2, "0")}`;
  const nome = [
    usuario?.user_metadata?.nome,
    usuario?.user_metadata?.full_name,
    usuario?.user_metadata?.name,
    usuario?.email?.split("@")[0]?.replace(/[._]/g, " "),
  ].find((valor) => typeof valor === "string" && valor.trim());
  return { dataInspecao, inspetora: nome?.trim() || "" };
}

export function preencherDadosInspecao(inspecao, usuario, agora) {
  const automaticos = dadosAutomaticosInspecao(usuario, agora);
  return {
    ...inspecao,
    dataInspecao: inspecao.dataInspecao?.trim() || automaticos.dataInspecao,
    inspetora: inspecao.inspetora?.trim() || automaticos.inspetora,
  };
}
