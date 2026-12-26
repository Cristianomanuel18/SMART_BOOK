import React, { useEffect, useState } from "react";

const API = import.meta.env.VITE_API_URL || (
    import.meta.env.DEV
        ? "http://127.0.0.1:8000"
        : window.location.origin
);

function obterToken() {
    return sessionStorage.getItem("smartbook-token") || "";
}

function dataLegivel(valor) {
    if (!valor) return "";
    const data = new Date(valor);
    return Number.isNaN(data.getTime())
        ? ""
        : data.toLocaleString("pt-PT");
}

function identificarTipo(anexo) {
    const mime = String(
        anexo.tipo_mime || anexo.content_type || anexo.mime_type || ""
    ).toLowerCase();

    const nome = String(
        anexo.nome_original || anexo.nome || anexo.filename || ""
    ).toLowerCase();

    if (mime.startsWith("image/") || /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(nome)) {
        return "imagem";
    }

    if (mime.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|aac|webm)$/i.test(nome)) {
        return "audio";
    }

    if (mime.startsWith("video/") || /\.(mp4|mov|avi|mkv)$/i.test(nome)) {
        return "video";
    }

    if (mime.includes("pdf") || nome.endsWith(".pdf")) {
        return "pdf";
    }

    return "ficheiro";
}

export default function AnexosNaConversa({
    tipo = "privado",
    referenciaId,
}) {
    const [anexos, setAnexos] = useState([]);
    const [ficheiros, setFicheiros] = useState({});
    const [erro, setErro] = useState("");

    useEffect(() => {
        if (!referenciaId) {
            setAnexos([]);
            return;
        }

        let activo = true;
        let urls = [];

        const token = obterToken();

        const rota = tipo === "grupo"
            ? `${API}/api/grupos-avancados/${referenciaId}/ficheiros`
            : `${API}/api/mensagens-avancadas/ficheiros/${referenciaId}`;

        async function carregar() {
            try {
                const resposta = await fetch(rota, {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                });

                if (!resposta.ok) {
                    throw new Error(`Erro ao carregar anexos: ${resposta.status}`);
                }

                const dados = await resposta.json();

                const lista = Array.isArray(dados)
                    ? dados
                    : dados.ficheiros || dados.anexos || dados.items || [];

                if (!activo) return;

                const ordenados = [...lista].sort(
                    (a, b) =>
                        new Date(a.data_criacao || 0) -
                        new Date(b.data_criacao || 0)
                );

                setAnexos(ordenados);

                const novosFicheiros = {};

                await Promise.all(
                    ordenados.map(async (anexo) => {
                        const id = anexo.id;
                        if (!id) return;

                        const urlFicheiro = tipo === "grupo"
                            ? `${API}/api/grupos-avancados/ficheiro/${id}`
                            : `${API}/api/mensagens-avancadas/ficheiro/${id}`;

                        try {
                            const ficheiroResposta = await fetch(urlFicheiro, {
                                headers: {
                                    Authorization: `Bearer ${token}`,
                                },
                            });

                            if (!ficheiroResposta.ok) return;

                            const blob = await ficheiroResposta.blob();
                            const url = URL.createObjectURL(blob);

                            urls.push(url);
                            novosFicheiros[id] = url;
                        } catch (e) {
                            console.error("Erro ao abrir anexo:", e);
                        }
                    })
                );

                if (activo) {
                    setFicheiros(novosFicheiros);
                    setErro("");
                }
            } catch (e) {
                console.error(e);
                if (activo) setErro("Não foi possível carregar os anexos.");
            }
        }

        carregar();

        const intervalo = window.setInterval(carregar, 15000);

        return () => {
            activo = false;
            window.clearInterval(intervalo);
            urls.forEach(URL.revokeObjectURL);
        };
    }, [tipo, referenciaId]);

    if (!anexos.length && !erro) return null;

    return (
        <div className="sb-anexos-cronologia">
            {erro && <p className="sb-anexo-erro">{erro}</p>}

            {anexos.map((anexo) => {
                const id = anexo.id;
                const url = ficheiros[id];
                const formato = identificarTipo(anexo);
                const nome = anexo.nome_original || anexo.nome || "Ficheiro enviado";

                return (
                    <article className="sb-anexo-mensagem" key={id}>
                        <div className="sb-anexo-remetente">
                            {anexo.remetente || "Mensagem com anexo"}
                        </div>

                        {formato === "imagem" && url && (
                            <a href={url} target="_blank" rel="noreferrer">
                                <img
                                    className="sb-anexo-imagem"
                                    src={url}
                                    alt={nome}
                                    loading="lazy"
                                />
                            </a>
                        )}

                        {formato === "audio" && url && (
                            <audio controls preload="metadata" src={url} />
                        )}

                        {formato === "video" && url && (
                            <video controls preload="metadata" src={url} />
                        )}

                        {(formato === "pdf" || formato === "ficheiro") && (
                            <div className="sb-anexo-documento">
                                <span className="sb-anexo-icone">
                                    {formato === "pdf" ? "📕" : "📎"}
                                </span>

                                <span className="sb-anexo-nome">{nome}</span>

                                {url && (
                                    <a href={url} download={nome} target="_blank" rel="noreferrer">
                                        Abrir
                                    </a>
                                )}
                            </div>
                        )}

                        <time>{dataLegivel(anexo.data_criacao)}</time>
                    </article>
                );
            })}
        </div>
    );
}