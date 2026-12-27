import GestorChamadas from "./GestorChamadas";
import React from "react";

import DefinicoesConta from "./DefinicoesConta";
import PainelPaginas from "./PainelPaginas";



function GravadorAudioPublicacao({ onEnviar }) {
    const [gravando, setGravando] = React.useState(false);
    const [audio, setAudio] = React.useState(null);
    const [preview, setPreview] = React.useState("");
    const gravadorRef = React.useRef(null);
    const streamRef = React.useRef(null);
    const partesRef = React.useRef([]);

    async function iniciar() {
        try {
            if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
                throw new Error("O navegador nÃ£o suporta gravaÃ§Ã£o de Ã¡udio.");
            }

            const stream = await navigator.mediaDevices.getUserMedia({
                audio: true
            });

            streamRef.current = stream;
            partesRef.current = [];

            const tipos = [
                "audio/webm;codecs=opus",
                "audio/webm",
                "audio/mp4"
            ];

            const tipo = tipos.find(t => MediaRecorder.isTypeSupported(t));

            const gravador = tipo
                ? new MediaRecorder(stream, { mimeType: tipo })
                : new MediaRecorder(stream);

            gravadorRef.current = gravador;

            gravador.ondataavailable = evento => {
                if (evento.data && evento.data.size > 0) {
                    partesRef.current.push(evento.data);
                }
            };

            gravador.onstop = () => {
                const blob = new Blob(partesRef.current, {
                    type: gravador.mimeType || "audio/webm"
                });

                if (blob.size > 10 * 1024 * 1024) {
                    alert("O Ã¡udio nÃ£o pode ultrapassar 10 MB.");
                    stream.getTracks().forEach(t => t.stop());
                    setGravando(false);
                    return;
                }

                if (blob.size > 0) {
                    setAudio(blob);
                    setPreview(URL.createObjectURL(blob));
                }

                stream.getTracks().forEach(t => t.stop());
                streamRef.current = null;
                setGravando(false);
            };

            gravador.start();
            setGravando(true);

        } catch (erro) {
            alert(erro.message || "NÃ£o foi possÃ­vel gravar o Ã¡udio.");
        }
    }

    function parar() {
        if (gravadorRef.current && gravadorRef.current.state !== "inactive") {
            gravadorRef.current.stop();
        }
    }

    function cancelar() {
        if (gravadorRef.current && gravadorRef.current.state !== "inactive") {
            gravadorRef.current.stop();
        }

        streamRef.current?.getTracks().forEach(t => t.stop());
        streamRef.current = null;

        if (preview) URL.revokeObjectURL(preview);

        setAudio(null);
        setPreview("");
        setGravando(false);
    }

    function enviar() {
        if (!audio) return;

        onEnviar({
            blob: audio,
            url: preview,
            tipo: audio.type
        });

        setAudio(null);
        setPreview("");
    }

    React.useEffect(() => {
        return () => {
            streamRef.current?.getTracks().forEach(t => t.stop());
            if (preview) URL.revokeObjectURL(preview);
        };
    }, [preview]);

    return (
        <div className="sb-audio-publicacao">
            {!gravando ? (
                <button
                    type="button"
                    className="sb-audio-gravar-btn"
                    onClick={iniciar}
                >
                    <span className="sb-audio-mic-icon">&#127908;</span>
                    <span className="sb-audio-btn-texto">
                        <strong>Gravar Ã¡udio</strong>
                        <small>Partilha a tua voz</small>
                    </span>
                    <span className="sb-audio-seta">&#8250;</span>
                </button>
            ) : (
                <div className="sb-audio-a-gravar">
                    <span className="sb-audio-pulso">
                        <span>?</span>
                    </span>
                    <span className="sb-audio-gravacao-texto">
                        <strong>A gravar Ã¡udio...</strong>
                        <small>Quando terminares, carrega em parar.</small>
                    </span>
                    <button
                        type="button"
                        className="sb-audio-parar-btn"
                        onClick={parar}
                    >
                        ? Parar
                    </button>
                </div>
            )}

            {preview && (
                <div className="sb-audio-preview-card">
                    <div className="sb-audio-preview-titulo">
                        <span>&#127911;</span>
                        <div>
                            <strong>PrÃ©-visualizaÃ§Ã£o</strong>
                            <small>Ouve antes de publicar</small>
                        </div>
                    </div>
                    <audio controls src={preview} />
                    <div className="sb-audio-preview-acoes">
                        <button
                            type="button"
                            className="sb-audio-publicar-btn"
                            onClick={enviar}
                        >
                            ? Publicar Ã¡udio
                        </button>
                        <button
                            type="button"
                            className="sb-audio-cancelar-btn"
                            onClick={cancelar}
                        >
                            Cancelar
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

import { useCallback, useEffect, useState } from "react";
import "./index.css";
import "./modulos-novos.css";
import Admin from "./admin";
import AdminLogin from "./AdminLogin";
import ModulosSociais from "./ModulosSociais";
import NegocioOportunidade from "./NegocioOportunidade";
import MercadoBisno from "./MercadoBisno";
import CasaInteligente from "./CasaInteligente";
import Grupos from "./Grupos";
import Seguidores from "./Seguidores";


  



import Stories from "./Stories";
const API_URL = (
    import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV
        ? "http://127.0.0.1:8000"
        : window.location.origin)
).replace(/\/+$/, "");

const MENU = [
    { id: "inicio", icon: "âŒ‚", label: "InÃ­cio" },
    { id: "perfil", icon: "â™™", label: "Meu perfil" },
    { id: "seguidores", icon: "â™¡", label: "Seguidores" },
    { id: "amigos", icon: "â™§", label: "Amigos" },
    { id: "grupos", icon: "â™§", label: "Grupos" },
    { id: "pedidos", icon: "â™§", label: "Pedidos de amizade" },
    { id: "videos", icon: "â–·", label: "VÃ­deos" },
    { id: "mensagens", icon: "âœ‰", label: "Mensagens" },
    { id: "notificacoes", icon: "â™§", label: "NotificaÃ§Ãµes" },
    { id: "caren", icon: "âœ³", label: "Caren IA" },
    { id: "definicoes", icon: "âš™", label: "DefiniÃ§Ãµes" },
    { id: "negocio", icon: "â–¤", label: "NegÃ³cio com Oportunidade" },
    { id: "mercado", icon: "ðŸ›", label: "Mercado do Bisno" },
    { id: "casa", icon: "âŒ‚", label: "Casa inteligente" },
];

async function lerResposta(resposta) {
    const texto = await resposta.text();

    let dados = {};

    try {
        dados = texto ? JSON.parse(texto) : {};
    } catch {
        dados = { detail: texto };
    }

    if (!resposta.ok) {
        throw new Error(
            dados.detail ||
            dados.mensagem ||
            `Erro do servidor (${resposta.status}).`
        );
    }

    return dados;
}

function obterToken() {
    return sessionStorage.getItem("smartbook-token");
}

function cabecalhosAutenticacao() {
    return {
        "Content-Type": "application/json",
        Authorization: `Bearer ${obterToken()}`,
    };
}

function iniciais(nome = "SMART BOOK") {
    return nome
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((parte) => parte[0] || "")
        .join("")
        .toUpperCase();
}

function resolverImagem(url) {
    if (!url) return "";
    if (/^https?:\/\//i.test(url) || url.startsWith("data:")) return url;
    return `${API_URL}${url.startsWith("/") ? "" : "/"}${url}`;
}

function Avatar({ nome, foto, tamanho = "" }) {
    if (foto) {
        return (
            <img
                className={`avatar ${tamanho}`}
                src={resolverImagem(foto)}
                alt={`Fotografia de ${nome || "utilizador"}`}
            />
        );
    }

    return (
        <div className={`avatar avatar-iniciais ${tamanho}`}>
            {iniciais(nome)}
        </div>
    );
}

function Marca() {
    return (
        <div className="marca">
            <div className="marca-simbolo">S</div>

            <div className="marca-nome">
                SMART<span>BOOK</span>
            </div>
        </div>
    );
}

function BotaoIcone({ children, onClick, titulo }) {
    return (
        <button
            type="button"
            className="botao-icone"
            onClick={onClick}
            title={titulo}
            aria-label={titulo}
        >
            {children}
        </button>
    );
}

function CarregarComentariosAudioPublicacao({
    publicacaoId,
    token,
    onCarregar
}) {
    React.useEffect(() => {
        let ativo = true;

        async function carregar() {
            try {
                const resposta = await fetch(
                    `${API_URL}/api/posts/${publicacaoId}/comentarios`,
                    {
                        headers: {
                            Authorization: `Bearer ${token}`
                        }
                    }
                );

                if (!resposta.ok) return;

                const dados = await resposta.json();

                const comentarios = Array.isArray(dados)
                    ? dados
                    : (dados.comentarios || []);

                if (ativo) {
                    onCarregar(comentarios);
                }
            } catch (erro) {
                console.error("Erro ao carregar comentÃ¡rios de Ã¡udio:", erro);
            }
        }

        carregar();

        return () => {
            ativo = false;
        };
    }, [publicacaoId, token]);

    return null;
}

export default function App() {
    // =====================================================
    // CONTADORES GLOBAIS DA NAVEGAÃ‡ÃƒO SMART BOOK
    // =====================================================

    const [sbContadoresGlobais, setSbContadoresGlobais] = useState({
        notificacoes: 0,
        mensagens: 0,
        videos: 0
    });

    useEffect(() => {
        let activo = true;
        let temporizador = null;

        async function atualizarContadores() {
            const token = obterToken();

            if (!token) return;

            const cabecalhos = {
                Authorization: `Bearer ${token}`
            };

            const consultar = async (rota) => {
                const resposta = await fetch(`${API_URL}${rota}`, {
                    headers: cabecalhos
                });

                if (!resposta.ok) {
                    throw new Error(`Erro ao consultar ${rota}`);
                }

                return resposta.json();
            };

            try {
                const [notificacoes, mensagens, videos] =
                    await Promise.allSettled([
                        consultar("/api/notificacoes/contagem"),
                        consultar("/api/mensagens"),
                        consultar("/api/videos")
                    ]);

                if (!activo) return;

                setSbContadoresGlobais((anteriores) => {
                    const novos = { ...anteriores };

                    if (notificacoes.status === "fulfilled") {
                        novos.notificacoes = Math.max(
                            0,
                            Number(notificacoes.value.nao_lidas || 0)
                        );
                    }

                    if (mensagens.status === "fulfilled") {
                        const conversas = mensagens.value.conversas || [];

                        novos.mensagens = conversas.reduce(
                            (total, conversa) =>
                                total + Math.max(
                                    0,
                                    Number(conversa.mensagens_nao_lidas || 0)
                                ),
                            0
                        );
                    }

                    if (videos.status === "fulfilled") {
                        const lista = videos.value.videos || [];

                        novos.videos = lista.filter((video) => {
                            if (video.ja_visualizado === false) return true;
                            if (video.visualizado === false) return true;
                            if (video.ja_visualizado === true) return false;
                            if (video.visualizado === true) return false;
                            return false;
                        }).length;
                    }

                    return novos;
                });

            } catch (erro) {
                console.error(
                    "Erro ao actualizar os contadores SMART BOOK:",
                    erro
                );
            }
        }

        atualizarContadores();

        temporizador = window.setInterval(
            atualizarContadores,
            10000
        );

        window.addEventListener(
            "smartbook:atualizar-contadores",
            atualizarContadores
        );

        return () => {
            activo = false;

            if (temporizador) {
                window.clearInterval(temporizador);
            }

            window.removeEventListener(
                "smartbook:atualizar-contadores",
                atualizarContadores
            );
        };
    }, []);

    function renderizarBadgeContador(valor) {
        const quantidade = Number(valor || 0);

        if (quantidade <= 0) return null;

        return (
            <span className="sb-badge-contador">
                {quantidade > 99 ? "99+" : quantidade}
            </span>
        );
    }

    const [utilizador, setUtilizador] = useState(null);
    const [pagina, setPagina] = useState("login");
    const [carregando, setCarregando] = useState(false);
    const [aValidarSessao, setAValidarSessao] = useState(true);
    const [admAutorizado, setAdmAutorizado] = useState(false);

    const [backendOnline, setBackendOnline] = useState(false);
    const [tema, setTema] = useState(
        localStorage.getItem("smartbook-tema") || "claro"
    );

    const [mensagem, setMensagem] = useState("");
    const [tipoMensagem, setTipoMensagem] = useState("info");
    const [mostrarSenha, setMostrarSenha] = useState(false);

    const [paginaAtual, setPaginaAtual] = useState("inicio");
    const [menuAberto, setMenuAberto] = useState(false);

    const [publicacoes, setPublicacoes] = useState([]);
    const [interacoes, setInteracoes] = useState(() => {
        try { return JSON.parse(localStorage.getItem("smartbook-interacoes") || "{}"); } catch { return {}; }
    });
    const [rascunhosComentario, setRascunhosComentario] = useState({});
    const [carregandoPublicacoes, setCarregandoPublicacoes] =
        useState(false);

    const [novoConteudo, setNovoConteudo] = useState("");
    const [imagemPublicacao, setImagemPublicacao] = useState(null);
    const [publicando, setPublicando] = useState(false);

    const [perfil, setPerfil] = useState(null);
    const [mostrarPainelPaginas, setMostrarPainelPaginas] = useState(false);
    const [perfilFormulario, setPerfilFormulario] = useState({
        biografia: "",
        localizacao: "",
        foto_url: "",
        capa_url: "",
    });

    const [aGuardarPerfil, setAGuardarPerfil] = useState(false);

    const [pesquisa, setPesquisa] = useState("");
    const [termoPesquisa, setTermoPesquisa] = useState("");

    const [notificacoes, setNotificacoes] = useState([]);

    const [carenPergunta, setCarenPergunta] = useState("");
    const [carenMensagens, setCarenMensagens] = useState([
        {
            autor: "caren",
            texto:
                "OlÃ¡! Sou a Caren, a assistente de IA do SMART BOOK. " +
                "Podemos conversar sobre ideias, tecnologia e muito mais.",
        },
    ]);

    const [aEnviarCaren, setAEnviarCaren] = useState(false);

    // =====================================================
    // TEMA
    // =====================================================

    useEffect(() => {
        document.documentElement.dataset.theme = tema;
        localStorage.setItem("smartbook-tema", tema);
    }, [tema]);

    useEffect(() => {
        localStorage.setItem("smartbook-interacoes", JSON.stringify(interacoes));
    }, [interacoes]);

    useEffect(() => {
    if (window.location.pathname === "/adm") {
        setPagina("adm-login");
    }
    }, []);

    // O backend confirma se esta sessÃ£o tem acesso ao ADM.
    useEffect(() => {
        let ativo = true;
        async function verificarAcessoAdm() {
            if (!utilizador || !obterToken()) {
                if (ativo) setAdmAutorizado(false);
                return;
            }
            try {
                const resposta = await fetch(`${API_URL}/api/adm/estado`, {
                    headers: { Authorization: `Bearer ${obterToken()}` },
                });
                if (ativo) setAdmAutorizado(resposta.ok);
            } catch {
                if (ativo) setAdmAutorizado(false);
            }
        }
        verificarAcessoAdm();
        return () => { ativo = false; };
    }, [utilizador]);

    function alternarTema() {
        setTema((atual) =>
            atual === "claro" ? "escuro" : "claro"
        );
    }

    // =====================================================
    // ESTADO DO BACKEND
    // =====================================================

    useEffect(() => {
        let ativo = true;

        async function verificarBackend() {
            try {
                const resposta = await fetch(
                    `${API_URL}/api/health`
                );

                if (ativo) {
                    setBackendOnline(resposta.ok);
                }
            } catch {
                if (ativo) {
                    setBackendOnline(false);
                }
            }
        }

        verificarBackend();

        const intervalo = setInterval(
            verificarBackend,
            15000
        );

        return () => {
            ativo = false;
            clearInterval(intervalo);
        };
    }, []);

    // =====================================================
    // MENSAGENS DE ESTADO
    // =====================================================

    const mostrarMensagem = useCallback(
        (texto, tipo = "info") => {
            setMensagem(texto);
            setTipoMensagem(tipo);
        },
        []
    );

    // =====================================================
    // VALIDAR SESSÃƒO EXISTENTE
    // =====================================================

    useEffect(() => {
        let ativo = true;

        async function validarSessao() {
            const token = obterToken();

            if (!token) {
                if (ativo) {
                    setAValidarSessao(false);
                }

                return;
            }

            try {
                const resposta = await fetch(
                    `${API_URL}/api/auth/me`,
                    {
                        headers: {
                            Authorization: `Bearer ${token}`,
                        },
                    }
                );

                if (resposta.status === 401) {
                    sessionStorage.removeItem(
                        "smartbook-token"
                    );

                    sessionStorage.removeItem(
                        "smartbook-utilizador"
                    );

                    if (ativo) {
                        setUtilizador(null);
                    }

                    return;
                }

                const dados = await lerResposta(resposta);

                const conta =
                    dados.utilizador ||
                    dados.usuario ||
                    dados;

                if (ativo) {
                    setUtilizador(conta);
                }
            } catch (erro) {
                console.error(
                    "NÃ£o foi possÃ­vel validar a sessÃ£o:",
                    erro
                );

                if (ativo) {
                    mostrarMensagem(
                        "NÃ£o foi possÃ­vel confirmar a sessÃ£o. " +
                        "Verifica a ligaÃ§Ã£o ao servidor.",
                        "erro"
                    );
                }
            } finally {
                if (ativo) {
                    setAValidarSessao(false);
                }
            }
        }

        validarSessao();

        return () => {
            ativo = false;
        };
    }, [mostrarMensagem]);

    // =====================================================
    // LOGIN E REGISTO
    // =====================================================

    async function submeterFormulario(evento) {
        evento.preventDefault();

        const formulario = evento.currentTarget;
        const dadosFormulario = new FormData(formulario);

        setCarregando(true);
        mostrarMensagem("");

        try {
            if (!backendOnline) {
                throw new Error(
                    "O servidor nÃ£o estÃ¡ disponÃ­vel neste momento."
                );
            }

            const estaNoRegisto = pagina === "registo";

            const corpo = estaNoRegisto
                ? {
                    nome_completo:
                        dadosFormulario.get("nome").trim(),

                    username:
                        dadosFormulario
                            .get("username")
                            .trim()
                            .toLowerCase(),

                    email:
                        dadosFormulario
                            .get("email")
                            .trim()
                            .toLowerCase(),

                    password:
                        dadosFormulario.get("password"),
                }
                : {
                    identificador:
                        dadosFormulario
                            .get("identificador")
                            .trim(),

                    password:
                        dadosFormulario.get("password"),
                };

            const resposta = await fetch(
                `${API_URL}/api/auth/${
                    estaNoRegisto ? "register" : "login"
                }`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify(corpo),
                }
            );

            const dados = await lerResposta(resposta);

            if (estaNoRegisto) {
                mostrarMensagem(
                    "Conta criada com sucesso. JÃ¡ podes iniciar sessÃ£o.",
                    "sucesso"
                );

                setPagina("login");
                formulario.reset();

                return;
            }

            if (!dados.access_token) {
                throw new Error(
                    "O servidor nÃ£o devolveu um token de sessÃ£o."
                );
            }

            sessionStorage.setItem(
                "smartbook-token",
                dados.access_token
            );

            

              const conta = dados.utilizador ||
              dados.usuario || null;
              const emailConta = (conta?.email || "").toLowerCase().trim();

              if (emailConta === "adm@smartbook.ao")  {
                sessionStorage.setItem("smartbook-admin-token", dados.access_token);
                window.location.replace("/adm");
                return;

                 }
              


            if (!conta) {
                const respostaConta = await fetch(
                    `${API_URL}/api/auth/me`,
                    {
                        headers: {
                            Authorization:
                                `Bearer ${dados.access_token}`,
                        },
                    }
                );

                const dadosConta =
                    await lerResposta(respostaConta);

                setUtilizador(
                    dadosConta.utilizador || dadosConta
                );
            } else {
                setUtilizador(conta);
            }

            sessionStorage.setItem(
                "smartbook-utilizador",
                JSON.stringify(conta)
            );

            setPaginaAtual("inicio");
            mostrarMensagem("");
            formulario.reset();
        } catch (erro) {
            mostrarMensagem(
                erro.message ||
                "NÃ£o foi possÃ­vel concluir a operaÃ§Ã£o.",
                "erro"
            );
        } finally {
            setCarregando(false);
        }
    }

    function terminarSessao() {
        sessionStorage.removeItem("smartbook-token");
        sessionStorage.removeItem("smartbook-utilizador");

        setUtilizador(null);
        setPerfil(null);
        setPublicacoes([]);
        setPagina("login");
        setPaginaAtual("inicio");
        setMenuAberto(false);

        mostrarMensagem(
            "SessÃ£o terminada com sucesso.",
            "sucesso"
        );
    }

    // =====================================================
    // CARREGAR PUBLICAÃ‡Ã•ES
    // =====================================================

    const carregarPublicacoes = useCallback(async () => {
        if (!utilizador || !obterToken()) {
            return;
        }

        setCarregandoPublicacoes(true);

        try {
            const resposta = await fetch(
                `${API_URL}/api/posts?limite=50`,
                {
                    headers: {
                        Authorization:
                            `Bearer ${obterToken()}`,
                    },
                }
            );

            const dados = await lerResposta(resposta);

            setPublicacoes(
                Array.isArray(dados)
                    ? dados
                    : dados.publicacoes || dados.items || []
            );
        } catch (erro) {
            mostrarMensagem(
                `NÃ£o foi possÃ­vel carregar as publicaÃ§Ãµes: ${erro.message}`,
                "erro"
            );
        } finally {
            setCarregandoPublicacoes(false);
        }
    }, [utilizador, mostrarMensagem]);

    // =====================================================
    // CARREGAR PERFIL
    // =====================================================

    const carregarPerfil = useCallback(async () => {
        if (!utilizador || !obterToken()) {
            return;
        }

        try {
            const resposta = await fetch(
                `${API_URL}/api/profile/me`,
                {
                    headers: cabecalhosAutenticacao(),
                }
            );

            const dados = await lerResposta(resposta);

            setPerfil(dados);

            setPerfilFormulario({
                biografia: dados.biografia || "",
                localizacao: dados.localizacao || "",
                foto_url: dados.foto_url || "",
                capa_url: dados.capa_url || "",
            });
        } catch (erro) {
            mostrarMensagem(
                `NÃ£o foi possÃ­vel carregar o perfil: ${erro.message}`,
                "erro"
            );
        }
    }, [utilizador, mostrarMensagem]);

    useEffect(() => {
        if (!utilizador) {
            return;
        }

        carregarPublicacoes();
        carregarPerfil();
    }, [utilizador, carregarPublicacoes, carregarPerfil]);

    // =====================================================
    // CRIAR PUBLICAÃ‡ÃƒO
    // =====================================================

    async function criarPublicacao(evento) {
        evento.preventDefault();

        const conteudo = novoConteudo.trim();

        if (!conteudo && !imagemPublicacao) {
            mostrarMensagem(
                "Escreve alguma coisa ou escolhe uma fotografia.",
                "erro"
            );
            return;
        }

        setPublicando(true);

        try {
            let resposta;

            if (imagemPublicacao) {
                const formulario = new FormData();
                formulario.append("conteudo", conteudo);
                formulario.append("ficheiro", imagemPublicacao);

                const cabecalhos = { ...cabecalhosAutenticacao() };

                delete cabecalhos["Content-Type"];
                delete cabecalhos["content-type"];

                resposta = await fetch(
                    `${API_URL}/api/posts/com-imagem`,
                    {
                        method: "POST",
                        headers: cabecalhos,
                        body: formulario,
                    }
                );
            } else {
                resposta = await fetch(
                    `${API_URL}/api/posts`,
                    {
                        method: "POST",
                        headers: cabecalhosAutenticacao(),
                        body: JSON.stringify({ conteudo }),
                    }
                );
            }

            await lerResposta(resposta);

            setNovoConteudo("");
            setImagemPublicacao(null);

            const campoImagem = document.getElementById("imagem-publicacao-upload");
            if (campoImagem) campoImagem.value = "";

            mostrarMensagem(
                "Publicação criada com sucesso.",
                "sucesso"
            );

            await carregarPublicacoes();

        } catch (erro) {
            mostrarMensagem(
                `Não foi possível publicar: ${erro.message}`,
                "erro"
            );
        } finally {
            setPublicando(false);
        }
    }

    // =====================================================
    // APAGAR PUBLICAÃ‡ÃƒO
    // =====================================================

    async function apagarPublicacao(id) {
        const confirmar = window.confirm(
            "Queres mesmo apagar esta publicaÃ§Ã£o?"
        );

        if (!confirmar) {
            return;
        }

        try {
            const resposta = await fetch(
                `${API_URL}/api/posts/${id}`,
                {
                    method: "DELETE",
                    headers: cabecalhosAutenticacao(),
                }
            );

            await lerResposta(resposta);

            await carregarPublicacoes();

            mostrarMensagem(
                "PublicaÃ§Ã£o removida.",
                "sucesso"
            );
        } catch (erro) {
            mostrarMensagem(
                `NÃ£o foi possÃ­vel apagar a publicaÃ§Ã£o: ${erro.message}`,
                "erro"
            );
        }
    }

    // =====================================================
    // CARREGAR FOTOGRAFIA DE PERFIL OU CAPA
    // =====================================================

    async function carregarImagemPerfil(evento, tipo) {
        const ficheiro = evento.target.files?.[0];
        if (!ficheiro) return;
        if (!ficheiro.type.startsWith("image/")) {
            mostrarMensagem("Escolhe um ficheiro de imagem vÃ¡lido.", "erro");
            evento.target.value = "";
            return;
        }
        if (ficheiro.size > 5 * 1024 * 1024) {
            mostrarMensagem("A imagem nÃ£o pode ultrapassar 5 MB.", "erro");
            evento.target.value = "";
            return;
        }
        const formulario = new FormData();
        formulario.append("tipo", tipo);
        formulario.append("ficheiro", ficheiro);
        setAGuardarPerfil(true);
        try {
            const resposta = await fetch(`${API_URL}/api/profile/me/imagem`, {
                method: "POST",
                headers: { Authorization: `Bearer ${obterToken()}` },
                body: formulario,
            });
            const dados = await lerResposta(resposta);
            const perfilAtualizado = dados.perfil || dados;
            setPerfil((atual) => ({ ...(atual || {}), ...perfilAtualizado }));
            setPerfilFormulario((atual) => ({
                ...atual,
                foto_url: dados.foto_url || perfilAtualizado.foto_url || atual.foto_url,
                capa_url: dados.capa_url || perfilAtualizado.capa_url || atual.capa_url,
            }));
            mostrarMensagem(tipo === "capa" ? "Fotografia de capa atualizada." : "Fotografia de perfil atualizada.", "sucesso");
            await carregarPerfil();
        } catch (erro) {
            mostrarMensagem(`NÃ£o foi possÃ­vel carregar a imagem: ${erro.message}. Confirma se o backend tem o endpoint /api/profile/me/imagem.`, "erro");
        } finally {
            setAGuardarPerfil(false);
            evento.target.value = "";
        }
    }

    // =====================================================
    // ATUALIZAR PERFIL
    // =====================================================

    async function guardarPerfil(evento) {
        evento.preventDefault();

        setAGuardarPerfil(true);

        try {
            const resposta = await fetch(
                `${API_URL}/api/profile/me`,
                {
                    method: "PUT",
                    headers: cabecalhosAutenticacao(),
                    body: JSON.stringify({
                        biografia:
                            perfilFormulario.biografia.trim() || null,

                        localizacao:
                            perfilFormulario.localizacao.trim() || null,

                        foto_url:
                            perfilFormulario.foto_url.trim() || null,

                        capa_url:
                            perfilFormulario.capa_url.trim() || null,
                    }),
                }
            );

            const dados = await lerResposta(resposta);

            const perfilAtualizado = dados.perfil || dados;
            setPerfil((atual) => ({ ...(atual || {}), ...perfilAtualizado }));
            setPerfilFormulario((atual) => ({
                ...atual,
                biografia: perfilAtualizado.biografia ?? atual.biografia,
                localizacao: perfilAtualizado.localizacao ?? atual.localizacao,
                foto_url: perfilAtualizado.foto_url ?? atual.foto_url,
                capa_url: perfilAtualizado.capa_url ?? atual.capa_url,
            }));

            mostrarMensagem(
                "Perfil atualizado com sucesso.",
                "sucesso"
            );
        } catch (erro) {
            mostrarMensagem(
                `NÃ£o foi possÃ­vel guardar o perfil: ${erro.message}`,
                "erro"
            );
        } finally {
            setAGuardarPerfil(false);
        }
    }

    // =====================================================
    // NAVEGAÃ‡ÃƒO
    // =====================================================

    function navegar(id) {
        setPaginaAtual(id);
        setMenuAberto(false);
        setMensagem("");
    }

    function iniciarPesquisa(evento) {
        evento.preventDefault();

        setTermoPesquisa(pesquisa.trim());
        navegar("pesquisa");
    }

    // =====================================================
    // CAREN
    // =====================================================

    async function enviarPerguntaCaren(evento) {
        evento.preventDefault();
        const pergunta = carenPergunta.trim();
        if (!pergunta || aEnviarCaren) return;

        const historico = carenMensagens
            .filter((item) => item && typeof item.texto === "string" && item.texto.trim())
            .slice(-20)
            .map((item) => ({
                role: item.autor === "utilizador" ? "user" : "assistant",
                content: item.texto,
            }));

        setCarenMensagens((atuais) => [...atuais, { autor: "utilizador", texto: pergunta }]);
        setCarenPergunta("");
        setAEnviarCaren(true);

        try {
            const resposta = await fetch(`${API_URL}/api/caren/chat`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${obterToken()}`,
                },
                body: JSON.stringify({ mensagem: pergunta, historico }),
            });
            const texto = await resposta.text();
            let dados = {};
            try { dados = texto ? JSON.parse(texto) : {}; } catch { dados = { detail: texto }; }
            if (!resposta.ok) throw new Error(dados.detail || `Erro da Caren (${resposta.status}).`);
            setCarenMensagens((atuais) => [...atuais, {
                autor: "caren",
                texto: dados.resposta || "NÃ£o recebi uma resposta vÃ¡lida da Caren.",
            }]);
        } catch (erro) {
            setCarenMensagens((atuais) => [...atuais, {
                autor: "caren",
                texto: `NÃ£o consegui responder: ${erro.message || "verifica a ligaÃ§Ã£o ao backend e a configuraÃ§Ã£o da OpenRouter."}`,
            }]);
        } finally {
            setAEnviarCaren(false);
        }
    }

   
// =====================================================
// ÃREA ADMINISTRATIVA INDEPENDENTE
// =====================================================

if (
    window.location.pathname === "/adm" ||
    window.location.pathname.startsWith("/adm/")
) {
    if (sessionStorage.getItem("smartbook-admin-token")) {
        return <Admin />;
    }

    return <AdminLogin 
    onLogin={() => 
        window.location.reload()}
        onVoltar={() => window.location.href =
    "/"}
    />;
}

// =====================================================
// CARREGAMENTO INICIAL
// =====================================================

if (aValidarSessao) {
    return (
        <div className="ecrÃ£-carregamento">
            <div className="carregamento-logo">S</div>
            <h1>SMART BOOK</h1>
            <p>A preparar o teu espaÃ§o...</p>
        </div>
    );
}

    // =====================================================
    // LOGIN E REGISTO
    // =====================================================

    if (!utilizador) {
        return (
            <main className="autenticacao">
                <header className="auth-topo">
                    <Marca />

                    <div className="auth-acoes">
                        <span
                            className={
                                backendOnline
                                    ? "estado-api online"
                                    : "estado-api offline"
                            }
                        >
                            <span className="estado-ponto" />

                            {backendOnline
                                ? "Servidor online"
                                : "Servidor indisponÃ­vel"}
                        </span>

                        <BotaoIcone
                            titulo="Alternar tema"
                            onClick={alternarTema}
                        >
                            {tema === "claro" ? "â˜¾" : "â˜€"}
                        </BotaoIcone>
                    </div>
                </header>

                <div className="auth-conteudo">
                    <section className="auth-apresentacao">
                        <span className="etiqueta">
                            O TEU MUNDO DIGITAL
                        </span>

                        <h1>
                            Pessoas reais.
                            <br />
                            <span>ConexÃµes verdadeiras.</span>
                        </h1>

                        <p>
                            Partilha os teus momentos, encontra
                            pessoas, conversa com os teus amigos
                            e descobre novas ideias com a Caren.
                        </p>

                        <div className="auth-beneficios">
                            <div>
                                <span>01</span>
                                <div>
                                    <strong>Partilha momentos</strong>
                                    <p>PublicaÃ§Ãµes e vÃ­deos.</p>
                                </div>
                            </div>

                            <div>
                                <span>02</span>
                                <div>
                                    <strong>Cria conexÃµes</strong>
                                    <p>Amigos e mensagens.</p>
                                </div>
                            </div>

                            <div>
                                <span>03</span>
                                <div>
                                    <strong>Conhece a Caren</strong>
                                    <p>InteligÃªncia artificial integrada.</p>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section className="auth-cartao">
                        <div className="auth-cartao-topo">
                            <div className="auth-icone">
                                {pagina === "login" ? "â†—" : "+"}
                            </div>

                            <h2>
                                {pagina === "login"
                                    ? "Bem-vindo de volta"
                                    : "Cria a tua conta"}
                            </h2>

                            <p>
                                {pagina === "login"
                                    ? "Entra no teu espaÃ§o."
                                    : "Junta-te Ã  comunidade SMART BOOK."}
                            </p>
                        </div>

                        <div className="auth-abas">
                            <button
                                type="button"
                                className={
                                    pagina === "login"
                                        ? "auth-aba ativa"
                                        : "auth-aba"
                                }
                                onClick={() => {
                                    setPagina("login");
                                    mostrarMensagem("");
                                }}
                            >
                                Iniciar sessÃ£o
                            </button>

                            <button
                                type="button"
                                className={
                                    pagina === "registo"
                                        ? "auth-aba ativa"
                                        : "auth-aba"
                                }
                                onClick={() => {
                                    setPagina("registo");
                                    mostrarMensagem("");
                                }}
                            >
                                Criar conta
                            </button>
                        </div>

                        <form
                            className="auth-formulario"
                            onSubmit={submeterFormulario}
                        >
                            {pagina === "registo" && (
                                <>
                                    <label>
                                        Nome completo

                                        <input
                                            name="nome"
                                            type="text"
                                            placeholder="O teu nome completo"
                                            minLength={2}
                                            maxLength={120}
                                            required
                                        />
                                    </label>

                                    <label>
                                        Nome de utilizador

                                        <input
                                            name="username"
                                            type="text"
                                            placeholder="ex.: cristiano_manzo"
                                            minLength={3}
                                            maxLength={30}
                                            pattern="[a-zA-Z0-9_.]+"
                                            required
                                        />
                                    </label>
                                </>
                            )}

                            {pagina === "login" && (
                                <label>
                                    Email ou nome de utilizador

                                    <input
                                        name="identificador"
                                        type="text"
                                        placeholder="Email ou username"
                                        autoComplete="username"
                                        required
                                    />
                                </label>
                            )}

                            {pagina === "registo" && (
                                <label>
                                    Email

                                    <input
                                        name="email"
                                        type="email"
                                        placeholder="teu@email.com"
                                        autoComplete="email"
                                        required
                                    />
                                </label>
                            )}

                            <label>
                                Palavra-passe

                                <div className="campo-password">
                                    <input
                                        name="password"
                                        type={
                                            mostrarSenha
                                                ? "text"
                                                : "password"
                                        }
                                        placeholder="MÃ­nimo de 8 caracteres"
                                        minLength={8}
                                        autoComplete={
                                            pagina === "login"
                                                ? "current-password"
                                                : "new-password"
                                        }
                                        required
                                    />

                                    <button
                                        type="button"
                                        onClick={() =>
                                            setMostrarSenha(!mostrarSenha)
                                        }
                                    >
                                        {mostrarSenha
                                            ? "Ocultar"
                                            : "Mostrar"}
                                    </button>
                                </div>
                            </label>

                            {pagina === "registo" && (
                                <label className="auth-termos">
                                    <input type="checkbox" required />

                                    <span>
                                        Aceito os termos e a polÃ­tica
                                        de privacidade.
                                    </span>
                                </label>
                            )}

                            {mensagem && (
                                <div
                                    className={`alerta ${tipoMensagem}`}
                                    role="status"
                                >
                                    {mensagem}
                                </div>
                            )}

                            <button
                                type="submit"
                                className="botao-principal"
                                disabled={carregando}
                            >
                                {carregando
                                    ? "A processar..."
                                    : pagina === "login"
                                        ? "Iniciar sessÃ£o"
                                        : "Criar a minha conta"}

                                <span>â†’</span>
                            </button>
                        </form>

                        <p className="auth-rodape">
                            {pagina === "login"
                                ? "Ainda nÃ£o tens uma conta?"
                                : "JÃ¡ tens uma conta?"}

                            <button
                                type="button"
                                onClick={() => {
                                    setPagina(
                                        pagina === "login"
                                            ? "registo"
                                            : "login"
                                    );

                                    mostrarMensagem("");
                                }}
                            >
                                {pagina === "login"
                                    ? "Regista-te"
                                    : "Inicia sessÃ£o"}
                            </button>
                        </p>
                    </section>
                </div>

                <footer className="auth-footer">
                    <span>
                        Â© {new Date().getFullYear()} SMART BOOK
                    </span>

                    <span>
                        Criado por Cristiano Manzo
                    </span>

                    <span>Conecta-te ao mundo.</span>
                </footer>
            </main>
        );
    }

    // =====================================================
    // ÃREA AUTENTICADA
    // =====================================================

    const nomeUtilizador =
        utilizador.nome_completo ||
        utilizador.username ||
        "Utilizador";

    function tituloPagina() {
        const item = MENU.find(
            (entrada) => entrada.id === paginaAtual
        );

        if (item) {
            return item.label;
        }

        if (paginaAtual === "pesquisa") {
            return "Pesquisa";
        }

        if (paginaAtual === "administracao") {
            return "AdministraÃ§Ã£o";
        }

        return "SMART BOOK";
    }

    // InteraÃ§Ãµes provisÃ³rias no frontend. A persistÃªncia central serÃ¡ ligada ao backend na etapa seguinte.
    function alternarGosto(publicacaoId) {
        const chave = String(publicacaoId);
        const username = utilizador?.username || "visitante";
        setInteracoes((atuais) => {
            const post = atuais[chave] || { gostos: [], comentarios: [] };
            const gostos = post.gostos || [];
            const novosGostos = gostos.includes(username)
                ? gostos.filter((u) => u !== username)
                : [...gostos, username];
            return { ...atuais, [chave]: { ...post, gostos: novosGostos, comentarios: post.comentarios || [] } };
        });
    }

    function adicionarComentario(evento, publicacaoId) {
        evento.preventDefault();
        const texto = (rascunhosComentario[publicacaoId] || "").trim();
        if (!texto) return;
        setInteracoes((atuais) => {
            const chave = String(publicacaoId);
            const post = atuais[chave] || { gostos: [], comentarios: [] };
            return { ...atuais, [chave]: { ...post, gostos: post.gostos || [], comentarios: [...(post.comentarios || []), { autor: nomeUtilizador, username: utilizador?.username || "utilizador", texto, data: new Date().toISOString() }] } };
        });
        setRascunhosComentario((atuais) => ({ ...atuais, [publicacaoId]: "" }));
    }
    
    async function adicionarComentarioAudio(publicacaoId, audio) {
        if (!audio || !audio.blob) {
            alert("NÃ£o foi possÃ­vel obter o Ã¡udio.");
            return;
        }

        try {
            const form = new FormData();
            form.append("ficheiro_audio", audio.blob, "comentario.webm");

            const resposta = await fetch(
                `${API_URL}/api/posts/${publicacaoId}/comentarios`,
                {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${obterToken()}`
                    },
                    body: form
                }
            );

            const dados = await resposta.json();

            if (!resposta.ok) {
                throw new Error(
                    dados.detail || dados.mensagem ||
                    "NÃ£o foi possÃ­vel publicar o Ã¡udio."
                );
            }

            const carregamento = await fetch(
                `${API_URL}/api/posts/${publicacaoId}/comentarios`,
                {
                    headers: {
                        Authorization: `Bearer ${obterToken()}`
                    }
                }
            );

            if (!carregamento.ok) {
                throw new Error("Ãudio publicado, mas nÃ£o foi possÃ­vel atualizar os comentÃ¡rios.");
            }

            const resultado = await carregamento.json();
            const comentarios = Array.isArray(resultado)
                ? resultado
                : (resultado.comentarios || []);

            setInteracoes((atuais) => {
                const chave = String(publicacaoId);
                const post = atuais[chave] || {
                    gostos: [],
                    comentarios: []
                };

                const comentariosLocais = (
                    post.comentarios || []
                ).filter(c => !c.audio_url);

                return {
                    ...atuais,
                    [chave]: {
                        ...post,
                        gostos: post.gostos || [],
                        comentarios: [
                            ...comentariosLocais,
                            ...comentarios
                        ]
                    }
                };
            });

        } catch (erro) {
            console.error("Erro ao enviar comentÃ¡rio de Ã¡udio:", erro);
            alert(erro.message || "Erro ao enviar o Ã¡udio.");
        }
    }





    function renderizarInteracoes(publicacao) {
        const dados = interacoes[String(publicacao.id)] || { gostos: [], comentarios: [] };
        const username = utilizador?.username || "visitante";
        const gostou = (dados.gostos || []).includes(username);
        return (
            
            <div className="sb-interacoes">
<CarregarComentariosAudioPublicacao
                publicacaoId={publicacao.id}
                token={obterToken()}
                onCarregar={(comentarios) => {
                    setInteracoes((atuais) => {
                        const chave = String(publicacao.id);
                        const post = atuais[chave] || {
                            gostos: [],
                            comentarios: []
                        };

                        const comentariosLocais = (
                            post.comentarios || []
                        ).filter(c => !c.audio_url);

                        return {
                            ...atuais,
                            [chave]: {
                                ...post,
                                gostos: post.gostos || [],
                                comentarios: [
                                    ...comentariosLocais,
                                    ...comentarios
                                ]
                            }
                        };
                    });
                }}
            />
                <div className="sb-interacao-acoes">
                    <button type="button" className={gostou ? "sb-like ativo" : "sb-like"} onClick={() => alternarGosto(publicacao.id)}>â™¥ {gostou ? "Gostaste" : "Gosto"} Â· {(dados.gostos || []).length}</button>
                    <span>ðŸ’¬ {(dados.comentarios || []).length} comentÃ¡rio(s)</span>
                </div>
                {(dados.comentarios || []).map((comentario, i) => (
                    <div className="sb-comentario" key={`${publicacao.id}-${i}`}>
                        <strong>{comentario.autor} <small>@{comentario.username}</small></strong>
                        {comentario.texto && <p>{comentario.texto}</p>}
                        {comentario.audio_url && (
                            <audio
                                controls
                                preload="metadata"
                                src={resolverImagem(comentario.audio_url)}
                            />
                        )}
                    </div>
                ))}
                <form className="sb-comentar-form" onSubmit={(e) => adicionarComentario(e, publicacao.id)}>
                    <input value={rascunhosComentario[publicacao.id] || ""} onChange={(e) => setRascunhosComentario((a) => ({ ...a, [publicacao.id]: e.target.value }))} placeholder="Escreve um comentÃ¡rio..." maxLength={1000} />
                    <button type="submit" disabled={!(rascunhosComentario[publicacao.id] || "").trim()}>Comentar</button>
                </form>
                <GravadorAudioPublicacao
                    onEnviar={(audio) =>
                        adicionarComentarioAudio(publicacao.id, audio)
                    }
                />

                
            </div>
        );
    }

    function renderizarInicio() {
        return (
            <div className="colunas-inicio">
                <section className="feed-coluna">
                    <Stories />

                    <form
                        className="criador-publicacao"
                        onSubmit={criarPublicacao}
                    >
                        <div className="criador-topo">
                            <Avatar
                                nome={nomeUtilizador}
                                foto={perfil?.foto_url}
                            />

                            <textarea
                                value={novoConteudo}
                                onChange={(evento) =>
                                    setNovoConteudo(evento.target.value)
                                }
                                placeholder="Em que estÃ¡s a pensar?"
                                maxLength={2000}
                                rows={3}
                            />
                        </div>

                        <div className="criador-acoes">
                            <div className="criador-tipos">
                                <label
    htmlFor="imagem-publicacao-upload"
    className="botao-secundario"
    style={{ cursor: "pointer" }}
>
    ▧ Fotografia
</label>

<input
    id="imagem-publicacao-upload"
    type="file"
    accept="image/jpeg,image/png,image/webp"
    hidden
    onChange={(evento) => {
        const ficheiro = evento.target.files?.[0];

        if (!ficheiro) return;

        const tiposPermitidos = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!tiposPermitidos.includes(ficheiro.type)) {
            mostrarMensagem(
                "Escolhe uma imagem JPG, PNG ou WEBP.",
                "erro"
            );
            evento.target.value = "";
            return;
        }

        if (ficheiro.size > 10 * 1024 * 1024) {
            mostrarMensagem(
                "A imagem não pode ultrapassar 10 MB.",
                "erro"
            );
            evento.target.value = "";
            return;
        }

        setImagemPublicacao(ficheiro);
    }}
/>

{imagemPublicacao && (
    <div className="imagem-publicacao-selecionada">
        <span>{imagemPublicacao.name}</span>

        <button
            type="button"
            onClick={() => {
                setImagemPublicacao(null);
                const campo = document.getElementById("imagem-publicacao-upload");
                if (campo) campo.value = "";
            }}
        >
            Remover fotografia
        </button>
    </div>
)}

                                <button
                                    type="button"
                                    onClick={() => navegar("videos")}
                                >
                                    â–· VÃ­deo
                                </button>
                            </div>

                            <button
                                className="botao-publicar"
                                type="submit"
                                disabled={publicando || (!novoConteudo.trim() && !imagemPublicacao)}
                            >
                                {publicando
                                    ? "A publicar..."
                                    : "Publicar"}
                            </button>
                        </div>
                    </form>

                    {mensagem && (
                        <div
                            className={`alerta ${tipoMensagem}`}
                            role="status"
                        >
                            {mensagem}
                        </div>
                    )}

                    <div className="feed-cabecalho">
                        <div>
                            <h3>O teu feed</h3>
                            <p>PublicaÃ§Ãµes da comunidade.</p>
                        </div>

                        <button
                            type="button"
                            className="botao-texto"
                            onClick={carregarPublicacoes}
                        >
                            Atualizar â†»
                        </button>
                    </div>

                    {carregandoPublicacoes ? (
                        <div className="cartao-vazio">
                            <div className="carregamento-logo pequeno">
                                S
                            </div>

                            <p>A carregar publicaÃ§Ãµes...</p>
                        </div>
                    ) : publicacoes.length === 0 ? (
                        <div className="cartao-vazio">
                            <div className="vazio-icone">â—ˆ</div>

                            <h3>O teu feed estÃ¡ vazio</h3>

                            <p>
                                Quando existirem publicaÃ§Ãµes,
                                aparecerÃ£o aqui.
                            </p>
                        </div>
                    ) : (
                        <div className="lista-publicacoes">
                            {publicacoes.map((publicacao) => (
                                <article
                                    className="publicacao"
                                    key={publicacao.id}
                                >
                                    <div className="publicacao-topo">
                                        <Avatar
                                            nome={
                                                publicacao.autor_nome
                                            }
                                        />

                                        <div className="publicacao-autor">
                                            <strong>
                                                {publicacao.autor_nome ||
                                                    "Utilizador"}
                                            </strong>

                                            <span>
                                                @
                                                {publicacao.autor_username ||
                                                    "utilizador"}
                                            </span>

                                            <time>
                                                {publicacao.data_criacao
                                                    ? new Date(
                                                        publicacao.data_criacao
                                                    ).toLocaleString("pt-PT")
                                                    : ""}
                                            </time>
                                        </div>
                                         {String(publicacao.autor_id) === String(utilizador.id) && (
                                                 <button
                                                 type="button"
                                               className="botao-apagar-publicacao"
                                                  title="Apagar publicaÃ§Ã£o"
                                                 onClick={() => apagarPublicacao(publicacao.id)}
                                                 >
                                               ðŸ—‘ï¸ Apagar
                                                 </button>
                                                )}
                                       
                                        
                                    </div>

                                    <div className="publicacao-conteudo">
                                        {publicacao.conteudo}
                                    </div>

                                    <div className="publicacao-rodape">
                                        <span>
                                            PublicaÃ§Ã£o SMART BOOK
                                        </span>

                                        <span>â—†</span>
                                    </div>

                                    {renderizarInteracoes(publicacao)}
                                </article>
                            ))}
                        </div>
                    )}
                </section>

                
            </div>
        );
    }

    function renderizarPerfil() {
        if (mostrarPainelPaginas) {
            return (
                <PainelPaginas
                    onVoltar={() => setMostrarPainelPaginas(false)}
                />
            );
        }
        return (
            <div className="pagina-conteudo">
                <section className="perfil-cabecalho">
                    <div
                        className="perfil-capa"
                        style={
                            perfil?.capa_url
                                ? {
                                    backgroundImage:
                                        `url("${resolverImagem(perfil.capa_url)}")`,
                                }
                                : {}
                        }
                    >
                        <span>O TEU ESPAÃ‡O PESSOAL</span>
                    </div>

                    <div className="perfil-identidade">
                        <Avatar
                            nome={nomeUtilizador}
                            foto={perfil?.foto_url}
                            tamanho="avatar-perfil"
                        />

                        <div>
                            <h2>{nomeUtilizador}</h2>

                            <p>@{utilizador.username}</p>

                            <span>
                                {perfil?.localizacao ||
                                    "Adiciona a tua localizaÃ§Ã£o"}
                            </span>
                        </div>

                        <button
                            type="button"
                            className="botao-secundario"
                            onClick={() => navegar("definicoes")}
                        >
                            Editar perfil
                        </button>
                    </div>

                    <div className="perfil-imagens-acoes">
                        <label
                            htmlFor="foto-capa-upload"
                            className="botao-secundario"
                        >
                            Alterar fotografia de capa
                        </label>

                        <input
                            id="foto-capa-upload"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            hidden
                            disabled={aGuardarPerfil}
                            onChange={(evento) =>
                                carregarImagemPerfil(evento, "capa")
                            }
                        />

                        <label
                            htmlFor="foto-perfil-upload"
                            className="botao-secundario"
                        >
                            Alterar fotografia de perfil
                        </label>

                        <input
                            id="foto-perfil-upload"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            hidden
                            disabled={aGuardarPerfil}
                            onChange={(evento) =>
                                carregarImagemPerfil(evento, "perfil")
                            }
                        />

                        {aGuardarPerfil && (
                            <span>A carregar imagem...</span>
                        )}
                    </div>

                    <div className="perfil-privatizar">
                        <button
                            type="button"
                            className="botao-secundario"
                            onClick={() => setMostrarPainelPaginas(true)}
                        >
                            Privatizar conta
                        </button>
                    </div>

                    <div className="perfil-biografia">
                        {perfil?.biografia ||
                            "Ainda nÃ£o adicionaste uma biografia."}
                    </div>
                </section>

                <div className="cartao-branco perfil-detalhes">
                    <div className="secao-titulo">
                        <div>
                            <h3>InformaÃ§Ãµes pessoais</h3>

                            <p>
                                InformaÃ§Ãµes que identificam o teu perfil.
                            </p>
                        </div>
                    </div>

                    <div className="perfil-dados">
                        <div>
                            <span>Nome completo</span>
                            <strong>{nomeUtilizador}</strong>
                        </div>

                        <div>
                            <span>Nome de utilizador</span>
                            <strong>@{utilizador.username}</strong>
                        </div>

                        <div>
                            <span>LocalizaÃ§Ã£o</span>
                            <strong>
                                {perfil?.localizacao || "NÃ£o indicada"}
                            </strong>
                        </div>

                        <div>
                            <span>Membro desde</span>
                            <strong>
                                {perfil?.data_registo
                                    ? new Date(
                                        perfil.data_registo
                                    ).toLocaleDateString("pt-PT")
                                    : "SMART BOOK"}
                            </strong>
                        </div>
                    </div>
                </div>

                <div className="secao-titulo perfil-feed-titulo">
                    <div>
                        <h3>As minhas publicaÃ§Ãµes</h3>

                        <p>
                            As publicaÃ§Ãµes que criaste na plataforma.
                        </p>
                    </div>

                    <button
                        type="button"
                        className="botao-texto"
                        onClick={() => navegar("inicio")}
                    >
                        Voltar ao feed â†’
                    </button>
                </div>

                <div className="lista-publicacoes">
                    {publicacoes
                        .filter(
                            (post) =>
                                post.autor_id === utilizador.id
                        )
                        .map((post) => (
                            <article
                                className="publicacao"
                                key={post.id}
                            >
                                <div className="publicacao-topo">
                                    <Avatar
                                        nome={nomeUtilizador}
                                        foto={perfil?.foto_url}
                                    />

                                    <div className="publicacao-autor">
                                        <strong>{nomeUtilizador}</strong>
                                        <span>@{utilizador.username}</span>
                                    </div>
                                </div>

                                <div className="publicacao-conteudo">
                                    {post.conteudo}
                                </div>
                                {renderizarInteracoes(post)}
                            </article>
                        ))}
                </div>
            </div>
        );
    }

    function renderizarPesquisa() {
        const termo = termoPesquisa.toLowerCase();

        const resultados = publicacoes.filter((post) => {
            const conteudo = (
                post.conteudo || ""
            ).toLowerCase();

            const autor = (
                post.autor_nome || ""
            ).toLowerCase();

            const username = (
                post.autor_username || ""
            ).toLowerCase();

            return (
                conteudo.includes(termo) ||
                autor.includes(termo) ||
                username.includes(termo)
            );
        });

        return (
            <div className="pagina-conteudo">
                <div className="secao-titulo">
                    <div>
                        <h2>Pesquisa</h2>

                        <p>
                            Procura publicaÃ§Ãµes no feed disponÃ­vel.
                        </p>
                    </div>
                </div>

                <form
                    className="pesquisa-grande"
                    onSubmit={iniciarPesquisa}
                >
                    <input
                        value={pesquisa}
                        onChange={(evento) =>
                            setPesquisa(evento.target.value)
                        }
                        placeholder="Pesquisar publicaÃ§Ãµes..."
                    />

                    <button
                        className="botao-principal"
                        type="submit"
                    >
                        Pesquisar
                    </button>
                </form>

                <div className="lista-publicacoes">
                    {termoPesquisa && resultados.length === 0 && (
                        <div className="cartao-vazio">
                            <h3>NÃ£o encontrÃ¡mos resultados</h3>

                            <p>
                                Tenta pesquisar com outras palavras.
                            </p>
                        </div>
                    )}

                    {resultados.map((post) => (
                        <article
                            className="publicacao"
                            key={post.id}
                        >
                            <div className="publicacao-topo">
                                <Avatar
                                    nome={post.autor_nome}
                                />

                                <div className="publicacao-autor">
                                    <strong>{post.autor_nome}</strong>
                                    <span>
                                        @{post.autor_username}
                                    </span>
                                </div>
                            </div>

                            <div className="publicacao-conteudo">
                                {post.conteudo}
                            </div>
                            {renderizarInteracoes(post)}
                        </article>
                    ))}
                </div>
            </div>
        );
    }

    function renderizarDefinicoes() {
        return <DefinicoesConta />;
    }

    function renderizarCaren() {
        return (
            <div className="pagina-conteudo caren-pagina">
                <div className="caren-cabecalho">
                    <div className="caren-simbolo grande">âœ³</div>

                    <span className="subtitulo">
                        INTELIGÃŠNCIA ARTIFICIAL
                    </span>

                    <h2>OlÃ¡, sou a Caren.</h2>

                    <p>
                        A tua assistente dentro do SMART BOOK.
                    </p>
                </div>

                <section className="caren-chat">
                    <div className="caren-chat-cabecalho">
                        <div className="caren-simbolo">âœ³</div>

                        <div>
                            <strong>Caren IA</strong>
                            <span>
                                Interface de conversa
                            </span>
                        </div>
                    </div>

                    <div className="caren-mensagens">
                        {carenMensagens.map(
                            (mensagemCaren, indice) => (
                                <div
                                    key={indice}
                                    className={
                                        mensagemCaren.autor === "utilizador"
                                            ? "mensagem-chat minha"
                                            : "mensagem-chat"
                                    }
                                >
                                    <div className="mensagem-chat-conteudo">
                                        {mensagemCaren.texto}
                                    </div>
                                </div>
                            )
                        )}

                        {aEnviarCaren && (
                            <div className="mensagem-chat">
                                <div className="mensagem-chat-conteudo">
                                    A preparar resposta...
                                </div>
                            </div>
                        )}
                    </div>

                    <form
                        className="caren-formulario"
                        onSubmit={enviarPerguntaCaren}
                    >
                        <input
                            value={carenPergunta}
                            onChange={(evento) =>
                                setCarenPergunta(evento.target.value)
                            }
                            placeholder="Escreve uma mensagem..."
                            maxLength={4000}
                        />

                        <button
                            type="submit"
                            className="botao-principal"
                            disabled={
                                aEnviarCaren ||
                                !carenPergunta.trim()
                            }
                        >
                            Enviar â†’
                        </button>
                    </form>

                </section>
            </div>
        );
    }

    function renderizarModuloPreparado(id) {
        const conteudos = {
            amigos: {
                icon: "â™§",
                titulo: "Os teus amigos",
                descricao:
                    "Descobre pessoas e constrÃ³i a tua rede de contactos.",
                funcionalidades: [
                    "Lista de amigos",
                    "Pesquisa de utilizadores",
                    "Perfis pÃºblicos",
                    "GestÃ£o de amizades",
                ],
            },

            pedidos: {
                icon: "â™§",
                titulo: "Pedidos de amizade",
                descricao:
                    "Gere os pedidos de amizade enviados e recebidos.",
                funcionalidades: [
                    "Pedidos recebidos",
                    "Aceitar pedidos",
                    "Recusar pedidos",
                    "Pedidos enviados",
                ],
            },

            videos: {
                icon: "â–·",
                titulo: "VÃ­deos",
                descricao:
                    "Um espaÃ§o dedicado a vÃ­deos da comunidade.",
                funcionalidades: [
                    "Publicar vÃ­deos",
                    "Reproduzir vÃ­deos",
                    "Gostos e comentÃ¡rios",
                    "Partilhar conteÃºdos",
                ],
            },

            mensagens: {
                icon: "âœ‰",
                titulo: "Mensagens",
                descricao:
                    "O teu espaÃ§o para conversas privadas.",
                funcionalidades: [
                    "Conversas privadas",
                    "Lista de contactos",
                    "HistÃ³rico de mensagens",
                    "Estado de leitura",
                ],
            },

            notificacoes: {
                icon: "â™§",
                titulo: "NotificaÃ§Ãµes",
                descricao:
                    "Acompanha as novidades relacionadas com a tua conta.",
                funcionalidades: [
                    "Pedidos de amizade",
                    "Novas mensagens",
                    "InteraÃ§Ãµes nas publicaÃ§Ãµes",
                    "Alertas da plataforma",
                ],
            },
        };

        const conteudo = conteudos[id];

        if (!conteudo) {
            return null;
        }

        return (
            <div className="pagina-conteudo">
                <div className="modulo-cabecalho">
                    <div className="modulo-icone">
                        {conteudo.icon}
                    </div>

                    <span className="subtitulo">
                        SMART BOOK
                    </span>

                    <h2>{conteudo.titulo}</h2>

                    <p>{conteudo.descricao}</p>
                </div>

                <div className="modulo-funcionalidades">
                    {conteudo.funcionalidades.map(
                        (funcionalidade, indice) => (
                            <div
                                className="funcionalidade-cartao"
                                key={funcionalidade}
                            >
                                <span className="funcionalidade-numero">
                                    {String(indice + 1).padStart(2, "0")}
                                </span>

                                <div>
                                    <strong>{funcionalidade}</strong>

                                    <p>
                                        Ãrea prevista para o mÃ³dulo
                                        {` ${conteudo.titulo.toLowerCase()}`}.
                                    </p>
                                </div>
                            </div>
                        )
                    )}
                </div>

                <div className="alerta info">
                    Esta Ã¡rea jÃ¡ tem a estrutura visual.
                    A implementaÃ§Ã£o das operaÃ§Ãµes, dos dados e da
                    comunicaÃ§Ã£o com o backend serÃ¡ feita no mÃ³dulo
                    correspondente.
                </div>
            </div>
        );
    }

    function renderizarAdministracao() {
        if (!utilizador.administrador) {
            return (
                <div className="pagina-conteudo">
                    <div className="cartao-vazio">
                        <div className="vazio-icone">ðŸ”’</div>

                        <h2>Acesso restrito</h2>

                        <p>
                            Esta Ã¡rea estÃ¡ reservada a contas com
                            permissÃµes de administrador.
                        </p>

                        <button
                            type="button"
                            className="botao-secundario"
                            onClick={() => navegar("inicio")}
                        >
                            Voltar ao inÃ­cio
                        </button>
                    </div>
                </div>
            );
        }

        return (
            <div className="pagina-conteudo">
                <div className="secao-titulo">
                    <div>
                        <h2>Painel de administraÃ§Ã£o</h2>

                        <p>
                            GestÃ£o da plataforma SMART BOOK.
                        </p>
                    </div>
                </div>

                <div className="alerta info">
                    A interface de administraÃ§Ã£o estÃ¡ preparada.
                    As operaÃ§Ãµes administrativas, as denÃºncias,
                    as estatÃ­sticas e a gestÃ£o de utilizadores serÃ£o
                    ligadas a endpoints protegidos no backend.
                </div>

                <div className="modulo-funcionalidades">
                    {[
                        "Utilizadores",
                        "PublicaÃ§Ãµes",
                        "DenÃºncias",
                        "SeguranÃ§a",
                    ].map((item) => (
                        <div
                            className="funcionalidade-cartao"
                            key={item}
                        >
                            <span className="funcionalidade-numero">
                                â—†
                            </span>

                            <div>
                                <strong>{item}</strong>

                                <p>
                                    Ãrea de gestÃ£o reservada
                                    Ã  administraÃ§Ã£o.
                                </p>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    function renderizarPagina() {
        switch (paginaAtual) {
            case "inicio":
                return renderizarInicio();

            case "perfil":
                return renderizarPerfil();

                case "seguidores":
                   return <Seguidores />;

            case "definicoes":
                return renderizarDefinicoes();

            case "caren":
                return renderizarCaren();

            case "pesquisa":
                return renderizarPesquisa();

            case "administracao":
                return <Admin />;

            case "adm-login":
                return (
                    <AdminLogin
                        onLogin={() => setPagina("administracao")}
                        onVoltar={() => {
                            window.history.replaceState({}, "", "/");
                            setPagina("login");
                        }}
                    />
                );

            case "amigos":
            case "pedidos":
            case "videos":
            case "mensagens":
            case "notificacoes":
                return <ModulosSociais pagina={paginaAtual} utilizador={utilizador} />;

            case "grupos":
                return <Grupos />;

            case "negocio":
                return <NegocioOportunidade utilizador={utilizador} />;

            case "mercado":
                return (
                    <MercadoBisno
                        apiUrl={API_URL}
                        token={obterToken()}
                        utilizador={utilizador}
                    />
                );

            case "casa":
                return <CasaInteligente />;

            default:
                return renderizarModuloPreparado(paginaAtual);
        }
    }

    // =====================================================
    // INTERFACE PRINCIPAL
    // =====================================================

    return (
        <div className="app-shell">
      <GestorChamadas utilizador={utilizador} token={obterToken()} />
            <aside
                className={
                    menuAberto
                        ? "barra-lateral aberta"
                        : "barra-lateral"
                }
            >
                <div className="barra-marca">
                    <Marca />

                    <button
                        type="button"
                        className="fechar-menu"
                        onClick={() => setMenuAberto(false)}
                    >
                        Ã—
                    </button>
                </div>

                <button
                    type="button"
                    className="botao-perfil-lateral"
                    onClick={() => navegar("perfil")}
                >
                    <Avatar
                        nome={nomeUtilizador}
                        foto={perfil?.foto_url}
                        tamanho="avatar-grande"
                    />

                    <span className="dados-lateral">
                        <strong>{nomeUtilizador}</strong>

                        <small>
                            @{utilizador.username}
                        </small>
                    </span>

                    <span className="seta-lateral">â†’</span>
                </button>

                <div className="menu-legenda">
                    MENU PRINCIPAL
                </div>

                <nav className="navegacao">
                    {MENU.map((item) => (
                        <button
                            type="button"
                            key={item.id}
                            className={
                                paginaAtual === item.id
                                    ? "item-menu ativo"
                                    : "item-menu"
                            }
                            onClick={() => navegar(item.id)}
                        >
                            <span className="menu-icone">
                                {item.icon}
                            </span>

                            <span className="sb-menu-label">
                                {item.label}
                                {item.id === "notificacoes" &&
                                    renderizarBadgeContador(sbContadoresGlobais.notificacoes)}
                                {item.id === "mensagens" &&
                                    renderizarBadgeContador(sbContadoresGlobais.mensagens)}
                                {item.id === "videos" &&
                                    renderizarBadgeContador(sbContadoresGlobais.videos)}
                            </span>
                        </button>
                    ))}
                </nav>

                {(utilizador.administrador || admAutorizado) && (
                    <button
                        type="button"
                        className={
                            paginaAtual === "administracao"
                                ? "item-menu ativo"
                                : "item-menu"
                        }
                        onClick={() =>
                            navegar("administracao")
                        }
                    >
                        <span className="menu-icone">â—†</span>
                        AdministraÃ§Ã£o
                    </button>
                )}

                <div className="barra-lateral-rodape">
                    <div className="caren-mini">
                        <div className="caren-simbolo">âœ³</div>

                        <div>
                            <strong>Caren IA</strong>
                            <small>A tua assistente</small>
                        </div>
                    </div>

                    <button
                        type="button"
                        className="item-menu"
                        onClick={alternarTema}
                    >
                        <span className="menu-icone">
                            {tema === "claro" ? "â˜¾" : "â˜€"}
                        </span>

                        <span>
                            {tema === "claro"
                                ? "Modo escuro"
                                : "Modo claro"}
                        </span>
                    </button>

                    <button
                        type="button"
                        className="item-menu item-sair"
                        onClick={terminarSessao}
                    >
                        <span className="menu-icone">â†ª</span>
                        Terminar sessÃ£o
                    </button>

                    <div className="rodape-marca">
                        SMART BOOK Â© {new Date().getFullYear()}
                    </div>
                </div>
            </aside>

            {menuAberto && (
                <button
                    type="button"
                    className="fundo-menu"
                    aria-label="Fechar menu"
                    onClick={() => setMenuAberto(false)}
                />
            )}

            <main className="area-principal">
                <header className="cabecalho-principal">
                    <div className="cabecalho-titulo">
                        <button
                            type="button"
                            className="botao-menu-mobile"
                            onClick={() => setMenuAberto(true)}
                        >
                            â˜°
                        </button>

                        <div>
                            <span className="subtitulo">
                                SMART BOOK
                            </span>

                            <h1>{tituloPagina()}</h1>
                        </div>
                    </div>

                    <form
                        className="pesquisa-cabecalho"
                        onSubmit={iniciarPesquisa}
                    >
                        <span>âŒ•</span>

                        <input
                            type="search"
                            value={pesquisa}
                            onChange={(evento) =>
                                setPesquisa(evento.target.value)
                            }
                            placeholder="Pesquisar..."
                        />

                        <button
                            type="submit"
                            aria-label="Pesquisar"
                        >
                            â†µ
                        </button>
                    </form>

                    <div className="cabecalho-acoes">
                        <BotaoIcone
                            titulo="NotificaÃ§Ãµes"
                            onClick={() => navegar("notificacoes")}
                        >
                            â™§
                        </BotaoIcone>

                        <BotaoIcone
                            titulo="Mensagens"
                            onClick={() => navegar("mensagens")}
                        >
                            âœ‰
                        </BotaoIcone>

                        <BotaoIcone
                            titulo="DefiniÃ§Ãµes"
                            onClick={() => navegar("definicoes")}
                        >
                            âš™
                        </BotaoIcone>

                        <button
                            type="button"
                            className="cabecalho-avatar"
                            onClick={() => navegar("perfil")}
                            title="Meu perfil"
                        >
                            <Avatar
                                nome={nomeUtilizador}
                                foto={perfil?.foto_url}
                            />
                        </button>
                    </div>
                </header>

                <section className="conteudo-principal">
                    {!backendOnline && (
                        <div className="alerta erro alerta-servidor">
                            NÃ£o foi possÃ­vel estabelecer ligaÃ§Ã£o
                            ao servidor. Algumas operaÃ§Ãµes podem
                            estar indisponÃ­veis.
                        </div>
                    )}

                    {renderizarPagina()}
                </section>

                {paginaAtual !== "inicio" && (
                <footer className="rodape-principal">
                    <span>
                        Â© {new Date().getFullYear()} SMART BOOK
                    </span>

                    <span>
                        Criado por Cristiano Manzo
                    </span>

                    <span className="estado-rodape">
                        <span
                            className={
                                backendOnline
                                    ? "estado-ponto"
                                    : "estado-ponto desligado"
                            }
                        />

                        {backendOnline
                            ? "Ligado ao servidor"
                            : "Servidor indisponÃ­vel"}
                    </span>
                </footer>
                )}
            </main>

            <nav
                className="sb-bottom-nav"
                aria-label="NavegaÃ§Ã£o principal"
            >
                {[
                    { id: "inicio", icon: "âŒ‚", label: "InÃ­cio" },
                    { id: "mensagens", icon: "âœ‰", label: "Mensagens" },
                    { id: "amigos", icon: "â™§", label: "Amigos" },
                    { id: "notificacoes", icon: "â™§", label: "NotificaÃ§Ãµes" },
                    { id: "seguidores", icon: "â™¡", label: "Seguidores" },
                    { id: "grupos", icon: "â™§", label: "Grupos" },
                    { id: "videos", icon: "â–·", label: "VÃ­deos" },
                ].map((item) => (
                    <button
                        type="button"
                        key={item.id}
                        className={
                            paginaAtual === item.id
                                ? "sb-bottom-item ativo"
                                : "sb-bottom-item"
                        }
                        aria-current={
                            paginaAtual === item.id
                                ? "page"
                                : undefined
                        }
                        onClick={() => navegar(item.id)}
                    >
                        <span className="sb-bottom-icon">
                            {item.icon}
                        </span>

                        <span className="sb-bottom-label">
                            {item.label}
                        </span>
                    </button>
                ))}
            </nav>
        </div>
    );
}



