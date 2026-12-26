import React, { useEffect, useState } from "react";

const API = import.meta.env.VITE_API_URL || (
    import.meta.env.DEV ? "http://127.0.0.1:8000" : ""
);

export default function HistoricoChamadas() {
    const [aberto, setAberto] = useState(false);
    const [chamadas, setChamadas] = useState([]);
    const [carregando, setCarregando] = useState(false);
    const [erro, setErro] = useState("");

    async function carregarHistorico() {
        setCarregando(true);
        setErro("");

        try {
            const token = sessionStorage.getItem("smartbook-token");

            const resposta = await fetch(`${API}/api/livekit/historico`, {
                headers: token ? {
                    Authorization: `Bearer ${token}`
                } : {}
            });

            if (!resposta.ok) {
                throw new Error(`Erro ao consultar histórico: ${resposta.status}`);
            }

            const dados = await resposta.json();

            const lista = Array.isArray(dados)
                ? dados
                : Array.isArray(dados.chamadas)
                    ? dados.chamadas
                    : [];

            setChamadas(lista);
        } catch (e) {
            setErro(e.message || "Não foi possível carregar o histórico.");
        } finally {
            setCarregando(false);
        }
    }

    useEffect(() => {
        if (aberto) {
            carregarHistorico();
        }
    }, [aberto]);

    function dataFormatada(valor) {
        if (!valor) return "Data indisponível";

        const data = new Date(valor);

        if (Number.isNaN(data.getTime())) return valor;

        return data.toLocaleString("pt-PT");
    }

    function texto(valor) {
        if (!valor) return "Não disponível";
        return String(valor).replaceAll("_", " ");
    }

    return (
        <>
            <button
                type="button"
                onClick={() => setAberto(true)}
                title="Histórico de chamadas"
                style={{
                    border: "1px solid #b89545",
                    background: "#171717",
                    color: "#e5c36b",
                    borderRadius: "9px",
                    padding: "9px 13px",
                    cursor: "pointer",
                    margin: "8px 0",
                    fontWeight: "600"
                }}
            >
                ◷ Histórico de chamadas
            </button>

            {aberto && (
                <div
                    onClick={(e) => {
                        if (e.target === e.currentTarget) setAberto(false);
                    }}
                    style={{
                        position: "fixed",
                        inset: 0,
                        zIndex: 99999,
                        background: "rgba(0,0,0,.78)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: "15px"
                    }}
                >
                    <div style={{
                        width: "min(650px, 100%)",
                        maxHeight: "85vh",
                        overflowY: "auto",
                        background: "#171717",
                        color: "#fff",
                        border: "1px solid #b89545",
                        borderRadius: "14px",
                        padding: "20px",
                        boxShadow: "0 15px 50px #000"
                    }}>
                        <div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "12px"
                        }}>
                            <h2 style={{ color: "#e5c36b", margin: 0 }}>
                                Histórico de chamadas
                            </h2>

                            <button
                                type="button"
                                onClick={() => setAberto(false)}
                                style={{
                                    background: "transparent",
                                    color: "#fff",
                                    border: "none",
                                    fontSize: "25px",
                                    cursor: "pointer"
                                }}
                            >
                                ×
                            </button>
                        </div>

                        <button
                            type="button"
                            onClick={carregarHistorico}
                            disabled={carregando}
                            style={{
                                margin: "16px 0",
                                padding: "9px 14px",
                                background: "#b89545",
                                color: "#111",
                                border: "none",
                                borderRadius: "7px",
                                cursor: "pointer"
                            }}
                        >
                            {carregando ? "A carregar..." : "Atualizar histórico"}
                        </button>

                        {erro && (
                            <p style={{ color: "#ff7777" }}>{erro}</p>
                        )}

                        {!carregando && !erro && chamadas.length === 0 && (
                            <p style={{ color: "#aaa" }}>
                                Ainda não existem chamadas no histórico.
                            </p>
                        )}

                        {chamadas.map((chamada, indice) => (
                            <div
                                key={chamada.id || indice}
                                style={{
                                    padding: "14px",
                                    marginBottom: "10px",
                                    background: "#242424",
                                    border: "1px solid #393939",
                                    borderRadius: "10px"
                                }}
                            >
                                <strong style={{ color: "#e5c36b" }}>
                                    {chamada.nome ||
                                     chamada.nome_contacto ||
                                     chamada.nome_grupo ||
                                     (chamada.tipo === "grupo" ? "Chamada de grupo" : "Chamada privada")}
                                </strong>

                                <p style={{ margin: "7px 0", color: "#ddd" }}>
                                    Modalidade: {texto(chamada.modalidade || chamada.tipo_chamada)}
                                </p>

                                <p style={{ margin: "7px 0", color: "#bbb" }}>
                                    Categoria: {texto(chamada.tipo)}
                                </p>

                                <p style={{ margin: "7px 0", color: "#bbb" }}>
                                    Estado: {texto(chamada.estado)}
                                </p>

                                <small style={{ color: "#999" }}>
                                    {dataFormatada(
                                        chamada.data_criacao ||
                                        chamada.data_inicio ||
                                        chamada.criada_em
                                    )}
                                </small>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </>
    );
}