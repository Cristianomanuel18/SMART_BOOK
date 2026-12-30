
// SMART BOOK - EVENTOS GLOBAIS DE CHAMADAS
function solicitarChamadaGlobal(categoria, referenciaId, modalidade) {
  if (!referenciaId) {
    console.error("Referência da chamada não encontrada.");
    return;
  }

  window.dispatchEvent(
    new CustomEvent("smartbook:iniciar-chamada", {
      detail: {
        categoria,
        referencia_id: Number(referenciaId),
        tipo: modalidade
      }
    })
  );
}

import { useEffect, useRef, useState } from "react";
import ChamadaLiveKit from "./ChamadaLiveKit";
import AnexosConversa from "./AnexosConversa";
import "./Grupos.css";

const SERVIDOR = import.meta.env.VITE_API_URL || (
    import.meta.env.DEV
        ? "http://127.0.0.1:8000"
        : window.location.origin
);
const API = `${SERVIDOR}/api/grupos`;
const LIMITE_IMAGEM = 5 * 1024 * 1024;

function token() {
    return (
        sessionStorage.getItem("smartbook-token") ||
        localStorage.getItem("smartbook-token") ||
        localStorage.getItem("access_token") ||
        localStorage.getItem("token") ||
        ""
    );
}


function urlImagem(caminho) {
    if (!caminho) return "";

    if (
        caminho.startsWith("http://") ||
        caminho.startsWith("https://") ||
        caminho.startsWith("data:")
    ) {
        return caminho;
    }

    return `${SERVIDOR}${caminho.startsWith("/") ? "" : "/"}${caminho}`;
}

async function pedido(url, opcoes = {}) {
    const eFormulario = opcoes.body instanceof FormData;

    const resposta = await fetch(url, {
        ...opcoes,

        headers: {
            Authorization: `Bearer ${token()}`,

            ...(opcoes.body && !eFormulario
                ? { "Content-Type": "application/json" }
                : {}),

            ...opcoes.headers,
        },
    });

    const dados = await resposta.json().catch(() => ({}));

    if (!resposta.ok) {
        throw new Error(
            typeof dados.detail === "string"
                ? dados.detail
                : "Não foi possível concluir a operação."
        );
    }

    return dados;
}

function idParticipante(pessoa) {
    return Number(
        pessoa?.utilizador_id ??
        pessoa?.utilizador?.id ??
        pessoa?.id ??
        0
    );
}

function nomeParticipante(pessoa) {
    return (
        pessoa?.nome_completo ||
        pessoa?.utilizador?.nome_completo ||
        pessoa?.username ||
        pessoa?.utilizador?.username ||
        "Utilizador"
    );
}

function iniciais(nome = "") {
    return nome
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((parte) => parte[0] || "")
        .join("")
        .toUpperCase() || "G";
}

function dataMensagem(data) {
    if (!data) return "";

    const dataConvertida = new Date(data);

    if (Number.isNaN(dataConvertida.getTime())) {
        return "";
    }

    return dataConvertida.toLocaleString("pt-PT", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
    });
}


