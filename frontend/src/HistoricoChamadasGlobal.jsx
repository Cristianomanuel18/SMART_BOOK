import "./modulos-novos.css";
import React, { useEffect, useState } from "react";

const API = import.meta.env.VITE_API_URL || "";

export default function HistoricoChamadasGlobal({ token }) {
    const [aberto, setAberto] = useState(false);
    const [chamadas, setChamadas] = useState([]);
    const [carregando, setCarregando] = useState(false);
    const [erro, setErro] = useState("");

    async function carregarHistorico() {
        setCarregando(true);
        setErro("");

        try {
            const resposta = await fetch(`${API}/api/livekit/historico`, {
                headers: token
                    ? { Authorization: `Bearer ${token}` }
                    : {}
            });

            if (!resposta.ok) {
                throw new Error(`Erro ao carregar histórico (${resposta.status})`);
            }

            const dados = await resposta.json();
            setChamadas(Array.isArray(dados) ? dados : (dados.chamadas || []));
        } catch (e) {
            setErro(e.message || "Não foi possível carregar o histórico.");
        } finally {
            setCarregando(false);
        }
    }

    useEffect(() => {
        if (aberto) carregarHistorico();
    }, [aberto]);

    function dataFormatada(valor) {
        if (!valor) return "Data não disponível";

        const data = new Date(valor);
        return Number.isNaN(data.getTime())
            ? valor
            : data.toLocaleString("pt-PT");
    }

    function nomeChamada(chamada) {
        return chamada.nome ||
            chamada.criador?.nome_completo ||
            chamada.criador?.username ||
            chamada.nome_contacto ||
            "Chamada";
    }

    return (
        <>
            <button
                type="button"
                className="sb-historico-global-botao"
                onClick={() => setAberto(true)}
                title="Histórico de chamadas"
            >
                ◷
                <span>Histórico de chamadas</span>
            </button>

            {aberto && (
                <div className="sb-historico-global-fundo"
                     onClick={() => setAberto(false)}>
                    <section
                        className="sb-historico-global-painel"
                        onClick={e => e.stopPropagation()}
                    >
                        <header>
                            <div>
                                <h2>Histórico de chamadas</h2>
                                <p>As tuas chamadas de áudio e vídeo</p>
                            </div>

                            <button
                                type="button"
                                onClick={() => setAberto(false)}
                            >
                                ✕
                            </button>
                        </header>

                        {carregando && <p>A carregar chamadas...</p>}

                        {erro && (
                            <div className="sb-historico-global-erro">
                                {erro}
                                <button onClick={carregarHistorico}>
                                    Tentar novamente
                                </button>
                            </div>
                        )}

                        {!carregando && !erro && chamadas.length === 0 && (
                            <p className="sb-historico-global-vazio">
                                Ainda não existem chamadas no histórico.
                            </p>
                        )}

                        <div className="sb-historico-global-lista">
                            {chamadas.map((chamada, indice) => (
                                <article
                                    key={chamada.id || indice}
                                    className="sb-historico-global-item"
                                >
                                    <div className="sb-historico-global-icone">
                                        {chamada.modalidade === "video" ? "▣" : "☎"}
                                    </div>

                                    <div className="sb-historico-global-info">
                                        <strong>{nomeChamada(chamada)}</strong>
                                        <span>
                                            {chamada.modalidade === "video"
                                                ? "Videochamada"
                                                : "Chamada de áudio"}
                                        </span>
                                        <small>
                                            {dataFormatada(
                                                chamada.data_criacao ||
                                                chamada.entrada
                                            )}
                                        </small>
                                    </div>

                                    <span className="sb-historico-global-estado">
                                        {chamada.resultado ||
                                         chamada.estado ||
                                         "Terminada"}
                                    </span>
                                </article>
                            ))}
                        </div>
                    </section>
                </div>
            )}
        </>
    );
}