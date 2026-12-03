import { useCallback, useEffect, useRef, useState } from "react";
import logoUp from "./assets/logo-up.webp";
import FichasPage from "./pages/FichasPage";
import OperacoesPage from "./pages/OperacoesPage";
import QualidadeDashboardPage from "./pages/QualidadeDashboardPage";
import InspecoesPage from "./pages/InspecoesPage";
import CausasReprocessoPage from "./pages/CausasReprocessoPage";
import PcpDashboardPage from "./pages/pcp/PcpDashboardPage";
import PcpProgramacaoPage from "./pages/pcp/PcpProgramacaoPage";
import PcpPrioridadesPage from "./pages/pcp/PcpPrioridadesPage";
import PcpRetornoOrdensPage from "./pages/pcp/PcpRetornoOrdensPage";
import PcpColecoesPage from "./pages/pcp/PcpColecoesPage";
import PcpImportarPage from "./pages/pcp/PcpImportarPage";
import ComprasEstoquePage from "./pages/compras/ComprasEstoquePage";
import ComprasConsumoPage from "./pages/compras/ComprasConsumoPage";
import ComprasFaltaComprarPage from "./pages/compras/ComprasFaltaComprarPage";
import ComprasRelatoriosPage from "./pages/compras/ComprasRelatoriosPage";
import LoginScreen from "./components/LoginScreen";
import CapacidadeIndicador from "./components/CapacidadeIndicador";
import { PcpProvider } from "./lib/pcp/PcpContext";
import { getSession, onAuthStateChange, signOut, emailParaUsuario } from "./lib/auth";
import { supabaseConfigured } from "./lib/supabase";
import { NAV } from "./data/constants";
import { listarCausas } from "./lib/causasReprocesso";

const PAGES = {
  "ficha-tecnica": FichasPage,
  "banco-operacoes": OperacoesPage,
  "pcp-dashboard": PcpDashboardPage,
  "pcp-programacao": PcpProgramacaoPage,
  "pcp-prioridades": PcpPrioridadesPage,
  "pcp-retorno-ordens": PcpRetornoOrdensPage,
  "pcp-colecoes": PcpColecoesPage,
  "pcp-importar": PcpImportarPage,
  "compras-estoque": ComprasEstoquePage,
  "compras-consumo": ComprasConsumoPage,
  "compras-falta-comprar": ComprasFaltaComprarPage,
  "compras-relatorios": ComprasRelatoriosPage,
  "qualidade-dashboard": QualidadeDashboardPage,
  "qualidade-inspecoes": InspecoesPage,
  "qualidade-causas": CausasReprocessoPage,
};

const MOBILE_QUERY = "(max-width: 860px)";

export default function App() {
  const [view, setView] = useState("qualidade-dashboard");
  const [sessao, setSessao] = useState(supabaseConfigured ? undefined : null);
  const [causasCatalogo, setCausasCatalogo] = useState([]);
  const [erroCausas, setErroCausas] = useState("Carregando causas...");
  const consultaCausas = useRef(0);
  // No celular os painéis (menu + lista da página) começam escondidos, já que não cabem do
  // lado do conteúdo — no computador começam abertos, como sempre foi.
  const [painelAberto, setPainelAberto] = useState(() => !window.matchMedia(MOBILE_QUERY).matches);

  useEffect(() => {
    if (!supabaseConfigured) return;
    getSession().then(setSessao);
    const subscription = onAuthStateChange(setSessao);
    return () => subscription.unsubscribe();
  }, []);

  const atualizarCausas = useCallback(async () => {
    const consulta = ++consultaCausas.current;
    try {
      const causas = await listarCausas();
      if (consulta === consultaCausas.current) { setCausasCatalogo(causas); setErroCausas(""); }
    } catch (erro) {
      if (consulta === consultaCausas.current) setErroCausas(`Não foi possível carregar as causas: ${erro.message}`);
    }
  }, []);

  useEffect(() => {
    if (sessao || !supabaseConfigured) atualizarCausas();
  }, [sessao, view, atualizarCausas]);

  if (sessao === undefined) {
    return <div className="app-loading">Carregando...</div>;
  }

  if (!sessao && supabaseConfigured) {
    return <LoginScreen />;
  }

  // No celular, escolher uma seção fecha a gaveta de novo — no computador os painéis já
  // ficam sempre visíveis nessa largura, então isso não faz diferença nenhuma lá.
  const irPara = (key) => {
    setView(key);
    if (window.matchMedia(MOBILE_QUERY).matches) setPainelAberto(false);
  };

  return (
    <PcpProvider aoNavegar={irPara}>
      <div className={`app-shell ${painelAberto ? "paineis-visiveis" : "paineis-ocultos"}`}>
        <button
          type="button"
          className="painel-toggle"
          onClick={() => setPainelAberto((a) => !a)}
          title={painelAberto ? "Ocultar painéis" : "Mostrar painéis"}
        >
          {painelAberto ? "✕" : "☰"}
        </button>

        <nav className="nav-rail">
          <div className="nav-brand">
            <img src={logoUp} alt="UP" className="brand-logo" />
            <div>
              <strong>CosturaFlow</strong>
              <span>Qualidade</span>
            </div>
          </div>

          {NAV.map((group) => (
            <div className="nav-group" key={group.group}>
              <span className="nav-group-label">{group.group}</span>
              {group.items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`nav-item${view === item.key ? " active" : ""}`}
                  onClick={() => irPara(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ))}

          <div className="nav-footer">
            <CapacidadeIndicador />
            {sessao && (
              <div className="nav-user">
                <span title={sessao.user.email}>{emailParaUsuario(sessao.user.email)}</span>
                <button type="button" onClick={signOut}>
                  Sair
                </button>
              </div>
            )}
          </div>
        </nav>

        <div className="app-body">
          {Object.entries(PAGES).map(([key, Page]) => (
            <div className="page" key={key} hidden={view !== key}>
              <Page key={`${key}-${sessao?.user?.id || "anon"}`} active={view === key} usuario={sessao?.user} causasCatalogo={causasCatalogo} atualizarCausas={atualizarCausas} erroCausas={erroCausas} />
            </div>
          ))}
        </div>
      </div>
    </PcpProvider>
  );
}
