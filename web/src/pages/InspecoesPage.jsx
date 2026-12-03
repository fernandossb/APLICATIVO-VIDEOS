import { useEffect, useMemo, useRef, useState } from "react";
import { inspecoesStore } from "../lib/storage";
import { supabase, supabaseConfigured } from "../lib/supabase";
import { embutirImagemUnica, nomeDoArquivoNoBucket, rehospedarImagemUnica } from "../lib/imagens";
import { calcPercentuais, formatNumero, formatPercentual, totalDefeitos } from "../lib/qualidadeMetrics";
import { emptyInspecao, statusInspecao } from "../data/constants";
import { preencherDadosInspecao } from "../lib/inspecaoDefaults";
import { exigeObservacoes, faltaObservacaoParaOutro } from "../lib/inspecaoValidacao";
import ImageSlot from "../components/FichaForm/ImageSlot";
import SearchBox from "../components/SearchBox";

function baixarJson(nomeArquivo, dado) {
  const blob = new Blob([JSON.stringify(dado, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo;
  a.click();
  URL.revokeObjectURL(url);
}

function unicos(lista, campo) {
  return Array.from(new Set(lista.map((i) => i[campo]).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  );
}

function novaInspecao(usuario) {
  return preencherDadosInspecao(emptyInspecao(), usuario);
}

export default function InspecoesPage({ active, usuario, causasCatalogo = [], erroCausas }) {
  const [inspecoes, setInspecoes] = useState([]);
  const [inspecao, setInspecao] = useState(() => novaInspecao(usuario));
  const [status, setStatus] = useState("");
  const [busca, setBusca] = useState("");
  const [filtroFornecedor, setFiltroFornecedor] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("");
  const [gradeOp, setGradeOp] = useState([]);
  const [faccoesOp, setFaccoesOp] = useState([]);
  const [statusOp, setStatusOp] = useState("");
  const consultaAtual = useRef(0);

  useEffect(() => {
    const numero = String(inspecao.op || "").trim();
    const consulta = ++consultaAtual.current;
    setGradeOp([]);
    setFaccoesOp([]);
    setStatusOp("");
    if (!supabaseConfigured || inspecao.id || !/^\d{1,10}$/.test(numero)) return;
    const timer = setTimeout(async () => {
      setStatusOp("Consultando OP no SISPLAN...");
      const { data: pedido, error } = await supabase.from("consultas_op").insert({ numero }).select("id").single();
      if (consulta !== consultaAtual.current) return;
      if (error) { setStatusOp("Não foi possível solicitar a consulta."); return; }
      for (let tentativa = 0; tentativa < 20; tentativa++) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (consulta !== consultaAtual.current) return;
        const { data, error: erroConsulta } = await supabase.from("consultas_op").select("estado,resultado").eq("id", pedido.id).single();
        if (consulta !== consultaAtual.current) return;
        if (erroConsulta) { setStatusOp("Não foi possível consultar a resposta."); return; }
        if (data.estado === "erro") { setStatusOp("Falha na consulta ao SISPLAN."); return; }
        if (data.estado !== "concluido") continue;
        if (!data.resultado?.encontrado) { setStatusOp("OP não encontrada no SISPLAN."); return; }
        const resultado = data.resultado;
        const cores = [...new Set((resultado.grade || []).map((item) => `${item.cor} - ${item.cor_nome}`))];
        setInspecao((atual) => ({ ...atual, referencia: resultado.codigo || "", produto: resultado.descricao || "", fornecedor: resultado.faccoes?.length === 1 ? resultado.faccoes[0].nome : "", cor: cores.length === 1 ? cores[0] : "", tamanho: "", setoresOp: resultado.setores || [], setorAtual: "", setorResponsavel: "" }));
        setGradeOp(resultado.grade || []);
        setFaccoesOp(resultado.faccoes || []);
        if (!resultado.setores?.length) setStatusOp("Não foi possível identificar o roteiro de setores desta OP.");
        else if (resultado.faccoes?.length > 1) setStatusOp("Selecione a facção e o setor atual da inspeção.");
        else setStatusOp("Selecione o setor atual da inspeção e o tamanho.");
        return;
      }
      if (consulta === consultaAtual.current) setStatusOp("O conector está indisponível. Tente novamente.");
    }, 900);
    return () => clearTimeout(timer);
  }, [inspecao.op, inspecao.id]);

  const refresh = async () => {
    try {
      setInspecoes(await inspecoesStore.list());
    } catch (err) {
      setStatus(`Erro ao listar inspeções: ${err.message}`);
    }
  };

  useEffect(() => {
    if (active !== false) {
      refresh();
    }
  }, [active]);

  const setField = (key) => (e) => setInspecao({ ...inspecao, [key]: e.target.value });

  const handleNew = () => {
    setInspecao(novaInspecao(usuario));
    setStatus("");
  };

  const handleOpen = (item) => {
    setInspecao(item);
    setStatus("");
  };

  const handleSave = async () => {
    setStatus("Salvando...");
    try {
      const dados = preencherDadosInspecao(inspecao, usuario);
      if (faltaObservacaoParaOutro(dados)) {
        setStatus("Preencha as observações quando selecionar a causa Outro.");
        return;
      }
      if (!dados.inspetora) {
        setStatus("Informe o nome da inspetora antes de salvar.");
        return;
      }
      const { record, persistedTo } = await inspecoesStore.save({ ...dados, qtdTotalDefeitos: totalDefeitos(dados) });
      setInspecao(record);
      await refresh();
      setStatus(
        persistedTo === "supabase"
          ? "Salvo no banco de dados."
          : "Salvo neste navegador — configure o Supabase (README) para salvar de vez."
      );
    } catch (err) {
      setStatus(`Erro ao salvar: ${err.message}`);
    }
  };

  const handleRemove = async () => {
    if (!inspecao.id) return;
    try {
      if (supabaseConfigured) {
        const nome = nomeDoArquivoNoBucket(inspecao.fotoUrl);
        if (nome) await supabase.storage.from("imagens").remove([nome]);
      }
      await inspecoesStore.remove(inspecao.id);
      await refresh();
      handleNew();
    } catch (err) {
      setStatus(`Erro ao excluir: ${err.message}`);
    }
  };

  const handleExportar = async (item) => {
    setStatus("Preparando exportação...");
    try {
      const comFoto = { ...item, fotoUrl: await embutirImagemUnica(item.fotoUrl) };
      baixarJson(`inspecao-${item.referencia || item.id}.json`, comFoto);
      setStatus("");
    } catch (err) {
      setStatus(`Erro ao exportar: ${err.message}`);
    }
  };

  const handleExportarTodas = async () => {
    if (inspecoes.length === 0) {
      setStatus("Nenhuma inspeção para exportar.");
      return;
    }
    setStatus("Preparando exportação...");
    try {
      const todasComFoto = await Promise.all(
        inspecoes.map(async (i) => ({ ...i, fotoUrl: await embutirImagemUnica(i.fotoUrl) }))
      );
      baixarJson(`inspecoes-backup-${new Date().toISOString().slice(0, 10)}.json`, todasComFoto);
      setStatus("");
    } catch (err) {
      setStatus(`Erro ao exportar: ${err.message}`);
    }
  };

  const handleImportar = async (e) => {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;

    setStatus("Importando...");
    try {
      const conteudo = JSON.parse(await arquivo.text());
      const lista = Array.isArray(conteudo) ? conteudo : [conteudo];

      let importadas = 0;
      for (const item of lista) {
        const { id, ...resto } = item;
        resto.fotoUrl = await rehospedarImagemUnica(resto.fotoUrl);
        await inspecoesStore.save({ ...resto, qtdTotalDefeitos: totalDefeitos(resto) });
        importadas++;
      }
      await refresh();
      setStatus(`${importadas} inspeção(ões) importada(s).`);
    } catch (err) {
      setStatus(`Erro ao importar: ${err.message}`);
    }
  };

  const toggleCausaAdicional = (causa) => {
    const atual = inspecao.causasAdicionais || [];
    const novo = atual.includes(causa) ? atual.filter((c) => c !== causa) : [...atual, causa];
    setInspecao({ ...inspecao, causasAdicionais: novo });
  };

  const percentuais = calcPercentuais(inspecao);
  const outroSelecionado = exigeObservacoes(inspecao);
  const opcoesCausas = [...new Set([...causasCatalogo.map((causa) => causa.nome), inspecao.causaPrincipal, ...(inspecao.causasAdicionais || [])].filter((causa) => causa && causa !== "Outro")), "Outro"];

  const fornecedores = useMemo(() => unicos(inspecoes, "fornecedor"), [inspecoes]);

  const inspecoesFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return inspecoes.filter((i) => {
      if (termo) {
        const combina = [i.fornecedor, i.produto, i.referencia, i.inspetora, i.op].some((campo) =>
          String(campo || "").toLowerCase().includes(termo)
        );
        if (!combina) return false;
      }
      if (filtroFornecedor && i.fornecedor !== filtroFornecedor) return false;
      if (filtroStatus && i.status !== filtroStatus) return false;
      return true;
    });
  }, [inspecoes, busca, filtroFornecedor, filtroStatus]);

  return (
    <>
      <aside className="sidebar">
        <div className="sidebar-head">
          <strong>Inspeções</strong>
          <span className="count-pill">{inspecoes.length}</span>
        </div>

        <button type="button" className="button button-primary full-width" onClick={handleNew}>
          + Nova inspeção
        </button>

        <div className="sidebar-actions">
          <button type="button" className="button button-outline" onClick={handleExportarTodas}>
            Exportar todas
          </button>
          <label className="button button-outline" style={{ cursor: "pointer" }}>
            Importar (JSON)
            <input type="file" accept="application/json" onChange={handleImportar} hidden />
          </label>
        </div>

        <SearchBox value={busca} onChange={setBusca} placeholder="Buscar por fornecedor, produto, OP..." />

        <div className="sidebar-filters">
          <select value={filtroFornecedor} onChange={(e) => setFiltroFornecedor(e.target.value)}>
            <option value="">Todos os fornecedores</option>
            {fornecedores.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
          <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}>
            <option value="">Todos os status</option>
            {statusInspecao.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {!supabaseConfigured && (
          <p className="hint">Modo local: as inspeções ficam salvas neste navegador até o Supabase ser configurado.</p>
        )}

        <div className="file-list">
          {inspecoesFiltradas.map((i) => (
            <div key={i.id} className={`file-card${i.id === inspecao.id ? " active" : ""}`}>
              <button type="button" className="file-card-main" onClick={() => handleOpen(i)}>
                <div className="file-title">
                  {i.fornecedor || "(sem fornecedor)"} · {i.produto || "—"}
                </div>
                <div className="file-meta">
                  {i.dataInspecao || "sem data"} · {i.status}
                </div>
              </button>
              <div className="file-card-actions">
                <button
                  type="button"
                  className="icon-button tiny icon-button-neutral"
                  title="Exportar esta inspeção"
                  onClick={() => handleExportar(i)}
                >
                  ⬇
                </button>
              </div>
            </div>
          ))}
          {inspecoesFiltradas.length === 0 && <p className="muted">Nenhuma inspeção encontrada.</p>}
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div className="sheet-header-inline">
            <p className="overline">Inspeção de qualidade</p>
            <h1>
              {inspecao.fornecedor || "Nova inspeção"}
              {inspecao.produto ? ` — ${inspecao.produto}` : ""}
            </h1>
          </div>
          <div className="topbar-actions">
            {status && <span className="status-pill">{status}</span>}
            {inspecao.id && (
              <button type="button" className="icon-button" onClick={handleRemove} title="Remover inspeção">
                ×
              </button>
            )}
            <button type="button" className="button button-primary" onClick={handleSave}>
              Salvar
            </button>
          </div>
        </header>

        <section className="content-panel">
          <div className="tab-panel">
            <div className="field-grid-edit">
              <label>
                Data da inspeção
                <input type="date" value={inspecao.dataInspecao} onChange={setField("dataInspecao")} />
              </label>
              <label>
                Inspetora
                <input value={inspecao.inspetora} onChange={setField("inspetora")} />
              </label>
              <label>
                Facção
                <input value={inspecao.fornecedor} onChange={setField("fornecedor")} list="faccoes-da-op" placeholder="Nome da facção" />
                <datalist id="faccoes-da-op">{faccoesOp.map((f) => <option key={f.codigo} value={f.nome} />)}</datalist>
              </label>
              <label>
                OP
                <input value={inspecao.op} onChange={(e) => {
                  const op = e.target.value;
                  setInspecao((atual) => atual.id ? { ...atual, op } : { ...atual, op, fornecedor: "", produto: "", referencia: "", cor: "", tamanho: "", setoresOp: [], setorAtual: "", setorResponsavel: "" });
                }} placeholder="Ordem de produção" />
                {statusOp && <span className="hint" role="status">{statusOp}</span>}
              </label>
              <label>
                Setor atual da inspeção
                <select value={inspecao.setorAtual || ""} onChange={(e) => setInspecao((atual) => ({ ...atual, setorAtual: e.target.value, setorResponsavel: "" }))}>
                  <option value="">Selecione...</option>
                  {(inspecao.setoresOp || []).map((setor) => <option key={setor.setor} value={setor.setor}>{setor.setor} - {setor.descricao}</option>)}
                </select>
              </label>
              <label>
                Setor responsável pelo reprocesso
                <select value={inspecao.setorResponsavel || ""} onChange={setField("setorResponsavel")} disabled={!inspecao.setorAtual}>
                  <option value="">Selecione...</option>
                  {(inspecao.setoresOp || []).filter((setor) => Number(setor.ordem) <= Number((inspecao.setoresOp || []).find((item) => item.setor === inspecao.setorAtual)?.ordem)).map((setor) => <option key={setor.setor} value={setor.setor}>{setor.setor} - {setor.descricao}</option>)}
                </select>
              </label>
              <label>
                Produto
                <input value={inspecao.produto} onChange={setField("produto")} />
              </label>
              <label>
                Referência
                <input value={inspecao.referencia} onChange={setField("referencia")} placeholder="Ex.: CMMA01E1" />
              </label>
              <label>
                Cor
                {gradeOp.length ? <select value={inspecao.cor} onChange={(e) => setInspecao((atual) => ({ ...atual, cor: e.target.value, tamanho: "" }))}>
                  <option value="">Selecione...</option>
                  {[...new Set(gradeOp.map((item) => `${item.cor} - ${item.cor_nome}`))].map((cor) => <option key={cor} value={cor}>{cor}</option>)}
                </select> : <input value={inspecao.cor} onChange={setField("cor")} />}
              </label>
              <label>
                Tamanho
                {gradeOp.length ? <select value={inspecao.tamanho} onChange={setField("tamanho")}>
                  <option value="">Selecione...</option>
                  {[...new Set(gradeOp.filter((item) => `${item.cor} - ${item.cor_nome}` === inspecao.cor).map((item) => item.tam))].map((tam) => <option key={tam} value={tam}>{tam}</option>)}
                </select> : <input value={inspecao.tamanho} onChange={setField("tamanho")} />}
              </label>
            </div>

            <h3 className="sub">Quantidades</h3>
            <div className="field-grid-edit quantities">
              <label>
                Qtd. inspecionada
                <input value={inspecao.qtdInspecionada} onChange={setField("qtdInspecionada")} />
              </label>
              <label>
                Qtd. aprovada
                <input value={inspecao.qtdAprovada} onChange={setField("qtdAprovada")} />
              </label>
              <label>
                Qtd. de 2ª qualidade
                <input value={inspecao.qtdDefeito} onChange={setField("qtdDefeito")} />
              </label>
              <label>
                Qtd. reprocesso
                <input value={inspecao.qtdReprocesso} onChange={setField("qtdReprocesso")} />
              </label>
              <label>
                Qtd. perda/doação
                <input value={inspecao.qtdPerdaDoacao ?? ""} onChange={setField("qtdPerdaDoacao")} />
              </label>
              <label>
                Defeitos
                <input value={formatNumero(totalDefeitos(inspecao))} readOnly />
              </label>
            </div>

            <div className="percentage-grid">
              <div>
                <span>% aprovação</span>
                <strong>{formatPercentual(percentuais.percentualAprovacao)}</strong>
              </div>
              <div>
                <span>% 2ª qualidade</span>
                <strong>{formatPercentual(percentuais.percentualDefeito)}</strong>
              </div>
              <div>
                <span>% reprocesso</span>
                <strong>{formatPercentual(percentuais.percentualReprocesso)}</strong>
              </div>
            </div>

            <h3 className="sub">Causas</h3>
            {erroCausas && <p role="status">{erroCausas}</p>}
            <label>
              Causa principal
              <select value={inspecao.causaPrincipal} onChange={setField("causaPrincipal")}>
                <option value="">Selecione...</option>
                {opcoesCausas.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <span className="field-label" style={{ marginTop: 14, display: "block" }}>
              Causas adicionais
            </span>
            <div className="chip-grid">
              {opcoesCausas.map((c) => {
                const marcado = (inspecao.causasAdicionais || []).includes(c);
                return (
                  <label className="check-chip" key={c}>
                    <input type="checkbox" checked={marcado} onChange={() => toggleCausaAdicional(c)} />
                    <span className={marcado ? "checked" : ""}>{c}</span>
                  </label>
                );
              })}
            </div>

            {inspecao.outraCausa && (
              <label className="full-width" style={{ marginTop: 20 }}>
                Razão do reprocesso registrada anteriormente
                <textarea rows={3} value={inspecao.outraCausa || ""} onChange={setField("outraCausa")} />
              </label>
            )}

            <label className="full-width" style={{ marginTop: 20 }}>
              Observações{outroSelecionado ? " (obrigatório para Outro)" : ""}
              <textarea rows={3} value={inspecao.observacoes || ""} onChange={setField("observacoes")} aria-required={outroSelecionado} />
            </label>

            <div className="field-grid-edit" style={{ marginTop: 8 }}>
              <label>
                Status
                <select value={inspecao.status} onChange={setField("status")}>
                  {statusInspecao.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <h3 className="sub">Foto</h3>
            <ImageSlot value={inspecao.fotoUrl} onChange={(v) => setInspecao({ ...inspecao, fotoUrl: v })} label="Foto da peça" />
          </div>
        </section>
      </main>
    </>
  );
}
