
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

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./modulos-novos.css";
import EstudioVideos from "./EstudioVideos";
import HistoricoChamadas from "./HistoricoChamadas";
import ChamadaLiveKit from "./ChamadaLiveKit";
import AnexosConversa from "./AnexosConversa";

const API = import.meta.env.VITE_API_URL || (
  import.meta.env.DEV
    ? "http://127.0.0.1:8000"
    : window.location.origin
);
const TITULOS = {
  amigos: ["Os teus amigos", "Encontra pessoas e gere as tuas amizades."],
  pedidos: ["Pedidos de amizade", "Aceita, recusa e acompanha pedidos reais."],
  videos: ["Vídeos", "Publica vídeos para a comunidade SMART BOOK."],
  mensagens: ["Mensagens", "Conversa com os teus amigos."],
  notificacoes: ["Notificações", "Acompanha as novidades da tua conta."],
};

function tokenAtual() { return sessionStorage.getItem("smartbook-token") || ""; }
async function api(path, options = {}) {
  const token = tokenAtual();
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body && !(options.body instanceof FormData) && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  const response = await fetch(`${API}${path}`, { ...options, headers });
  let data = {};
  const raw = await response.text();
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { detail: raw || "Resposta inválida do servidor." }; }
  if (!response.ok) {
    if (response.status === 401) throw new Error("A sessão expirou. Sai da conta e inicia sessão novamente.");
    throw new Error(data.detail || data.mensagem || `Erro ${response.status} ao comunicar com o servidor.`);
  }
  return data;
}
function dataCurta(value) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("pt-AO", { dateStyle: "short", timeStyle: "short" });
}
function Pessoa({ pessoa, children }) {
  const nome = pessoa?.nome_completo || pessoa?.username || "Utilizador";
  return <div className="sb-person"><div className="sb-avatar">{nome.slice(0, 1).toUpperCase()}</div><div className="sb-person-info"><strong>{nome}</strong><small>@{pessoa?.username || "utilizador"}</small></div>{children}</div>;
}


