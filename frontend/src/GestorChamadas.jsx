import React, { useCallback, useEffect, useRef, useState } from "react";
import ChamadaLiveKit from "./ChamadaLiveKit";
import "./modulos-novos.css";

const API = import.meta.env.VITE_API_URL || (
  import.meta.env.DEV
    ? "http://127.0.0.1:8000"
    : window.location.origin
);

async function pedidoLiveKit(token, url, opcoes = {}) {
  const resposta = await fetch(`${API}${url}`, {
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
      dados.detail || dados.message || "Não foi possível concluir a operação."
    );
  }

  return dados;
}

export default function GestorChamadas({ utilizador, token }) {
  const [convite, setConvite] = useState(null);
  const [chamada, setChamada] = useState(null);
  const [processando, setProcessando] = useState(false);
  const [erro, setErro] = useState("");

  const chamadaRef = useRef(null);
  const conviteRef = useRef(null);
  const processandoRef = useRef(false);
  const encerramentoRef = useRef(false);
  const ignoradasRef = useRef(new Set());

  useEffect(() => {
    chamadaRef.current = chamada;
  }, [chamada]);

  useEffect(() => {
    conviteRef.current = convite;
  }, [convite]);

  // SMART BOOK - TOQUE DE CHAMADA
  useEffect(() => {
    if (!convite) return;

    let audioContext;
    let intervalo;
    let ativo = true;

    const tocar = async () => {
      try {
        const AudioContextClass =
          window.AudioContext || window.webkitAudioContext;

        if (!AudioContextClass || !ativo) return;

        if (!audioContext) {
          audioContext = new AudioContextClass();
        }

        if (audioContext.state === "suspended") {
          await audioContext.resume();
        }

        const agora = audioContext.currentTime;

        [0, 0.24].forEach((atraso) => {
          const oscilador = audioContext.createOscillator();
          const volume = audioContext.createGain();

          oscilador.type = "sine";
          oscilador.frequency.setValueAtTime(
            740,
            agora + atraso
          );

          volume.gain.setValueAtTime(
            0.0001,
            agora + atraso
          );

          volume.gain.exponentialRampToValueAtTime(
            0.12,
            agora + atraso + 0.025
          );

          volume.gain.exponentialRampToValueAtTime(
            0.0001,
            agora + atraso + 0.18
          );

          oscilador.connect(volume);
          volume.connect(audioContext.destination);

          oscilador.start(agora + atraso);
          oscilador.stop(agora + atraso + 0.2);
        });
      } catch (erro) {
        console.warn("[SMART BOOK] Áudio de chamada indisponível:", erro);
      }
    };

    tocar();
    intervalo = window.setInterval(tocar, 3000);

    return () => {
      ativo = false;
      window.clearInterval(intervalo);

      if (audioContext && audioContext.state !== "closed") {
        audioContext.close().catch(() => {});
      }
    };
  }, [convite]);

  // Notificação visual do navegador.
  useEffect(() => {
    if (!convite || !("Notification" in window)) return;

    if (Notification.permission !== "granted") return;

    try {
      const notificacao = new Notification(
        convite.categoria === "grupo"
          ? "Chamada de grupo"
          : "Chamada privada",
        {
          body:
            (convite.nome_completo || convite.username || "Alguém") +
            " está a ligar para ti.",
          icon: convite.foto_perfil || undefined,
          tag: `smartbook-chamada-${convite.id}`
        }
      );

      notificacao.onclick = () => {
        window.focus();
        notificacao.close();
      };

      return () => notificacao.close();
    } catch (erro) {
      console.warn("[SMART BOOK] Notificação indisponível:", erro);
    }
  }, [convite]);

  const iniciarChamada = useCallback(async ({
    categoria = "privada",
    referencia_id,
    tipo = "video"
  }) => {
    if (processandoRef.current || chamadaRef.current) return;

    if (!referencia_id || !["privada", "grupo"].includes(categoria)) {
      return;
    }

    processandoRef.current = true;
    setProcessando(true);
    setErro("");

    try {
      const rota = categoria === "grupo"
        ? `/api/livekit/grupos/${referencia_id}?tipo=${tipo}`
        : `/api/livekit/privadas/${referencia_id}?tipo=${tipo}`;

      const resposta = await pedidoLiveKit(token, rota, {
        method: "POST"
      });

      const nova = {
        ...resposta,
        tipo: resposta.tipo || tipo,
        categoria
      };

      chamadaRef.current = nova;
      setChamada(nova);
    } catch (e) {
      setErro(e.message);
    } finally {
      processandoRef.current = false;
      setProcessando(false);
    }
  }, [token]);

  useEffect(() => {
    const receberPedido = (evento) => {
      iniciarChamada(evento.detail || {});
    };

    window.addEventListener(
      "smartbook:iniciar-chamada",
      receberPedido
    );

    return () => {
      window.removeEventListener(
        "smartbook:iniciar-chamada",
        receberPedido
      );
    };
  }, [iniciarChamada]);

  const atualizarConvites = useCallback(async () => {
    if (!token || !utilizador) return;

    try {
      const dados = await pedidoLiveKit(
        token,
        "/api/livekit/pendentes/detalhados"
      );

      const lista = Array.isArray(dados)
        ? dados
        : (dados.chamadas || dados.items || []);

      const atual = conviteRef.current;

      if (atual) return;

      const proximo = lista.find(item =>
        item.estado === "a_tocar" &&
        !ignoradasRef.current.has(Number(item.id))
      );

      if (proximo) {
        setConvite(proximo);
      }
    } catch (e) {
      console.error("[SMART BOOK] Erro ao consultar chamadas:", e);
    }
  }, [token, utilizador]);

  useEffect(() => {
    atualizarConvites();

    const intervalo = window.setInterval(
      atualizarConvites,
      3000
    );

    return () => window.clearInterval(intervalo);
  }, [atualizarConvites]);

  const aceitarChamada = async () => {
    if (!conviteRef.current || processandoRef.current) return;

    const atual = conviteRef.current;

    processandoRef.current = true;
    setProcessando(true);
    setErro("");

    try {
      const resposta = await pedidoLiveKit(
        token,
        "/api/livekit/entrar",
        {
          method: "POST",
          body: JSON.stringify({
            chamada_id: atual.id
          })
        }
      );

      const nova = {
        ...resposta,
        tipo: resposta.tipo || atual.tipo || "video",
        categoria: resposta.categoria || atual.categoria
      };

      conviteRef.current = null;
      chamadaRef.current = nova;

      setConvite(null);
      setChamada(nova);
    } catch (e) {
      setErro(e.message);
    } finally {
      processandoRef.current = false;
      setProcessando(false);
    }
  };

  const recusarChamada = async () => {
    if (!conviteRef.current || processandoRef.current) return;

    const atual = conviteRef.current;

    processandoRef.current = true;
    setProcessando(true);

    try {
      await pedidoLiveKit(
        token,
        `/api/livekit/${atual.id}/recusar`,
        { method: "POST" }
      );

      ignoradasRef.current.add(Number(atual.id));
      conviteRef.current = null;
      setConvite(null);
    } catch (e) {
      setErro(e.message);
    } finally {
      processandoRef.current = false;
      setProcessando(false);
    }
  };

  const terminarChamada = async () => {
    const atual = chamadaRef.current;

    if (!atual || encerramentoRef.current) return;

    encerramentoRef.current = true;

    try {
      await pedidoLiveKit(
        token,
        `/api/livekit/${atual.chamada_id || atual.id}/terminar`,
        { method: "POST" }
      );
    } catch (e) {
      console.error("[SMART BOOK] Erro ao terminar chamada:", e);
    } finally {
      chamadaRef.current = null;
      setChamada(null);
      encerramentoRef.current = false;
    }
  };

  if (!utilizador) return null;

  return (
    <>
      {convite && !chamada && (
        <div className="sb-global-call-overlay">
          <div className="sb-global-call-card">
            <div className="sb-global-call-icon">
              {convite.tipo === "audio" ? "☎" : "📹"}
            </div>

            <h2>
              {convite.categoria === "grupo"
                ? "Chamada de grupo"
                : "Chamada privada"}
            </h2>

            <div className="sb-global-caller">
              {convite.foto_perfil || convite.avatar ? (
                <img
                  src={convite.foto_perfil || convite.avatar}
                  alt="Fotografia de quem está a ligar"
                />
              ) : (
                <div className="sb-global-caller-avatar">
                  {(convite.nome_completo || convite.username || "U")
                    .slice(0, 1)
                    .toUpperCase()}
                </div>
              )}

              <strong>
                {convite.nome_completo ||
                  convite.username ||
                  (convite.categoria === "grupo"
                    ? "Um membro do grupo"
                    : "Utilizador SMART BOOK")}
              </strong>
            </div>

            <p>
              {convite.tipo === "audio"
                ? "Está a receber uma chamada de áudio"
                : "Está a receber uma chamada de vídeo"}
            </p>

            {convite.nome_grupo && (
              <p className="sb-global-group-name">
                Grupo: {convite.nome_grupo}
              </p>
            )}

            {erro && (
              <div className="sb-global-call-error">{erro}</div>
            )}

            <div className="sb-global-call-actions">
              <button
                type="button"
                disabled={processando}
                onClick={recusarChamada}
                className="sb-global-call-reject"
              >
                Recusar
              </button>

              <button
                type="button"
                disabled={processando}
                onClick={aceitarChamada}
                className="sb-global-call-accept"
              >
                {processando ? "A aguardar..." : "Atender"}
              </button>
            </div>
          </div>
        </div>
      )}

      {chamada && (
        <ChamadaLiveKit
          chamada={chamada}
          token={chamada.token}
          onFechar={terminarChamada}
        />
      )}

      {processando && !convite && !chamada && (
        <div className="sb-global-call-status">
          A iniciar chamada...
        </div>
      )}

      {erro && !convite && !chamada && (
        <div className="sb-global-call-status sb-global-call-error">
          {erro}
          <button onClick={() => setErro("")}>Fechar</button>
        </div>
      )}
    </>
  );
}