import CarenEstudio from "./CarenEstudio";
import React, { useEffect, useRef, useState } from "react";


const API = import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://127.0.0.1:8000" : "");

const EFEITOS = [
  { id: "normal", nome: "Normal", emoji: "◯", filtro: "none" },
  { id: "beleza", nome: "Beleza", emoji: "✨", filtro: "brightness(1.12) saturate(1.15)" },
  { id: "cinema", nome: "Cinema", emoji: "🎬", filtro: "contrast(1.2) saturate(.85)" },
  { id: "frio", nome: "Frio", emoji: "❄️", filtro: "hue-rotate(15deg) saturate(.8)" },
  { id: "quente", nome: "Quente", emoji: "🌅", filtro: "sepia(.25) saturate(1.3)" },
  { id: "pb", nome: "Preto e branco", emoji: "⚫", filtro: "grayscale(1)" }
];

const STICKERS = ["😀", "🐶", "🐱", "👑", "😎", "👽", "❤️", "🦋", "🔥", "✨"];

export default function EstudioVideos() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const animacaoCanvasRef = useRef(null);

  const [cameraLigada, setCameraLigada] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [ficheiro, setFicheiro] = useState(null);
  const [preview, setPreview] = useState("");
  const [modo, setModo] = useState("video");
  const [camera, setCamera] = useState("user");
  const [efeito, setEfeito] = useState(EFEITOS[0]);
  const [sticker, setSticker] = useState("");
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [estado, setEstado] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [duracao, setDuracao] = useState(0);

  useEffect(() => {
    return () => {
      pararCamera();
      if (preview) URL.revokeObjectURL(preview);
    };
  }, []);

  useEffect(() => {
    if (!gravando) return;
    const intervalo = setInterval(() => {
      setDuracao(v => v + 1);
    }, 1000);
    return () => clearInterval(intervalo);
  }, [gravando]);

  async function iniciarCamera() {
    try {
      pararCamera();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: {
          facingMode: camera,
          width: { ideal: 1280 },
          height: { ideal: 1920 }
        }
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setCameraLigada(true);
      setEstado("");
    } catch (erro) {
      setEstado(
        "Não foi possível abrir a câmara. Verifica as permissões e utiliza HTTPS ou localhost."
      );
    }
  }

  function pararCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setCameraLigada(false);
  }

  async function trocarCamera() {
    const nova = camera === "user" ? "environment" : "user";
    setCamera(nova);

    if (cameraLigada) {
      pararCamera();

      setTimeout(async () => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: { facingMode: nova }
          });

          streamRef.current = stream;

          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play();
          }

          setCameraLigada(true);
        } catch {
          setEstado("Não foi possível trocar de câmara.");
        }
      }, 200);
    }
  }

  function iniciarGravacao() {
    if (!streamRef.current || !videoRef.current) {
      setEstado("Liga primeiro a câmara.");
      return;
    }

    if (typeof MediaRecorder === "undefined") {
      setEstado("Este navegador não suporta gravação de vídeo.");
      return;
    }

    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!canvas || !video.videoWidth || !video.videoHeight) {
      setEstado("Aguarda até a imagem da câmara aparecer.");
      return;
    }

    if (typeof canvas.captureStream !== "function") {
      setEstado("Este navegador não suporta os efeitos na gravação.");
      return;
    }

    const contexto = canvas.getContext("2d");

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const desenhar = () => {
      if (!contexto || !video.videoWidth) return;

      contexto.clearRect(0, 0, canvas.width, canvas.height);
      contexto.save();

      contexto.filter = efeito.filtro || "none";

      if (camera === "user") {
        contexto.translate(canvas.width, 0);
        contexto.scale(-1, 1);
      }

      contexto.drawImage(video, 0, 0, canvas.width, canvas.height);
      contexto.restore();

      if (sticker) {
        contexto.save();
        contexto.filter = "none";
        contexto.textAlign = "center";
        contexto.textBaseline = "middle";
        contexto.font = `${Math.round(canvas.width * 0.13)}px sans-serif`;
        contexto.fillText(
          sticker,
          canvas.width / 2,
          canvas.height * 0.25
        );
        contexto.restore();
      }

      animacaoCanvasRef.current = requestAnimationFrame(desenhar);
    };

    chunksRef.current = [];
    desenhar();

    const streamVideo = canvas.captureStream(30);

    const faixas = [
      ...streamVideo.getVideoTracks(),
      ...streamRef.current.getAudioTracks()
    ];

    const streamFinal = new MediaStream(faixas);

    const tipos = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm"
    ];

    const tipo = tipos.find(t => MediaRecorder.isTypeSupported(t));

    if (!tipo) {
      cancelAnimationFrame(animacaoCanvasRef.current);
      streamVideo.getTracks().forEach(f => f.stop());
      setEstado("Não foi encontrado um formato de gravação compatível.");
      return;
    }

    try {
      const recorder = new MediaRecorder(streamFinal, {
        mimeType: tipo
      });

      recorderRef.current = recorder;

      recorder.ondataavailable = (evento) => {
        if (evento.data && evento.data.size > 0) {
          chunksRef.current.push(evento.data);
        }
      };

      recorder.onstop = () => {
        cancelAnimationFrame(animacaoCanvasRef.current);
        streamVideo.getTracks().forEach(f => f.stop());

        const novoFicheiro = new File(
          chunksRef.current,
          `smartbook-video-${Date.now()}.webm`,
          { type: "video/webm" }
        );

        prepararFicheiro(novoFicheiro);
        setGravando(false);
        setEstado("Vídeo gravado com os filtros e stickers incorporados.");
      };

      recorder.onerror = () => {
        cancelAnimationFrame(animacaoCanvasRef.current);
        streamVideo.getTracks().forEach(f => f.stop());
        setGravando(false);
        setEstado("Ocorreu um erro durante a gravação.");
      };

      recorder.start(500);
      setDuracao(0);
      setGravando(true);
      setEstado("A gravar vídeo com efeitos...");
    } catch (erro) {
      cancelAnimationFrame(animacaoCanvasRef.current);
      streamVideo.getTracks().forEach(f => f.stop());
      setGravando(false);
      setEstado("Não foi possível iniciar a gravação: " + erro.message);
    }
  }

  function terminarGravacao() {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }

    setGravando(false);
    setEstado("Gravação terminada.");
  }

  function tirarFotografia() {
    if (!videoRef.current || !cameraLigada) {
      setEstado("Liga a câmara primeiro.");
      return;
    }

    const video = videoRef.current;
    const canvas = canvasRef.current;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");

    if (camera === "user") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }

    ctx.filter = efeito.filtro;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    ctx.filter = "none";

    canvas.toBlob(blob => {
      if (!blob) {
        setEstado("Não foi possível tirar a fotografia.");
        return;
      }

      const foto = new File(
        [blob],
        `smartbook-foto-${Date.now()}.jpg`,
        { type: "image/jpeg" }
      );

      prepararFicheiro(foto);
      setModo("foto");
    }, "image/jpeg", 0.94);
  }

  function prepararFicheiro(file) {
    if (preview) URL.revokeObjectURL(preview);

    setFicheiro(file);
    setPreview(URL.createObjectURL(file));
    setTitulo(file.name.replace(/\.[^.]+$/, ""));
    setDescricao("");
    setEstado("Conteúdo preparado. Podes rever antes de publicar.");
  }

  function selecionarFicheiro(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("video/") && !file.type.startsWith("image/")) {
      setEstado("Seleciona uma fotografia ou um vídeo.");
      return;
    }

    prepararFicheiro(file);
    setModo(file.type.startsWith("image/") ? "foto" : "video");
    e.target.value = "";
  }

  function guardarDispositivo() {
    if (!ficheiro) return;

    const url = URL.createObjectURL(ficheiro);
    const a = document.createElement("a");

    a.href = url;
    a.download = ficheiro.name;
    a.click();

    URL.revokeObjectURL(url);
    setEstado("Conteúdo guardado no dispositivo.");
  }

  async function publicar() {
    if (!ficheiro) {
      setEstado("Grava ou seleciona um vídeo primeiro.");
      return;
    }

    if (ficheiro.type.startsWith("image/")) {
      setEstado("A publicação de fotografias precisa de uma rota própria no backend. Podes guardá-las no dispositivo.");
      return;
    }

    if (!titulo.trim()) {
      setEstado("Escreve o título do vídeo.");
      return;
    }

    const token = sessionStorage.getItem("smartbook-token");

    if (!token) {
      setEstado("Inicia sessão antes de publicar.");
      return;
    }

    const dados = new FormData();
    dados.append("titulo", titulo.trim());
    dados.append("descricao", descricao.trim());
    dados.append("ficheiro", ficheiro);

    setCarregando(true);
    setEstado("A publicar vídeo...");

    try {
      const resposta = await fetch(`${API}/api/videos`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: dados
      });

      const resultado = await resposta.json().catch(() => ({}));

      if (!resposta.ok) {
        throw new Error(resultado.detail || "Não foi possível publicar o vídeo.");
      }

      setEstado("Vídeo publicado com sucesso!");
      limparEditor();
    } catch (erro) {
      setEstado(erro.message || "Erro ao publicar.");
    } finally {
      setCarregando(false);
    }
  }

  function limparEditor() {
    if (preview) URL.revokeObjectURL(preview);

    setPreview("");
    setFicheiro(null);
    setTitulo("");
    setDescricao("");
    setSticker("");
  }

  const minutos = String(Math.floor(duracao / 60)).padStart(2, "0");
  const segundos = String(duracao % 60).padStart(2, "0");

  return (
    <div className="sb-estudio">
      <CarenEstudio />
      <div className="sb-estudio-topo">
        <div>
          <span>SMART BOOK STUDIO</span>
          <h2>Estúdio de criação</h2>
          <p>Grava, fotografa, cria e partilha.</p>
        </div>
        <label className="sb-escolher-ficheiro">
          ＋ Galeria
          <input
            type="file"
            accept="video/*,image/*"
            onChange={selecionarFicheiro}
            hidden
          />
        </label>
      </div>

      {estado && (
        <div className="sb-estudio-estado" role="status">
          {estado}
        </div>
      )}

      <div className="sb-estudio-corpo">
        <div className="sb-camera-area">
          <div className="sb-camera">
            {preview ? (
              ficheiro?.type.startsWith("image/") ? (
                <img
                  className="sb-preview-media"
                  src={preview}
                  alt="Pré-visualização"
                />
              ) : (
                <video
                  className="sb-preview-media"
                  src={preview}
                  controls
                  playsInline
                />
              )
            ) : (
              <>
                <video
                  ref={videoRef}
                  className="sb-camera-video"
                  autoPlay
                  muted
                  playsInline
                  style={{
                    filter: efeito.filtro,
                    transform: camera === "user" ? "scaleX(-1)" : "none"
                  }}
                />

                {!cameraLigada && (
                  <div className="sb-camera-inicial">
                    <div>📷</div>
                    <strong>A tua câmara</strong>
                    <p>Ativa a câmara para começar.</p>
                    <button onClick={iniciarCamera}>
                      Abrir câmara
                    </button>
                  </div>
                )}

                {sticker && cameraLigada && (
                  <div className="sb-sticker-rosto">{sticker}</div>
                )}

                {gravando && (
                  <div className="sb-gravacao-indicador">
                    <i /> REC {minutos}:{segundos}
                  </div>
                )}
              </>
            )}
          </div>

          {!preview && (
            <div className="sb-camera-acoes">
              <button
                onClick={trocarCamera}
                disabled={!cameraLigada || gravando}
                title="Trocar câmara"
              >
                🔄
              </button>

              {modo === "video" ? (
                <button
                  className={gravando ? "sb-botao-gravando" : "sb-botao-gravar"}
                  onClick={gravando ? terminarGravacao : iniciarGravacao}
                  disabled={!cameraLigada}
                >
                  {gravando ? "■ Parar" : "● Gravar"}
                </button>
              ) : (
                <button
                  className="sb-botao-gravar"
                  onClick={tirarFotografia}
                  disabled={!cameraLigada}
                >
                  📸 Fotografar
                </button>
              )}

              <button
                onClick={tirarFotografia}
                disabled={!cameraLigada || gravando}
                title="Tirar fotografia"
              >
                📸
              </button>
            </div>
          )}

          {preview && (
            <div className="sb-camera-acoes">
              <button onClick={limparEditor}>← Voltar</button>
              <button onClick={guardarDispositivo}>⬇ Guardar</button>
            </div>
          )}
        </div>

        <aside className="sb-estudio-painel">
          <h3>Modo de criação</h3>

          <div className="sb-modos">
            <button
              className={modo === "video" ? "ativo" : ""}
              onClick={() => setModo("video")}
            >
              🎥 Vídeo
            </button>
            <button
              className={modo === "foto" ? "ativo" : ""}
              onClick={() => setModo("foto")}
            >
              📸 Foto
            </button>
          </div>

          <h3>Filtros</h3>
          <div className="sb-filtros">
            {EFEITOS.map(item => (
              <button
                key={item.id}
                className={efeito.id === item.id ? "ativo" : ""}
                onClick={() => setEfeito(item)}
              >
                <span>{item.emoji}</span>
                <small>{item.nome}</small>
              </button>
            ))}
          </div>

          <h3>Efeitos e rostos</h3>
          <div className="sb-stickers">
            {STICKERS.map(item => (
              <button
                key={item}
                className={sticker === item ? "ativo" : ""}
                onClick={() => setSticker(sticker === item ? "" : item)}
              >
                {item}
              </button>
            ))}
          </div>

          <p className="sb-estudio-nota">
            Os stickers são sobreposições nesta versão. O reconhecimento
            facial e os efeitos que acompanham o rosto serão integrados
            na próxima etapa.
          </p>
        </aside>
      </div>

      {preview && (
        <section className="sb-editor-detalhes">
          <h3>Preparar publicação</h3>

          <label>
            Título
            <input
              value={titulo}
              onChange={e => setTitulo(e.target.value)}
              maxLength={120}
              placeholder="Dá um título ao teu conteúdo"
            />
          </label>

          <label>
            Descrição
            <textarea
              value={descricao}
              onChange={e => setDescricao(e.target.value)}
              maxLength={2000}
              rows={3}
              placeholder="Escreve uma descrição..."
            />
          </label>

          <div className="sb-editor-botoes">
            <button onClick={guardarDispositivo}>
              ⬇ Guardar no dispositivo
            </button>

            {ficheiro?.type.startsWith("video/") && (
              <button
                className="sb-publicar-video"
                onClick={publicar}
                disabled={carregando}
              >
                {carregando ? "A publicar..." : "Publicar vídeo"}
              </button>
            )}
          </div>
        </section>
      )}

      <canvas ref={canvasRef} hidden />
    </div>
  );
}


