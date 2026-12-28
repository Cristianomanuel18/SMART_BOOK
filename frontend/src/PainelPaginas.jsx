import { useEffect, useState } from "react";
import "./painel-paginas.css";

const API = "";

function token() {
    return sessionStorage.getItem("smartbook-token");
}

async function respostaJSON(resposta) {
    const texto = await resposta.text();
    let dados = {};

    try {
        dados = texto ? JSON.parse(texto) : {};
    } catch {
        dados = { detail: texto };
    }

    if (!resposta.ok) {
        throw new Error(
            dados.detail || dados.mensagem || "Não foi possível concluir a operação."
        );
    }

    return dados;
}

function dinheiro(valor, moeda = "Kz") {
    return `${Number(valor || 0).toLocaleString("pt-PT")} ${moeda}`;
}

export default function PainelPaginas({ onVoltar }) {
    const [config, setConfig] = useState(null);
    const [historico, setHistorico] = useState([]);
    const [plano, setPlano] = useState("mensal");
    const [ficheiro, setFicheiro] = useState(null);
    const [carregando, setCarregando] = useState(true);
    const [enviando, setEnviando] = useState(false);
    const [erro, setErro] = useState("");
    const [mensagem, setMensagem] = useState("");
    const [estado, setEstado] = useState("");

    const cabecalhos = {
        Authorization: `Bearer ${token()}`,
    };

    async function carregarDados() {
        setCarregando(true);
        setErro("");

        try {
            const [configResposta, historicoResposta] = await Promise.all([
                fetch(`${API}/api/paginas/pagamentos/configuracao`),
                fetch(`${API}/api/paginas/pagamentos/historico`, {
                    headers: cabecalhos,
                }),
            ]);

            const dadosConfig = await respostaJSON(configResposta);
            const dadosHistorico = await respostaJSON(historicoResposta);

            setConfig(dadosConfig);

            const lista =
                Array.isArray(dadosHistorico)
                    ? dadosHistorico
                    : dadosHistorico.historico ||
                      dadosHistorico.pagamentos ||
                      [];

            setHistorico(lista);

            if (lista.length) {
                setEstado(
                    lista[0].estado ||
                    lista[0].estado_pagamento ||
                    ""
                );
            }
        } catch (e) {
            setErro(e.message);
        } finally {
            setCarregando(false);
        }
    }

    useEffect(() => {
        carregarDados();
    }, []);

    async function enviarComprovativo(evento) {
        evento.preventDefault();
        setErro("");
        setMensagem("");

        if (!ficheiro) {
            setErro("Seleciona a imagem do comprovativo.");
            return;
        }

        setEnviando(true);

        try {
            const solicitacaoResposta = await fetch(
                `${API}/api/paginas/solicitar`,
                {
                    method: "POST",
                    headers: cabecalhos,
                }
            );

            await respostaJSON(solicitacaoResposta);

            const formulario = new FormData();
            formulario.append("plano", plano);
            formulario.append("ficheiro", ficheiro);

            const resposta = await fetch(
                `${API}/api/paginas/pagamentos/comprovativo`,
                {
                    method: "POST",
                    headers: cabecalhos,
                    body: formulario,
                }
            );

            const dados = await respostaJSON(resposta);

            setEstado(dados.estado || "pendente_analise");
            setMensagem(
                dados.mensagem ||
                "Comprovativo enviado para análise da CAREN."
            );
            setFicheiro(null);

            evento.target.reset();

            await carregarDados();
        } catch (e) {
            setErro(e.message);
        } finally {
            setEnviando(false);
        }
    }

    if (carregando) {
        return (
            <main className="painel-paginas">
                <div className="paginas-carregamento">
                    A carregar os dados das Páginas...
                </div>
            </main>
        );
    }

    return (
        <main className="painel-paginas">
            <header className="paginas-topo">
                <div>
                    <span className="paginas-etiqueta">
                        SMART BOOK · PÁGINAS PÚBLICAS
                    </span>
                    <h1>Transformar a minha conta</h1>
                    <p>
                        Torna o teu perfil numa Página Pública e
                        alcança mais pessoas.
                    </p>
                </div>

                <button
                    type="button"
                    className="paginas-voltar"
                    onClick={onVoltar}
                >
                    ← Voltar ao perfil
                </button>
            </header>

            <section className="paginas-aviso">
                <strong>Uma conta. Uma identidade. Mais possibilidades.</strong>
                <p>
                    Não será criada uma segunda conta. O teu utilizador,
                    nome, publicações e histórico permanecem os mesmos.
                    A transformação é associada à tua conta atual.
                </p>
            </section>

            {erro && (
                <div className="paginas-alerta erro">{erro}</div>
            )}

            {mensagem && (
                <div className="paginas-alerta sucesso">
                    {mensagem}
                    <br />
                    Estado recebido: <strong>{estado}</strong>
                </div>
            )}

            {config && (
                <>
                    <section className="paginas-planos">
                        <article
                            className={
                                plano === "semanal"
                                    ? "plano-pagina selecionado"
                                    : "plano-pagina"
                            }
                            onClick={() => setPlano("semanal")}
                        >
                            <span>PLANO SEMANAL</span>
                            <h2>{dinheiro(config.preco_semanal, config.moeda)}</h2>
                            <p>Validade de 7 dias.</p>
                            <button
                                type="button"
                                onClick={() => setPlano("semanal")}
                            >
                                {plano === "semanal" ? "Plano selecionado" : "Escolher plano"}
                            </button>
                        </article>

                        <article
                            className={
                                plano === "mensal"
                                    ? "plano-pagina selecionado"
                                    : "plano-pagina"
                            }
                            onClick={() => setPlano("mensal")}
                        >
                            <span>PLANO MENSAL</span>
                            <h2>{dinheiro(config.preco_mensal, config.moeda)}</h2>
                            <p>Validade de 30 dias.</p>
                            <button
                                type="button"
                                onClick={() => setPlano("mensal")}
                            >
                                {plano === "mensal" ? "Plano selecionado" : "Escolher plano"}
                            </button>
                        </article>
                    </section>

                    <section className="paginas-banco">
                        <div>
                            <span className="paginas-etiqueta">
                                DADOS PARA PAGAMENTO
                            </span>
                            <h2>Transferência bancária</h2>
                        </div>

                        <div className="paginas-dados-banco">
                            <p><span>Banco</span><strong>{config.banco || "A definir pela administração"}</strong></p>
                            <p><span>Titular</span><strong>{config.titular || "A definir pela administração"}</strong></p>
                            <p><span>IBAN</span><strong>{config.iban || "A definir pela administração"}</strong></p>
                            <p><span>Valor do plano</span><strong>{dinheiro(plano === "semanal" ? config.preco_semanal : config.preco_mensal, config.moeda)}</strong></p>
                        </div>

                        {config.instrucoes_pagamento && (
                            <div className="paginas-instrucoes">
                                {config.instrucoes_pagamento}
                            </div>
                        )}
                    </section>

                    <section className="paginas-envio">
                        <span className="paginas-etiqueta">
                            VALIDAÇÃO AUTOMÁTICA
                        </span>
                        <h2>Enviar comprovativo</h2>
                        <p>
                            Depois de realizares a transferência, envia
                            uma imagem legível do comprovativo.
                            A CAREN analisará os dados apresentados.
                        </p>

                        <form onSubmit={enviarComprovativo}>
                            <label htmlFor="comprovativo-pagina">
                                Imagem do comprovativo
                            </label>

                            <input
                                id="comprovativo-pagina"
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                onChange={(e) =>
                                    setFicheiro(e.target.files?.[0] || null)
                                }
                            />

                            {ficheiro && (
                                <small>{ficheiro.name}</small>
                            )}

                            <button
                                type="submit"
                                disabled={enviando}
                            >
                                {enviando
                                    ? "A enviar e analisar..."
                                    : "Enviar comprovativo à CAREN"}
                            </button>
                        </form>
                    </section>
                </>
            )}

            <section className="paginas-historico">
                <h2>Histórico de pagamentos</h2>

                {historico.length === 0 ? (
                    <p>Ainda não existem pagamentos registados.</p>
                ) : (
                    <div className="paginas-tabela">
                        {historico.map((item, indice) => (
                            <article key={item.id || item.pagamento_id || indice}>
                                <div>
                                    <strong>
                                        Plano {item.plano || "Página Pública"}
                                    </strong>
                                    <span>
                                        {item.criado_em
                                            ? new Date(item.criado_em).toLocaleString("pt-PT")
                                            : "Data não disponível"}
                                    </span>
                                </div>

                                <strong>
                                    {dinheiro(
                                        item.valor_esperado || item.valor,
                                        item.moeda || "Kz"
                                    )}
                                </strong>

                                <span className="paginas-estado">
                                    {item.estado || item.estado_pagamento || "Pendente"}
                                </span>
                            </article>
                        ))}
                    </div>
                )}
            </section>

            <footer className="paginas-nota">
                A CAREN analisa o comprovativo e pode validar o pagamento
                automaticamente. A administração acompanha os comprovativos
                e pode suspender uma Página quando necessário.
            </footer>
        </main>
    );
}
