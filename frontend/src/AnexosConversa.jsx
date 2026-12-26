import React, { useEffect, useRef, useState } from "react";

const SERVIDOR = import.meta.env.VITE_API_URL || (
    import.meta.env.DEV
        ? "http://127.0.0.1:8000"
        : window.location.origin
);

function obterToken() {
    return sessionStorage.getItem("smartbook-token") || "";
}

function tamanhoLegivel(bytes) {
    const valor = Number(bytes || 0);

    if (valor < 1024) return `${valor} B`;
    if (valor < 1024 * 1024) return `${(valor / 1024).toFixed(1)} KB`;

    return `${(valor / (1024 * 1024)).toFixed(1)} MB`;
}

function iconeFicheiro(tipo, nome) {
    const extensao = String(nome || "").split(".").pop().toLowerCase();

    if (tipo?.startsWith("image/")) return "🖼️";
    if (tipo?.startsWith("video/")) return "🎬";
    if (tipo?.startsWith("audio/")) return "🎵";
    if (extensao === "pdf") return "📕";
    if (["doc", "docx"].includes(extensao)) return "📘";
    if (["xls", "xlsx"].includes(extensao)) return "📗";
    if (["ppt", "pptx"].includes(extensao)) return "📙";
    if (extensao === "zip") return "🗜️";

    return "📄";
}

