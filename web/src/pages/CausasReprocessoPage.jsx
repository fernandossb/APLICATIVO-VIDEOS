import { useState } from "react";
import { listarCausas, salvarCausa } from "../lib/causasReprocesso";

export default function CausasReprocessoPage({ causasCatalogo, atualizarCausas, erroCausas }) {
  const [editando, setEditando] = useState(null);
  const [nome, setNome] = useState("");
  const [status, setStatus] = useState("");
  const [salvando, setSalvando] = useState(false);

  const salvar = async (evento) => {
    evento.preventDefault();
    const valor = nome.trim();
    if (!valor) { setStatus("Informe o nome da causa."); return; }
    setSalvando(true);
    try {
      const atuais = await listarCausas();
      if (valor.toLocaleLowerCase("pt-BR") === "outro" || atuais.some((item) => item.chave !== editando?.chave && item.nome.trim().toLocaleLowerCase("pt-BR") === valor.toLocaleLowerCase("pt-BR"))) {
        setStatus("Já existe uma causa com esse nome.");
        return;
      }
      await salvarCausa(editando, valor);
      await atualizarCausas();
      setEditando(null);
      setNome("");
      setStatus("Causa salva.");
    } catch (erro) {
      setStatus(`Não foi possível salvar: ${erro.message}`);
      await atualizarCausas();
    } finally {
      setSalvando(false);
    }
  };

  return (
    <main className="workspace">
      <header className="topbar">
        <div className="sheet-header-inline">
          <p className="overline">Qualidade</p>
          <h1>Causas de reprocesso</h1>
        </div>
      </header>
      <section className="content-panel">
        <div className="tab-panel">
          <form onSubmit={salvar}>
            <h3 className="sub">{editando ? "Editar causa" : "Cadastrar causa"}</h3>
            <div className="field-grid-edit">
              <label>Nome da causa<input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} /></label>
            </div>
            <div className="topbar-actions" style={{ marginTop: 16 }}>
              <button type="submit" className="button button-primary" disabled={salvando || !!erroCausas}>Salvar causa</button>
              {editando && <button type="button" className="button button-outline" onClick={() => { setEditando(null); setNome(""); setStatus(""); }}>Cancelar</button>}
            </div>
            {(status || erroCausas) && <p role="status">{status || erroCausas}</p>}
          </form>
          <h3 className="sub">Causas cadastradas</h3>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Causa</th><th>Ação</th></tr></thead>
              <tbody>
                {causasCatalogo.map((causa) => (
                  <tr key={causa.chave}>
                    <td>{causa.nome}</td>
                    <td><button type="button" className="button button-outline" onClick={() => { setEditando(causa); setNome(causa.nome); setStatus(""); }}>Editar</button></td>
                  </tr>
                ))}
                <tr><td>Outro</td><td>Opção fixa</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </main>
  );
}
