import { causasDefeito } from "../data/constants";
import { supabase, supabaseConfigured } from "./supabase";

const PREFIXO = "causa_reprocesso:";
const CHAVE_LOCAL = "costuraflow:causas_reprocesso";

export async function listarCausas() {
  let registros;
  if (supabaseConfigured) {
    const { data, error } = await supabase.from("configuracoes").select("chave,valor").like("chave", `${PREFIXO}%`);
    if (error) throw error;
    registros = data;
  } else {
    registros = JSON.parse(localStorage.getItem(CHAVE_LOCAL) || "[]");
  }

  const salvos = new Map(registros.filter((item) => item.chave.startsWith(PREFIXO) && typeof item.valor === "string" && item.valor.trim()).map((item) => [item.chave, item.valor]));
  const causas = causasDefeito.filter((nome) => nome !== "Outro").map((nome, indice) => {
    const chave = `${PREFIXO}padrao:${indice}`;
    const valor = salvos.get(chave);
    salvos.delete(chave);
    return { chave, nome: valor ?? nome, valorOriginal: valor ?? null };
  });
  for (const [chave, valor] of salvos) causas.push({ chave, nome: valor, valorOriginal: valor });
  return causas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export async function salvarCausa(causa, nome) {
  const chave = causa?.chave || `${PREFIXO}nova:${crypto.randomUUID()}`;
  const valor = nome.trim();
  if (supabaseConfigured) {
    let resultado;
    if (causa?.valorOriginal != null) {
      resultado = await supabase.from("configuracoes")
        .update({ valor, atualizado_em: new Date().toISOString() })
        .eq("chave", chave).eq("valor", causa.valorOriginal).select("chave");
    } else {
      resultado = await supabase.from("configuracoes")
        .insert({ chave, valor, atualizado_em: new Date().toISOString() }).select("chave");
    }
    if (resultado.error) {
      if (resultado.error.code === "23505") throw new Error("Esta causa foi alterada por outra pessoa. Atualize a lista e tente novamente.");
      throw resultado.error;
    }
    if (!resultado.data?.length) throw new Error("Esta causa foi alterada por outra pessoa. Atualize a lista e tente novamente.");
  } else {
    const registros = JSON.parse(localStorage.getItem(CHAVE_LOCAL) || "[]");
    const existente = registros.find((item) => item.chave === chave);
    if (existente && existente.valor !== causa?.valorOriginal) throw new Error("Esta causa foi alterada em outra aba. Atualize a lista e tente novamente.");
    localStorage.setItem(CHAVE_LOCAL, JSON.stringify([...registros.filter((item) => item.chave !== chave), { chave, valor }]));
  }
}
