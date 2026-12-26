from pathlib import Path
import re

p = Path("EstudioVideos.jsx")
codigo = p.read_text(encoding="utf-8")

# 1. Adicionar referência para controlar a animação do canvas.
if "animacaoCanvasRef" not in codigo:
    marcador = "const chunksRef = useRef([]);"
    if marcador not in codigo:
        raise SystemExit("Não encontrei chunksRef.")
    codigo = codigo.replace(
        marcador,
        marcador + "\n  const animacaoCanvasRef = useRef(null);",
        1
    )

# 2. Substituir apenas a função de gravação.
padrao = re.compile(
    r'  function iniciarGravacao\(\)\s*\{.*?\n  \}\n\n  function terminarGravacao\(\)',
    re.DOTALL
)

nova_funcao = r'''  function iniciarGravacao() {
    if (!streamRef.current || !videoRef.current || !canvasRef.current) {
      setEstado("Liga primeiro a câmara.");
      return;
    }

    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video.videoWidth || !video.videoHeight) {
      setEstado("A câmara ainda está a preparar a imagem. Tenta novamente.");
      return;
    }

    if (!canvas.captureStream) {
      setEstado("Este navegador não suporta gravação com efeitos incorporados.");
      return;
    }

    const tipos = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm"
    ];

    const tipo = tipos.find(t => MediaRecorder.isTypeSupported(t));

    if (!tipo) {
      setEstado("Este navegador não suporta a gravação neste formato.");
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const contexto = canvas.getContext("2d");

    if (!contexto) {
      setEstado("Não foi possível preparar o editor de vídeo.");
      return;
    }

    if (animacaoCanvasRef.current) {
      cancelAnimationFrame(animacaoCanvasRef.current);
    }

    // Desenha continuamente a imagem com os efeitos escolhidos.
    const desenharQuadro = () => {
      if (!video.videoWidth || !video.videoHeight) {
        animacaoCanvasRef.current = requestAnimationFrame(desenharQuadro);
        return;
      }

      contexto.save();
      contexto.clearRect(0, 0, canvas.width, canvas.height);

      if (camera === "user") {
        contexto.translate(canvas.width, 0);
        contexto.scale(-1, 1);
      }

      contexto.filter = efeito.filtro;
      contexto.drawImage(video, 0, 0, canvas.width, canvas.height);
      contexto.filter = "none";

      // Sticker incorporado no vídeo.
      if (sticker) {
        contexto.save();
        contexto.font = `${Math.max(55, canvas.width * 0.14)}px Arial`;
        contexto.textAlign = "center";
        contexto.textBaseline = "middle";
        contexto.shadowColor = "rgba(0,0,0,0.45)";
        contexto.shadowBlur = 12;
        contexto.fillText(sticker, canvas.width / 2, canvas.height * 0.25);
        contexto.restore();
      }

      contexto.restore();

      animacaoCanvasRef.current = requestAnimationFrame(desenharQuadro);
    };

    desenharQuadro();

    const streamVideo = canvas.captureStream(30);

    // Junta o vídeo processado ao áudio original do microfone.
    const faixas = [
      ...streamVideo.getVideoTracks(),
      ...streamRef.current.getAudioTracks()
    ];

    const streamFinal = new MediaStream(faixas);

    chunksRef.current = [];

    let recorder;

    try {
      recorder = new MediaRecorder(streamFinal, {
        mimeType: tipo
      });
    } catch (erro) {
      streamFinal.getTracks().forEach(track => track.stop());

      if (animacaoCanvasRef.current) {
        cancelAnimationFrame(animacaoCanvasRef.current);
        animacaoCanvasRef.current = null;
      }

      setEstado("Não foi possível iniciar a gravação.");
      return;
    }

    recorderRef.current = recorder;

    recorder.ondataavailable = e => {
      if (e.data && e.data.size > 0) {
        chunksRef.current.push(e.data);
      }
    };

    recorder.onstop = () => {
      if (animacaoCanvasRef.current) {
        cancelAnimationFrame(animacaoCanvasRef.current);
        animacaoCanvasRef.current = null;
      }

      streamVideo.getTracks().forEach(track => track.stop());

      const novoFicheiro = new File(
        chunksRef.current,
        `smartbook-video-${Date.now()}.webm`,
        { type: "video/webm" }
      );

      prepararFicheiro(novoFicheiro);
      setEstado("Vídeo gravado com os efeitos incorporados.");
    };

    recorder.onerror = () => {
      if (animacaoCanvasRef.current) {
        cancelAnimationFrame(animacaoCanvasRef.current);
        animacaoCanvasRef.current = null;
      }

      streamVideo.getTracks().forEach(track => track.stop());
      setGravando(false);
      setEstado("Ocorreu um erro durante a gravação.");
    };

    recorder.start(500);
    setDuracao(0);
    setGravando(true);
    setEstado("A gravar vídeo com efeitos...");
  }

  function terminarGravacao()'''

codigo_novo, quantidade = padrao.subn(lambda _: nova_funcao, codigo, count=1)

if quantidade != 1:
    raise SystemExit("Não consegui localizar a função completa de gravação. Nenhuma alteração foi guardada.")

codigo = codigo_novo

p.write_text(codigo, encoding="utf-8")
print("Gravação com filtros e stickers incorporados atualizada.")
