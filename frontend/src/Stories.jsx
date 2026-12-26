import { useCallback, useEffect, useState } from "react";
import "./stories.css";

const API_URL = (
    import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV ? "http://127.0.0.1:8000" : window.location.origin)
).replace(/\/+$/, "");

function obterToken() {
    return (
        sessionStorage.getItem("smartbook-token") ||
        localStorage.getItem("smartbook-token") ||
        ""
    );
}

async function pedidoAPI(url, opcoes = {}) {
    const token = obterToken();

    const resposta = await fetch(`${API_URL}${url}`, {
        ...opcoes,
        headers: {
            ...(opcoes.headers || {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
    });

    const texto = await resposta.text();
    let dados = {};

    try {
        dados = texto ? JSON.parse(texto) : {};
    } catch {
        dados = { detail: texto };
    }

    if (!resposta.ok) {
        throw new Error(dados.detail || `O pedido falhou (${resposta.status}).`);
    }

    return dados;
}

function obterUtilizador() {
    try {
        return JSON.parse(
            sessionStorage.getItem("smartbook-utilizador") ||
            localStorage.getItem("smartbook-utilizador") ||
            "{}"
        );
    } catch {
        return {};
    }
}

function formatarData(data) {
    if (!data) return "";
    const valor = new Date(data);
    if (Number.isNaN(valor.getTime())) return "";
    return valor.toLocaleString("pt-PT", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
    });
}

export default function Stories() {
    const [stories, setStories] = useState([]);
    const [ficheiro, setFicheiro] = useState(null);
    const [texto, setTexto] = useState("");
    const [carregando, setCarregando] = useState(false);
    const [mensagem, setMensagem] = useState("");
    const [erro, setErro] = useState(false);
    const [storyAberto, setStoryAberto] = useState(null);
    const [publicarAberto, setPublicarAberto] = useState(false);

    const utilizador = obterUtilizador();

    const carregarStories = useCallback(async () => {
        try {
            const dados = await pedidoAPI("/api/stories");
            setStories(Array.isArray(dados) ? dados : []);
        } catch (e) {
            setMensagem(e.message);
            setErro(true);
        }
    }, []);

    useEffect(() => {
        carregarStories();
    }, [carregarStories]);

    useEffect(() => {
        function tecla(evento) {
            if (evento.key === "Escape") setStoryAberto(null);

            if (evento.key === "ArrowRight") {
                setStoryAberto(atual => {
                    if (!atual) return null;
                    return Math.min(atual + 1, stories.length - 1);
                });
            }

            if (evento.key === "ArrowLeft") {
                setStoryAberto(atual => {
                    if (!atual) return null;
                    return Math.max(atual - 1, 0);
                });
            }
        }

        window.addEventListener("keydown", tecla);
        return () => window.removeEventListener("keydown", tecla);
    }, [stories.length]);

    async function publicarStory(evento) {
        evento.preventDefault();

        if (!ficheiro) {
            setMensagem("Seleciona uma fotografia ou um vídeo.");
            setErro(true);
            return;
        }

        if (ficheiro.size > 20 * 1024 * 1024) {
            setMensagem("O ficheiro não pode ultrapassar 20 MB.");
            setErro(true);
            return;
        }

        setCarregando(true);
        setMensagem("");
        setErro(false);

        try {
            const formulario = new FormData();
            formulario.append("ficheiro", ficheiro);
            formulario.append("texto", texto);

            await pedidoAPI("/api/stories", {
                method: "POST",
                body: formulario
            });

            setFicheiro(null);
            setTexto("");
            setPublicarAberto(false);

            const input = document.getElementById("smartbook-story-ficheiro");
            if (input) input.value = "";

            setMensagem("Story publicado com sucesso!");
            await carregarStories();
        } catch (e) {
            setMensagem(e.message);
            setErro(true);
        } finally {
            setCarregando(false);
        }
    }

    async function abrirStory(indice) {
        const story = stories[indice];
        if (!story) return;

        setStoryAberto(indice);

        try {
            await pedidoAPI(`/api/stories/${story.id}/visualizar`, {
                method: "POST"
            });
        } catch (e) {
            setMensagem(e.message);
            setErro(true);
        }
    }

    async function eliminarStory(id) {
        if (!window.confirm("Tens a certeza de que queres eliminar este Story?")) {
            return;
        }

        try {
            await pedidoAPI(`/api/stories/${id}`, { method: "DELETE" });
            setStoryAberto(null);
            setMensagem("Story eliminado com sucesso.");
            setErro(false);
            await carregarStories();
        } catch (e) {
            setMensagem(e.message);
            setErro(true);
        }
    }

    const storyAtual = storyAberto === null ? null : stories[storyAberto];

    function anterior() {
        setStoryAberto(atual => Math.max(0, (atual ?? 0) - 1));
    }

    function seguinte() {
        setStoryAberto(atual => {
            if (atual === null || atual >= stories.length - 1) return null;
            return atual + 1;
        });
    }

    function criarStory() {
        setMensagem("");
        setErro(false);
        setPublicarAberto(true);
    }

    return (
        <section className="sb-stories">
            <header className="sb-stories-cabecalho">
                <div>
                    <span className="sb-stories-etiqueta">SMART BOOK</span>
                    <h2>Stories</h2>
                    <p>Partilha momentos com os teus amigos.</p>
                </div>

                <button
                    type="button"
                    className="sb-stories-atualizar"
                    onClick={carregarStories}
                >
                    ↻ Atualizar
                </button>
            </header>

            <div className="sb-story-lista">
                <button
                    type="button"
                    className="sb-story-criar-card"
                    onClick={criarStory}
                >
                    <span className="sb-story-criar-imagem">
                        {ficheiro && ficheiro.type.startsWith("image/") ? (
                            <img src={URL.createObjectURL(ficheiro)} alt="Pré-visualização" />
                        ) : (
                            <span className="sb-story-criar-icone">＋</span>
                        )}
                    </span>
                    <strong>Criar Story</strong>
                    <small>Partilha um momento</small>
                </button>

                {stories.map((story, indice) => {
                    const media = `${API_URL}${story.media_url}`;
                    const meuStory =
                        String(story.utilizador_id) === String(utilizador.id);

                    return (
                        <article className="sb-story-card" key={story.id}>
                            <button
                                type="button"
                                className="sb-story-abrir"
                                onClick={() => abrirStory(indice)}
                            >
                                <div className="sb-story-media">
                                    {story.tipo === "video" ? (
                                        <video src={media} muted playsInline preload="metadata" />
                                    ) : (
                                        <img
                                            src={media}
                                            alt={`Story de ${story.username || ""}`}
                                            loading="lazy"
                                        />
                                    )}

                                    <span className="sb-story-avatar">
                                        {(story.username || "?").charAt(0).toUpperCase()}
                                    </span>

                                    {story.tipo === "video" && (
                                        <span className="sb-story-play">▶</span>
                                    )}

                                    <div className="sb-story-gradiente" />
                                    <div className="sb-story-informacao">
                                        <strong>{story.nome_completo || story.username}</strong>
                                        <span>@{story.username}</span>
                                        {story.texto && <p>{story.texto}</p>}
                                    </div>
                                </div>
                            </button>

                            {meuStory && (
                                <button
                                    type="button"
                                    className="sb-story-eliminar"
                                    onClick={() => eliminarStory(story.id)}
                                >
                                    Eliminar
                                </button>
                            )}
                        </article>
                    );
                })}
            </div>



            {publicarAberto && (
                <div
                    className="sb-story-modal-fundo"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Criar Story"
                    onClick={() => !carregando && setPublicarAberto(false)}
                >
                    <form
                        className="sb-story-modal"
                        onSubmit={publicarStory}
                        onClick={e => e.stopPropagation()}
                    >
                        <header className="sb-story-modal-cabecalho">
                            <div>
                                <span>SMART BOOK</span>
                                <h3>Criar Story</h3>
                                <p>Partilha um momento com os teus amigos.</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setPublicarAberto(false)}
                                disabled={carregando}
                                aria-label="Fechar"
                            >
                                ?
                            </button>
                        </header>

                        <label
                            className="sb-story-seletor"
                            htmlFor="smartbook-story-ficheiro"
                        >
                            <span className="sb-story-seletor-icone">?</span>
                            <span>
                                <strong>Escolher fotografia ou v?deo</strong>
                                <small>JPG, PNG, WebP, MP4 ou WebM ? M?ximo 20 MB</small>
                            </span>
                        </label>

                        <input
                            id="smartbook-story-ficheiro"
                            type="file"
                            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                            required
                            onChange={e => setFicheiro(e.target.files?.[0] || null)}
                        />

                        {ficheiro && (
                            <div className="sb-story-ficheiro">
                                <span>{ficheiro.name}</span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setFicheiro(null);
                                        const input = document.getElementById("smartbook-story-ficheiro");
                                        if (input) input.value = "";
                                    }}
                                >
                                    Remover
                                </button>
                            </div>
                        )}

                        <div className="sb-story-modal-legenda">
                            <label htmlFor="smartbook-story-texto">
                                Escreve algo sobre o teu Story
                            </label>
                            <textarea
                                id="smartbook-story-texto"
                                value={texto}
                                onChange={e => setTexto(e.target.value)}
                                placeholder="O que gostarias de partilhar?"
                                maxLength={500}
                                rows={4}
                            />
                            <small>{texto.length}/500 caracteres</small>
                        </div>

                        {mensagem && erro && (
                            <div className="sb-story-alerta erro" role="alert">
                                {mensagem}
                            </div>
                        )}

                        <footer className="sb-story-modal-acoes">
                            <button
                                type="button"
                                className="sb-story-cancelar"
                                onClick={() => setPublicarAberto(false)}
                                disabled={carregando}
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                className="sb-story-publicar"
                                disabled={!ficheiro || carregando}
                            >
                                {carregando ? "A publicar..." : "? Publicar Story"}
                            </button>
                        </footer>
                    </form>
                </div>
            )}

            {mensagem && (
                <div className={`sb-story-alerta ${erro ? "erro" : "sucesso"}`} role="status">
                    {mensagem}
                </div>
            )}

            {stories.length === 0 && (
                <div className="sb-story-vazio">
                    <span>◉</span>
                    <h3>Ainda não há Stories</h3>
                    <p>Sê o primeiro a partilhar um momento com a comunidade SMART BOOK.</p>
                </div>
            )}

            {storyAtual && (
                <div
                    className="sb-story-visualizador"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Visualização de Story"
                    onClick={() => setStoryAberto(null)}
                >
                    <button
                        type="button"
                        className="sb-story-fechar"
                        onClick={() => setStoryAberto(null)}
                        aria-label="Fechar"
                    >
                        ×
                    </button>

                    <div
                        className="sb-story-janela"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="sb-story-progresso">
                            {stories.map((item, i) => (
                                <span
                                    key={item.id}
                                    className={i <= storyAberto ? "ativo" : ""}
                                />
                            ))}
                        </div>

                        <div className="sb-story-autor">
                            <span className="sb-story-avatar">
                                {(storyAtual.username || "?").charAt(0).toUpperCase()}
                            </span>
                            <div>
                                <strong>{storyAtual.nome_completo || storyAtual.username}</strong>
                                <small>@{storyAtual.username} · {formatarData(storyAtual.criado_em)}</small>
                            </div>
                        </div>

                        {storyAtual.tipo === "video" ? (
                            <video
                                className="sb-story-conteudo"
                                src={`${API_URL}${storyAtual.media_url}`}
                                controls
                                autoPlay
                                playsInline
                            />
                        ) : (
                            <img
                                className="sb-story-conteudo"
                                src={`${API_URL}${storyAtual.media_url}`}
                                alt={`Story de ${storyAtual.username}`}
                            />
                        )}

                        {storyAtual.texto && (
                            <div className="sb-story-legenda">{storyAtual.texto}</div>
                        )}

                        <button
                            type="button"
                            className="sb-story-navegar anterior"
                            onClick={anterior}
                            disabled={storyAberto === 0}
                            aria-label="Story anterior"
                        >
                            ‹
                        </button>

                        <button
                            type="button"
                            className="sb-story-navegar seguinte"
                            onClick={seguinte}
                            aria-label="Story seguinte"
                        >
                            ›
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}
