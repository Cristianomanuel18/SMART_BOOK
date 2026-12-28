import { useCallback, useEffect, useState } from "react";
import "./admin.css";
import CarenCentroComando from "./CarenCentroComando";
import CarenNotificacoes from "./CarenNotificacoes";

const SERVIDOR = import.meta.env.VITE_API_URL || (
  import.meta.env.DEV
    ? "http://127.0.0.1:8000"
    : window.location.origin
);

const API_URL = `${SERVIDOR}/api/adm`;

export default function Admin({ onSair }) {
  const [aba, setAba] = useState("dashboard");
  const [dados, setDados] = useState(null);
  const [utilizadores, setUtilizadores] = useState([]);
  const [pesquisa, setPesquisa] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");

  const [adminInfo, setAdminInfo] = useState(null);
  const [carenEstado, setCarenEstado] = useState(null);
  const [carenHistorico, setCarenHistorico] = useState([]);
  const [carenAnalise, setCarenAnalise] = useState(null);
  const [carenCarregando, setCarenCarregando] = useState(false);
  const [carenErro, setCarenErro] = useState("");
  const [carenSucesso, setCarenSucesso] = useState("");

  const [paginas, setPaginas] = useState([]);
  const [pesquisaPaginas, setPesquisaPaginas] = useState("");
  const [paginasCarregando, setPaginasCarregando] = useState(false);
  const [paginasErro, setPaginasErro] = useState("");
  const [paginaSelecionada, setPaginaSelecionada] = useState(null);

  const [configPaginas, setConfigPaginas] = useState({
    preco_semanal: 5000,
    preco_mensal: 15000,
    banco: "",
    titular: "",
    iban: "",
    instrucoes_pagamento: "",
    moeda: "Kz",
  });

  const [configPaginasCarregando, setConfigPaginasCarregando] = useState(false);
  const [configPaginasGuardando, setConfigPaginasGuardando] = useState(false);
  const superAdmin = Boolean(adminInfo?.super_administrador);

  const token = sessionStorage.getItem("smartbook-admin-token");

  const pedido = useCallback(async (rota, opcoes = {}) => {
    const resposta = await fetch(`${API_URL}${rota}`, {
      ...opcoes,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(opcoes.headers || {}),
      },
    });

    const resultado = await resposta.json().catch(() => ({}));

    if (resposta.status === 401 || resposta.status === 403) {
      sessionStorage.removeItem("smartbook-admin-token");
      window.location.href = "/adm";
      throw new Error("Sessão administrativa inválida. Inicia sessão novamente.");
    }

    if (!resposta.ok) {
      throw new Error(resultado.detail || "Não foi possível concluir a operação.");
    }

    return resultado;
  }, [token]);

  const carregarEstadoAdmin = useCallback(async () => {
    try {
      const resultado = await pedido("/estado");
      setAdminInfo(resultado);
    } catch (e) {
      setErro(e.message);
    }
  }, [pedido]);

  const pedidoCaren = useCallback(async (rota, opcoes = {}) => {
    const resposta = await fetch(`${SERVIDOR}/api/caren${rota}`, {
      ...opcoes,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(opcoes.headers || {}),
      },
    });

    const resultado = await resposta.json().catch(() => ({}));

    if (!resposta.ok) {
      throw new Error(
        resultado.detail || "Não foi possível comunicar com a CAREN."
      );
    }

    return resultado;
  }, [token]);

  const carregarCaren = useCallback(async () => {
    if (!superAdmin) return;

    setCarenCarregando(true);
    setCarenErro("");

    try {
      const [estado, historico] = await Promise.all([
        pedidoCaren("/seguranca/ameacas/estado"),
        pedidoCaren("/seguranca/ameacas/historico?limite=50"),
      ]);

      setCarenEstado(estado);
      setCarenHistorico(
        Array.isArray(historico.historico) ? historico.historico : []
      );
    } catch (e) {
      setCarenErro(e.message);
    } finally {
      setCarenCarregando(false);
    }
  }, [pedidoCaren, superAdmin]);

  const executarAnaliseCaren = useCallback(async () => {
    if (!superAdmin) return;

    setCarenCarregando(true);
    setCarenErro("");
    setCarenSucesso("");

    try {
      const resultado = await pedidoCaren(
        "/seguranca/ameacas/analisar?janela_minutos=15",
        { method: "POST" }
      );

      setCarenAnalise(resultado);
      setCarenSucesso("Análise de segurança concluída.");
      
      const historico = await pedidoCaren(
        "/seguranca/ameacas/historico?limite=50"
      );

      setCarenHistorico(
        Array.isArray(historico.historico) ? historico.historico : []
      );
    } catch (e) {
      setCarenErro(e.message);
    } finally {
      setCarenCarregando(false);
    }
  }, [pedidoCaren, superAdmin]);

  const carregarDashboard = useCallback(async () => {
    setCarregando(true);
    setErro("");

    try {
      const resultado = await pedido("/dashboard");
      setDados(resultado);
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [pedido]);

  const carregarUtilizadores = useCallback(async () => {
    setCarregando(true);
    setErro("");

    try {
      const resultado = await pedido(
        `/utilizadores?pesquisa=${encodeURIComponent(pesquisa)}&limite=100`
      );

      setUtilizadores(
        Array.isArray(resultado)
          ? resultado
          : resultado.utilizadores || []
      );
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [pedido, pesquisa]);

  const carregarPaginas = useCallback(async () => {
    setPaginasCarregando(true);
    setPaginasErro("");

    try {
      const resultado = await pedido("/paginas/lista");
      setPaginas(Array.isArray(resultado.paginas) ? resultado.paginas : []);
    } catch (e) {
      setPaginasErro(e.message);
    } finally {
      setPaginasCarregando(false);
    }
  }, [pedido]);

  const carregarConfiguracaoPaginas = useCallback(async () => {
    setConfigPaginasCarregando(true);

    try {
      const resultado = await pedido("/paginas/configuracao");

      setConfigPaginas({
        preco_semanal: resultado.preco_semanal ?? 5000,
        preco_mensal: resultado.preco_mensal ?? 15000,
        banco: resultado.banco || "",
        titular: resultado.titular || "",
        iban: resultado.iban || "",
        instrucoes_pagamento: resultado.instrucoes_pagamento || "",
        moeda: resultado.moeda || "Kz",
      });
    } catch (e) {
      setPaginasErro(e.message);
    } finally {
      setConfigPaginasCarregando(false);
    }
  }, [pedido]);

  async function guardarConfiguracaoPaginas(e) {
    e.preventDefault();

    setPaginasErro("");
    setSucesso("");

    const semanal = Number(configPaginas.preco_semanal);
    const mensal = Number(configPaginas.preco_mensal);

    if (!Number.isFinite(semanal) || semanal <= 0 ||
        !Number.isFinite(mensal) || mensal <= 0) {
      setPaginasErro("Os preços devem ser valores superiores a zero.");
      return;
    }

    setConfigPaginasGuardando(true);

    try {
      const resultado = await pedido("/paginas/configuracao", {
        method: "PUT",
        body: JSON.stringify({
          preco_semanal: semanal,
          preco_mensal: mensal,
          banco: configPaginas.banco.trim(),
          titular: configPaginas.titular.trim(),
          iban: configPaginas.iban.trim(),
          instrucoes_pagamento: configPaginas.instrucoes_pagamento.trim(),
        }),
      });

      setSucesso(resultado.mensagem || "Configuração das Páginas Públicas guardada com sucesso.");

      await carregarConfiguracaoPaginas();
    } catch (e) {
      setPaginasErro(e.message);
    } finally {
      setConfigPaginasGuardando(false);
    }
  }

  useEffect(() => {
    if (aba === "paginas") {
      carregarConfiguracaoPaginas();
    }
  }, [aba, carregarConfiguracaoPaginas]);

  async function executarAcaoPagina(rota, metodo = "POST", corpo = null) {
    setPaginasErro("");

    try {
      await pedido(rota, {
        method: metodo,
        ...(corpo !== null
          ? { body: JSON.stringify(corpo) }
          : {}),
      });

      setPaginaSelecionada(null);
      await carregarPaginas();
      setSucesso("Operação concluída com sucesso.");
    } catch (e) {
      setPaginasErro(e.message);
    }
  }

  async function suspenderPagina(pagina) {
    const motivo = window.prompt("Indica o motivo da suspensão:");

    if (!motivo || motivo.trim().length < 5) return;

    if (!window.confirm("Confirmas a suspensão desta Página?")) return;

    await executarAcaoPagina(
      `/paginas/pagina/${pagina.pagina_id}/suspender`,
      "POST",
      { motivo: motivo.trim() }
    );
  }

  async function bloquearPagina(pagina) {
    const motivo = window.prompt("Indica o motivo do bloqueio:");

    if (!motivo || motivo.trim().length < 5) return;

    if (!window.confirm("Confirmas o BLOQUEIO desta Página?")) return;

    await executarAcaoPagina(
      `/paginas/pagina/${pagina.pagina_id}/bloquear`,
      "POST",
      { motivo: motivo.trim() }
    );
  }

  async function reverterPagina(pagina) {
    const motivo = window.prompt("Indica o motivo da reversão para conta Normal:");

    if (!motivo || motivo.trim().length < 5) return;

    if (!window.confirm(
      "A conta regressará ao tipo Normal. Os conteúdos e o histórico serão preservados. Continuar?"
    )) return;

    await executarAcaoPagina(
      `/paginas/pagina/${pagina.pagina_id}/reverter-normal`,
      "POST",
      { motivo: motivo.trim() }
    );
  }

  async function reativarPagina(pagina) {
    if (!window.confirm("Confirmas a reativação desta Página?")) return;

    await executarAcaoPagina(
      `/paginas/pagina/${pagina.pagina_id}/reativar`
    );
  }

  async function aprovarPagamento(pagamentoId) {
    if (!window.confirm("Confirmas que verificaste a transferência bancária e pretendes aprovar este pagamento?")) return;

    await executarAcaoPagina(
      `/paginas/pagamento/${pagamentoId}/aprovar`
    );
  }

  async function rejeitarPagamento(pagamentoId) {
    const motivo = window.prompt("Indica o motivo da rejeição:");

    if (!motivo || motivo.trim().length < 5) return;

    await executarAcaoPagina(
      `/paginas/pagamento/${pagamentoId}/rejeitar`,
      "POST",
      { motivo: motivo.trim() }
    );
  }

  async function eliminarPagina(pagina) {
    const confirmacao = window.prompt(
      `Esta operação elimina definitivamente a Página de @${pagina.username}, os pagamentos associados e os comprovativos.\n\nA conta do utilizador será preservada.\n\nEscreve exatamente: ELIMINAR PERMANENTEMENTE`
    );

    if (confirmacao !== "ELIMINAR PERMANENTEMENTE") {
      return;
    }

    await executarAcaoPagina(
      `/paginas/pagina/${pagina.pagina_id}/eliminar?confirmacao=${encodeURIComponent(confirmacao)}`,
      "DELETE"
    );
  }
  useEffect(() => {
    carregarEstadoAdmin();
  }, [carregarEstadoAdmin]);

  useEffect(() => {
    if (aba === "dashboard") carregarDashboard();
    if (aba === "utilizadores") carregarUtilizadores();
    if (aba === "paginas") carregarPaginas();
    if (aba === "caren" && superAdmin) carregarCaren();
  }, [
    aba,
    carregarDashboard,
    carregarUtilizadores,
    carregarPaginas,
    carregarCaren,
    superAdmin,
  ]);

  async function alterarEstado(utilizador) {
    const acao = utilizador.ativo ? "suspender" : "ativar";

    if (!window.confirm(`Queres ${acao} a conta de ${utilizador.nome_completo || utilizador.username}?`)) {
      return;
    }

    setErro("");
    setSucesso("");

    try {
      await pedido(`/utilizadores/${utilizador.id}/estado`, {
        method: "PATCH",
        body: JSON.stringify({ ativo: !utilizador.ativo }),
      });

      setSucesso(`Conta ${utilizador.ativo ? "suspensa" : "ativada"} com sucesso.`);
      await carregarUtilizadores();
      await carregarDashboard();
    } catch (e) {
      setErro(e.message);
    }
  }

  function sair() {
    sessionStorage.removeItem("smartbook-admin-token");
    if (onSair) onSair();
    window.location.href = "/adm";
  }

  const menu = [
    { id: "dashboard", icon: "▦", texto: "Visão geral" },
    { id: "utilizadores", icon: "♙", texto: "Utilizadores" },
    { id: "paginas", icon: "▣", texto: "Páginas Públicas" },
    { id: "relatorios", icon: "▤", texto: "Relatórios" },
    { id: "seguranca", icon: "⬡", texto: "Segurança" },
    ...(superAdmin
      ? [{ id: "caren", icon: "✳", texto: "CAREN IA" }]
      : []),
    { id: "definicoes", icon: "⚙", texto: "Definições" },
  ];

  return (
    <div className="adm-layout">
      <aside className="adm-sidebar">
        <div className="adm-brand">
          <div className="adm-brand-icon">S</div>
          <div>
            <strong>SMART BOOK</strong>
            <small>ADMINISTRAÇÃO</small>
          </div>
        </div>

        <div className="adm-sidebar-label">PAINEL DE CONTROLO</div>

        <nav className="adm-menu">
          {menu.map((item) => (
            <button
              key={item.id}
              className={aba === item.id ? "adm-menu-item ativo" : "adm-menu-item"}
              onClick={() => {
                setAba(item.id);
                setErro("");
                setSucesso("");
              }}
            >
              <span>{item.icon}</span>
              {item.texto}
            </button>
          ))}
        </nav>

        <div className="adm-sidebar-bottom">
          <div className="adm-admin-identidade">
            <div className="adm-avatar">A</div>
            <div>
              <strong>Administrador</strong>
              <small>Controlo da plataforma</small>
            </div>
          </div>

          <button className="adm-sair" onClick={sair}>
            ↪ Terminar sessão
          </button>
        </div>
      </aside>

      <main className="adm-main">
        <header className="adm-topbar">
          <div>
            <span className="adm-breadcrumb">SMART BOOK / ADMIN</span>
            <h1>
              {menu.find((item) => item.id === aba)?.texto || "Visão geral"}
            </h1>
          </div>

          <div className="adm-topbar-right">
            <span className="adm-status"><i /> Sistema administrativo</span>
            <button className="adm-atualizar" onClick={() => {
              if (aba === "dashboard") carregarDashboard();
              if (aba === "utilizadores") carregarUtilizadores();
              if (aba === "paginas") carregarPaginas();
              if (aba === "caren") carregarCaren();
            }}>
              ↻ Atualizar
            </button>
          </div>
        </header>

        <section className="adm-content">
          {erro && <div className="adm-alerta erro">{erro}</div>}
          {sucesso && <div className="adm-alerta sucesso">{sucesso}</div>}

          {aba === "dashboard" && (
            <>
              <div className="adm-boas-vindas">
                <div>
                  <h2>Centro de controlo</h2>
                  <p>Acompanha a atividade e administra os utilizadores do SMART BOOK.</p>
                </div>
                <div className="adm-data">
                  <span>ESTADO DA PLATAFORMA</span>
                  <strong><i /> Administração ativa</strong>
                </div>
              </div>

              <div className="adm-stats">
                <Stat
                  icon="♙"
                  titulo="Utilizadores registados"
                  valor={dados?.total_utilizadores}
                  descricao="Total de contas na plataforma"
                />
                <Stat
                  icon="✓"
                  titulo="Contas ativas"
                  valor={dados?.utilizadores_ativos}
                  descricao="Contas atualmente ativas"
                />
                <Stat
                  icon="⊘"
                  titulo="Contas suspensas"
                  valor={dados?.utilizadores_suspensos}
                  descricao="Contas desativadas"
                />
                <Stat
                  icon="♜"
                  titulo="Administradores"
                  valor={dados?.administradores}
                  descricao="Contas com privilégios administrativos"
                />
              </div>

              <div className="adm-card">
                <div className="adm-card-header">
                  <div>
                    <h3>Gestão de utilizadores</h3>
                    <p>Consulta e administra as contas registadas.</p>
                  </div>
                  <button className="adm-botao-principal" onClick={() => setAba("utilizadores")}>
                    Gerir utilizadores →
                  </button>
                </div>

                {carregando ? (
                  <p className="adm-vazio">A carregar estatísticas...</p>
                ) : (
                  <div className="adm-resumo">
                    <div><span>Total de contas</span><strong>{dados?.total_utilizadores ?? 0}</strong></div>
                    <div><span>Contas ativas</span><strong>{dados?.utilizadores_ativos ?? 0}</strong></div>
                    <div><span>Contas suspensas</span><strong>{dados?.utilizadores_suspensos ?? 0}</strong></div>
                  </div>
                )}
              </div>
            </>
          )}

          {aba === "utilizadores" && (
            <div className="adm-card">
              <div className="adm-card-header">
                <div>
                  <h2>Utilizadores registados</h2>
                  <p>Pesquisa contas, consulta o estado e aplica suspensões.</p>
                </div>
                <span className="adm-contador">{utilizadores.length} apresentados</span>
              </div>

              <div className="adm-pesquisa">
                <span>⌕</span>
                <input
                  value={pesquisa}
                  onChange={(e) => setPesquisa(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") carregarUtilizadores();
                  }}
                  placeholder="Pesquisar por nome, e-mail ou username..."
                />
                <button onClick={carregarUtilizadores}>Pesquisar</button>
              </div>

              <div className="adm-tabela-wrap">
                <table className="adm-tabela">
                  <thead>
                    <tr>
                      <th>UTILIZADOR</th>
                      <th>E-MAIL</th>
                      <th>REGISTO</th>
                      <th>ESTADO</th>
                      <th>TIPO</th>
                      <th>AÇÕES</th>
                    </tr>
                  </thead>
                  <tbody>
                    {utilizadores.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <div className="adm-user-cell">
                            <div className="adm-avatar pequeno">
                              {(u.nome_completo || u.username || "?").charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <strong>{u.nome_completo || u.username}</strong>
                              <small>@{u.username}</small>
                            </div>
                          </div>
                        </td>
                        <td>{u.email}</td>
                        <td>{u.data_registo ? new Date(u.data_registo).toLocaleDateString("pt-PT") : "—"}</td>
                        <td>
                          <span className={u.ativo ? "adm-badge ativo" : "adm-badge suspenso"}>
                            {u.ativo ? "Ativa" : "Suspensa"}
                          </span>
                        </td>
                        <td>{u.administrador ? "Administrador" : "Utilizador"}</td>
                        <td>
                          {u.administrador ? (
                            <span className="adm-protegido">Protegido</span>
                          ) : (
                            <button
                              className={u.ativo ? "adm-acao suspender" : "adm-acao ativar"}
                              onClick={() => alterarEstado(u)}
                            >
                              {u.ativo ? "Suspender" : "Reativar"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {!carregando && utilizadores.length === 0 && (
                  <p className="adm-vazio">Nenhum utilizador encontrado.</p>
                )}

                {carregando && <p className="adm-vazio">A carregar utilizadores...</p>}
              </div>
            </div>
          )}

          {aba === "paginas" && (
            <>
            <div className="adm-card" style={{ marginBottom: "24px" }}>
              <div className="adm-card-header">
                <div>
                  <h2>Configuração das Páginas Públicas</h2>
                  <p>Define os preços das assinaturas e os dados para transferência bancária.</p>
                </div>
                <span className="adm-contador">Moeda: Kz</span>
              </div>

              {configPaginasCarregando ? (
                <p className="adm-vazio">A carregar configuração...</p>
              ) : (
                <form onSubmit={guardarConfiguracaoPaginas}>
                  <h3 style={{ marginBottom: "16px" }}>Preços das assinaturas</h3>

                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "16px",
                    marginBottom: "24px"
                  }}>
                    <label style={{ display: "grid", gap: "8px" }}>
                      <strong>Plano semanal (Kz)</strong>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={configPaginas.preco_semanal}
                        onChange={(e) => setConfigPaginas(prev => ({
                          ...prev,
                          preco_semanal: e.target.value
                        }))}
                        placeholder="Ex.: 5000"
                      />
                      <small>Validade atual: 7 dias.</small>
                    </label>

                    <label style={{ display: "grid", gap: "8px" }}>
                      <strong>Plano mensal (Kz)</strong>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={configPaginas.preco_mensal}
                        onChange={(e) => setConfigPaginas(prev => ({
                          ...prev,
                          preco_mensal: e.target.value
                        }))}
                        placeholder="Ex.: 15000"
                      />
                      <small>Validade atual: 30 dias.</small>
                    </label>
                  </div>

                  <h3 style={{ marginBottom: "16px" }}>Dados bancários</h3>

                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "16px",
                    marginBottom: "16px"
                  }}>
                    <label style={{ display: "grid", gap: "8px" }}>
                      <strong>Banco</strong>
                      <input
                        type="text"
                        value={configPaginas.banco}
                        onChange={(e) => setConfigPaginas(prev => ({
                          ...prev,
                          banco: e.target.value
                        }))}
                        placeholder="Nome do banco"
                      />
                    </label>

                    <label style={{ display: "grid", gap: "8px" }}>
                      <strong>Titular da conta</strong>
                      <input
                        type="text"
                        value={configPaginas.titular}
                        onChange={(e) => setConfigPaginas(prev => ({
                          ...prev,
                          titular: e.target.value
                        }))}
                        placeholder="Nome do titular"
                      />
                    </label>
                  </div>

                  <label style={{ display: "grid", gap: "8px", marginBottom: "16px" }}>
                    <strong>IBAN</strong>
                    <input
                      type="text"
                      value={configPaginas.iban}
                      onChange={(e) => setConfigPaginas(prev => ({
                        ...prev,
                        iban: e.target.value
                      }))}
                      placeholder="AO06..."
                    />
                  </label>

                  <label style={{ display: "grid", gap: "8px", marginBottom: "20px" }}>
                    <strong>Instruções de pagamento</strong>
                    <textarea
                      rows="4"
                      value={configPaginas.instrucoes_pagamento}
                      onChange={(e) => setConfigPaginas(prev => ({
                        ...prev,
                        instrucoes_pagamento: e.target.value
                      }))}
                      placeholder="Escreve aqui as instruções que os utilizadores devem seguir para efetuar o pagamento..."
                    />
                  </label>

                  <button
                    type="submit"
                    className="adm-botao-principal"
                    disabled={configPaginasGuardando}
                  >
                    {configPaginasGuardando
                      ? "A guardar configuração..."
                      : "Guardar configuração das Páginas Públicas"}
                  </button>
                </form>
              )}
            </div>

            <div className="adm-card adm-paginas">
              <div className="adm-card-header">
                <div>
                  <h2>Gestão de Páginas Públicas</h2>
                  <p>Administra titulares, assinaturas, pagamentos e estado das Páginas.</p>
                </div>
                <span className="adm-contador">
                  {paginas.length} páginas
                </span>
              </div>

              {paginasErro && (
                <div className="adm-alerta erro">{paginasErro}</div>
              )}

              <div className="adm-paginas-resumo">
                <div>
                  <span>Total</span>
                  <strong>{paginas.length}</strong>
                </div>
                <div>
                  <span>Ativas</span>
                  <strong>{paginas.filter(p => p.estado === "ativa").length}</strong>
                </div>
                <div>
                  <span>Suspensas</span>
                  <strong>{paginas.filter(p => p.estado === "suspensa").length}</strong>
                </div>
                <div>
                  <span>Bloqueadas</span>
                  <strong>{paginas.filter(p => p.estado === "bloqueada").length}</strong>
                </div>
              </div>

              <div className="adm-pesquisa">
                <input
                  value={pesquisaPaginas}
                  onChange={(e) => setPesquisaPaginas(e.target.value)}
                  placeholder="Pesquisar por nome ou username..."
                />
                <button onClick={carregarPaginas}>Atualizar</button>
              </div>

              {paginasCarregando ? (
                <p className="adm-vazio">A carregar Páginas Públicas...</p>
              ) : (
                <div className="adm-paginas-lista">
                  {paginas
                    .filter(p => {
                      const termo = pesquisaPaginas.toLowerCase();
                      return (
                        (p.nome || "").toLowerCase().includes(termo) ||
                        (p.username || "").toLowerCase().includes(termo) ||
                        String(p.utilizador_id).includes(termo)
                      );
                    })
                    .map(p => (
                      <article className="adm-pagina-item" key={p.pagina_id}>
                        <div className="adm-pagina-topo">
                          <div>
                            <h3>{p.nome}</h3>
                            <span>@{p.username || "sem-username"}</span>
                            <small>Conta #{p.utilizador_id} · Página #{p.pagina_id}</small>
                          </div>

                          <span className={`adm-badge ${
                            p.estado === "ativa" ? "ativo" :
                            p.estado === "bloqueada" ? "suspenso" : "pendente"
                          }`}>
                            {p.estado}
                          </span>
                        </div>

                        <div className="adm-pagina-dados">
                          <div>
                            <span>Expiração</span>
                            <strong>
                              {p.data_expiracao
                                ? new Date(p.data_expiracao).toLocaleDateString("pt-PT")
                                : "Sem data"}
                            </strong>
                          </div>
                          <div>
                            <span>Pagamentos</span>
                            <strong>{p.total_pagamentos}</strong>
                          </div>
                          <div>
                            <span>Conta do titular</span>
                            <strong>{p.utilizador_ativo ? "Ativa" : "Suspensa"}</strong>
                          </div>
                        </div>

                        <div className="adm-pagina-acoes">
                          <button
                            className="adm-acao"
                            onClick={() => setPaginaSelecionada(
                              paginaSelecionada?.pagina_id === p.pagina_id ? null : p
                            )}
                          >
                            {paginaSelecionada?.pagina_id === p.pagina_id
                              ? "Fechar detalhes"
                              : "Ver detalhes"}
                          </button>

                          {p.estado === "ativa" && (
                            <button className="adm-acao suspender" onClick={() => suspenderPagina(p)}>
                              Suspender
                            </button>
                          )}

                          {p.estado !== "bloqueada" && p.estado !== "convertida_normal" && (
                            <button className="adm-acao suspender" onClick={() => bloquearPagina(p)}>
                              Bloquear
                            </button>
                          )}

                          {(p.estado === "suspensa" || p.estado === "bloqueada") && (
                            <button className="adm-acao ativar" onClick={() => reativarPagina(p)}>
                              Reativar
                            </button>
                          )}

                          {p.estado !== "convertida_normal" && (
                            <button className="adm-acao suspender" onClick={() => reverterPagina(p)}>
                              Conta Normal
                            </button>
                          )}

                          <button className="adm-acao suspender" onClick={() => eliminarPagina(p)}>
                            Eliminar
                          </button>
                        </div>

                        {paginaSelecionada?.pagina_id === p.pagina_id && (
                          <div className="adm-pagina-detalhes">
                            <h4>Dados do titular</h4>
                            <p><strong>E-mail:</strong> {p.email || "Não disponível"}</p>
                            <p><strong>Descrição:</strong> {p.descricao || "Sem descrição"}</p>
                            <p><strong>Motivo de suspensão/bloqueio:</strong> {p.motivo_suspensao || "Nenhum"}</p>

                            <h4>Pagamentos e comprovativos</h4>

                            {p.pagamentos?.length ? (
                              p.pagamentos.map(pg => (
                                <div className="adm-pagamento-item" key={pg.id}>
                                  <div>
                                    <strong>{pg.plano} · {Number(pg.valor).toLocaleString("pt-PT")} {pg.moeda}</strong>
                                    <span>Estado: {pg.estado}</span>
                                    <small>
                                      {pg.criado_em
                                        ? new Date(pg.criado_em).toLocaleString("pt-PT")
                                        : ""}
                                    </small>
                                    <a
                                      href={`${SERVIDOR}${pg.comprovativo_url}`}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      Consultar comprovativo
                                    </a>
                                  </div>

                                  {pg.estado !== "confirmado" && pg.estado !== "rejeitado" && (
                                    <div className="adm-pagamento-acoes">
                                      <button
                                        className="adm-acao ativar"
                                        onClick={() => aprovarPagamento(pg.id)}
                                      >
                                        Aprovar
                                      </button>
                                      <button
                                        className="adm-acao suspender"
                                        onClick={() => rejeitarPagamento(pg.id)}
                                      >
                                        Rejeitar
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ))
                            ) : (
                              <p className="adm-vazio">Sem pagamentos registados.</p>
                            )}

                            <h4>Histórico de assinaturas</h4>

                            {p.assinaturas?.length ? (
                              p.assinaturas.map(a => (
                                <div className="adm-pagamento-item" key={a.id}>
                                  <strong>{a.plano} · {a.estado}</strong>
                                  <span>
                                    Início: {a.inicio ? new Date(a.inicio).toLocaleDateString("pt-PT") : "—"}
                                    {" · "}
                                    Fim: {a.fim ? new Date(a.fim).toLocaleDateString("pt-PT") : "—"}
                                  </span>
                                </div>
                              ))
                            ) : (
                              <p className="adm-vazio">Sem assinaturas registadas.</p>
                            )}
                          </div>
                        )}
                      </article>
                    ))}

                  {paginas.length === 0 && (
                    <p className="adm-vazio">Ainda não existem Páginas Públicas.</p>
                  )}
                </div>
              )}
            </div>
            </>
          )}
          {aba === "relatorios" && (
            <div className="adm-card">
              <h2>Relatórios da plataforma</h2>
              <p>Resumo atual da base de dados.</p>
              <div className="adm-resumo">
                <div><span>Utilizadores registados</span><strong>{dados?.total_utilizadores ?? "—"}</strong></div>
                <div><span>Contas ativas</span><strong>{dados?.utilizadores_ativos ?? "—"}</strong></div>
                <div><span>Contas suspensas</span><strong>{dados?.utilizadores_suspensos ?? "—"}</strong></div>
              </div>
              <button className="adm-botao-principal" onClick={carregarDashboard}>Atualizar relatório</button>
            </div>
          )}

          {aba === "seguranca" && (
            <div className="adm-card">
              <h2>Segurança da plataforma</h2>
              <p>Estado da sessão administrativa e das contas registadas.</p>
              <div className="adm-seguranca-linha">
                <span>Autenticação administrativa</span>
                <span className="adm-badge ativo">Protegida</span>
              </div>
              <div className="adm-seguranca-linha">
                <span>Gestão de contas suspensas</span>
                <span className="adm-badge ativo">Disponível</span>
              </div>
              <div className="adm-seguranca-linha">
                <span>Proteção de contas administrativas</span>
                <span className="adm-badge ativo">Ativa</span>
              </div>
              <p className="adm-nota">Esta secção apresenta apenas controlos já implementados. Deteção de abusos, denúncias e auditoria detalhada exigem funcionalidades adicionais no backend.</p>
            </div>
          )}

          {aba === "caren" && (
            <div className="carenPainelIntegrado">
              {!superAdmin ? (
                <div className="adm-card">
                  <h2>Acesso restrito</h2>
                  <p>Este painel está reservado ao Super Administrador.</p>
                </div>
              ) : (
                <>
                  <CarenNotificacoes />
                  <CarenCentroComando />
                  <div className="caren-admin-hero">
                    <div>
                      <span className="caren-admin-etiqueta">
                        INTELIGÊNCIA ARTIFICIAL · SEGURANÇA
                      </span>
                      <h2>Centro de controlo CAREN</h2>
                      <p>
                        Monitorização, análise de ameaças e histórico
                        de segurança do SMART BOOK.
                      </p>
                    </div>
                    <div className="caren-admin-simbolo">✳</div>
                  </div>

                  {carenErro && (
                    <div className="adm-alerta erro">{carenErro}</div>
                  )}

                  {carenSucesso && (
                    <div className="adm-alerta sucesso">{carenSucesso}</div>
                  )}

                  <div className="caren-admin-indicadores">
                    <div className="caren-admin-indicador">
                      <span>Motor de segurança</span>
                      <strong>
                        {carenEstado?.estado || "A verificar"}
                      </strong>
                      <small>CAREN SECURITY ENGINE</small>
                    </div>

                    <div className="caren-admin-indicador">
                      <span>Análise automática</span>
                      <strong>
                        {carenEstado?.analise_automatica ? "Ativa" : "Desativada"}
                      </strong>
                      <small>Estado comunicado pelo servidor</small>
                    </div>

                    <div className="caren-admin-indicador">
                      <span>Bloqueio automático</span>
                      <strong>
                        {carenEstado?.bloqueio_automatico ? "Ativo" : "Desativado"}
                      </strong>
                      <small>Sem ações automáticas de bloqueio</small>
                    </div>

                    <div className="caren-admin-indicador">
                      <span>Registos no histórico</span>
                      <strong>{carenHistorico.length}</strong>
                      <small>Últimas avaliações guardadas</small>
                    </div>
                  </div>

                  <div className="adm-card caren-admin-card">
                    <div className="adm-card-header">
                      <div>
                        <h3>Análise de ameaças</h3>
                        <p>
                          Analisa os incidentes registados nos últimos
                          15 minutos.
                        </p>
                      </div>

                      <button
                        className="adm-botao-principal caren-admin-botao"
                        onClick={executarAnaliseCaren}
                        disabled={carenCarregando}
                      >
                        {carenCarregando
                          ? "A analisar..."
                          : "Executar análise"}
                      </button>
                    </div>

                    {carenAnalise && (
                      <>
                        <div className="caren-admin-resumo">
                          <div>
                            <span>Incidentes analisados</span>
                            <strong>
                              {carenAnalise.total_incidentes_analisados ?? 0}
                            </strong>
                          </div>
                          <div>
                            <span>Origens analisadas</span>
                            <strong>
                              {carenAnalise.origens_analisadas ?? 0}
                            </strong>
                          </div>
                          <div>
                            <span>Ameaças identificadas</span>
                            <strong>
                              {carenAnalise.ameacas?.length ?? 0}
                            </strong>
                          </div>
                        </div>

                        <p className="caren-admin-data">
                          Análise realizada:{" "}
                          {carenAnalise.analisado_em
                            ? new Date(carenAnalise.analisado_em).toLocaleString("pt-PT")
                            : "—"}
                        </p>

                        <div className="caren-admin-ameacas">
                          {(carenAnalise.ameacas || []).map((ameaca, indice) => (
                            <article
                              className="caren-admin-ameaca"
                              key={`${ameaca.origem_hash}-${indice}`}
                            >
                              <div className="caren-admin-ameaca-topo">
                                <span className={`caren-nivel ${String(ameaca.nivel || "").toLowerCase()}`}>
                                  {ameaca.nivel}
                                </span>
                                <strong>
                                  {ameaca.total_eventos} eventos
                                </strong>
                              </div>

                              <p>{ameaca.descricao}</p>
                              <small>{ameaca.recomendacao}</small>
                              <code>
                                Origem identificada: {ameaca.origem_hash}
                              </code>
                            </article>
                          ))}

                          {(!carenAnalise.ameacas ||
                            carenAnalise.ameacas.length === 0) && (
                            <p className="adm-vazio">
                              Não foram identificadas ameaças nos incidentes
                              analisados.
                            </p>
                          )}
                        </div>
                      </>
                    )}

                    {!carenAnalise && !carenCarregando && (
                      <p className="adm-vazio">
                        Executa uma análise para consultar os resultados.
                      </p>
                    )}
                  </div>

                  <div className="adm-card caren-admin-card">
                    <div className="adm-card-header">
                      <div>
                        <h3>Histórico de segurança</h3>
                        <p>
                          Avaliações anteriormente guardadas pela CAREN.
                        </p>
                      </div>
                      <span className="adm-contador">
                        {carenHistorico.length} registos
                      </span>
                    </div>

                    {carenHistorico.length > 0 ? (
                      <div className="caren-admin-historico">
                        {carenHistorico.map((item) => (
                          <article key={item.id}>
                            <div>
                              <span className={`caren-nivel ${String(item.nivel || "").toLowerCase()}`}>
                                {item.nivel}
                              </span>
                              <strong>{item.total_eventos} eventos</strong>
                            </div>
                            <p>{item.descricao}</p>
                            <small>{item.recomendacao}</small>
                            <time>
                              {item.criado_em
                                ? new Date(item.criado_em).toLocaleString("pt-PT")
                                : "Data indisponível"}
                            </time>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <p className="adm-vazio">
                        Ainda não existem avaliações guardadas.
                      </p>
                    )}
                  </div>

                  <div className="caren-admin-nota">
                    <strong>Controlo e responsabilidade</strong>
                    <p>
                      A análise atual utiliza regras de classificação
                      baseadas nos incidentes registados. Não executa
                      bloqueios automáticos nem alterações ao código.
                      As medidas de contenção devem continuar sujeitas
                      a autorização e auditoria.
                    </p>
                  </div>
                </>
              )}
            </div>
          )}

          {aba === "definicoes" && (
            <div className="adm-card">
              <h2>Definições administrativas</h2>
              <p>Configuração e informação da área administrativa.</p>
              <div className="adm-seguranca-linha">
                <span>Conta administrativa</span>
                <strong>admin@smartbook.ao</strong>
              </div>
              <div className="adm-seguranca-linha">
                <span>Sessão</span>
                <strong>Token administrativo separado</strong>
              </div>
              <p className="adm-nota">As credenciais devem ser alteradas no servidor e no ficheiro .env. Não guardes palavras-passe em texto simples.</p>
            </div>
          )}
        </section>

        <footer className="adm-footer">
          SMART BOOK · Centro de Administração · Acesso restrito
        </footer>
      </main>
    </div>
  );
}

function Stat({ icon, titulo, valor, descricao }) {
  return (
    <div className="adm-stat-card">
      <div className="adm-stat-icon">{icon}</div>
      <span>{titulo}</span>
      <strong>{valor ?? "—"}</strong>
      <small>{descricao}</small>
    </div>
  );
}




