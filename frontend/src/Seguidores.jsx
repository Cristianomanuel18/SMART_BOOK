import { useCallback, useEffect, useState } from "react";
import "./seguidores.css";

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

    if (!token) {
        throw new Error("Inicia sessão para utilizar os seguidores.");
    }

    const resposta = await fetch(`${API_URL}${url}`, {
        ...opcoes,
        headers: {
            ...(opcoes.headers || {}),
            Authorization: `Bearer ${token}`
        }
    });

    const tipo = resposta.headers.get("content-type") || "";
    const dados = tipo.includes("application/json")
        ? await resposta.json()
        : null;

    if (!resposta.ok) {
        throw new Error(
            dados?.detail ||
            dados?.mensagem ||
            `Não foi possível concluir o pedido (${resposta.status}).`
        );
    }

    return dados;
}

function lerUtilizadorAtual() {
    try {
        const dados =
            sessionStorage.getItem("smartbook-utilizador") ||
            localStorage.getItem("smartbook-utilizador");

        return dados ? JSON.parse(dados) : null;
    } catch {
        return null;
    }
}

function Avatar({ utilizador, grande = false }) {
    const nome =
        utilizador?.nome_completo ||
        utilizador?.username ||
        "Utilizador";

    const foto =
        utilizador?.foto_url ||
        utilizador?.avatar_url ||
        utilizador?.imagem_url ||
        utilizador?.foto_perfil ||
        utilizador?.profile_picture ||
        "";

    const endereco = foto
        ? (/^https?:\/\//i.test(foto) ? foto : `${API_URL}${foto.startsWith("/") ? "" : "/"}${foto}`)
        : "";

    return (
        <div className={`sb-seguidores-avatar ${grande ? "grande" : ""}`}>
            {endereco ? (
                <img
                    src={endereco}
                    alt={`Fotografia de ${nome}`}
                    onError={e => {
                        e.currentTarget.style.display = "none";
                    }}
                />
            ) : null}
            <span>{nome.charAt(0).toUpperCase()}</span>
        </div>
    );
}

export default function Seguidores({
    username: usernameInicial = "",
    aoAbrirPerfil
}) {
    const [utilizadorAtual] = useState(lerUtilizadorAtual);
    const [username, setUsername] = useState(usernameInicial);
    const [pesquisa, setPesquisa] = useState("");
    const [perfil, setPerfil] = useState(null);
    const [lista, setLista] = useState([]);
    const [tipoLista, setTipoLista] = useState("seguidores");
    const [carregando, setCarregando] = useState(false);
    const [processando, setProcessando] = useState(false);
    const [erro, setErro] = useState("");
    const [mensagem, setMensagem] = useState("");

    const carregarLista = useCallback(async (nome, tipo) => {
        const dados = await pedidoAPI(
            `/api/seguidores/${encodeURIComponent(nome)}/lista?tipo=${encodeURIComponent(tipo)}`
        );

        setLista(Array.isArray(dados) ? dados : []);
    }, []);

    const carregarPerfil = useCallback(async (nome = username) => {
        const nomeLimpo = String(nome || "").trim().replace(/^@/, "");

        if (!nomeLimpo) {
            setPerfil(null);
            setLista([]);
            setErro("");
            setMensagem("");
            return;
        }

        setCarregando(true);
        setErro("");
        setMensagem("");

        try {
            const dados = await pedidoAPI(
                `/api/seguidores/perfil/${encodeURIComponent(nomeLimpo)}`
            );

            setPerfil(dados);
            setUsername(nomeLimpo);
            setPesquisa(nomeLimpo);

            await carregarLista(nomeLimpo, tipoLista);
        } catch (e) {
            setPerfil(null);
            setLista([]);
            setErro(e.message || "Não foi possível carregar este perfil.");
        } finally {
            setCarregando(false);
        }
    }, [username, tipoLista, carregarLista]);

    useEffect(() => {
        if (usernameInicial?.trim()) {
            carregarPerfil(usernameInicial);
        }
    }, [usernameInicial, carregarPerfil]);

    async function alterarSeguimento() {
        if (!perfil || processando) return;

        setProcessando(true);
        setErro("");
        setMensagem("");

        try {
            const metodo = perfil.a_seguir ? "DELETE" : "POST";

            const dados = await pedidoAPI(
                `/api/seguidores/${encodeURIComponent(perfil.username)}`,
                { method: metodo }
            );

            setPerfil(anterior => ({
                ...anterior,
                a_seguir: dados.a_seguir,
                seguidores: dados.seguidores,
                a_seguir_total: dados.a_seguir_total
            }));

            setMensagem(
                dados.a_seguir
                    ? "Estás agora a seguir este utilizador."
                    : "Deixaste de seguir este utilizador."
            );

            await carregarLista(perfil.username, tipoLista);
        } catch (e) {
            setErro(e.message || "Não foi possível atualizar o seguimento.");
        } finally {
            setProcessando(false);
        }
    }

    async function mudarLista(tipo) {
        setTipoLista(tipo);

        if (!perfil) {
            setLista([]);
            return;
        }

        setCarregando(true);
        setErro("");

        try {
            await carregarLista(perfil.username, tipo);
        } catch (e) {
            setErro(e.message || "Não foi possível carregar a lista.");
        } finally {
            setCarregando(false);
        }
    }

    function abrirPerfil(utilizador) {
        if (typeof aoAbrirPerfil === "function") {
            aoAbrirPerfil(utilizador);
        } else {
            carregarPerfil(utilizador.username);
        }
    }

    const meuUsername =
        utilizadorAtual?.username ||
        utilizadorAtual?.utilizador?.username ||
        "";

    const eMeuPerfil =
        perfil &&
        meuUsername &&
        perfil.username?.toLowerCase() === meuUsername.toLowerCase();

    return (
        <section className="sb-seguidores">
            <header className="sb-seguidores-cabecalho">
                <div>
                    <span className="sb-seguidores-etiqueta">SMART BOOK</span>
                    <h2>Seguidores</h2>
                    <p>Descobre pessoas e acompanha os seus perfis.</p>
                </div>

                <span className="sb-seguidores-icone">♡</span>
            </header>

            <form
                className="sb-seguidores-pesquisa"
                onSubmit={e => {
                    e.preventDefault();
                    carregarPerfil(pesquisa);
                }}
            >
                <span className="sb-seguidores-lupa">⌕</span>

                <input
                    type="text"
                    value={pesquisa}
                    onChange={e => setPesquisa(e.target.value)}
                    placeholder="Pesquisar username..."
                    aria-label="Username do perfil"
                />

                <button type="submit" disabled={carregando || !pesquisa.trim()}>
                    Procurar
                </button>
            </form>

            {erro && (
                <div className="sb-seguidores-alerta erro">{erro}</div>
            )}

            {mensagem && (
                <div className="sb-seguidores-alerta sucesso">{mensagem}</div>
            )}

            {carregando && (
                <div className="sb-seguidores-estado">
                    <span className="sb-seguidores-spinner" />
                    A carregar perfil...
                </div>
            )}

            {!perfil && !carregando && !erro && (
                <div className="sb-seguidores-vazio">
                    <div className="sb-seguidores-vazio-icone">◎</div>
                    <h3>Encontra pessoas</h3>
                    <p>
                        Pesquisa pelo username de um utilizador para veres
                        o perfil e começares a segui-lo.
                    </p>
                </div>
            )}

            {perfil && (
                <>
                    <article className="sb-seguidores-perfil">
                        <Avatar utilizador={perfil} grande />

                        <div className="sb-seguidores-identidade">
                            <h3>{perfil.nome_completo || perfil.username}</h3>
                            <span>@{perfil.username}</span>
                        </div>

                        {!eMeuPerfil && (
                            <button
                                type="button"
                                className={`sb-seguidores-botao ${perfil.a_seguir ? "a-seguir" : ""}`}
                                onClick={alterarSeguimento}
                                disabled={processando}
                            >
                                {processando
                                    ? "A processar..."
                                    : perfil.a_seguir
                                        ? "A seguir ✓"
                                        : "＋ Seguir"}
                            </button>
                        )}
                    </article>

                    <div className="sb-seguidores-contadores">
                        <button
                            type="button"
                            className={tipoLista === "seguidores" ? "ativo" : ""}
                            onClick={() => mudarLista("seguidores")}
                        >
                            <strong>{perfil.seguidores ?? 0}</strong>
                            <span>Seguidores</span>
                        </button>

                        <button
                            type="button"
                            className={tipoLista === "a_seguir" ? "ativo" : ""}
                            onClick={() => mudarLista("a_seguir")}
                        >
                            <strong>{perfil.a_seguir_total ?? 0}</strong>
                            <span>A seguir</span>
                        </button>
                    </div>

                    <div className="sb-seguidores-lista-cabecalho">
                        <h3>
                            {tipoLista === "seguidores"
                                ? "Quem segue este perfil"
                                : "Pessoas que este perfil segue"}
                        </h3>

                        <span>{lista.length}</span>
                    </div>

                    {!carregando && lista.length === 0 && (
                        <div className="sb-seguidores-lista-vazia">
                            {tipoLista === "seguidores"
                                ? "Este perfil ainda não tem seguidores."
                                : "Este perfil ainda não segue ninguém."}
                        </div>
                    )}

                    <div className="sb-seguidores-lista">
                        {lista.map(utilizador => (
                            <article
                                className="sb-seguidores-utilizador"
                                key={utilizador.id}
                            >
                                <Avatar utilizador={utilizador} />

                                <div className="sb-seguidores-identidade">
                                    <strong>
                                        {utilizador.nome_completo || utilizador.username}
                                    </strong>
                                    <span>@{utilizador.username}</span>
                                </div>

                                <button
                                    type="button"
                                    className="sb-seguidores-ver"
                                    onClick={() => abrirPerfil(utilizador)}
                                >
                                    Ver perfil
                                </button>
                            </article>
                        ))}
                    </div>
                </>
            )}
        </section>
    );
}