// SMART BOOK - ANEXOS NA CRONOLOGIA PRIVADA
function AnexoPrivadoMensagem({ anexo }) {
  const [url, setUrl] = useState("");
  const [erroAnexo, setErroAnexo] = useState("");

  useEffect(() => {
    let ativo = true;
    let objectUrl = "";

    async function carregar() {
      try {
        const token = sessionStorage.getItem("smartbook-token") || "";

        const resposta = await fetch(
          `${API}/api/mensagens-avancadas/ficheiro/${anexo.anexo_id}`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        if (!resposta.ok) {
          throw new Error("Não foi possível abrir este anexo.");
        }

        const blob = await resposta.blob();
        objectUrl = URL.createObjectURL(blob);

        if (ativo) {
          setUrl(objectUrl);
          setErroAnexo("");
        } else {
          URL.revokeObjectURL(objectUrl);
        }
      } catch (erro) {
        if (ativo) setErroAnexo(erro.message);
      }
    }

    carregar();

    return () => {
      ativo = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [anexo.anexo_id]);

  const tipo = anexo.tipo_mime || "";
  const nome = anexo.nome || "Ficheiro";

  if (erroAnexo) {
    return <div className="sb-anexo-erro">{erroAnexo}</div>;
  }

  if (!url) {
    return <div className="sb-anexo-carregando">A carregar anexo...</div>;
  }

  if (tipo.startsWith("image/")) {
    return (
      <a href={url} target="_blank" rel="noreferrer">
        <img
          src={url}
          alt={nome}
          className="sb-anexo-imagem-mensagem"
          loading="lazy"
        />
      </a>
    );
  }

  if (tipo.startsWith("audio/")) {
    return (
      <div className="sb-anexo-audio">
        <strong>{nome}</strong>
        <audio controls preload="metadata" src={url}>
          O teu navegador não suporta áudio.
        </audio>
      </div>
    );
  }

  if (tipo.startsWith("video/")) {
    return (
      <video
        controls
        preload="metadata"
        src={url}
        className="sb-anexo-video-mensagem"
      />
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="sb-anexo-documento-mensagem"
      download={nome}
    >
      📄 {nome}
      <span>Abrir documento</span>
    </a>
  );
}


export default function ModulosSociais({ pagina, utilizador }) {
  const [termo, setTermo] = useState("");
  const [estado, setEstado] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [resultados, setResultados] = useState([]);
  const [amigos, setAmigos] = useState([]);
  const [recebidos, setRecebidos] = useState([]);
  const [enviados, setEnviados] = useState([]);
  const [bloqueados, setBloqueados] = useState([]);
  const [mostrarPainelBloqueio, setMostrarPainelBloqueio] = useState(false);
  const [termoBloqueio, setTermoBloqueio] = useState("");
  const [mostrarEncontrarPessoas, setMostrarEncontrarPessoas] = useState(false);

  const [abaPedidos, setAbaPedidos] = useState("recebidos");
  const [videos, setVideos] = useState([]);
  const [comentariosPorVideo, setComentariosPorVideo] = useState({});
  const [textoComentario, setTextoComentario] = useState({});
  const [comentariosAbertos, setComentariosAbertos] = useState({});
  const [mostrarPublicacao, setMostrarPublicacao] = useState(false);
  const [mostrarEstudio, setMostrarEstudio] = useState(false);
  const [videoEmReproducao, setVideoEmReproducao] = useState(null);

  const videoRefs = useRef(new Map());
  const gravadorComentario = useRef(null);
  const streamComentario = useRef(null);
  const partesComentario = useRef([]);
  const [gravandoComentario, setGravandoComentario] = useState({});
  const [audioComentario, setAudioComentario] = useState({});
  const [enviandoAudioComentario, setEnviandoAudioComentario] = useState({});
  const visualizacoesRegistadas = useRef(new Set());
  const comentariosCarregados = useRef(new Set());
  const [ficheiroVideo, setFicheiroVideo] = useState(null);
  const [videoTitulo, setVideoTitulo] = useState("");
  const [videoDescricao, setVideoDescricao] = useState("");
  const [conversas, setConversas] = useState([]);
  const [destinatarioId, setDestinatarioId] = useState("");
  const [mensagens, setMensagens] = useState([]);
  const [anexosPrivados, setAnexosPrivados] = useState([]);
  const [textoMensagem, setTextoMensagem] = useState("");
  const [mensagemRespondida, setMensagemRespondida] = useState(null);

  const gravadorMensagemPrivada = useRef(null);
  const streamMensagemPrivada = useRef(null);
  const partesMensagemPrivada = useRef([]);

  const [gravandoMensagemPrivada, setGravandoMensagemPrivada] = useState(false);
  const [enviandoAudioPrivado, setEnviandoAudioPrivado] = useState(false);
  const [audioPrivadoPreview, setAudioPrivadoPreview] = useState(null);
  const [pesquisaConversa, setPesquisaConversa] = useState("");
  const [mostrarNovaConversa, setMostrarNovaConversa] = useState(false);
  const [notificacoes, setNotificacoes] = useState([]);
  const [naoLidas, setNaoLidas] = useState(0);

  // Chamadas privadas LiveKit
  const [chamadaAtiva, setChamadaAtiva] = useState(null);
  const [chamadaRecebida, setChamadaRecebida] = useState(null);
  const [tipoChamada, setTipoChamada] = useState("video");
  const [processandoChamada, setProcessandoChamada] = useState(false);
  const chamadaAtivaRef = useRef(null);
  const chamadasIgnoradasRef = useRef(new Set());


  async function carregarBloqueados() {
    await executar(async () => {
      const d = await api("/api/amizades/bloqueados");
      const lista = Array.isArray(d)
        ? d
        : d.bloqueados || d.utilizadores || [];
      setBloqueados(lista);
    });
  }

  async function bloquearPessoa(pessoa) {
    const id = pessoa?.id || pessoa?.utilizador_id || pessoa?.bloqueado_id;

    if (!id) {
      setErro("N?o foi poss?vel identificar este utilizador.");
      return;
    }

    const nome = pessoa?.nome_completo || pessoa?.username || "este utilizador";

    if (!window.confirm(`Queres bloquear ${nome}?`)) return;

    await executar(async () => {
      await api(`/api/amizades/bloquear/${id}`, { method: "POST" });
      setEstado(`${nome} foi bloqueado.`);

      setResultados(lista =>
        lista.filter(p => Number(p.id) !== Number(id))
      );

      await carregarBloqueados();
      await carregarAmigos();
      await carregarPedidos();
    });
  }

  async function desbloquearPessoa(item) {
    const pessoa = item?.utilizador || item?.bloqueado || item;
    const id = pessoa?.id || item?.utilizador_id || item?.bloqueado_id;

    if (!id) {
      setErro("N?o foi poss?vel identificar o utilizador.");
      return;
    }

    const nome = pessoa?.nome_completo || pessoa?.username || "este utilizador";

    if (!window.confirm(`Queres desbloquear ${nome}?`)) return;

    await executar(async () => {
      await api(`/api/amizades/bloquear/${id}`, { method: "DELETE" });
      setEstado(`${nome} foi desbloqueado.`);
      await carregarBloqueados();
    });
  }


  async function abrirEncontrarPessoas() {
    setMostrarEncontrarPessoas(true);
    setTermo("");
    await executar(async () => {
      const d = await api("/api/amizades/utilizadores?busca=");
      setResultados(d.utilizadores || []);
      if (!(d.utilizadores || []).length) {
        setEstado("N?o foram encontrados outros utilizadores.");
      }
    });
  }

  async function pesquisarBloqueio(e) {
    e?.preventDefault();
  }

  const titulo = TITULOS[pagina] || ["SMART BOOK", ""];
  const amigosPorId = useMemo(() => new Map(amigos.map(a => [String(a.id), a])), [amigos]);
  const selecionado = amigosPorId.get(String(destinatarioId)) || conversas.find(c => String(c.utilizador?.id) === String(destinatarioId))?.utilizador;

  // Iniciar chamada privada
  async function iniciarChamadaPrivada(tipo) {
    if (!destinatarioId || processandoChamada || chamadaAtiva) return;

    setProcessandoChamada(true);
    setErro("");

    try {
      const resposta = await api(
        `/api/livekit/privadas/${encodeURIComponent(destinatarioId)}?tipo=${tipo}`,
        { method: "POST" }
      );

      if (!resposta.token || !resposta.livekit_url) {
        throw new Error("O servidor n?o devolveu as credenciais da chamada.");
      }

      setTipoChamada(tipo);
      setChamadaAtiva(resposta);
      chamadaAtivaRef.current = resposta;
      setEstado(tipo === "audio"
        ? "A iniciar chamada de voz..."
        : "A iniciar videochamada..."
      );
    } catch (e) {
      setErro(e.message || "N?o foi poss?vel iniciar a chamada.");
    } finally {
      setProcessandoChamada(false);
    }
  }

  // Consultar convites recebidos
  useEffect(() => {
    if (pagina !== "mensagens") return;

    let ativo = true;

    async function verificarChamadas() {
      if (chamadaAtivaRef.current) return;

      try {
        const resposta = await api("/api/livekit/pendentes");

        if (!ativo || chamadaAtivaRef.current) return;

        const lista = Array.isArray(resposta) ? resposta : [];

        const convite = lista.find(c =>
          !chamadasIgnoradasRef.current.has(Number(c.id))
        );

        if (convite) {
          setChamadaRecebida(convite);
        }
      } catch (e) {
        // N?o interromper as mensagens quando o servi?o de chamadas estiver indispon?vel.
        console.warn("Consulta de chamadas:", e.message);
      }
    }

    verificarChamadas();

    const intervalo = window.setInterval(verificarChamadas, 3000);

    return () => {
      ativo = false;
      window.clearInterval(intervalo);
    };
  }, [pagina]);

  // Atender chamada recebida
  async function atenderChamada() {
    if (!chamadaRecebida || processandoChamada) return;

    setProcessandoChamada(true);

    try {
      const resposta = await api("/api/livekit/entrar", {
        method: "POST",
        body: JSON.stringify({
          chamada_id: chamadaRecebida.id
        })
      });

      if (!resposta.token || !resposta.livekit_url) {
        throw new Error("O servidor n?o devolveu as credenciais da chamada.");
      }

      const ativa = {
        ...resposta,
        tipo: chamadaRecebida.tipo
      };

      setTipoChamada(chamadaRecebida.tipo || "video");
      setChamadaAtiva(ativa);
      chamadaAtivaRef.current = ativa;
      setChamadaRecebida(null);
    } catch (e) {
      setErro(e.message || "N?o foi poss?vel atender a chamada.");
      setChamadaRecebida(null);
    } finally {
      setProcessandoChamada(false);
    }
  }

  // Recusar chamada recebida
  async function recusarChamada() {
    if (!chamadaRecebida || processandoChamada) return;

    const convite = chamadaRecebida;
    setProcessandoChamada(true);

    try {
      await api(`/api/livekit/${convite.id}/recusar`, {
        method: "POST"
      });

      chamadasIgnoradasRef.current.add(Number(convite.id));
      setChamadaRecebida(null);
    } catch (e) {
      setErro(e.message || "N?o foi poss?vel recusar a chamada.");
    } finally {
      setProcessandoChamada(false);
    }
  }

  // Terminar chamada
  async function terminarChamada() {
    const atual = chamadaAtivaRef.current;

    if (atual?.id) {
      try {
        await api(`/api/livekit/${atual.id}/terminar`, {
          method: "POST"
        });
      } catch (e) {
        console.warn("N?o foi poss?vel atualizar o estado da chamada:", e.message);
      }
    }

    chamadaAtivaRef.current = null;
    setChamadaAtiva(null);
  }

  const conversasFiltradas = conversas.filter(c => {
    const pessoa = c.utilizador || {};
    const pesquisa = pesquisaConversa.trim().toLowerCase();

    return !pesquisa ||
      String(pessoa.nome_completo || "").toLowerCase().includes(pesquisa) ||
      String(pessoa.username || "").toLowerCase().includes(pesquisa) ||
      String(c.ultima_mensagem?.conteudo || "").toLowerCase().includes(pesquisa);
  });

  const executar = useCallback(async (acao) => {
    setCarregando(true); setErro("");
    try { await acao(); }
    catch (e) { setErro(e.message || "Não foi possível concluir a operação."); }
    finally { setCarregando(false); }
  }, []);

  const carregarAmigos = useCallback(() => executar(async () => {
    const d = await api("/api/amizades"); setAmigos(d.amigos || []);
  }), [executar]);
  const carregarPedidos = useCallback(() => executar(async () => {
    const [r, e] = await Promise.all([api("/api/amizades/pedidos/recebidos"), api("/api/amizades/pedidos/enviados")]);
    setRecebidos(r.pedidos || []); setEnviados(e.pedidos || []);
  }), [executar]);
  const carregarConversas = useCallback(() => executar(async () => {
    const d = await api("/api/mensagens"); setConversas(d.conversas || []);
    if (!destinatarioId && d.conversas?.length) setDestinatarioId(String(d.conversas[0].utilizador.id));
  }), [destinatarioId, executar]);
  const carregarVideos = useCallback(() => executar(async () => {
    const d = await api("/api/videos"); setVideos(d.videos || []);
  }), [executar]);
  const carregarNotificacoes = useCallback(() => executar(async () => {
    const d = await api("/api/notificacoes"); setNotificacoes(d.notificacoes || []); setNaoLidas(d.nao_lidas || 0);
  }), [executar]);

  useEffect(() => {
    setEstado(""); setErro("");
    if (!tokenAtual()) { setErro("Inicia sessão para utilizar esta área."); return; }
    if (pagina === "amigos") carregarAmigos();
    if (pagina === "pedidos") carregarPedidos();
    if (pagina === "mensagens") { carregarAmigos(); carregarConversas(); }
    if (pagina === "videos") carregarVideos();
    if (pagina === "notificacoes") carregarNotificacoes();
  }, [pagina, carregarAmigos, carregarPedidos, carregarConversas, carregarVideos, carregarNotificacoes]);

  useEffect(() => {
    if (pagina !== "mensagens" || !destinatarioId) { setMensagens([]); return; }
    let cancelado = false;
    api(`/api/mensagens/${encodeURIComponent(destinatarioId)}`).then(d => { if (!cancelado) setMensagens(d.mensagens || []); }).catch(e => { if (!cancelado) setErro(e.message); });
    return () => { cancelado = true; };
  }, [pagina, destinatarioId]);


  // SMART BOOK - ACTUALIZACAO AUTOMATICA
  useEffect(() => {
    if (!tokenAtual()) return;

    let activo = true;

    const actualizar = async () => {
      try {
        if (pagina === "mensagens") {
          const dados = await api("/api/mensagens");
          if (activo) {
            setConversas(dados.conversas || []);
          }
        }

        if (pagina === "notificacoes") {
          const dados = await api("/api/notificacoes");
          if (activo) {
            setNotificacoes(dados.notificacoes || []);
            setNaoLidas(Number(dados.nao_lidas || 0));
          }
        }
      } catch (erro) {
        console.error("Actualização SMART BOOK:", erro);
      }
    };

    const intervalo = window.setInterval(actualizar, 10000);

    return () => {
      activo = false;
      window.clearInterval(intervalo);
    };
  }, [pagina]);
// Carregar anexos privados sem alterar o histórico normal.
  useEffect(() => {
    if (pagina !== "mensagens" || !destinatarioId) {
      setAnexosPrivados([]);
      return;
    }

    let ativo = true;

    async function carregarAnexosPrivados() {
      try {
        const dados = await api(
          `/api/mensagens-avancadas/ficheiros/${encodeURIComponent(destinatarioId)}`
        );

        const lista = Array.isArray(dados)
          ? dados
          : dados.ficheiros || dados.anexos || [];

        if (ativo) setAnexosPrivados(lista);
      } catch (erro) {
        console.error("Erro ao carregar anexos privados:", erro);
      }
    }

    carregarAnexosPrivados();

    const intervalo = setInterval(carregarAnexosPrivados, 5000);

    return () => {
      ativo = false;
      clearInterval(intervalo);
    };
  }, [pagina, destinatarioId]);

  useEffect(() => {
    if (pagina !== "videos" || !videos.length) return;

    const elementos = document.querySelectorAll("[data-reel-id]");

    const observer = new IntersectionObserver((entradas) => {

      entradas.forEach((entrada) => {

        const elemento = entrada.target;
        const id = Number(elemento.dataset.reelId);
        const video = elemento.querySelector("video");

        if (!video) return;

        if (entrada.isIntersecting && entrada.intersectionRatio >= 0.65) {

          document.querySelectorAll(".sb-reels-video").forEach((outro) => {
            if (outro !== video) outro.pause();
          });

          video.muted = true;

          video.play().catch(() => {});

          setVideoEmReproducao(id);

          if (!visualizacoesRegistadas.current.has(id)) {

            visualizacoesRegistadas.current.add(id);

            api(`/api/videos/${id}/visualizacao`, {
              method: "POST"
            }).catch(() => {});

          }

        } else {

          video.pause();

        }

      });

    }, {
      threshold: [0.25, 0.65]
    });

    elementos.forEach(elemento => observer.observe(elemento));

    return () => {
      observer.disconnect();

      videoRefs.current.forEach(video => {
        if (video) video.pause();
      });
    };

  }, [pagina, videos]);
  async function pesquisarPessoas(e) {
    e?.preventDefault();
    await executar(async () => {
      const d = await api(`/api/amizades/utilizadores?busca=${encodeURIComponent(termo.trim())}`);
      setResultados(d.utilizadores || []);
      if (!(d.utilizadores || []).length) setEstado("Não foram encontrados utilizadores.");
    });
  }
  async function enviarPedido(pessoa) {
    await executar(async () => {
      const d = await api(`/api/amizades/pedidos/${pessoa.id}`, { method: "POST" });
      setEstado(d.mensagem || "Pedido de amizade enviado.");
      setResultados(lista => lista.map(p => p.id === pessoa.id ? { ...p, estado_amizade: "pedido_enviado" } : p));
    });
  }
  async function responderPedido(pedido, decisao) {
    await executar(async () => {
      const d = await api(`/api/amizades/pedidos/${pedido.id}`, { method: "PATCH", body: JSON.stringify({ estado: decisao }) });
      setEstado(d.mensagem || "Pedido atualizado.");
      await Promise.all([carregarPedidos(), decisao === "aceite" ? carregarAmigos() : Promise.resolve()]);
    });
  }
  async function publicarVideo(e) {
    e.preventDefault();
    if (!ficheiroVideo) { setErro("Escolhe um ficheiro de vídeo."); return; }
    await executar(async () => {
      const form = new FormData(); form.append("titulo", videoTitulo.trim()); form.append("descricao", videoDescricao.trim()); form.append("ficheiro", ficheiroVideo);
      const d = await api("/api/videos", { method: "POST", body: form });
      setEstado(d.mensagem || "Vídeo publicado."); setVideoTitulo(""); setVideoDescricao(""); setFicheiroVideo(null);
      const input = document.getElementById("sb-video-file"); if (input) input.value = "";
      await carregarVideos();
    });
  }
  async function gostarVideo(video) {

    await executar(async () => {

      await api(`/api/videos/${video.id}/like`, {
        method: "POST"
      });

      await carregarVideos();

    });

  }

  async function carregarComentarios(videoId) {

    try {

      const dados = await api(`/api/videos/${videoId}/comentarios`);

      setComentariosPorVideo(lista => ({
        ...lista,
        [videoId]: dados.comentarios || []
      }));

      comentariosCarregados.current.add(videoId);

    } catch (e) {

      setErro(e.message || "Não foi possível carregar os comentários.");

    }

  }

  async function abrirComentarios(video) {

    const id = video.id;

    setComentariosAbertos(lista => ({
      ...lista,
      [id]: !lista[id]
    }));

    if (!comentariosCarregados.current.has(id)) {
      await carregarComentarios(id);
    }

  }

  async function comentarVideo(e, video) {

    e.preventDefault();

    const texto = (textoComentario[video.id] || "").trim();
    const audio = audioComentario[video.id];

    if (!texto && !audio) {
      setErro("Escreve um comentário ou grava um áudio.");
      return;
    }

    await executar(async () => {

      const form = new FormData();

      form.append("texto", texto);
      if (audio) form.append("ficheiro_audio", audio, audio.name || "comentario.webm");

      await api(`/api/videos/${video.id}/comentarios`, {
        method: "POST",
        body: form
      });

      setTextoComentario(lista => ({
        ...lista,
        [video.id]: ""
      }));

      setAudioComentario(lista => ({
        ...lista,
        [video.id]: null
      }));

      await carregarComentarios(video.id);

      setEstado("Comentário publicado.");

    });

  }

  async function iniciarGravacaoComentario(videoId) {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error("O teu navegador não suporta gravação de áudio.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamComentario.current = stream;
      partesComentario.current = [];

      const tipos = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg"]
        .filter(tipo => MediaRecorder.isTypeSupported(tipo));

      const gravador = new MediaRecorder(
        stream,
        tipos.length ? { mimeType: tipos[0] } : undefined
      );

      gravadorComentario.current = gravador;

      gravador.ondataavailable = evento => {
        if (evento.data.size > 0) partesComentario.current.push(evento.data);
      };

      gravador.onstop = () => {
        const tipo = gravador.mimeType || "audio/webm";
        const extensao = tipo.includes("ogg") ? "ogg" : "webm";
        const ficheiro = new File(
          partesComentario.current,
          `comentario.${extensao}`,
          { type: tipo }
        );

        setAudioComentario(lista => ({ ...lista, [videoId]: ficheiro }));
        stream.getTracks().forEach(track => track.stop());
        streamComentario.current = null;
      };

      gravador.start();
      setGravandoComentario(lista => ({ ...lista, [videoId]: true }));
      setErro("");
    } catch (e) {
      setErro(e.message || "Não foi possível iniciar a gravação.");
    }
  }

  function pararGravacaoComentario(videoId) {
    if (gravadorComentario.current?.state === "recording") {
      gravadorComentario.current.stop();
    }
    setGravandoComentario(lista => ({ ...lista, [videoId]: false }));
  }

  function cancelarAudioComentario(videoId) {
    if (gravadorComentario.current?.state === "recording") {
      gravadorComentario.current.ondataavailable = null;
      gravadorComentario.current.onstop = () => {
        streamComentario.current?.getTracks().forEach(track => track.stop());
        streamComentario.current = null;
      };
      gravadorComentario.current.stop();
    }

    streamComentario.current?.getTracks().forEach(track => track.stop());
    streamComentario.current = null;

    setGravandoComentario(lista => ({ ...lista, [videoId]: false }));
    setAudioComentario(lista => ({ ...lista, [videoId]: null }));
  }

  async function apagarComentario(videoId, comentarioId) {

    if (!window.confirm("Queres apagar este comentário?")) return;

    await executar(async () => {

      await api(`/api/videos/${videoId}/comentarios/${comentarioId}`, {
        method: "DELETE"
      });

      await carregarComentarios(videoId);

      setEstado("Comentário apagado.");

    });

  }

  async function partilharVideo(video) {

    const endereco = `${window.location.origin}/?video=${video.id}`;

    try {

      if (navigator.share) {

        await navigator.share({
          title: video.titulo,
          text: video.descricao || "Vê este vídeo no SMART BOOK.",
          url: endereco
        });

      } else if (navigator.clipboard) {

        await navigator.clipboard.writeText(endereco);

        setEstado("Ligação do vídeo copiada.");

      } else {

        window.prompt("Copia a ligação do vídeo:", endereco);

      }

    } catch (e) {

      if (e.name !== "AbortError") {
        setErro("Não foi possível partilhar o vídeo.");
      }

    }

  }

  function alternarSom(videoId) {

    const video = videoRefs.current.get(videoId);

    if (!video) return;

    video.muted = !video.muted;

  }

  function alternarReproducao(videoId) {

    const video = videoRefs.current.get(videoId);

    if (!video) return;

    if (video.paused) {

      video.play().catch(() => {});

    } else {

      video.pause();

    }

  }
  
  async function iniciarGravacaoMensagemPrivada() {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error("Este navegador não suporta gravação de áudio.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamMensagemPrivada.current = stream;
      partesMensagemPrivada.current = [];

      const tipos = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4"
      ];

      const tipo = tipos.find(t => MediaRecorder.isTypeSupported(t));
      const gravador = tipo
        ? new MediaRecorder(stream, { mimeType: tipo })
        : new MediaRecorder(stream);

      gravadorMensagemPrivada.current = gravador;

      gravador.ondataavailable = evento => {
        if (evento.data && evento.data.size > 0) {
          partesMensagemPrivada.current.push(evento.data);
        }
      };

      gravador.onstop = () => {
        const blob = new Blob(partesMensagemPrivada.current, {
          type: gravador.mimeType || "audio/webm"
        });

        if (blob.size > 0) {
          setAudioPrivadoPreview(URL.createObjectURL(blob));
          gravadorMensagemPrivada.blob = blob;
        }

        stream.getTracks().forEach(track => track.stop());
        streamMensagemPrivada.current = null;
        setGravandoMensagemPrivada(false);
      };

      gravador.start();
      setGravandoMensagemPrivada(true);
      setEstado("A gravar mensagem de voz...");
    } catch (erro) {
      setEstado(erro.message || "Não foi possível iniciar a gravação.");
    }
  }

  function pararGravacaoMensagemPrivada() {
    const gravador = gravadorMensagemPrivada.current;

    if (gravador && gravador.state !== "inactive") {
      gravador.stop();
    }
  }

  function cancelarAudioPrivado() {
    if (gravadorMensagemPrivada.current?.state !== "inactive") {
      gravadorMensagemPrivada.current?.stop();
    }

    streamMensagemPrivada.current?.getTracks().forEach(track => track.stop());
    streamMensagemPrivada.current = null;
    partesMensagemPrivada.current = [];

    if (audioPrivadoPreview) {
      URL.revokeObjectURL(audioPrivadoPreview);
    }

    gravadorMensagemPrivada.blob = null;
    setAudioPrivadoPreview(null);
    setGravandoMensagemPrivada(false);
  }

  async function enviarAudioMensagemPrivada() {
    const blob = gravadorMensagemPrivada.blob;

    if (!blob || !destinatarioId) {
      setEstado("Seleciona um destinatário e grava um áudio.");
      return;
    }

    if (blob.size > 10 * 1024 * 1024) {
      setEstado("O áudio não pode ultrapassar 10 MB.");
      return;
    }

    setEnviandoAudioPrivado(true);

    try {
      const extensao = blob.type.includes("mp4") ? "m4a" : "webm";
      const form = new FormData();

      form.append("ficheiro_audio", blob, `mensagem.${extensao}`);

      const resposta = await api(
        `/api/mensagens/${destinatarioId}/audio`,
        {
          method: "POST",
          body: form
        }
      );

      const historico = await api(`/api/mensagens/${destinatarioId}`);

      setMensagens(
        Array.isArray(historico)
          ? historico
          : historico.mensagens || []
      );

      if (audioPrivadoPreview) {
        URL.revokeObjectURL(audioPrivadoPreview);
      }

      gravadorMensagemPrivada.blob = null;
      setAudioPrivadoPreview(null);
      setEstado(resposta.mensagem || "Áudio enviado com sucesso.");
    } catch (erro) {
      setEstado(erro.message || "Não foi possível enviar o áudio.");
    } finally {
      setEnviandoAudioPrivado(false);
    }
  }

async function enviarMensagem(e) {
    e.preventDefault();
    if (!destinatarioId) { setErro("Escolhe um amigo para iniciar a conversa."); return; }
    await executar(async () => {
      const d = await api(`/api/mensagens/${encodeURIComponent(destinatarioId)}`, { method: "POST", body: JSON.stringify({ conteudo: textoMensagem.trim(), reply_to_id: mensagemRespondida?.id || null }) });
      setTextoMensagem("");
      setMensagemRespondida(null); setEstado(d.mensagem || "Mensagem enviada.");
      const hist = await api(`/api/mensagens/${encodeURIComponent(destinatarioId)}`); setMensagens(hist.mensagens || []);
      const conv = await api("/api/mensagens"); setConversas(conv.conversas || []);
    });
  }
  async function marcarNotificacao(n) {
    if (n.lida) return;
    await executar(async () => { await api(`/api/notificacoes/${n.id}/ler`, { method: "PATCH" }); setNotificacoes(lista => lista.map(x => x.id === n.id ? { ...x, lida: true } : x)); setNaoLidas(v => Math.max(0, v - 1)); });
  }
  async function marcarTodas() {
    await executar(async () => { await api("/api/notificacoes/ler-todas", { method: "PATCH" }); setNotificacoes(lista => lista.map(n => ({ ...n, lida: true }))); setNaoLidas(0); setEstado("Todas as notificações foram marcadas como lidas."); });
  }
  async function apagarVideo(video) {
    if (!window.confirm(`Apagar o vídeo “${video.titulo}”?`)) return;
    await executar(async () => { await api(`/api/videos/${video.id}`, { method: "DELETE" }); setVideos(lista => lista.filter(v => v.id !== video.id)); setEstado("Vídeo apagado."); });
  }

  const urlVideo = (url) => url?.startsWith("http") ? url : `${API}${url || ""}`;
  return <div className="sb-modulo">
    <header className="sb-modulo-hero"><div className="sb-modulo-icon">{({ amigos:"♧", pedidos:"↔", videos:"▷", mensagens:"✉", notificacoes:"♧" })[pagina] || "◆"}</div><div><span className="sb-eyebrow">SMART BOOK · COMUNIDADE</span><h2>{titulo[0]}</h2><p>{titulo[1]}</p></div></header>
    {erro && <div className="sb-alerta" role="alert">{erro}</div>}{estado && <div className="sb-alerta" role="status">{estado}</div>}
    {pagina === "amigos" && <>

{mostrarPainelBloqueio && (
  <div className="sb-modal-overlay" onClick={() => setMostrarPainelBloqueio(false)}>
    <section
      id="sb-modal-bloqueio-amigos"
      className="sb-card"
      role="dialog"
      aria-modal="true"
      aria-label="Bloquear amigos"
      onClick={e => e.stopPropagation()}
      style={{
        width: "min(620px, 94vw)",
        maxHeight: "85vh",
        overflowY: "auto",
        margin: "5vh auto",
        position: "relative"
      }}
    >
      <div className="sb-card-title">
        <div>
          <h3>Bloquear amigos</h3>
          <p>Escolhe a pessoa que pretendes bloquear.</p>
        </div>
        <button
          type="button"
          className="sb-secondary"
          onClick={() => setMostrarPainelBloqueio(false)}
        >
          Fechar
        </button>
      </div>

      <input
        type="search"
        value={termoBloqueio}
        onChange={e => setTermoBloqueio(e.target.value)}
        placeholder="Pesquisar amigo pelo nome ou username..."
        style={{ width: "100%", marginBottom: "14px" }}
      />

      {amigos
        .filter(p => {
          const pesquisa = termoBloqueio.trim().toLowerCase();
          return !pesquisa ||
            String(p.nome_completo || "").toLowerCase().includes(pesquisa) ||
            String(p.username || "").toLowerCase().includes(pesquisa);
        })
        .map(p => (
          <Pessoa key={p.id} pessoa={p}>
            <button
              type="button"
              className="sb-secondary"
              disabled={carregando}
              onClick={async () => {
                await bloquearPessoa(p);
                setMostrarPainelBloqueio(false);
              }}
            >
              Bloquear
            </button>
          </Pessoa>
        ))}

      {!amigos.length && (
        <div className="sb-empty">N?o tens amigos para bloquear.</div>
      )}

      {amigos.length > 0 && !amigos.some(p => {
        const pesquisa = termoBloqueio.trim().toLowerCase();
        return !pesquisa ||
          String(p.nome_completo || "").toLowerCase().includes(pesquisa) ||
          String(p.username || "").toLowerCase().includes(pesquisa);
      }) && (
        <div className="sb-empty">Nenhum amigo corresponde ? pesquisa.</div>
      )}
    </section>
  </div>
)}


      <section className="sb-card">
  <div className="sb-card-title">
    <h3>Encontrar pessoas</h3>
    <button type="button" className="sb-secondary"
      onClick={() => document.getElementById("sb-busca-pessoas")?.focus()}>
      Encontrar pessoas
    </button>
  </div>
  <form className="sb-search" onSubmit={pesquisarPessoas}>
    <input id="sb-busca-pessoas" value={termo} onChange={e=>setTermo(e.target.value)} placeholder="Nome ou nome de utilizador"/><button disabled={carregando}>{carregando ? "A pesquisar…" : "Pesquisar"}</button></form></section>
      <section className="sb-card"><div className="sb-card-title"><h3>Os teus amigos ({amigos.length})</h3>
        <button
          type="button"
          className="sb-secondary"
          aria-label="Abrir janela de bloqueio"
          onClick={() => {
            setTermoBloqueio("");
            setMostrarPainelBloqueio(true);
          }}
        >
          Bloquear
        </button><button className="sb-secondary" onClick={carregarAmigos} disabled={carregando}>Atualizar</button></div>{amigos.map(p=><Pessoa key={p.id} pessoa={p}>
  <span className="sb-status">Amigo</span>
  <button type="button" className="sb-secondary"
    onClick={() => { setTermoBloqueio(""); setMostrarPainelBloqueio(true); }} disabled={carregando}>
    Bloquear
  </button>
</Pessoa>)}{!amigos.length && <div className="sb-empty">Ainda não tens amigos. Pesquisa utilizadores acima.</div>}</section>
      
<section className="sb-card">
  <div className="sb-card-title">
    <h3>Utilizadores bloqueados ({bloqueados.length})</h3>
    <button type="button" className="sb-secondary"
      onClick={carregarBloqueados} disabled={carregando}>
      Ver bloqueados
    </button>
  </div>

  {bloqueados.map((item, indice) => {
    const pessoa = item?.utilizador || item?.bloqueado || item;
    return (
      <Pessoa key={pessoa?.id || item?.utilizador_id || indice} pessoa={pessoa}>
        <span className="sb-status">Bloqueado</span>
        <button type="button" className="sb-secondary"
          onClick={() => desbloquearPessoa(item)} disabled={carregando}>
          Desbloquear
        </button>
      </Pessoa>
    );
  })}

  {!bloqueados.length && (
    <div className="sb-empty">N?o existem utilizadores bloqueados ou a lista ainda n?o foi carregada.</div>
  )}
</section>

{resultados.length > 0 && <section className="sb-card"><h3>Resultados da pesquisa</h3>{resultados.map(p=><Pessoa key={p.id} pessoa={p}>{p.estado_amizade === "amigos" ? <span className="sb-status">Já são amigos</span> : p.estado_amizade === "pedido_enviado" ? <span className="sb-status">Pedido enviado</span> : p.estado_amizade === "pedido_recebido" ? <button onClick={()=>setEstado("Abre Pedidos de amizade para responder ao pedido recebido.")}>Pedido recebido</button> : <button onClick={()=>enviarPedido(p)} disabled={carregando}>Adicionar amigo</button>}</Pessoa>)}</section>}
    </>}
    {pagina === "pedidos" && <>

<section className="sb-card" id="sb-encontrar-pessoas-pedidos">
  <div className="sb-card-title">
    <div>
      <h3>Encontrar pessoas</h3>
      <p>Descobre utilizadores do SMART BOOK e envia pedidos de amizade.</p>
    </div>
    <button
      type="button"
      disabled={carregando}
      onClick={abrirEncontrarPessoas}
    >
      Encontrar pessoas
    </button>
  </div>

  {mostrarEncontrarPessoas && (
    <>
      <form className="sb-search" onSubmit={pesquisarPessoas}>
        <input
          value={termo}
          onChange={e => setTermo(e.target.value)}
          placeholder="Pesquisar por nome ou username..."
        />
        <button type="submit" disabled={carregando}>
          Pesquisar
        </button>
      </form>

      <div className="sb-card-title">
        <h3>Pessoas dispon?veis ({resultados.length})</h3>
        <button
          type="button"
          className="sb-secondary"
          onClick={abrirEncontrarPessoas}
          disabled={carregando}
        >
          Atualizar lista
        </button>
      </div>

      {resultados.map(p => (
        <Pessoa key={p.id} pessoa={p}>
          {p.estado_amizade === "amigos" ? (
            <span className="sb-status">J? s?o amigos</span>
          ) : p.estado_amizade === "pedido_enviado" ? (
            <span className="sb-status">Pedido enviado</span>
          ) : p.estado_amizade === "pedido_recebido" ? (
            <span className="sb-status">Tem um pedido para responder</span>
          ) : (
            <button
              type="button"
              onClick={() => enviarPedido(p)}
              disabled={carregando}
            >
              Adicionar amigo
            </button>
          )}
        </Pessoa>
      ))}

      {!resultados.length && !carregando && (
        <div className="sb-empty">
          N?o existem pessoas para mostrar neste momento.
        </div>
      )}
    </>
  )}
</section>

<div className="sb-tabs"><button className={abaPedidos === "recebidos" ? "ativo" : ""} onClick={()=>setAbaPedidos("recebidos")}>Recebidos ({recebidos.length})</button><button className={abaPedidos === "enviados" ? "ativo" : ""} onClick={()=>setAbaPedidos("enviados")}>Enviados ({enviados.length})</button></div><section className="sb-card"><div className="sb-card-title"><h3>{abaPedidos === "recebidos" ? "Pedidos recebidos" : "Pedidos enviados"}</h3><button className="sb-secondary" onClick={carregarPedidos}>Atualizar</button></div>{(abaPedidos === "recebidos" ? recebidos : enviados).map(p=>{const pessoa = abaPedidos === "recebidos" ? p.remetente : p.destinatario; return <Pessoa key={p.id} pessoa={pessoa}>{abaPedidos === "recebidos" ? <><button onClick={()=>responderPedido(p,"aceite")} disabled={carregando}>Aceitar</button><button className="sb-secondary" onClick={()=>responderPedido(p,"recusado")} disabled={carregando}>Recusar</button>
<button type="button" className="sb-secondary" onClick={()=>bloquearPessoa(pessoa)} disabled={carregando}>Bloquear</button></> : <>
<span className="sb-status">Pendente</span>
<button type="button" className="sb-secondary" onClick={()=>bloquearPessoa(pessoa)} disabled={carregando}>Bloquear</button></>}</Pessoa>;})}{!(abaPedidos === "recebidos" ? recebidos : enviados).length && <div className="sb-empty">Não existem pedidos {abaPedidos}.</div>}</section></>}
    {pagina === "videos" && <div className="sb-reels-page">

      <div className="sb-reels-topbar">

        <div>
          <span className="sb-reels-kicker">SMART BOOK · VÍDEOS</span>
          <h2>Reels</h2>
          <p>Descobre vídeos partilhados pela comunidade.</p>
        </div>

        <button
          className="sb-reels-publish-button"
          onClick={() => setMostrarPublicacao(v => !v)}
        >
          ＋ Publicar vídeo
        </button>
        <button
          type="button"
          className="sb-reels-publish-button"
          onClick={() => setMostrarEstudio(v => !v)}
        >
          ＋ Estúdio de criação
        </button>


      </div>

      {mostrarEstudio && (
        <section className="sb-estudio-integrado">
          <div style={{display: "flex", justifyContent: "flex-end", marginBottom: "12px"}}>
            <button
              type="button"
              className="sb-reels-close"
              onClick={() => setMostrarEstudio(false)}
            >
              Fechar Estúdio ×
            </button>
          </div>
          <EstudioVideos />
        </section>
      )}

      {mostrarPublicacao && <section className="sb-reels-upload">

        <div className="sb-reels-upload-header">
          <div>
            <span className="sb-reels-kicker">NOVA PUBLICAÇÃO</span>
            <h3>Partilha um vídeo</h3>
          </div>

          <button
            type="button"
            className="sb-reels-close"
            onClick={() => setMostrarPublicacao(false)}
          >
            ×
          </button>
        </div>

        <form className="sb-stack" onSubmit={publicarVideo}>

          <label>
            Título
            <input
              value={videoTitulo}
              onChange={e => setVideoTitulo(e.target.value)}
              required
              maxLength={200}
              placeholder="Dá um título ao teu vídeo"
            />
          </label>

          <label>
            Descrição
            <textarea
              value={videoDescricao}
              onChange={e => setVideoDescricao(e.target.value)}
              maxLength={5000}
              rows={3}
              placeholder="Escreve uma descrição..."
            />
          </label>

          <label>
            Vídeo (MP4, WebM, MOV ou MKV · máximo 100 MB)
            <input
              id="sb-video-file"
              type="file"
              accept="video/mp4,video/webm,video/quicktime,video/x-matroska,.mp4,.webm,.mov,.mkv"
              onChange={e => setFicheiroVideo(e.target.files?.[0] || null)}
              required
            />
          </label>

          <button disabled={carregando}>
            {carregando ? "A publicar..." : "Publicar agora"}
          </button>

        </form>

      </section>}

      <div className="sb-reels-feed">

        {videos.map(v => {

          const id = v.id;
          const comentarios = comentariosPorVideo[id] || [];
          const autor = v.autor || {};
          const gostos = v.total_likes ?? v.likes_count ?? v.numero_likes ?? v.likes ?? 0;
          const totalComentarios = v.total_comentarios ?? v.comments_count ?? v.numero_comentarios ?? comentarios.length;
          const visualizacoes = v.total_visualizacoes ?? v.views_count ?? v.numero_visualizacoes ?? 0;

          const foto = autor.foto_url
            ? (autor.foto_url.startsWith("http") ? autor.foto_url : `${API}${autor.foto_url}`)
            : "";

          return <article
            className="sb-reels-card"
            key={id}
            data-reel-id={id}
          >

            <div className="sb-reels-video-stage">

              <video
                ref={elemento => {
                  if (elemento) videoRefs.current.set(id, elemento);
                  else videoRefs.current.delete(id);
                }}
                className="sb-reels-video"
                data-reel-video={id}
                src={urlVideo(v.url_video)}
                loop
                muted
                playsInline
                preload="metadata"
                onClick={() => alternarReproducao(id)}
              />

              <div className="sb-reels-video-gradient"></div>

              <div className="sb-reels-video-controls">

                <button
                  type="button"
                  onClick={() => alternarReproducao(id)}
                  title="Reproduzir ou pausar"
                >
                  ▶
                </button>

                <button
                  type="button"
                  onClick={() => alternarSom(id)}
                  title="Ativar ou desativar som"
                >
                  {videoRefs.current.get(id)?.muted ? "🔇" : "🔊"}
                </button>

              </div>

              <div className="sb-reels-video-info">

                <div className="sb-reels-author">

                  {foto
                    ? <img src={foto} alt="" />
                    : <div className="sb-reels-avatar">
                        {(autor.nome_completo || autor.username || "U").slice(0, 1).toUpperCase()}
                      </div>
                  }

                  <div>
                    <strong>{autor.nome_completo || autor.username || "Utilizador"}</strong>
                    <small>@{autor.username || "utilizador"} · {dataCurta(v.data_criacao)}</small>
                  </div>

                </div>

                <h3>{v.titulo}</h3>

                {v.descricao && <p>{v.descricao}</p>}

              </div>

            </div>

            <div className="sb-reels-actions">

              <button
                type="button"
                onClick={() => gostarVideo(v)}
                disabled={carregando}
              >
                ♡ <span>Gosto</span>
                <strong>{gostos}</strong>
              </button>

              <button
                type="button"
                onClick={() => abrirComentarios(v)}
              >
                ◯ <span>Comentar</span>
                <strong>{totalComentarios}</strong>
              </button>

              <button
                type="button"
                onClick={() => partilharVideo(v)}
              >
                ↗ <span>Partilhar</span>
              </button>

              <div className="sb-reels-views">
                ▶ {visualizacoes} visualizações
              </div>

              {v.pode_apagar && <button
                type="button"
                className="sb-reels-delete"
                onClick={() => apagarVideo(v)}
                disabled={carregando}
              >
                Apagar
              </button>}

            </div>

            {comentariosAbertos[id] && <section className="sb-reels-comments">

              <div className="sb-reels-comments-header">
                <h4>Comentários</h4>

                <button
                  type="button"
                  onClick={() => setComentariosAbertos(lista => ({
                    ...lista,
                    [id]: false
                  }))}
                >
                  Fechar
                </button>
              </div>

              <div className="sb-reels-comments-list">

                {comentarios.map(c => {

                  const pessoa = c.utilizador || c.autor || c.user || {};

                  return <div className="sb-reels-comment" key={c.id}>

                    <div className="sb-reels-comment-avatar">
                      {(pessoa.nome_completo || pessoa.username || "U").slice(0, 1).toUpperCase()}
                    </div>

                    <div className="sb-reels-comment-content">

                      <strong>{pessoa.nome_completo || pessoa.username || "Utilizador"}</strong>

                      {c.texto && <p>{c.texto}</p>}

                      {c.audio_url && (
                        <audio controls preload="metadata" src={urlVideo(c.audio_url)} />
                      )}

                      <small>{dataCurta(c.data_criacao)}</small>

                    </div>

                    {(c.pode_apagar || String(c.user_id) === String(utilizador?.id)) &&
                      <button
                        type="button"
                        className="sb-reels-delete-comment"
                        onClick={() => apagarComentario(id, c.id)}
                      >
                        Apagar
                      </button>
                    }

                  </div>;

                })}

                {!comentarios.length && <p className="sb-reels-no-comments">
                  Ainda não existem comentários. Sê o primeiro!
                </p>}

              </div>

              <form
                className="sb-reels-comment-form"
                onSubmit={e => comentarVideo(e, v)}
              >

                <input
                  value={textoComentario[id] || ""}
                  onChange={e => setTextoComentario(lista => ({
                    ...lista,
                    [id]: e.target.value
                  }))}
                  placeholder="Escreve um comentário..."
                  maxLength={3000}
                />

                {gravandoComentario[id] ? (
                  <button type="button" onClick={() => pararGravacaoComentario(id)}>
                    Parar gravação
                  </button>
                ) : (
                  <button type="button" onClick={() => iniciarGravacaoComentario(id)}>
                    🎙 Gravar áudio
                  </button>
                )}

                {audioComentario[id] && (
                  <div className="sb-audio-preview">
                    <audio controls src={URL.createObjectURL(audioComentario[id])} />
                    <button type="button" onClick={() => cancelarAudioComentario(id)}>
                      Remover áudio
                    </button>
                  </div>
                )}

                <button disabled={carregando}>
                  Enviar
                </button>

              </form>

            </section>}

          </article>;

        })}

        {!videos.length && <div className="sb-reels-empty">
          <span>▷</span>
          <h3>Ainda não existem vídeos</h3>
          <p>Publica o primeiro vídeo e partilha-o com a comunidade SMART BOOK.</p>
          <button
            type="button"
            onClick={() => setMostrarPublicacao(true)}
          >
            Publicar primeiro vídeo
          </button>
        </div>}

      </div>

      <button
        className="sb-reels-refresh"
        onClick={carregarVideos}
        disabled={carregando}
      >
        {carregando ? "A atualizar..." : "↻ Atualizar vídeos"}
      </button>

    </div>}
        {pagina === "mensagens" && <>
      <section className="sb-messenger">

        <aside className="sb-messenger-sidebar">

          <div className="sb-messenger-sidebar-top">
            <div>
              <span className="sb-messenger-label">SMART BOOK</span>
              <h3>Conversas</h3>
              <p>As tuas mensagens privadas</p>
          <HistoricoChamadas />
            </div>

            <button
              type="button"
              className="sb-messenger-new"
              onClick={() => setMostrarNovaConversa(v => !v)}
              title="Nova conversa"
            >
              +
            </button>
          </div>

          <div className="sb-messenger-search">
            <span>⌕</span>
            <input
              type="search"
              value={pesquisaConversa}
              onChange={e => setPesquisaConversa(e.target.value)}
              placeholder="Pesquisar conversas..."
            />
          </div>

          {mostrarNovaConversa && (
            <div className="sb-messenger-new-box">
              <label htmlFor="sb-nova-conversa">Iniciar conversa</label>

              <select
                id="sb-nova-conversa"
                value=""
                onChange={e => {
                  if (e.target.value) {
                    setDestinatarioId(e.target.value);
                    setMostrarNovaConversa(false);
                    setPesquisaConversa("");
                  }
                }}
              >
                <option value="">Escolher amigo...</option>
                {amigos.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.nome_completo || a.username}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="sb-messenger-list">

            {conversasFiltradas.map(c => {
              const pessoa = c.utilizador || {};
              const id = String(pessoa.id);
              const ativo = id === String(destinatarioId);

              return (
                <button
                  type="button"
                  key={id}
                  className={`sb-messenger-contact ${ativo ? "ativo" : ""}`}
                  onClick={() => setDestinatarioId(id)}
                >
                  <div className="sb-messenger-avatar">
                    {(pessoa.nome_completo || pessoa.username || "U").slice(0, 1).toUpperCase()}
                  </div>

                  <div className="sb-messenger-contact-info">
                    <strong>{pessoa.nome_completo || pessoa.username || "Utilizador"}</strong>

                    <span>
                      {c.ultima_mensagem?.conteudo || "Inicia uma conversa"}
                    </span>
                  </div>

                  {Number(c.mensagens_nao_lidas || 0) > 0 && (
                    <span className="sb-messenger-unread">
                      {c.mensagens_nao_lidas}
                    </span>
                  )}
                </button>
              );
            })}

            {!conversasFiltradas.length && (
              <div className="sb-messenger-empty-list">
                {pesquisaConversa
                  ? "Nenhuma conversa encontrada."
                  : "Ainda não tens conversas. Usa o botão + para começar."}
              </div>
            )}

          </div>

          <button
            type="button"
            className="sb-messenger-refresh"
            onClick={() => {
              carregarAmigos();
              carregarConversas();
            }}
            disabled={carregando}
          >
            ↻ Atualizar conversas
          </button>

        </aside>

        <section className="sb-messenger-chat">

          {destinatarioId && selecionado ? (
            <>
              <header className="sb-messenger-chat-header">

                <div className="sb-messenger-avatar grande">
                  {(selecionado.nome_completo || selecionado.username || "U").slice(0, 1).toUpperCase()}
                </div>

                <div>
                  <strong>
                    {selecionado.nome_completo || selecionado.username}
                  </strong>
                  <span>@{selecionado.username || "utilizador"}</span>
                </div>

                <div className="sb-messenger-call-actions">
                  <button
                    type="button"
                    className="sb-messenger-call-button"
                    title="Chamada de voz"
                    disabled={processandoChamada || !!chamadaAtiva}
                    onClick={() => solicitarChamadaGlobal("privada", destinatarioId, "audio")}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2A19.79 19.79 0 0 1 11.19 18a19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.09 3.18 2 2 0 0 1 4.08 1h3a2 2 0 0 1 2 1.72c.12.96.35 1.9.7 2.8a2 2 0 0 1-.45 2.11L8.06 8.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.35 1.84.58 2.8.7A2 2 0 0 1 22 16.92z"/>
                    </svg>
                  </button>

                  <button
                    type="button"
                    className="sb-messenger-call-button"
                    title="Videochamada"
                    disabled={processandoChamada || !!chamadaAtiva}
                    onClick={() => solicitarChamadaGlobal("privada", destinatarioId, "video")}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="6" width="13" height="12" rx="2"/>
                      <path d="m16 10 5-3v10l-5-3"/>
                    </svg>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    api(`/api/mensagens/${encodeURIComponent(destinatarioId)}`)
                      .then(d => setMensagens(d.mensagens || []))
                      .catch(e => setErro(e.message));
                  }}
                  className="sb-messenger-refresh-chat"
                  title="Atualizar mensagens"
                >
                  ↻
                </button>

              </header>

              <div className="sb-messenger-history">

                <div className="sb-messenger-date">
                  CONVERSA PRIVADA
                </div>

                {[
                  ...mensagens,
                  ...anexosPrivados.map(item => ({
                    id: `anexo-${item.id}`,
                    anexo_id: item.id,
                    tipo_mensagem: "anexo",
                    nome: item.nome || item.nome_original || "Ficheiro",
                    tipo_mime: item.tipo_mime || item.tipo || "",
                    remetente_id: item.remetente_id,
                    data_criacao: item.data_criacao
                  }))
                ].sort((a, b) =>
                  new Date(a.data_criacao || 0) -
                  new Date(b.data_criacao || 0)
                ).map(m => {
                  const minha = Number(m.remetente_id) === Number(utilizador?.id);

                  return (
                    <article
                      className={`sb-messenger-message sb-messenger-reply-swipe ${minha ? "minha" : "recebida"}`}
                      key={m.id}
                      onTouchStart={e => {
                        e.currentTarget.dataset.touchX = String(e.touches[0].clientX);
                      }}
                      onTouchEnd={e => {
                        const inicio = Number(e.currentTarget.dataset.touchX || 0);
                        const deslocamento = e.changedTouches[0].clientX - inicio;
                        if (deslocamento < -65) setMensagemRespondida(m);
                      }}
                    >
                      {!minha && (
                        <div className="sb-messenger-small-avatar">
                          {(selecionado.nome_completo || selecionado.username || "U").slice(0, 1).toUpperCase()}
                        </div>
                      )}

                      <div className="sb-messenger-bubble">
                        {m.tipo_mensagem === "anexo" ? (
                          <AnexoPrivadoMensagem anexo={m} />
                        ) : (
                          <>
                        {m.reply_to && (
                          <div className="sb-messenger-reply-preview">
                            <strong>
                              {Number(m.reply_to.remetente_id) === Number(utilizador?.id)
                                ? "Tu"
                                : (selecionado.nome_completo || selecionado.username)}
                            </strong>
                            <span>{m.reply_to.conteudo || "Mensagem de áudio"}</span>
                          </div>
                        )}
                        {m.conteudo && <p>{m.conteudo}</p>}
        {m.audio_url && (
          <audio
            controls
            preload="metadata"
            src={m.audio_url.startsWith("http") ? m.audio_url : `${API}${m.audio_url}`}
          />
        )}
                          </>
                        )}
                        <time>{dataCurta(m.data_criacao)}</time>
                      </div>
                    </article>
                  );
                })}

                {!mensagens.length && !anexosPrivados.length && (
                  <div className="sb-messenger-welcome">
                    <div className="sb-messenger-welcome-icon">✉</div>
                    <h3>Esta conversa está pronta.</h3>
                    <p>Envia uma mensagem para começar a conversar.</p>
                  </div>
                )}

              </div>

              {mensagemRespondida && (
                <div className="sb-messenger-reply-composer">
                  <div>
                    <strong>
                      A responder a {Number(mensagemRespondida.remetente_id) === Number(utilizador?.id)
                        ? "ti próprio"
                        : (selecionado.nome_completo || selecionado.username)}
                    </strong>
                    <span>
                      {mensagemRespondida.conteudo || "Mensagem de áudio"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMensagemRespondida(null)}
                    aria-label="Cancelar resposta"
                    title="Cancelar resposta"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="m18 6-12 12M6 6l12 12"/>
                    </svg>
                  </button>
                </div>
              )}
              <form className="sb-messenger-composer" onSubmit={enviarMensagem}>
                <AnexosConversa tipo="privado" referenciaId={destinatarioId} />

                {!gravandoMensagemPrivada && !audioPrivadoPreview && (
                  <button
                    type="button"
                    className="sb-botao-audio"
                    onClick={iniciarGravacaoMensagemPrivada}
                    disabled={enviandoAudioPrivado}
                    title="Gravar mensagem de voz"
                    aria-label="Gravar mensagem de voz"
                  >
                    <svg viewBox="0 0 24 24" width="22" height="22"
                      fill="none" stroke="currentColor" strokeWidth="2"
                      strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="2" width="6" height="12" rx="3"/>
                      <path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/>
                    </svg>
                  </button>
                )}

                {gravandoMensagemPrivada && (
                  <button
                    type="button"
                    className="sb-botao-audio sb-audio-gravando"
                    onClick={pararGravacaoMensagemPrivada}
                  >
                    Parar
                  </button>
                )}

                {audioPrivadoPreview && (
                  <div className="sb-audio-preparado sb-audio-privado-preparado">
                    <audio controls src={audioPrivadoPreview} />
                    <button
                      type="button"
                      onClick={cancelarAudioPrivado}
                      disabled={enviandoAudioPrivado}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={enviarAudioMensagemPrivada}
                      disabled={enviandoAudioPrivado}
                    >
                      {enviandoAudioPrivado ? "A enviar..." : "Enviar áudio"}
                    </button>
                  </div>
                )}

                <textarea
                  value={textoMensagem}
                  onChange={e => setTextoMensagem(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  rows={1}
                  maxLength={5000}
                  required
                  placeholder="Escreve uma mensagem..."
                />

                <button
                  type="submit"
                  disabled={carregando || !textoMensagem.trim()}
                  title="Enviar mensagem"
                >
                  {carregando ? "..." : "➤"}
                </button>

              </form>

              <div className="sb-messenger-hint">
                Enter para enviar · Shift + Enter para nova linha
              </div>
            </>
          ) : (
            <div className="sb-messenger-no-chat">
              <div className="sb-messenger-welcome-icon">✉</div>
              <h3>As tuas mensagens</h3>
              <p>Escolhe uma conversa ou começa uma nova.</p>

              {!amigos.length && (
                <small>
                  Só podes enviar mensagens privadas a utilizadores que aceitaram o teu pedido de amizade.
                </small>
              )}

              <button
                type="button"
                onClick={() => setMostrarNovaConversa(true)}
              >
                + Nova conversa
              </button>
            </div>
          )}

        </section>

      </section>
    </>}
    {pagina === "notificacoes" && (
  <section className="sb-card sb-notifications-center">

    <div className="sb-card-title">
      <div>
        <h3>Centro de notificações</h3>
        <p>{naoLidas} notificações por ler</p>
      </div>

      <div>
        <button
          type="button"
          className="sb-secondary"
          onClick={marcarTodas}
          disabled={carregando || naoLidas === 0}
        >
          Marcar todas como lidas
        </button>

        <button
          type="button"
          className="sb-secondary"
          onClick={carregarNotificacoes}
          disabled={carregando}
        >
          Atualizar
        </button>
      </div>
    </div>

    <div className="sb-notifications-list">

      {notificacoes.map(n => {
        const tipo = String(n.tipo || "").toLowerCase();
        const titulo = String(n.titulo || "").toLowerCase();
        const mensagem = String(n.mensagem || "").toLowerCase();

        const ehCaren =
          tipo.includes("caren") ||
          titulo.includes("caren") ||
          mensagem.includes("caren");

        const ehAdmin =
          tipo.includes("admin") ||
          tipo.includes("broadcast") ||
          tipo.includes("comunicado") ||
          titulo.includes("comunicado oficial");

        const autor = n.autor || {};

        const remetente = ehCaren
          ? "CAREN"
          : ehAdmin
            ? "SMART BOOK"
            : autor.nome_completo || autor.username || "SMART BOOK";

        const foto = !ehCaren && !ehAdmin && autor.foto_url
          ? (
              autor.foto_url.startsWith("http")
                ? autor.foto_url
                : `${API}${autor.foto_url}`
            )
          : "";

        const inicial = remetente.slice(0, 1).toUpperCase();

        return (
          <article
            key={n.id}
            className={`sb-message sb-notification-item ${
              n.lida ? "" : "sb-notification-unread"
            }`}
          >

            <div className="sb-notification-avatar">
              {foto ? (
                <img src={foto} alt={remetente} />
              ) : (
                <span>
                  {ehCaren ? "C" : ehAdmin ? "S" : inicial}
                </span>
              )}
            </div>

            <div className="sb-notification-content">

              <div className="sb-notification-heading">
                <strong>{remetente}</strong>

                {!n.lida && (
                  <span className="sb-notification-new">
                    NOVA
                  </span>
                )}
              </div>

              <small className="sb-notification-origin">
                {ehCaren
                  ? "Assistente CAREN"
                  : ehAdmin
                    ? "Comunicado administrativo SMART BOOK"
                    : "Atividade de um utilizador"}
              </small>

              <h4>{n.titulo || "Notificação"}</h4>

              <p>{n.mensagem}</p>

              <small>{dataCurta(n.data_criacao)}</small>

              {!n.lida && (
                <button
                  type="button"
                  className="sb-secondary"
                  onClick={() => marcarNotificacao(n)}
                  disabled={carregando}
                >
                  Marcar como lida
                </button>
              )}

            </div>

          </article>
        );
      })}

      {!notificacoes.length && (
        <div className="sb-empty">
          <h3>Estás em dia!</h3>
          <p>Não tens notificações neste momento.</p>
        </div>
      )}

    </div>
  </section>
)}
    {chamadaRecebida && !chamadaAtiva && (
      <div className="sb-incoming-call-overlay">
        <div className="sb-incoming-call-card">
          <div className="sb-incoming-call-icon">
            {chamadaRecebida.tipo === "audio" ? "?" : "?"}
          </div>

          <h2>Chamada recebida</h2>
          <p>
            {chamadaRecebida.tipo === "audio"
              ? "Est?o a ligar-te por voz."
              : "Est?o a fazer-te uma videochamada."}
          </p>

          <div className="sb-incoming-call-actions">
            <button
              type="button"
              className="sb-call-reject"
              disabled={processandoChamada}
              onClick={recusarChamada}
            >
              Recusar
            </button>

            <button
              type="button"
              className="sb-call-accept"
              disabled={processandoChamada}
              onClick={atenderChamada}
            >
              {processandoChamada ? "A ligar..." : "Atender"}
            </button>
          </div>
        </div>
      </div>
    )}

    {chamadaAtiva && (
      <ChamadaLiveKit
        chamada={chamadaAtiva}
        token={chamadaAtiva.token}
        onFechar={terminarChamada}
      />
    )}

    
  </div>;
}