// SB_GROUP_ATTACHMENTS_V2
function AnexoGrupoMensagem({ anexo }) {
    const [url, setUrl] = useState("");
    const [erro, setErro] = useState("");

    useEffect(() => {
        let ativo = true;
        let objectUrl = "";

        async function carregar() {
            try {
                const token = (sessionStorage.getItem("smartbook-token") || localStorage.getItem("smartbook-token") || "");

                const response = await fetch(
                    `${SERVIDOR}/api/grupos-avancados/ficheiro/${anexo.anexo_id}`,
                    {
                        headers: {
                            Authorization: `Bearer ${token}`
                        }
                    }
                );

                if (!response.ok) {
                    throw new Error("Unable to load attachment");
                }

                const blob = await response.blob();
                objectUrl = URL.createObjectURL(blob);

                if (ativo) {
                    setUrl(objectUrl);
                }
            } catch (error) {
                if (ativo) setErro(error.message);
            }
        }

        carregar();

        return () => {
            ativo = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [anexo.anexo_id]);

    const mime = String(anexo.tipo_mime || "").toLowerCase();
    const name = anexo.nome || "Attachment";

    if (erro) {
        return <div className="sb-file-error">{erro}</div>;
    }

    if (!url) {
        return (
            <div className="sb-file-loading">
                <span className="sb-file-loading-dot"></span>
                Loading attachment...
            </div>
        );
    }

    if (mime.startsWith("image/")) {
        return (
            <div className="sb-file-image-card">
                <a href={url} target="_blank" rel="noreferrer">
                    <img src={url} alt={name} />
                </a>
                <span>{name}</span>
            </div>
        );
    }

    if (mime.startsWith("audio/")) {
        return (
            <div className="sb-file-audio-card">
                <div className="sb-file-heading">
                    <span className="sb-file-icon">AUDIO</span>
                    <strong>{name}</strong>
                </div>
                <audio controls preload="metadata" src={url} />
            </div>
        );
    }

    if (mime.startsWith("video/")) {
        return (
            <div className="sb-file-video-card">
                <video controls preload="metadata" src={url} />
                <span>{name}</span>
            </div>
        );
    }

    return (
        <a
            className="sb-file-document-card"
            href={url}
            target="_blank"
            rel="noreferrer"
        >
            <span className="sb-file-document-icon">FILE</span>
            <span className="sb-file-document-info">
                <strong>{name}</strong>
                <small>Open document</small>
            </span>
            <span className="sb-file-open">OPEN</span>
        </a>
    );
}

export default function Grupos() {
    const [grupos, setGrupos] = useState([]);
    const [utilizadores, setUtilizadores] = useState([]);
    const [grupoAtual, setGrupoAtual] = useState(null);
    const [mensagens, setMensagens] = useState([]);
    const [anexosGrupo, setAnexosGrupo] = useState([]);
    const [participantesGrupo, setParticipantesGrupo] = useState([]);

    const [nome, setNome] = useState("");
    const [descricao, setDescricao] = useState("");
    const [selecionados, setSelecionados] = useState([]);

    const [novoParticipante, setNovoParticipante] = useState("");
    const [texto, setTexto] = useState("");
    const [pesquisa, setPesquisa] = useState("");

    const [mostrarCriacao, setMostrarCriacao] = useState(false);
    const [mostrarMembros, setMostrarMembros] = useState(true);

    const [erro, setErro] = useState("");
    const [sucesso, setSucesso] = useState("");

    const [carregando, setCarregando] = useState(false);
    const [enviandoImagem, setEnviandoImagem] = useState(false);

    const [gravandoAudio, setGravandoAudio] = useState(false);
    const [audioPronto, setAudioPronto] = useState(null);
    const [enviandoAudio, setEnviandoAudio] = useState(false);

    // ========================================================
    // CHAMADAS REAIS LIVEKIT
    // ========================================================

    const [chamadaGrupoAtiva, setChamadaGrupoAtiva] = useState(null);
    const [processandoChamadaGrupo, setProcessandoChamadaGrupo] = useState(false);

    const [conviteGrupoRecebido, setConviteGrupoRecebido] = useState(null);
    const [processandoConviteGrupo, setProcessandoConviteGrupo] = useState(false);


    const gravadorAudio = useRef(null);
    const streamAudio = useRef(null);
    const partesAudio = useRef([]);

    const fotoInput = useRef(null);
    const capaInput = useRef(null);
    const mensagensFim = useRef(null);
    const pertoDoFim = useRef(true);

    const souCriador = Boolean(grupoAtual?.sou_criador);

    // ========================================================
    // MENSAGENS DE ESTADO
    // ========================================================

    function avisarSucesso(mensagem) {
        setErro("");
        setSucesso(mensagem);
    }

    function avisarErro(mensagem) {
        setSucesso("");
        setErro(mensagem);
    }

    // ========================================================
    // CARREGAR GRUPOS
    // ========================================================

    async function carregarGrupos(idSelecionar = null) {
        const lista = await pedido(API);

        setGrupos(Array.isArray(lista) ? lista : []);

        if (idSelecionar != null) {
            const escolhido = lista.find(
                (grupo) => Number(grupo.id) === Number(idSelecionar)
            );

            if (escolhido) {
                setGrupoAtual(escolhido);
            }
        }

        return lista;
    }

    // ========================================================
    // CARREGAR UTILIZADORES DISPONÍVEIS
    // ========================================================

    async function carregarUtilizadores() {
        const lista = await pedido(`${API}/utilizadores`);

        setUtilizadores(Array.isArray(lista) ? lista : []);
    }

    // ========================================================
    // CARREGAR MENSAGENS
    // ========================================================

    async function carregarMensagens(id) {
        const lista = await pedido(`${API}/${id}/mensagens`);

        setMensagens(Array.isArray(lista) ? lista : []);
    }

    // ========================================================
    // CARREGAR MEMBROS DO GRUPO
    // ========================================================

    async function carregarParticipantes(id) {
        const lista = await pedido(`${API}/${id}/participantes`);

        setParticipantesGrupo(Array.isArray(lista) ? lista : []);
    }

    // ========================================================
    // INICIALIZA?fO
    // ========================================================

    useEffect(() => {
        let ativo = true;

        async function iniciar() {
            try {
                const [listaGrupos, listaUtilizadores] =
                    await Promise.all([
                        pedido(API),
                        pedido(`${API}/utilizadores`),
                    ]);

                if (!ativo) return;

                setGrupos(
                    Array.isArray(listaGrupos) ? listaGrupos : []
                );

                setUtilizadores(
                    Array.isArray(listaUtilizadores)
                        ? listaUtilizadores
                        : []
                );
            } catch (e) {
                if (ativo) avisarErro(e.message);
            }
        }

        iniciar();

        return () => {
            ativo = false;
        };
    }, []);

    // ========================================================
    // ATUALIZA?fO DAS MENSAGENS E DOS MEMBROS
    // ========================================================

    useEffect(() => {
        if (!grupoAtual?.id) {
            setMensagens([]);
            setParticipantesGrupo([]);
            return;
        }

        const id = grupoAtual.id;
        let ativo = true;

        async function atualizar() {
            try {
                const [listaMensagens, listaParticipantes] =
                    await Promise.all([
                        pedido(`${API}/${id}/mensagens`),
                        pedido(`${API}/${id}/participantes`),
                    ]);

                if (!ativo) return;

                setMensagens(
                    Array.isArray(listaMensagens)
                        ? listaMensagens
                        : []
                );

                setParticipantesGrupo(
                    Array.isArray(listaParticipantes)
                        ? listaParticipantes
                        : []
                );
            } catch (e) {
                if (ativo) avisarErro(e.message);
            }
        }

        atualizar();

        const intervalo = setInterval(atualizar, 5000);

        return () => {
            ativo = false;
            clearInterval(intervalo);
        };
    }, [grupoAtual?.id]);
    // SB_GROUP_ATTACHMENTS_V2
    useEffect(() => {
        if (!grupoAtual?.id) {
            setAnexosGrupo([]);
            return;
        }

        let ativo = true;
        const groupId = grupoAtual.id;

        async function carregarAnexos() {
            try {
                const token = (sessionStorage.getItem("smartbook-token") || localStorage.getItem("smartbook-token") || "");

                const response = await fetch(
                    `${SERVIDOR}/api/grupos-avancados/${groupId}/ficheiros`,
                    {
                        headers: {
                            Authorization: `Bearer ${token}`
                        }
                    }
                );

                if (!response.ok) return;

                const data = await response.json();

                const lista = Array.isArray(data)
                    ? data
                    : data.ficheiros || data.anexos || [];

                if (ativo) {
                    setAnexosGrupo(lista);
                }
            } catch (error) {
                console.error("Group attachment error:", error);
            }
        }

        carregarAnexos();

        const timer = setInterval(carregarAnexos, 5000);

        return () => {
            ativo = false;
            clearInterval(timer);
        };
    }, [grupoAtual?.id]);


    useEffect(() => {
        pertoDoFim.current = true;
    }, [grupoAtual?.id]);

    useEffect(() => {
        const area = mensagensFim.current?.parentElement;

        if (!area || !pertoDoFim.current) {
            return;
        }

        area.scrollTo({
            top: area.scrollHeight,
            behavior: "smooth"
        });
    }, [mensagens]);

    // ========================================================
    // VERIFICAR CONVITES DE CHAMADAS DE GRUPO
    // ========================================================

    useEffect(() => {
        let ativo = true;
        let aConsultar = false;

        async function verificarConvites() {
            if (aConsultar || chamadaGrupoAtiva || conviteGrupoRecebido) {
                return;
            }

            aConsultar = true;

            try {
                const lista = await pedido(
                    `${SERVIDOR}/api/livekit/pendentes`
                );

                if (!ativo || !Array.isArray(lista)) return;

                const convite = lista.find(item =>
                    item.categoria === "grupo" &&
                    Number(item.referencia_id) === Number(grupoAtual?.id)
                );

                if (convite) {
                    setConviteGrupoRecebido(convite);
                }

            } catch (e) {
                console.error("Erro ao verificar convites:", e);
            } finally {
                aConsultar = false;
            }
        }

        verificarConvites();

        const intervalo = setInterval(verificarConvites, 3000);

        return () => {
            ativo = false;
            clearInterval(intervalo);
        };
    }, [
        grupoAtual?.id,
        chamadaGrupoAtiva,
        conviteGrupoRecebido
    ]);

    // ========================================================
    // SELECIONAR GRUPO
    // ========================================================

    function abrirGrupo(grupo) {
        setErro("");
        setSucesso("");
        setGrupoAtual(grupo);
        setTexto("");
        setMostrarCriacao(false);
    }

    // ========================================================
    // CRIAR GRUPO
    // ========================================================

    async function criarGrupo(evento) {
        evento.preventDefault();

        if (!nome.trim()) {
            avisarErro("Escreve o nome do grupo.");
            return;
        }

        setCarregando(true);
        setErro("");
        setSucesso("");

        try {
            const novoGrupo = await pedido(API, {
                method: "POST",

                body: JSON.stringify({
                    nome: nome.trim(),
                    descricao: descricao.trim(),
                    participantes: selecionados.map(Number),
                }),
            });

            setNome("");
            setDescricao("");
            setSelecionados([]);
            setPesquisa("");
            setMostrarCriacao(false);

            await carregarGrupos(novoGrupo.id);

            avisarSucesso("Grupo criado com sucesso.");
        } catch (e) {
            avisarErro(e.message);
        } finally {
            setCarregando(false);
        }
    }

    // ========================================================
    // SELECIONAR MEMBROS NA CRIA?fO
    // ========================================================

    function alternarSelecionado(id) {
        const numero = Number(id);

        setSelecionados((atuais) =>
            atuais.includes(numero)
                ? atuais.filter((item) => item !== numero)
                : [...atuais, numero]
        );
    }

    // ========================================================
    // ENVIAR MENSAGEM
    // ========================================================

    async function enviarMensagem(evento) {
        evento.preventDefault();

        if (!grupoAtual?.id || !texto.trim()) return;

        const conteudo = texto.trim();

        setTexto("");
        setErro("");
        setSucesso("");

        try {
            await pedido(`${API}/${grupoAtual.id}/mensagens`, {
                method: "POST",
                body: JSON.stringify({ conteudo }),
            });

            await carregarMensagens(grupoAtual.id);
        } catch (e) {
            setTexto(conteudo);
            avisarErro(e.message);
        }
    }

    // ========================================================
    // MENSAGENS DE AUDIO
    // ========================================================

    async function iniciarGravacaoAudio() {
        try {
            if (!navigator.mediaDevices?.getUserMedia) {
                throw new Error(
                    "A gravacao exige HTTPS ou localhost."
                );
            }

            if (!window.MediaRecorder) {
                throw new Error(
                    "Este navegador nao suporta gravacao de audio."
                );
            }

            const stream = await navigator.mediaDevices.getUserMedia({
                audio: true,
            });

            streamAudio.current = stream;

            const formatos = [
                "audio/webm;codecs=opus",
                "audio/webm",
                "audio/mp4",
                "audio/ogg;codecs=opus",
            ];

            const formato = formatos.find((tipo) =>
                MediaRecorder.isTypeSupported(tipo)
            );

            const gravador = new MediaRecorder(
                stream,
                formato ? { mimeType: formato } : undefined
            );

            partesAudio.current = [];

            gravador.ondataavailable = (evento) => {
                if (evento.data && evento.data.size > 0) {
                    partesAudio.current.push(evento.data);
                }
            };

            gravador.onerror = () => {
                avisarErro("Erro durante a gravacao.");

                setGravandoAudio(false);

                stream.getTracks().forEach((track) => track.stop());
                streamAudio.current = null;
            };

            gravador.onstop = () => {
                const blob = new Blob(partesAudio.current, {
                    type: gravador.mimeType || "audio/webm",
                });

                if (blob.size > 0) {
                    setAudioPronto(blob);
                }

                stream.getTracks().forEach((track) => track.stop());
                streamAudio.current = null;
            };

            gravadorAudio.current = gravador;

            gravador.start();

            setAudioPronto(null);
            setGravandoAudio(true);
            setErro("");
            setSucesso("");

        } catch (e) {
            avisarErro(
                e.name === "NotAllowedError"
                    ? "Permite o acesso ao microfone."
                    : e.message || "Nao foi possivel iniciar a gravacao."
            );
        }
    }

    function pararGravacaoAudio() {
        const gravador = gravadorAudio.current;

        if (gravador && gravador.state !== "inactive") {
            gravador.stop();
        }

        setGravandoAudio(false);
    }

    function cancelarGravacaoAudio() {
        const gravador = gravadorAudio.current;

        if (gravador && gravador.state !== "inactive") {
            gravador.onstop = () => {
                streamAudio.current?.getTracks().forEach(
                    (track) => track.stop()
                );

                streamAudio.current = null;
            };

            gravador.stop();
        } else {
            streamAudio.current?.getTracks().forEach(
                (track) => track.stop()
            );

            streamAudio.current = null;
        }

        setGravandoAudio(false);
        setAudioPronto(null);
        partesAudio.current = [];
    }

    async function enviarAudioGrupo() {
        if (!audioPronto || !grupoAtual?.id) {
            return;
        }

        if (audioPronto.size > 10 * 1024 * 1024) {
            avisarErro("O audio ultrapassa o limite de 10 MB.");
            return;
        }

        const extensao = audioPronto.type.includes("mp4")
            ? "m4a"
            : audioPronto.type.includes("ogg")
                ? "ogg"
                : audioPronto.type.includes("mpeg")
                    ? "mp3"
                    : "webm";

        const formulario = new FormData();

        formulario.append(
            "ficheiro_audio",
            audioPronto,
            `mensagem.${extensao}`
        );

        setEnviandoAudio(true);
        setErro("");
        setSucesso("");

        try {
            const resultado = await pedido(
                `${API}/${grupoAtual.id}/mensagens/audio`,
                {
                    method: "POST",
                    body: formulario,
                }
            );

            setAudioPronto(null);
            partesAudio.current = [];

            await carregarMensagens(grupoAtual.id);

            avisarSucesso(
                resultado.mensagem || "Audio enviado com sucesso."
            );

        } catch (e) {
            avisarErro(e.message);
        } finally {
            setEnviandoAudio(false);
        }
    }

    // ========================================================
    // ADICIONAR MEMBRO
    // ========================================================

    async function adicionarParticipante(evento) {
        evento.preventDefault();

        if (!grupoAtual?.id) return;

        const id = Number(novoParticipante);

        if (!id) {
            avisarErro("Seleciona primeiro um utilizador.");
            return;
        }

        setCarregando(true);

        try {
            await pedido(
                `${API}/${grupoAtual.id}/participantes`,
                {
                    method: "POST",

                    body: JSON.stringify({
                        utilizador_id: id,
                    }),
                }
            );

            setNovoParticipante("");

            await carregarParticipantes(grupoAtual.id);
            await carregarGrupos(grupoAtual.id);

            avisarSucesso("Membro adicionado ao grupo.");
        } catch (e) {
            avisarErro(e.message);
        } finally {
            setCarregando(false);
        }
    }

    // ========================================================
    // REMOVER MEMBRO
    // ========================================================

    async function removerParticipante(pessoa) {
        if (!grupoAtual?.id || !souCriador) return;

        const id = idParticipante(pessoa);
        const nomePessoa = nomeParticipante(pessoa);

        if (!id) {
            avisarErro("Não foi possível identificar este membro.");
            return;
        }

        if (id === Number(grupoAtual.criador_id)) {
            avisarErro(
                "O criador do grupo não pode ser removido desta forma."
            );
            return;
        }

        const confirmar = window.confirm(
            `Queres realmente remover ${nomePessoa} deste grupo?`
        );

        if (!confirmar) return;

        try {
            await pedido(
                `${API}/${grupoAtual.id}/participantes/${id}`,
                {
                    method: "DELETE",
                }
            );

            await carregarParticipantes(grupoAtual.id);
            await carregarGrupos(grupoAtual.id);

            avisarSucesso(`${nomePessoa} foi removido do grupo.`);
        } catch (e) {
            avisarErro(e.message);
        }
    }

    // ========================================================
    // ELIMINAR GRUPO
    // ========================================================

    async function eliminarGrupo() {
        if (!grupoAtual?.id || !souCriador) return;

        const confirmar = window.confirm(
            `Tens a certeza de que queres eliminar o grupo "${grupoAtual.nome}"? ` +
            "Esta operação também elimina as mensagens do grupo."
        );

        if (!confirmar) return;

        setCarregando(true);

        try {
            await pedido(`${API}/${grupoAtual.id}`, {
                method: "DELETE",
            });

            const restante = grupos.filter(
                (grupo) =>
                    Number(grupo.id) !== Number(grupoAtual.id)
            );

            setGrupos(restante);
            setGrupoAtual(null);
            setMensagens([]);
            setParticipantesGrupo([]);

            avisarSucesso("Grupo eliminado com sucesso.");
        } catch (e) {
            avisarErro(e.message);
        } finally {
            setCarregando(false);
        }
    }

    // ========================================================
    // ESCOLHER FOTO DO GRUPO OU CAPA
    // ========================================================

    function selecionarImagem(tipo) {
        if (!souCriador) {
            avisarErro(
                "Só o criador do grupo pode alterar estas imagens."
            );
            return;
        }

        if (tipo === "perfil") {
            fotoInput.current?.click();
        } else {
            capaInput.current?.click();
        }
    }

    async function carregarImagem(evento, tipo) {
        const ficheiro = evento.target.files?.[0];

        // Permite voltar a escolher o mesmo ficheiro.
        evento.target.value = "";

        if (!ficheiro) return;

        if (!ficheiro.type.startsWith("image/")) {
            avisarErro("Seleciona um ficheiro de imagem válido.");
            return;
        }

        if (ficheiro.size > LIMITE_IMAGEM) {
            avisarErro(
                "A imagem é demasiado grande. O limite é 5 MB."
            );
            return;
        }

        if (!grupoAtual?.id) {
            avisarErro("Seleciona primeiro um grupo.");
            return;
        }

        const formulario = new FormData();

        formulario.append("tipo", tipo);
        formulario.append("ficheiro", ficheiro);

        setEnviandoImagem(true);
        setErro("");
        setSucesso("");

        try {
            const resultado = await pedido(
                `${API}/${grupoAtual.id}/imagem`,
                {
                    method: "POST",
                    body: formulario,
                }
            );

            setGrupoAtual((atual) => ({
                ...atual,
                imagem_url:
                    resultado.imagem_url ?? atual.imagem_url,
                capa_url:
                    resultado.capa_url ?? atual.capa_url,
            }));

            await carregarGrupos(grupoAtual.id);

            avisarSucesso(
                tipo === "perfil"
                    ? "Foto do grupo atualizada."
                    : "Capa do grupo atualizada."
            );
        } catch (e) {
            avisarErro(e.message);
        } finally {
            setEnviandoImagem(false);
        }
    }

    // ========================================================
    // UTILIZADORES QUE AINDA PODEM SER ADICIONADOS
    // ========================================================

    const idsAtuais = new Set(
        participantesGrupo.map(idParticipante)
    );

    const utilizadoresDisponiveis = utilizadores.filter(
        (pessoa) =>
            !idsAtuais.has(Number(pessoa.id)) &&
            (
                `${pessoa.nome_completo || ""} ${pessoa.username || ""}`
                    .toLowerCase()
                    .includes(pesquisa.toLowerCase())
            )
    );

    const candidatosAdicionar = utilizadores.filter(
        (pessoa) => !idsAtuais.has(Number(pessoa.id))
    );

    // ========================================================
    // INTERFACE
    // ========================================================


    // ========================================================
    // INICIAR CHAMADA REAL DE ÁUDIO OU VÍDEO
    // ========================================================

    async function iniciarChamadaGrupo(modalidade) {
        if (!grupoAtual?.id || processandoChamadaGrupo) return;

        if (!["audio", "video"].includes(modalidade)) {
            avisarErro("Modalidade de chamada inválida.");
            return;
        }

        setProcessandoChamadaGrupo(true);
        setErro("");
        setSucesso("");

        try {
            const resposta = await pedido(
                `${SERVIDOR}/api/livekit/grupos/${grupoAtual.id}?tipo=${modalidade}`,
                {
                    method: "POST",
                }
            );

            if (!resposta?.token || !resposta?.livekit_url) {
                throw new Error(
                    "O servidor não devolveu os dados necessários para iniciar a chamada."
                );
            }

            setChamadaGrupoAtiva({
                ...resposta,
                tipo: modalidade,
                categoria: "grupo",
                referencia_id: grupoAtual.id,
            });

            avisarSucesso(
                modalidade === "audio"
                    ? "Chamada de áudio iniciada."
                    : "Chamada de vídeo iniciada."
            );

        } catch (e) {
            avisarErro(
                e.message || "Não foi possível iniciar a chamada."
            );
        } finally {
            setProcessandoChamadaGrupo(false);
        }
    }

    // ========================================================
    // FECHAR INTERFACE DA CHAMADA
    // ========================================================

    function fecharChamadaGrupo() {
        setChamadaGrupoAtiva(null);
    }


    // ========================================================
    // ACEITAR CONVITE DE CHAMADA DE GRUPO
    // ========================================================

    async function aceitarConviteGrupo() {
        if (!conviteGrupoRecebido || processandoConviteGrupo) return;

        setProcessandoConviteGrupo(true);

        try {
            const resposta = await pedido(
                `${SERVIDOR}/api/livekit/entrar`,
                {
                    method: "POST",
                    body: JSON.stringify({
                        chamada_id: conviteGrupoRecebido.id
                    })
                }
            );

            if (!resposta.token || !resposta.livekit_url) {
                throw new Error("O servidor não devolveu os dados da chamada.");
            }

            setChamadaGrupoAtiva({
                ...resposta,
                tipo: resposta.tipo || conviteGrupoRecebido.tipo || "video",
                categoria: "grupo",
                referencia_id: conviteGrupoRecebido.referencia_id
            });

            setConviteGrupoRecebido(null);
            avisarSucesso("Entraste na chamada do grupo.");

        } catch (e) {
            avisarErro(e.message || "Não foi possível entrar na chamada.");
        } finally {
            setProcessandoConviteGrupo(false);
        }
    }

    // ========================================================
    // RECUSAR CONVITE DE CHAMADA DE GRUPO
    // ========================================================

    async function recusarConviteGrupo() {
        if (!conviteGrupoRecebido || processandoConviteGrupo) return;

        setProcessandoConviteGrupo(true);

        try {
            await pedido(
                `${SERVIDOR}/api/livekit/${conviteGrupoRecebido.id}/recusar`,
                {
                    method: "POST"
                }
            );

            setConviteGrupoRecebido(null);
            avisarSucesso("Convite recusado.");

        } catch (e) {
            avisarErro(e.message || "Não foi possível recusar o convite.");
        } finally {
            setProcessandoConviteGrupo(false);
        }
    }


    return (
        <div className="sb-grupos">

            {/* BARRA LATERAL */}

            <aside className="sb-grupos-sidebar">

                <div className="sb-grupos-marca">
                    <div className="sb-grupos-marca-icon">G</div>

                    <div>
                        <strong>SMART BOOK</strong>
                        <span>Comunidades</span>
                    </div>
                </div>

                <div className="sb-grupos-sidebar-titulo">
                    <div>
                        <span>OS TEUS ESPAÇOS</span>
                        <h2>Grupos</h2>
                    </div>

                    <button
                        type="button"
                        className="sb-novo-grupo-icone"
                        title="Criar grupo"
                        onClick={() => {
                            setMostrarCriacao(!mostrarCriacao);
                            setGrupoAtual(null);
                            setErro("");
                            setSucesso("");
                        }}
                    >
                        +
                    </button>
                </div>

                <div className="sb-grupos-pesquisa">
                    <span>O.</span>

                    <input
                        type="search"
                        placeholder="Procurar grupo..."
                        value={pesquisa}
                        onChange={(e) => setPesquisa(e.target.value)}
                    />
                </div>

                <div className="sb-lista-grupos">

                    {grupos
                        .filter((grupo) =>
                            (grupo.nome || "")
                                .toLowerCase()
                                .includes(pesquisa.toLowerCase())
                        )
                        .map((grupo) => (
                            <button
                                type="button"
                                key={grupo.id}
                                className={
                                    `sb-grupo-item ${
                                        Number(grupoAtual?.id) === Number(grupo.id)
                                            ? "ativo"
                                            : ""
                                    }`
                                }
                                onClick={() => abrirGrupo(grupo)}
                            >
                                <div className="sb-grupo-avatar">
                                    {grupo.imagem_url ? (
                                        <img
                                            src={urlImagem(grupo.imagem_url)}
                                            alt=""
                                        />
                                    ) : (
                                        iniciais(grupo.nome)
                                    )}
                                </div>

                                <div className="sb-grupo-item-info">
                                    <strong>{grupo.nome}</strong>

                                    <span>
                                        {grupo.total_participantes ?? 0} membros
                                    </span>
                                </div>

                                <span className="sb-grupo-item-seta">›</span>
                            </button>
                        ))}

                    {grupos.length === 0 && (
                        <div className="sb-grupos-vazio">
                            <span>◎</span>
                            <strong>Ainda não tens grupos</strong>
                            <p>Cria o teu primeiro grupo.</p>
                        </div>
                    )}

                </div>

                <button
                    type="button"
                    className="sb-sidebar-criar"
                    onClick={() => {
                        setMostrarCriacao(true);
                        setGrupoAtual(null);
                        setErro("");
                        setSucesso("");
                    }}
                >
                    <span>‹</span>
                    Criar novo grupo
                </button>

                <div className="sb-sidebar-rodape">
                    <span className="sb-online-ponto" />
                    SMART BOOK · Grupos
                </div>

            </aside>

            {/* ÁREA PRINCIPAL */}

            <main className="sb-grupos-main">

                {(erro || sucesso) && (
                    <div
                        className={
                            `sb-aviso ${erro ? "sb-aviso-erro" : "sb-aviso-sucesso"}`
                        }
                        role="status"
                    >
                        <span>{erro ? "!" : "✓"}</span>
                        <p>{erro || sucesso}</p>

                        <button
                            type="button"
                            onClick={() => {
                                setErro("");
                                setSucesso("");
                            }}
                            aria-label="Fechar mensagem"
                        >
                            -
                        </button>
                    </div>
                )}

                {/* FORMULÁRIO DE CRIAÇÃO */}

                {mostrarCriacao && (
                    <section className="sb-criar-painel">

                        <div className="sb-pagina-topo">
                            <div>
                                <span className="sb-etiqueta">NOVA COMUNIDADE</span>
                                <h1>Criar um grupo</h1>
                                <p>
                                    Junta pessoas e começa uma conversa.
                                </p>
                            </div>

                            <button
                                type="button"
                                className="sb-botao-secundario"
                                onClick={() => setMostrarCriacao(false)}
                            >
                                Cancelar
                            </button>
                        </div>

                        <form onSubmit={criarGrupo}>

                            <label className="sb-campo">
                                <span>Nome do grupo *</span>

                                <input
                                    value={nome}
                                    onChange={(e) => setNome(e.target.value)}
                                    placeholder="Ex.: Amigos, Família, Trabalho"
                                    maxLength={120}
                                    required
                                />
                            </label>

                            <label className="sb-campo">
                                <span>Descrição</span>

                                <textarea
                                    value={descricao}
                                    onChange={(e) => setDescricao(e.target.value)}
                                    placeholder="Qual é o objetivo deste grupo?"
                                    rows={3}
                                />
                            </label>

                            <div className="sb-selecionar-membros-titulo">
                                <div>
                                    <h3>Adicionar membros</h3>
                                    <p>
                                        Seleciona as pessoas que queres convidar.
                                    </p>
                                </div>

                                <span>
                                    {selecionados.length} selecionados
                                </span>
                            </div>

                            <input
                                className="sb-input-pesquisa-membros"
                                type="search"
                                placeholder="Procurar pessoas..."
                                value={pesquisa}
                                onChange={(e) => setPesquisa(e.target.value)}
                            />

                            <div className="sb-selecao-utilizadores">
                                {utilizadoresDisponiveis.map((pessoa) => (
                                    <label
                                        key={pessoa.id}
                                        className="sb-selecao-utilizador"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={selecionados.includes(
                                                Number(pessoa.id)
                                            )}
                                            onChange={() =>
                                                alternarSelecionado(pessoa.id)
                                            }
                                        />

                                        <span className="sb-mini-avatar">
                                            {iniciais(pessoa.nome_completo)}
                                        </span>

                                        <span className="sb-utilizador-nome">
                                            <strong>
                                                {pessoa.nome_completo ||
                                                    pessoa.username}
                                            </strong>

                                            <small>
                                                {pessoa.username
                                                    ? `@${pessoa.username}`
                                                    : "Utilizador SMART BOOK"}
                                            </small>
                                        </span>
                                    </label>
                                ))}

                                {utilizadoresDisponiveis.length === 0 && (
                                    <p className="sb-sem-utilizadores">
                                        Não existem mais utilizadores disponíveis
                                        para adicionar.
                                    </p>
                                )}
                            </div>

                            <button
                                type="submit"
                                className="sb-botao-principal"
                                disabled={carregando}
                            >
                                {carregando
                                    ? "A criar..."
                                    : "< Criar grupo"}
                            </button>

                        </form>
                    </section>
                )}

                {/* ESTADO SEM GRUPO SELECIONADO */}

                {!mostrarCriacao && !grupoAtual && (
                    <section className="sb-grupos-boas-vindas">

                        <div className="sb-boas-vindas-ilustracao">
                            <div className="sb-orbita sb-orbita-1" />
                            <div className="sb-orbita sb-orbita-2" />

                            <div className="sb-boas-vindas-icone">
                                <span>o</span>
                            </div>
                        </div>

                        <span className="sb-etiqueta">
                            A TUA COMUNIDADE
                        </span>

                        <h1>As melhores conversas<br />começam em grupo.</h1>

                        <p>
                            Cria espaços para os teus amigos, família e colegas.
                            Partilha ideias e conversa num só lugar.
                        </p>

                        <button
                            type="button"
                            className="sb-botao-principal"
                            onClick={() => setMostrarCriacao(true)}
                        >
                            + Criar o meu grupo
                        </button>

                    </section>
                )}

                {/* GRUPO SELECIONADO */}

                {!mostrarCriacao && grupoAtual && (
                    <section className="sb-grupo-conteudo">

                        <header className="sb-grupo-cabecalho">

                            <div
                                className="sb-grupo-capa"
                                style={
                                    grupoAtual.capa_url
                                        ? {
                                            backgroundImage:
                                                `linear-gradient(90deg, rgba(13,20,42,.78), rgba(13,20,42,.2)), url("${urlImagem(grupoAtual.capa_url)}")`,
                                        }
                                        : {}
                                }
                            >
                                {souCriador && (
                                    <button
                                        type="button"
                                        className="sb-alterar-capa"
                                        onClick={() => selecionarImagem("capa")}
                                        disabled={enviandoImagem}
                                    >
                                        ▧ Alterar capa
                                    </button>
                                )}
                            </div>

                            <div className="sb-grupo-perfil">

                                <div className="sb-grupo-foto">
                                    {grupoAtual.imagem_url ? (
                                        <img
                                            src={urlImagem(grupoAtual.imagem_url)}
                                            alt={`Foto de ${grupoAtual.nome}`}
                                        />
                                    ) : (
                                        <span>{iniciais(grupoAtual.nome)}</span>
                                    )}

                                    {souCriador && (
                                        <button
                                            type="button"
                                            className="sb-botao-camera"
                                            title="Selecionar foto do grupo"
                                            aria-label="Selecionar foto do grupo"
                                            onClick={() => selecionarImagem("perfil")}
                                            disabled={enviandoImagem}
                                        >
                                            📷
                                        </button>
                                    )}
                                </div>

                                <div className="sb-grupo-identidade">
                                    <span className="sb-etiqueta">
                                        COMUNIDADE
                                    </span>

                                    <h1>{grupoAtual.nome}</h1>

                                    <p>
                                        {grupoAtual.descricao ||
                                            "Um espaço para conversar e partilhar."}
                                    </p>

                                    <div className="sb-grupo-meta">
                                        <span>
                                            👥 {participantesGrupo.length} membros
                                        </span>

                                        <span>
                                            ● Grupo ativo
                                        </span>
                                    </div>
                                </div>

                                <div className="sb-grupo-acoes">

                                    <button
                                        type="button"
                                        className="sb-botao-chamada-audio"
                                        onClick={() => solicitarChamadaGlobal("grupo", grupoAtual?.id, "audio")}
                                        disabled={
                                            processandoChamadaGrupo ||
                                            Boolean(chamadaGrupoAtiva)
                                        }
                                        title="Iniciar chamada de áudio"
                                    >
                                        ☎ Áudio
                                    </button>

                                    <button
                                        type="button"
                                        className="sb-botao-chamada-video"
                                        onClick={() => solicitarChamadaGlobal("grupo", grupoAtual?.id, "video")}
                                        disabled={
                                            processandoChamadaGrupo ||
                                            Boolean(chamadaGrupoAtiva)
                                        }
                                        title="Iniciar chamada de vídeo"
                                    >
                                        ▣ Vídeo
                                    </button>


                                    {souCriador && (
                                        <button
                                            type="button"
                                            className="sb-botao-eliminar"
                                            onClick={eliminarGrupo}
                                            disabled={carregando}
                                            title="Eliminar este grupo"
                                        >
                                            ✕ Eliminar grupo
                                        </button>
                                    )}

                                    <button
                                        type="button"
                                        className="sb-botao-membros"
                                        onClick={() =>
                                            setMostrarMembros(!mostrarMembros)
                                        }
                                    >
                                        ♙ {mostrarMembros
                                            ? "Ocultar membros"
                                            : "Ver membros"}
                                    </button>

                                </div>

                            </div>

                            {enviandoImagem && (
                                <div className="sb-upload-progresso">
                                    A carregar imagem...
                                </div>
                            )}

                            <input
                                ref={fotoInput}
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif"
                                hidden
                                onChange={(e) => carregarImagem(e, "perfil")}
                            />

                            <input
                                ref={capaInput}
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif"
                                hidden
                                onChange={(e) => carregarImagem(e, "capa")}
                            />

                        </header>

                        <div
                            className={
                                `sb-grupo-corpo ${
                                    mostrarMembros
                                        ? ""
                                        : "sb-grupo-sem-membros"
                                }`
                            }
                        >

                            {/* CONVERSA */}

                            <section className="sb-conversa">

                                <div className="sb-conversa-topo">
                                    <div>
                                        <span className="sb-online-ponto" />
                                        <strong>Conversa do grupo</strong>
                                    </div>

                                    <span className="sb-conversa-atualizacao">
                                        Mensagens atualizadas automaticamente
                                    </span>
                                </div>

                                <div
                                    className="sb-mensagens"
                                    onScroll={(e) => {
                                        const area = e.currentTarget;
                                        const distancia =
                                            area.scrollHeight -
                                            area.scrollTop -
                                            area.clientHeight;

                                        pertoDoFim.current = distancia <= 110;
                                    }}
                                >

                                    {mensagens.length === 0 && anexosGrupo.length === 0 && (
                                        <div className="sb-mensagens-vazio">
                                            <div>✉</div>
                                            <h3>A conversa começa aqui</h3>
                                            <p>
                                                Envia a primeira mensagem ao grupo.
                                            </p>
                                        </div>
                                    )}

                                    {[
                                        ...mensagens,
                                        ...anexosGrupo.map((item) => ({
                                            id: `attachment-${item.id}`,
                                            anexo_id: item.id,
                                            tipo_mensagem: "anexo",
                                            nome: item.nome || item.nome_original || "Ficheiro",
                                            tipo_mime: item.tipo_mime || item.tipo || "",
                                            remetente_id: item.remetente_id,
                                            data_criacao: item.data_criacao,
                                            minha: false
                                        }))
                                    ].sort((a, b) =>
                                        new Date(a.data_criacao || 0) -
                                        new Date(b.data_criacao || 0)
                                    ).map((mensagem) => {
                                        const nomeRemetente =
                                            mensagem.remetente
                                                ?.nome_completo ||
                                            mensagem.remetente?.username ||
                                            "Utilizador";

                                        return (
                                            <div
                                                key={mensagem.id}
                                                className={
                                                    `sb-mensagem ${
                                                        mensagem.minha
                                                            ? "sb-mensagem-minha"
                                                            : ""
                                                    }`
                                                }
                                            >
                                                {!mensagem.minha && (
                                                    <div className="sb-mensagem-avatar">
                                                        {iniciais(nomeRemetente)}
                                                    </div>
                                                )}

                                                <div className="sb-mensagem-conteudo">
                                                    {!mensagem.minha && (
                                                        <strong className="sb-mensagem-autor">
                                                            {nomeRemetente}
                                                        </strong>
                                                    )}

                                                    <div className="sb-balao">
    {mensagem.tipo_mensagem === "anexo" ? (
        <AnexoGrupoMensagem anexo={mensagem} />
    ) : (
        <>
            {mensagem.conteudo &&
                mensagem.conteudo !== "Mensagem de áudio" &&
                mensagem.conteudo !== "áudio"
                ? mensagem.conteudo
                : null}

            {mensagem.audio_url && (
                <audio
                    className="sb-audio-mensagem"
                    controls
                    preload="metadata"
                    src={urlImagem(mensagem.audio_url)}
                >
                    O teu navegador não suporta áudio.
                </audio>
            )}
        </>
    )}
</div>
<span className="sb-mensagem-data">
                                                        {dataMensagem(
                                                            mensagem.data_criacao
                                                        )}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })}

                                    <div ref={mensagensFim} />

                                </div>
                                <form
                                        className="sb-escrever-mensagem"
                                        onSubmit={enviarMensagem}
                                    >
                                        <AnexosConversa tipo="grupo" referenciaId={grupoAtual.id} />
                                        <input
                                            value={texto}
                                            onChange={(e) => setTexto(e.target.value)}
                                            placeholder={`Escreve uma mensagem para ${grupoAtual.nome}...`}
                                            aria-label="Escrever mensagem"
                                            disabled={gravandoAudio || Boolean(audioPronto)}
                                        />

                                        {!gravandoAudio && !audioPronto && (
                                            <button
                                                type="button"
                                                className="sb-botao-audio"
                                                onClick={iniciarGravacaoAudio}
                                                title="Gravar mensagem de áudio"
                                                aria-label="Gravar áudio"
                                            >
                                                <svg viewBox="0 0 24 24" width="22" height="22"
                                                    fill="none" stroke="currentColor"
                                                    strokeWidth="2" strokeLinecap="round"
                                                    strokeLinejoin="round">
                                                    <rect x="9" y="2" width="6" height="12" rx="3"/>
                                                    <path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/>
                                                </svg>
                                            </button>
                                        )}

                                        {gravandoAudio && (
                                            <button
                                                type="button"
                                                className="sb-botao-audio sb-audio-gravando"
                                                onClick={pararGravacaoAudio}
                                            >
                                                Parar gravação
                                            </button>
                                        )}

                                        {audioPronto && (
                                            <div className="sb-audio-preparado">
                                                <audio
                                                    controls
                                                    src={URL.createObjectURL(audioPronto)}
                                                />

                                                <button
                                                    type="button"
                                                    onClick={cancelarGravacaoAudio}
                                                    disabled={enviandoAudio}
                                                >
                                                    Cancelar
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={enviarAudioGrupo}
                                                    disabled={enviandoAudio}
                                                >
                                                    {enviandoAudio
                                                        ? "A enviar..."
                                                        : "Enviar áudio"}
                                                </button>
                                            </div>
                                        )}

                                        {!audioPronto && (
                                            <button
                                                type="submit"
                                                disabled={!texto.trim() || gravandoAudio}
                                                title="Enviar mensagem"
                                            >
                                                Enviar <span>➤</span>
                                            </button>
                                        )}
                                    </form>

                            </section>

                            {/* GESTÃO DE MEMBROS */}

                            {mostrarMembros && (
                                <aside className="sb-membros-painel">

                                    <div className="sb-membros-titulo">
                                        <div>
                                            <h3>Membros</h3>
                                            <p>
                                                {participantesGrupo.length} participantes
                                            </p>
                                        </div>

                                        <span className="sb-membros-contador">
                                            {participantesGrupo.length}
                                        </span>
                                    </div>

                                    {/* ADICIONAR MEMBROS */}

                                    {souCriador && (
                                        <form
                                            className="sb-adicionar-membro"
                                            onSubmit={adicionarParticipante}
                                        >
                                            <label htmlFor="novo-membro-grupo">
                                                Adicionar pessoas
                                            </label>

                                            <select
                                                id="novo-membro-grupo"
                                                value={novoParticipante}
                                                onChange={(e) =>
                                                    setNovoParticipante(e.target.value)
                                                }
                                            >
                                                <option value="">
                                                    Seleciona um utilizador
                                                </option>

                                                {candidatosAdicionar.map((pessoa) => (
                                                    <option
                                                        key={pessoa.id}
                                                        value={pessoa.id}
                                                    >
                                                        {pessoa.nome_completo ||
                                                            pessoa.username}
                                                    </option>
                                                ))}
                                            </select>

                                            <button
                                                type="submit"
                                                className="sb-botao-adicionar-membro"
                                                disabled={
                                                    carregando ||
                                                    !novoParticipante
                                                }
                                            >
                                                + Adicionar membro
                                            </button>
                                        </form>
                                    )}

                                    {!souCriador && (
                                        <p className="sb-aviso-permissoes">
                                            Apenas o criador pode gerir os membros.
                                        </p>
                                    )}

                                    {/* LISTA DE MEMBROS */}

                                    <div className="sb-lista-membros">

                                        {participantesGrupo.map((pessoa, indice) => {
                                            const id = idParticipante(pessoa);
                                            const nomePessoa =
                                                nomeParticipante(pessoa);

                                            const eCriador =
                                                id === Number(grupoAtual.criador_id);

                                            return (
                                                <div
                                                    className="sb-membro"
                                                    key={
                                                        pessoa.id ||
                                                        pessoa.utilizador_id ||
                                                        `${id}-${indice}`
                                                    }
                                                >
                                                    <div className="sb-membro-avatar">
                                                        {iniciais(nomePessoa)}
                                                    </div>

                                                    <div className="sb-membro-info">
                                                        <strong>{nomePessoa}</strong>

                                                        <span>
                                                            {eCriador
                                                                ? "Criador do grupo"
                                                                : pessoa.username
                                                                    ? `@${pessoa.username}`
                                                                    : "Participante"}
                                                        </span>
                                                    </div>

                                                    {souCriador && !eCriador && (
                                                        <button
                                                            type="button"
                                                            className="sb-remover-membro"
                                                            title={`Remover ${nomePessoa}`}
                                                            aria-label={`Remover ${nomePessoa}`}
                                                            onClick={() =>
                                                                removerParticipante(pessoa)
                                                            }
                                                        >
                                                            -
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        })}

                                        {participantesGrupo.length === 0 && (
                                            <p className="sb-sem-membros">
                                                Não foi possível encontrar os membros.
                                            </p>
                                        )}

                                    </div>

                                </aside>
                            )}

                        </div>

                    </section>
                )}

            
                {conviteGrupoRecebido && !chamadaGrupoAtiva && (
                    <div className="sb-convite-chamada-overlay">
                        <div className="sb-convite-chamada-cartao">

                            <span className="sb-convite-chamada-icone">
                                {conviteGrupoRecebido.tipo === "audio" ? "☎" : "▣"}
                            </span>

                            <span className="sb-convite-chamada-etiqueta">
                                SMART BOOK · CHAMADA DE GRUPO
                            </span>

                            <h2>Chamada recebida</h2>

                            <p>
                                O grupo está a iniciar uma chamada de{" "}
                                {conviteGrupoRecebido.tipo === "audio"
                                    ? "áudio"
                                    : "vídeo"}.
                            </p>

                            <div className="sb-convite-chamada-acoes">

                                <button
                                    type="button"
                                    className="sb-convite-aceitar"
                                    onClick={aceitarConviteGrupo}
                                    disabled={processandoConviteGrupo}
                                >
                                    {processandoConviteGrupo
                                        ? "A processar..."
                                        : "Aceitar"}
                                </button>

                                <button
                                    type="button"
                                    className="sb-convite-recusar"
                                    onClick={recusarConviteGrupo}
                                    disabled={processandoConviteGrupo}
                                >
                                    Recusar
                                </button>

                            </div>
                        </div>
                    </div>
                )}

                {chamadaGrupoAtiva && (
                    <div className="sb-livekit-grupo-container">
                        <ChamadaLiveKit
                            chamada={chamadaGrupoAtiva}
                            token={chamadaGrupoAtiva.token}
                            onFechar={fecharChamadaGrupo}
                        />
                    </div>
                )}

</main>
        </div>
    );
}

