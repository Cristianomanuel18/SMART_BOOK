import { useCallback, useEffect, useState } from "react";

import "./stories.css";


const API_URL = (
    import.meta.env.VITE_API_URL ||
    (
        import.meta.env.DEV
            ? "http://127.0.0.1:8000"
            : window.location.origin
    )
).replace(/\/+$/, "");


async function pedidoAPI(url, opcoes = {}) {
    const token = sessionStorage.getItem("smartbook-token");

    const cabecalhos = {
        ...opcoes.headers,
    };

    if (token) {
        cabecalhos.Authorization = `Bearer ${token}`;
    }

    const resposta = await fetch(
        `${API_URL}${url}`,
        {
            ...opcoes,
            headers: cabecalhos,
        }
    );

    const texto = await resposta.text();

    let dados = {};

    try {
        dados = texto ? JSON.parse(texto) : {};
    } catch {
        dados = {
            detail: texto,
        };
    }

    if (!resposta.ok) {
        throw new Error(
            dados.detail ||
            `O pedido falhou (${resposta.status}).`
        );
    }

    return dados;
}


function obterUtilizador() {
    try {
        return JSON.parse(
            sessionStorage.getItem("smartbook-utilizador") || "{}"
        );
    } catch {
        return {};
    }
}


export default function Stories() {
    const [stories, setStories] = useState([]);

    const [ficheiro, setFicheiro] = useState(null);

    const [texto, setTexto] = useState("");

    const [carregando, setCarregando] = useState(false);

    const [mensagem, setMensagem] = useState("");

    const [erro, setErro] = useState(false);


    const utilizador = obterUtilizador();


    const carregarStories = useCallback(async () => {
        try {
            const dados = await pedidoAPI(
                "/api/stories"
            );

            setStories(
                Array.isArray(dados) ? dados : []
            );

            setMensagem("");
            setErro(false);

        } catch (e) {
            setMensagem(e.message);
            setErro(true);
        }
    }, []);


    useEffect(() => {
        carregarStories();
    }, [carregarStories]);


    async function publicarStory(evento) {
        evento.preventDefault();

        if (!ficheiro) {
            setMensagem(
                "Seleciona uma fotografia ou um vídeo."
            );

            setErro(true);

            return;
        }

        setCarregando(true);

        setMensagem("");
        setErro(false);

        try {
            const formulario = new FormData();

            formulario.append(
                "ficheiro",
                ficheiro
            );

            formulario.append(
                "texto",
                texto
            );

            await pedidoAPI(
                "/api/stories",
                {
                    method: "POST",
                    body: formulario,
                }
            );

            setFicheiro(null);
            setTexto("");

            setMensagem(
                "Story publicado com sucesso! Ficará disponível durante 24 horas."
            );

            const input = document.getElementById(
                "smartbook-story-ficheiro"
            );

            if (input) {
                input.value = "";
            }

            await carregarStories();

        } catch (e) {
            setMensagem(e.message);
            setErro(true);

        } finally {
            setCarregando(false);
        }
    }


    async function abrirStory(story) {
        try {
            await pedidoAPI(
                `/api/stories/${story.id}/visualizar`,
                {
                    method: "POST",
                }
            );
        } catch (e) {
            setMensagem(e.message);
            setErro(true);

            return;
        }

        const endereco = `${API_URL}${story.media_url}`;

        window.open(
            endereco,
            "_blank",
            "noopener,noreferrer"
        );

        await carregarStories();
    }


    async function eliminarStory(id) {
        const confirmar = window.confirm(
            "Tens a certeza de que queres eliminar este Story?"
        );

        if (!confirmar) {
            return;
        }

        try {
            await pedidoAPI(
                `/api/stories/${id}`,
                {
                    method: "DELETE",
                }
            );

            setMensagem(
                "Story eliminado com sucesso."
            );

            setErro(false);

            await carregarStories();

        } catch (e) {
            setMensagem(e.message);
            setErro(true);
        }
    }


    return (
        <section className="sb-stories">

            <div className="sb-stories-cabecalho">
                <div>
                    <span className="sb-stories-etiqueta">
                        PARTILHA MOMENTOS
                    </span>

                    <h2>Stories</h2>

                    <p>
                        Publica fotografias ou vídeos que
                        ficam disponíveis durante 24 horas.
                    </p>
                </div>

                <button
                    type="button"
                    className="sb-stories-atualizar"
                    onClick={carregarStories}
                >
                    Atualizar
                </button>
            </div>


            <form
                className="sb-story-form"
                onSubmit={publicarStory}
            >

                <label
                    className="sb-story-seletor"
                    htmlFor="smartbook-story-ficheiro"
                >
                    <span className="sb-story-seletor-icone">
                        ＋
                    </span>

                    <span>
                        <strong>
                            Escolher fotografia ou vídeo
                        </strong>

                        <small>
                            JPG, PNG, WebP, MP4 ou WebM.
                            Máximo de 20 MB.
                        </small>
                    </span>
                </label>

                <input
                    id="smartbook-story-ficheiro"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                    required
                    onChange={(evento) => {
                        setFicheiro(
                            evento.target.files?.[0] || null
                        );
                    }}
                />


                {ficheiro && (
                    <div className="sb-story-ficheiro">
                        <span>
                            Ficheiro selecionado:
                            {" "}
                            {ficheiro.name}
                        </span>

                        <button
                            type="button"
                            onClick={() => {
                                setFicheiro(null);

                                const input =
                                    document.getElementById(
                                        "smartbook-story-ficheiro"
                                    );

                                if (input) {
                                    input.value = "";
                                }
                            }}
                        >
                            Remover
                        </button>
                    </div>
                )}


                <textarea
                    value={texto}
                    onChange={(evento) => {
                        setTexto(evento.target.value);
                    }}
                    placeholder="Escreve uma mensagem para acompanhar o Story..."
                    maxLength={500}
                    rows={3}
                />


                <div className="sb-story-form-rodape">
                    <small>
                        {texto.length}/500 caracteres
                    </small>

                    <button
                        type="submit"
                        disabled={!ficheiro || carregando}
                    >
                        {carregando
                            ? "A publicar..."
                            : "＋ Publicar Story"}
                    </button>
                </div>

            </form>


            {mensagem && (
                <div
                    className={
                        erro
                            ? "sb-story-alerta erro"
                            : "sb-story-alerta sucesso"
                    }
                    role="status"
                >
                    {mensagem}
                </div>
            )}


            <div className="sb-story-lista-cabecalho">
                <h3>Stories recentes</h3>

                <span>
                    {stories.length}
                    {" "}
                    {stories.length === 1
                        ? "Story"
                        : "Stories"}
                </span>
            </div>


            {stories.length === 0 ? (
                <div className="sb-story-vazio">
                    <span>◉</span>

                    <h3>Ainda não há Stories</h3>

                    <p>
                        Sê o primeiro a partilhar um momento
                        com a comunidade SMART BOOK.
                    </p>
                </div>
            ) : (
                <div className="sb-story-list">

                    {stories.map((story) => {
                        const meuStory =
                            String(story.utilizador_id) ===
                            String(utilizador.id);

                        const media =
                            `${API_URL}${story.media_url}`;

                        return (
                            <article
                                key={story.id}
                                className="sb-story-card"
                            >

                                <button
                                    type="button"
                                    className="sb-story-abrir"
                                    onClick={() => {
                                        abrirStory(story);
                                    }}
                                >

                                    <div className="sb-story-media">

                                        {story.tipo === "video" ? (
                                            <video
                                                src={media}
                                                preload="metadata"
                                                muted
                                                playsInline
                                            />
                                        ) : (
                                            <img
                                                src={media}
                                                alt={
                                                    `Story de ${story.username}`
                                                }
                                                loading="lazy"
                                            />
                                        )}

                                        {story.tipo === "video" && (
                                            <span className="sb-story-play">
                                                ▶
                                            </span>
                                        )}

                                    </div>


                                    <div className="sb-story-informacao">

                                        <strong>
                                            {story.nome_completo}
                                        </strong>

                                        <span>
                                            @{story.username}
                                        </span>

                                        {story.texto && (
                                            <p>
                                                {story.texto}
                                            </p>
                                        )}

                                        <small>
                                            Expira em{" "}
                                            {new Date(
                                                story.expira_em
                                            ).toLocaleString("pt-PT")}
                                        </small>

                                    </div>

                                </button>


                                {meuStory && (
                                    <button
                                        type="button"
                                        className="sb-story-eliminar"
                                        onClick={() => {
                                            eliminarStory(story.id);
                                        }}
                                    >
                                        Eliminar Story
                                    </button>
                                )}

                            </article>
                        );
                    })}

                </div>
            )}

        </section>
    );
}