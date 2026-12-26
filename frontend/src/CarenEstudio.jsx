import React, { useRef, useState } from "react";

const API = import.meta.env.VITE_API_URL || (
  import.meta.env.DEV
    ? "http://127.0.0.1:8000"
    : window.location.origin
);

export default function CarenEstudio() {
  const [mensagem, setMensagem] = useState("");
  const [historico, setHistorico] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [imagem, setImagem] = useState(null);
  const [previewImagem, setPreviewImagem] = useState("");
  const inputImagemRef = useRef(null);

  function selecionarImagem(evento) {
    const ficheiro = evento.target.files?.[0];
    evento.target.value = "";

    if (!ficheiro) return;

    const tipos = ["image/jpeg", "image/png", "image/webp"];

    if (!tipos.includes(ficheiro.type)) {
      setErro("Seleciona uma imagem JPEG, PNG ou WebP.");
      return;
    }

    if (ficheiro.size > 8 * 1024 * 1024) {
      setErro("A imagem não pode ultrapassar 8 MB.");
      return;
    }

    if (previewImagem) URL.revokeObjectURL(previewImagem);

    setImagem(ficheiro);
    setPreviewImagem(URL.createObjectURL(ficheiro));
    setErro("");
  }

  function removerImagem() {
    if (previewImagem) URL.revokeObjectURL(previewImagem);
    setImagem(null);
    setPreviewImagem("");
  }

  async function enviarPergunta(texto = mensagem) {
    const pergunta = texto.trim();

    if ((!pergunta && !imagem) || carregando) return;

    const token = sessionStorage.getItem("smartbook-token");

    if (!token) {
      setErro("Inicia sessão para utilizar a CAREN.");
      return;
    }

    const textoPergunta = pergunta || "Analisa esta imagem e descreve o que observas.";

    const novaMensagem = {
      role: "user",
      content: imagem
        ? `📷 ${imagem.name}\n${textoPergunta}`
        : textoPergunta
    };

    setHistorico(anterior => [...anterior, novaMensagem]);
    setMensagem("");
    setErro("");
    setCarregando(true);

    const imagemEnviar = imagem;

    try {
      let resposta;

      if (imagemEnviar) {
        const dados = new FormData();
        dados.append("pergunta", textoPergunta);
        dados.append("ficheiro", imagemEnviar);

        resposta = await fetch(`${API}/api/caren/visao`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`
          },
          body: dados
        });
      } else {
        resposta = await fetch(`${API}/api/caren/chat`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            mensagem: textoPergunta,
            historico: historico.slice(-20)
          })
        });
      }

      const dadosResposta = await resposta.json();

      if (!resposta.ok) {
        throw new Error(
          dadosResposta.detail ||
          "Não foi possível contactar a CAREN."
        );
      }

      setHistorico(anterior => [
        ...anterior,
        {
          role: "assistant",
          content: dadosResposta.resposta || "Não recebi uma resposta válida."
        }
      ]);

      if (imagemEnviar) removerImagem();

    } catch (erroEnvio) {
      setHistorico(anterior => anterior.slice(0, -1));
      setMensagem(textoPergunta);
      setErro(erroEnvio.message || "Erro de comunicação com a CAREN.");
    } finally {
      setCarregando(false);
    }
  }

  const sugestoes = [
    "Quero um estilo cinematográfico para o meu vídeo.",
    "Sugere filtros e efeitos para esta gravação.",
    "Cria uma legenda criativa para a minha publicação.",
    "Como posso melhorar a iluminação?",
    "Analisa a composição e o enquadramento desta imagem."
  ];

  return (
    <section className="sb-caren-estudio">
      <div className="sb-caren-topo">
        <div className="sb-caren-avatar">✦</div>
        <div>
          <h3>CAREN — Assistente criativa</h3>
          <p>Inteligência artificial com análise visual</p>
        </div>
        <span className="sb-caren-online">● Disponível</span>
      </div>

      <div className="sb-caren-sugestoes">
        {sugestoes.map((item, indice) => (
          <button
            key={indice}
            type="button"
            disabled={carregando}
            onClick={() => enviarPergunta(item)}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="sb-caren-conversa">
        {historico.length === 0 && (
          <div className="sb-caren-boasvindas">
            <h4>Olá! Sou a CAREN.</h4>
            <p>
              Posso conversar contigo, analisar fotografias e
              ajudar a melhorar os teus conteúdos.
            </p>
          </div>
        )}

        {historico.map((item, indice) => (
          <div
            key={indice}
            className={
              item.role === "user"
                ? "sb-caren-mensagem utilizador"
                : "sb-caren-mensagem assistente"
            }
          >
            <strong>{item.role === "user" ? "Tu" : "CAREN"}</strong>
            <p style={{ whiteSpace: "pre-wrap" }}>{item.content}</p>
          </div>
        ))}

        {carregando && (
          <div className="sb-caren-pensando">
            CAREN está a analisar...
          </div>
        )}
      </div>

      {previewImagem && (
        <div style={{ padding: 12 }}>
          <img
            src={previewImagem}
            alt="Imagem selecionada para análise"
            style={{
              maxWidth: "180px",
              maxHeight: "180px",
              objectFit: "contain",
              borderRadius: 12
            }}
          />
          <div>
            <button type="button" onClick={removerImagem}>
              Remover imagem
            </button>
          </div>
        </div>
      )}

      {erro && <div className="sb-caren-erro">{erro}</div>}

      <form
        className="sb-caren-formulario"
        onSubmit={evento => {
          evento.preventDefault();
          enviarPergunta();
        }}
      >
        <input
          value={mensagem}
          onChange={evento => setMensagem(evento.target.value)}
          placeholder="Pergunta alguma coisa à CAREN..."
          maxLength={3000}
          disabled={carregando}
        />

        <input
          ref={inputImagemRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={selecionarImagem}
        />

        <button
          type="button"
          disabled={carregando}
          onClick={() => inputImagemRef.current?.click()}
          title="Enviar fotografia para análise"
        >
          📷
        </button>

        <button
          type="submit"
          disabled={carregando || (!mensagem.trim() && !imagem)}
        >
          {carregando ? "..." : "Enviar"}
        </button>
      </form>

      <p style={{ fontSize: 11, opacity: 0.7, padding: "0 10px" }}>
        As imagens selecionadas são enviadas ao serviço de IA
        para análise quando carregas em Enviar.
      </p>
    </section>
  );
}
