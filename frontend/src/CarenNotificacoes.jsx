import { useCallback, useEffect, useState } from "react";

const API = import.meta.env.VITE_API_URL || (
    import.meta.env.DEV
        ? "http://127.0.0.1:8000"
        : window.location.origin
);

export default function CarenNotificacoes() {
    const [notificacoes, setNotificacoes] = useState([]);
    const [naoLidas, setNaoLidas] = useState(0);
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState("");
    const [comprovativo, setComprovativo] = useState("");
    const [abrindoComprovativo, setAbrindoComprovativo] = useState(false);

    const token = sessionStorage.getItem("smartbook-admin-token");

    const carregarNotificacoes = useCallback(async () => {
        if (!token) {
            setErro("Sessão administrativa não encontrada.");
            setCarregando(false);
            return;
        }

        try {
            const resposta = await fetch(
                `${API}/api/notificacoes?limite=50&apenas_nao_lidas=false`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            if (!resposta.ok) {
                throw new Error("Não foi possível carregar as notificações.");
            }

            const dados = await resposta.json();

            setNotificacoes(dados.notificacoes || []);
            setNaoLidas(dados.nao_lidas || 0);
            setErro("");
        } catch (e) {
            setErro(e.message || "Erro ao carregar notificações.");
        } finally {
            setCarregando(false);
        }
    }, [token]);

    useEffect(() => {
        carregarNotificacoes();

        const intervalo = setInterval(() => {
            carregarNotificacoes();
        }, 20000);

        return () => clearInterval(intervalo);
    }, [carregarNotificacoes]);

    async function marcarComoLida(id) {
        try {
            const resposta = await fetch(
                `${API}/api/notificacoes/${id}/ler`,
                {
                    method: "PATCH",
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            if (!resposta.ok) {
                throw new Error("Não foi possível atualizar a notificação.");
            }

            await carregarNotificacoes();
        } catch (e) {
            setErro(e.message);
        }
    }

    async function marcarTodasComoLidas() {
        try {
            const resposta = await fetch(
                `${API}/api/notificacoes/ler-todas`,
                {
                    method: "PATCH",
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            if (!resposta.ok) {
                throw new Error("Não foi possível marcar as notificações.");
            }

            await carregarNotificacoes();
        } catch (e) {
            setErro(e.message);
        }
    }

    async function abrirComprovativo(notificacao) {
        const id = notificacao.referencia_id;

        if (!id) {
            setErro("Esta notificação não contém uma referência de pagamento.");
            return;
        }

        setAbrindoComprovativo(true);
        setErro("");

        try {
            const resposta = await fetch(
                `${API}/api/paginas/pagamentos/comprovativo/${id}`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            if (!resposta.ok) {
                throw new Error("Não foi possível consultar o comprovativo.");
            }

            const blob = await resposta.blob();

            if (!blob.type.startsWith("image/")) {
                throw new Error("O ficheiro recebido não é uma imagem válida.");
            }

            const url = URL.createObjectURL(blob);
            setComprovativo(url);
        } catch (e) {
            setErro(e.message || "Erro ao abrir o comprovativo.");
        } finally {
            setAbrindoComprovativo(false);
        }
    }

    function fecharComprovativo() {
        if (comprovativo) {
            URL.revokeObjectURL(comprovativo);
        }

        setComprovativo("");
    }

    useEffect(() => {
        return () => {
            if (comprovativo) {
                URL.revokeObjectURL(comprovativo);
            }
        };
    }, [comprovativo]);

    function permiteComprovativo(notificacao) {
        const tipo = String(notificacao.tipo || "").toLowerCase();
        const texto = `${notificacao.titulo || ""} ${notificacao.mensagem || ""}`.toLowerCase();

        return Boolean(notificacao.referencia_id) &&
            (
                tipo.includes("pagamento") ||
                tipo.includes("comprovativo") ||
                texto.includes("comprovativo")
            );
    }

    return (
        <section className="caren-notificacoes">
            <div className="caren-notificacoes-topo">
                <div>
                    <h2>Centro de notificações</h2>
                    <p>Comunicações, alertas e relatórios enviados pela CAREN.</p>
                </div>

                <div className="caren-notificacoes-contador">
                    <span>{naoLidas}</span>
                    <small>Não lidas</small>
                </div>
            </div>

            <div className="caren-notificacoes-acoes">
                <button onClick={carregarNotificacoes}>
                    Atualizar
                </button>

                <button
                    onClick={marcarTodasComoLidas}
                    disabled={naoLidas === 0}
                >
                    Marcar todas como lidas
                </button>
            </div>

            {erro && (
                <div className="caren-notificacao-erro">
                    {erro}
                </div>
            )}

            {carregando ? (
                <div className="caren-notificacoes-vazio">
                    A carregar notificações...
                </div>
            ) : notificacoes.length === 0 ? (
                <div className="caren-notificacoes-vazio">
                    <strong>Não existem notificações.</strong>
                    <p>Quando a CAREN enviar um alerta ou relatório, aparecerá aqui.</p>
                </div>
            ) : (
                <div className="caren-notificacoes-lista">
                    {notificacoes.map((n) => (
                        <article
                            key={n.id}
                            className={`caren-notificacao-item ${n.lida ? "lida" : "nao-lida"}`}
                        >
                            <div className="caren-notificacao-indicador">
                                {n.lida ? "✓" : "●"}
                            </div>

                            <div className="caren-notificacao-conteudo">
                                <div className="caren-notificacao-titulo">
                                    <h3>{n.titulo || "Notificação da CAREN"}</h3>

                                    {!n.lida && (
                                        <span className="caren-badge-nova">
                                            NOVA
                                        </span>
                                    )}
                                </div>

                                <p>{n.mensagem}</p>

                                <small>
                                    {n.data_criacao
                                        ? new Date(n.data_criacao).toLocaleString("pt-PT")
                                        : ""}
                                </small>

                                <div className="caren-notificacao-botoes">
                                    {permiteComprovativo(n) && (
                                        <button
                                            onClick={() => abrirComprovativo(n)}
                                            disabled={abrindoComprovativo}
                                        >
                                            {abrindoComprovativo
                                                ? "A abrir..."
                                                : "Ver comprovativo"}
                                        </button>
                                    )}

                                    {!n.lida && (
                                        <button onClick={() => marcarComoLida(n.id)}>
                                            Marcar como lida
                                        </button>
                                    )}
                                </div>
                            </div>
                        </article>
                    ))}
                </div>
            )}

            {comprovativo && (
                <div
                    className="caren-comprovativo-overlay"
                    onClick={fecharComprovativo}
                >
                    <div
                        className="caren-comprovativo-modal"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="caren-comprovativo-topo">
                            <h3>Comprovativo de pagamento</h3>
                            <button onClick={fecharComprovativo}>✕</button>
                        </div>

                        <img
                            src={comprovativo}
                            alt="Comprovativo de pagamento"
                        />

                        <p>
                            A análise da CAREN não substitui a confirmação
                            bancária da entrada dos fundos.
                        </p>
                    </div>
                </div>
            )}

            <style>{`
                .caren-notificacoes {
                    width: 100%;
                    color: #f3f3f3;
                }

                .caren-notificacoes-topo {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: 15px;
                    flex-wrap: wrap;
                    margin-bottom: 20px;
                }

                .caren-notificacoes-topo h2 {
                    margin: 0 0 7px;
                    color: #d8b34d;
                }

                .caren-notificacoes-topo p {
                    margin: 0;
                    color: #aeb3c0;
                }

                .caren-notificacoes-contador {
                    display: flex;
                    align-items: center;
                    gap: 9px;
                    padding: 10px 15px;
                    background: #222633;
                    border: 1px solid #806a32;
                    border-radius: 10px;
                }

                .caren-notificacoes-contador span {
                    color: #e5bd52;
                    font-size: 22px;
                    font-weight: bold;
                }

                .caren-notificacoes-acoes {
                    display: flex;
                    gap: 10px;
                    flex-wrap: wrap;
                    margin-bottom: 18px;
                }

                .caren-notificacoes button {
                    cursor: pointer;
                    border: 1px solid #806a32;
                    border-radius: 7px;
                    padding: 9px 13px;
                    background: #252a36;
                    color: #e7c45f;
                }

                .caren-notificacoes button:hover {
                    background: #393321;
                }

                .caren-notificacoes button:disabled {
                    opacity: .45;
                    cursor: not-allowed;
                }

                .caren-notificacoes-lista {
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                }

                .caren-notificacao-item {
                    display: flex;
                    gap: 13px;
                    padding: 16px;
                    border: 1px solid #343947;
                    border-radius: 10px;
                    background: #171b25;
                }

                .caren-notificacao-item.nao-lida {
                    border-left: 4px solid #d8b34d;
                    background: #202332;
                }

                .caren-notificacao-indicador {
                    color: #d8b34d;
                    padding-top: 3px;
                }

                .caren-notificacao-conteudo {
                    flex: 1;
                    min-width: 0;
                }

                .caren-notificacao-titulo {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    flex-wrap: wrap;
                }

                .caren-notificacao-titulo h3 {
                    margin: 0;
                    color: #e5c45f;
                    font-size: 16px;
                }

                .caren-notificacao-conteudo p {
                    color: #d0d2d9;
                    white-space: pre-wrap;
                    overflow-wrap: anywhere;
                    line-height: 1.6;
                }

                .caren-notificacao-conteudo small {
                    color: #969dac;
                }

                .caren-badge-nova {
                    background: #725b20;
                    color: #ffe28a;
                    padding: 3px 7px;
                    border-radius: 5px;
                    font-size: 10px;
                }

                .caren-notificacao-botoes {
                    display: flex;
                    gap: 8px;
                    flex-wrap: wrap;
                    margin-top: 12px;
                }

                .caren-notificacoes-vazio {
                    padding: 30px;
                    text-align: center;
                    border: 1px dashed #56505a;
                    border-radius: 10px;
                    color: #c5c5c5;
                }

                .caren-notificacao-erro {
                    padding: 12px;
                    margin-bottom: 15px;
                    color: #ffb5b5;
                    background: #482323;
                    border-radius: 7px;
                }

                .caren-comprovativo-overlay {
                    position: fixed;
                    inset: 0;
                    z-index: 99999;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    padding: 20px;
                    background: rgba(0,0,0,.85);
                }

                .caren-comprovativo-modal {
                    width: min(850px, 100%);
                    max-height: 90vh;
                    overflow: auto;
                    padding: 20px;
                    border: 1px solid #a98a3b;
                    border-radius: 12px;
                    background: #171b25;
                }

                .caren-comprovativo-topo {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-bottom: 15px;
                }

                .caren-comprovativo-topo h3 {
                    color: #e5c45f;
                }

                .caren-comprovativo-modal img {
                    display: block;
                    max-width: 100%;
                    max-height: 65vh;
                    margin: auto;
                    object-fit: contain;
                }

                .caren-comprovativo-modal p {
                    color: #c5c5c5;
                    margin-top: 15px;
                }
            `}</style>
        </section>
    );
}
