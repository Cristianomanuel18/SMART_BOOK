import { useEffect, useRef, useState } from "react";
import "./caren-centro-comando.css";

const API = import.meta.env.VITE_API_URL || (
    import.meta.env.DEV
        ? "http://127.0.0.1:8000"
        : window.location.origin
);
const CHAVE_HISTORICO = "smartbook-caren-admin-historico";

function lerHistorico() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_HISTORICO) || "[]");
  } catch {
    return [];
  }
}

export default function CarenCentroComando() {
  const [historico, setHistorico] = useState(lerHistorico);
  const [mensagem, setMensagem] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [modelo, setModelo] = useState("");
  const fimRef = useRef(null);

  useEffect(() => {
    localStorage.setItem(CHAVE_HISTORICO, JSON.stringify(historico));
    fimRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [historico]);

  async function enviarMensagem(event) {
    event?.preventDefault();

    const texto = mensagem.trim();

    if (!texto || carregando) return;

    const token = sessionStorage.getItem("smartbook-admin-token");

    if (!token) {
      setErro("Sessão administrativa não encontrada. Inicia novamente a sessão ADM.");
      return;
    }

    const conversaAnterior = historico.slice(-20);

    const novaMensagem = {
      role: "user",
      content: texto,
    };

    setHistorico((anterior) => [...anterior, novaMensagem]);
    setMensagem("");
    setErro("");
    setCarregando(true);

    try {
      const resposta = await fetch(`${API}/api/caren/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mensagem: texto,
          historico: conversaAnterior,
        }),
      });

      const resultado = await resposta.json().catch(() => ({}));

      if (!resposta.ok) {
        throw new Error(
          resultado.detail || "Não foi possível comunicar com a CAREN."
        );
      }

      const respostaCaren = resultado.resposta || "Não recebi uma resposta válida.";

      setModelo(resultado.modelo || "");

      setHistorico((anterior) => [
        ...anterior,
        {
          role: "assistant",
          content: respostaCaren,
        },
      ]);
    } catch (e) {
      setErro(e.message || "Erro de comunicação com a CAREN.");
      setHistorico((anterior) => [
        ...anterior,
        {
          role: "assistant",
          content: "Não consegui concluir este pedido. Verifica a ligação e tenta novamente.",
        },
      ]);
    } finally {
      setCarregando(false);
    }
  }

  function limparConversa() {
    if (!window.confirm("Queres apagar o histórico desta conversa?")) return;

    setHistorico([]);
    localStorage.removeItem(CHAVE_HISTORICO);
    setErro("");
  }

  return (
    <section className="caren-centro">
      <header className="caren-centro-topo">
        <div className="caren-centro-identidade">
          <div className="caren-centro-avatar">✳</div>
          <div>
            <h2>CAREN — Centro de Comando</h2>
            <p>
              Inteligência artificial do SMART BOOK
              <span className="caren-centro-online">● Disponível</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          className="caren-centro-limpar"
          onClick={limparConversa}
          disabled={carregando || historico.length === 0}
        >
          Limpar conversa
        </button>
      </header>

      <div className="caren-centro-aviso">
        <strong>Assistente administrativo</strong>
        <span>
          Podes conversar com a CAREN, pedir análises e solicitar relatórios.
          As operações administrativas serão executadas apenas através de
          comandos autorizados e confirmados.
        </span>
      </div>

      <div className="caren-centro-mensagens">
        {historico.length === 0 && (
          <div className="caren-centro-boasvindas">
            <div className="caren-centro-simbolo">✳</div>
            <h3>Olá, Administrador.</h3>
            <p>Estou pronta para conversar e ajudar a acompanhar o SMART BOOK.</p>

            <div className="caren-centro-sugestoes">
              {[
                "CAREN, apresenta o estado geral do SMART BOOK.",
                "Como está a segurança da plataforma?",
                "Explica as funcionalidades que tens disponíveis.",
                "Que problemas devo verificar no sistema?",
              ].map((item) => (
                <button
                  type="button"
                  key={item}
                  onClick={() => setMensagem(item)}
                >
                  {item} <span>→</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {historico.map((item, indice) => (
          <article
            key={`${indice}-${item.role}`}
            className={`caren-centro-mensagem ${
              item.role === "user" ? "administrador" : "assistente"
            }`}
          >
            <div className="caren-centro-mensagem-avatar">
              {item.role === "user" ? "A" : "✳"}
            </div>

            <div className="caren-centro-mensagem-conteudo">
              <strong>
                {item.role === "user" ? "Administrador" : "CAREN"}
              </strong>
              <p>{item.content}</p>
            </div>
          </article>
        ))}

        {carregando && (
          <div className="caren-centro-a-escrever">
            <span>✳</span>
            CAREN está a analisar o teu pedido...
          </div>
        )}

        <div ref={fimRef} />
      </div>

      {erro && (
        <div className="caren-centro-erro" role="alert">
          {erro}
        </div>
      )}

      <form className="caren-centro-formulario" onSubmit={enviarMensagem}>
        <textarea
          value={mensagem}
          onChange={(e) => setMensagem(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              enviarMensagem();
            }
          }}
          placeholder="Escreve uma mensagem ou instrução para a CAREN..."
          maxLength={10000}
          rows={2}
          disabled={carregando}
        />

        <button
          type="submit"
          disabled={carregando || !mensagem.trim()}
        >
          {carregando ? "A analisar..." : "Enviar"}
          <span>➤</span>
        </button>
      </form>

      <footer className="caren-centro-rodape">
        {modelo ? `Modelo: ${modelo}` : "Ligação ao motor de inteligência CAREN"}
        <span>Enter para enviar · Shift + Enter para nova linha</span>
      </footer>
    </section>
  );
}