export default function AnexosConversa({
    tipo = "privado",
    referenciaId,
}) {
    const [ficheiros, setFicheiros] = useState([]);
    const [enviando, setEnviando] = useState(false);
    const [erro, setErro] = useState("");
    const [sucesso, setSucesso] = useState("");
    const [abrindo, setAbrindo] = useState(null);
    const [menuAberto, setMenuAberto] = useState(false);
    const [listaAberta, setListaAberta] = useState(false);

    const inputRef = useRef(null);
    const menuRef = useRef(null);

    const privado = tipo === "privado";

    const rotaLista = privado
        ? `/api/mensagens-avancadas/ficheiros/${referenciaId}`
        : `/api/grupos-avancados/${referenciaId}/ficheiros`;

    const rotaEnvio = rotaLista;

    function rotaFicheiro(id) {
        return privado
            ? `/api/mensagens-avancadas/ficheiro/${id}`
            : `/api/grupos-avancados/ficheiro/${id}`;
    }

    async function pedido(url, opcoes = {}) {
        const token = obterToken();

        if (!token) {
            throw new Error("Sessão não encontrada. Inicia sessão novamente.");
        }

        const resposta = await fetch(`${SERVIDOR}${url}`, {
            ...opcoes,
            headers: {
                Authorization: `Bearer ${token}`,
                ...(opcoes.body instanceof FormData
                    ? {}
                    : opcoes.body
                        ? { "Content-Type": "application/json" }
                        : {}),
                ...opcoes.headers,
            },
        });

        if (!resposta.ok) {
            let mensagem = "Não foi possível concluir a operação.";

            try {
                const dados = await resposta.json();
                mensagem = dados.detail || mensagem;
            } catch {
                // Resposta sem JSON.
            }

            throw new Error(mensagem);
        }

        return resposta;
    }

    async function carregarFicheiros() {
        if (!referenciaId) {
            setFicheiros([]);
            return;
        }

        try {
            const resposta = await pedido(rotaLista);
            const dados = await resposta.json();

            setFicheiros(
                Array.isArray(dados)
                    ? dados
                    : dados.ficheiros || []
            );

            setErro("");
        } catch (e) {
            setErro(e.message);
        }
    }

    useEffect(() => {
        setFicheiros([]);
        setErro("");
        setMenuAberto(false);
        setListaAberta(false);

        if (!referenciaId) return;

        carregarFicheiros();

        const intervalo = setInterval(carregarFicheiros, 15000);

        return () => clearInterval(intervalo);
    }, [tipo, referenciaId]);

    useEffect(() => {
        function fecharMenu(evento) {
            if (
                menuRef.current &&
                !menuRef.current.contains(evento.target)
            ) {
                setMenuAberto(false);
            }
        }

        document.addEventListener("mousedown", fecharMenu);

        return () => {
            document.removeEventListener("mousedown", fecharMenu);
        };
    }, []);

    async function enviarFicheiro(evento) {
        const ficheiro = evento.target.files?.[0];

        if (!ficheiro) return;

        if (ficheiro.size > 50 * 1024 * 1024) {
            setErro("O ficheiro ultrapassa o limite de 50 MB.");
            evento.target.value = "";
            return;
        }

        const formulario = new FormData();
        formulario.append("ficheiro", ficheiro);

        setEnviando(true);
        setErro("");
        setSucesso("");

        try {
            await pedido(rotaEnvio, {
                method: "POST",
                body: formulario,
            });

            setSucesso("Ficheiro enviado com sucesso.");
            setMenuAberto(false);
            setListaAberta(true);

            await carregarFicheiros();
        } catch (e) {
            setErro(e.message);
        } finally {
            setEnviando(false);
            evento.target.value = "";
        }
    }

    async function abrirFicheiro(ficheiro) {
        setAbrindo(ficheiro.id);
        setErro("");

        try {
            const resposta = await pedido(
                rotaFicheiro(ficheiro.id)
            );

            const blob = await resposta.blob();
            const url = URL.createObjectURL(blob);

            const nome =
                ficheiro.nome ||
                ficheiro.nome_original ||
                "ficheiro";

            const tipoMime =
                ficheiro.tipo ||
                ficheiro.tipo_mime ||
                blob.type;

            if (
                tipoMime.startsWith("image/") ||
                tipoMime.startsWith("video/") ||
                tipoMime === "application/pdf"
            ) {
                const janela = window.open(url, "_blank");

                if (!janela) {
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = nome;
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                }
            } else {
                const link = document.createElement("a");
                link.href = url;
                link.download = nome;
                document.body.appendChild(link);
                link.click();
                link.remove();
            }

            setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (e) {
            setErro(e.message);
        } finally {
            setAbrindo(null);
        }
    }

    if (!referenciaId) return null;

    return (
        <div
            className="sb-anexos-inline"
            ref={menuRef}
        >
            <button
                type="button"
                className="sb-anexos-botao"
                title="Anexar ficheiro"
                aria-label="Anexar ficheiro"
                aria-expanded={menuAberto}
                onClick={() => {
                    setMenuAberto(valor => !valor);
                    setListaAberta(false);
                    setErro("");
                    setSucesso("");
                }}
                disabled={enviando}
            >
                {enviando ? "…" : "📎"}
            </button>

            <input
                ref={inputRef}
                type="file"
                hidden
                accept="image/*,video/mp4,video/webm,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip"
                onChange={enviarFicheiro}
            />

            {(menuAberto || listaAberta) && (
                <div className="sb-anexos-popover">
                    <div className="sb-anexos-popover-topo">
                        <strong>
                            {listaAberta
                                ? "Ficheiros da conversa"
                                : "Anexar ficheiros"}
                        </strong>

                        <button
                            type="button"
                            onClick={() => {
                                setMenuAberto(false);
                                setListaAberta(false);
                            }}
                            aria-label="Fechar"
                        >
                            ×
                        </button>
                    </div>

                    {menuAberto && (
                        <div className="sb-anexos-acoes">
                            <button
                                type="button"
                                onClick={() => inputRef.current?.click()}
                            >
                                <span>🖼️</span>
                                <span>
                                    <strong>Fotografia ou vídeo</strong>
                                    <small>Escolher imagens e vídeos</small>
                                </span>
                            </button>

                            <button
                                type="button"
                                onClick={() => inputRef.current?.click()}
                            >
                                <span>📄</span>
                                <span>
                                    <strong>Documento</strong>
                                    <small>PDF, Word, Excel, ZIP e outros</small>
                                </span>
                            </button>

                            <button
                                type="button"
                                className="sb-anexos-ver-lista"
                                onClick={() => {
                                    setMenuAberto(false);
                                    setListaAberta(true);
                                    carregarFicheiros();
                                }}
                            >
                                📁 Ver ficheiros enviados ({ficheiros.length})
                            </button>
                        </div>
                    )}

                    {listaAberta && (
                        <div className="sb-anexos-lista">
                            {ficheiros.map(ficheiro => {
                                const nome =
                                    ficheiro.nome ||
                                    ficheiro.nome_original ||
                                    "Ficheiro";

                                const mime =
                                    ficheiro.tipo ||
                                    ficheiro.tipo_mime ||
                                    "";

                                return (
                                    <div
                                        className="sb-anexo-item"
                                        key={ficheiro.id}
                                    >
                                        <span className="sb-anexo-icone">
                                            {iconeFicheiro(mime, nome)}
                                        </span>

                                        <div className="sb-anexo-info">
                                            <strong title={nome}>
                                                {nome}
                                            </strong>
                                            <small>
                                                {tamanhoLegivel(ficheiro.tamanho)}
                                            </small>
                                        </div>

                                        <button
                                            type="button"
                                            disabled={abrindo === ficheiro.id}
                                            onClick={() => abrirFicheiro(ficheiro)}
                                        >
                                            {abrindo === ficheiro.id
                                                ? "A abrir..."
                                                : "Abrir"}
                                        </button>
                                    </div>
                                );
                            })}

                            {!ficheiros.length && (
                                <p className="sb-anexos-vazio">
                                    Ainda não existem ficheiros nesta conversa.
                                </p>
                            )}
                        </div>
                    )}

                    {erro && (
                        <div className="sb-anexos-erro">
                            {erro}
                        </div>
                    )}

                    {sucesso && (
                        <div className="sb-anexos-sucesso">
                            {sucesso}
                        </div>
                    )}

                    {enviando && (
                        <div className="sb-anexos-progresso">
                            A enviar ficheiro...
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}