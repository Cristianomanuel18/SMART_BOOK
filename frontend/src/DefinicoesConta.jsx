import React from "react";

const API =
    import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV ? "http://127.0.0.1:8000" : "");

export default function DefinicoesConta() {
    const [contactos, setContactos] = React.useState({
        email: "",
        telefone: "",
        localizacao: ""
    });

    const [bloqueados, setBloqueados] = React.useState([]);
    const [passwordAtual, setPasswordAtual] = React.useState("");
    const [passwordNova, setPasswordNova] = React.useState("");
    const [emailNovo, setEmailNovo] = React.useState("");
    const [telefone, setTelefone] = React.useState("");
    const [localizacao, setLocalizacao] = React.useState("");
    const [mensagem, setMensagem] = React.useState("");
    const [erro, setErro] = React.useState("");
    const [carregando, setCarregando] = React.useState(false);

    const token =
        sessionStorage.getItem("smartbook-token") ||
        localStorage.getItem("smartbook-token");

    async function requisicao(caminho, opcoes = {}) {
        const resposta = await fetch(`${API}${caminho}`, {
            ...opcoes,
            headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...(opcoes.headers || {})
            }
        });

        const dados = await resposta.json().catch(() => ({}));

        if (!resposta.ok) {
            throw new Error(
                dados.detail || dados.mensagem || "Ocorreu um erro."
            );
        }

        return dados;
    }

    async function carregarDados() {
        try {
            setCarregando(true);

            const [dados, lista] = await Promise.all([
                requisicao("/api/definicoes/contactos"),
                requisicao("/api/definicoes/bloqueados")
            ]);

            setContactos(dados);
            setEmailNovo(dados.email || "");
            setTelefone(dados.telefone || "");
            setLocalizacao(dados.localizacao || "");
            setBloqueados(lista);
        } catch (e) {
            setErro(e.message);
        } finally {
            setCarregando(false);
        }
    }

    React.useEffect(() => {
        carregarDados();
    }, []);

    function mostrarSucesso(texto) {
        setErro("");
        setMensagem(texto);
    }

    function mostrarErro(texto) {
        setMensagem("");
        setErro(texto);
    }

    async function alterarPassword(e) {
        e.preventDefault();

        try {
            const dados = await requisicao("/api/definicoes/password", {
                method: "POST",
                body: JSON.stringify({
                    password_atual: passwordAtual,
                    password_nova: passwordNova
                })
            });

            mostrarSucesso(dados.mensagem);
            setPasswordAtual("");
            setPasswordNova("");
        } catch (e) {
            mostrarErro(e.message);
        }
    }

    async function alterarEmail(e) {
        e.preventDefault();

        try {
            const dados = await requisicao("/api/definicoes/email", {
                method: "POST",
                body: JSON.stringify({
                    email: emailNovo,
                    password_atual: passwordAtual
                })
            });

            mostrarSucesso(dados.mensagem);
            setPasswordAtual("");
            carregarDados();
        } catch (e) {
            mostrarErro(e.message);
        }
    }

    async function alterarTelefone(e) {
        e.preventDefault();

        try {
            const dados = await requisicao("/api/definicoes/telefone", {
                method: "PUT",
                body: JSON.stringify({ telefone })
            });

            mostrarSucesso(dados.mensagem);
            carregarDados();
        } catch (e) {
            mostrarErro(e.message);
        }
    }

    async function alterarLocalizacao(e) {
        e.preventDefault();

        try {
            const dados = await requisicao("/api/definicoes/localizacao", {
                method: "PUT",
                body: JSON.stringify({ localizacao })
            });

            mostrarSucesso(dados.mensagem);
            carregarDados();
        } catch (e) {
            mostrarErro(e.message);
        }
    }

    async function desbloquear(id) {
        try {
            const dados = await requisicao(
                `/api/definicoes/bloquear/${id}`,
                { method: "DELETE" }
            );

            mostrarSucesso(dados.mensagem);
            carregarDados();
        } catch (e) {
            mostrarErro(e.message);
        }
    }

    return (
        <main className="sb-definicoes">
            <header className="sb-definicoes-topo">
                <div>
                    <span className="sb-definicoes-etiqueta">SMART BOOK</span>
                    <h1>Definições da conta</h1>
                    <p>Gere os teus dados pessoais e a segurança da tua conta.</p>
                </div>
            </header>

            {mensagem && <div className="sb-definicoes-sucesso">{mensagem}</div>}
            {erro && <div className="sb-definicoes-erro">{erro}</div>}
            {carregando && <p>A carregar definições...</p>}

            <section className="sb-definicoes-cartao">
                <h2>Alterar email</h2>
                <p>Confirma a tua palavra-passe para alterar o email.</p>

                <form onSubmit={alterarEmail}>
                    <label>Novo email</label>
                    <input
                        type="email"
                        value={emailNovo}
                        onChange={e => setEmailNovo(e.target.value)}
                        required
                    />

                    <label>Palavra-passe atual</label>
                    <input
                        type="password"
                        value={passwordAtual}
                        onChange={e => setPasswordAtual(e.target.value)}
                        required
                    />

                    <button type="submit">Guardar email</button>
                </form>
            </section>

            <section className="sb-definicoes-cartao">
                <h2>Alterar palavra-passe</h2>

                <form onSubmit={alterarPassword}>
                    <label>Palavra-passe atual</label>
                    <input
                        type="password"
                        value={passwordAtual}
                        onChange={e => setPasswordAtual(e.target.value)}
                        required
                    />

                    <label>Nova palavra-passe</label>
                    <input
                        type="password"
                        minLength="8"
                        value={passwordNova}
                        onChange={e => setPasswordNova(e.target.value)}
                        required
                    />

                    <button type="submit">Alterar palavra-passe</button>
                </form>
            </section>

            <section className="sb-definicoes-cartao">
                <h2>Telefone</h2>

                <form onSubmit={alterarTelefone}>
                    <label>Número de telefone</label>
                    <input
                        type="tel"
                        value={telefone}
                        onChange={e => setTelefone(e.target.value)}
                        placeholder="+244 9XX XXX XXX"
                        required
                    />

                    <button type="submit">Guardar telefone</button>
                </form>
            </section>

            <section className="sb-definicoes-cartao">
                <h2>Localização</h2>

                <form onSubmit={alterarLocalizacao}>
                    <label>Localização</label>
                    <input
                        type="text"
                        maxLength="150"
                        value={localizacao}
                        onChange={e => setLocalizacao(e.target.value)}
                        placeholder="Província, município ou cidade"
                    />

                    <button type="submit">Guardar localização</button>
                </form>
            </section>

            <section className="sb-definicoes-cartao">
                <h2>Utilizadores bloqueados</h2>
                <p>Contas que bloqueaste no SMART BOOK.</p>

                {bloqueados.length === 0 ? (
                    <p className="sb-definicoes-vazio">
                        Não tens utilizadores bloqueados.
                    </p>
                ) : (
                    <div className="sb-definicoes-lista">
                        {bloqueados.map(utilizador => (
                            <div
                                className="sb-definicoes-utilizador"
                                key={utilizador.id}
                            >
                                <div>
                                    <strong>{utilizador.nome_completo}</strong>
                                    <span>@{utilizador.username}</span>
                                </div>

                                <button
                                    type="button"
                                    className="sb-definicoes-desbloquear"
                                    onClick={() => desbloquear(utilizador.id)}
                                >
                                    Desbloquear
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </section>
        </main>
    );
}
