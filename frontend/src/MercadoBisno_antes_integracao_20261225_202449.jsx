import React, { useCallback, useEffect, useState } from "react";
import "./MercadoBisno.css";

const CATEGORIAS = [
    "Todas",
    "Roupa",
    "Calçado",
    "Telemóveis",
    "Eletrónica",
    "Consolas",
    "Casa",
    "Veículos",
    "Acessórios",
    "Outros"
];

const ESTILOS = [
    { id: "original", nome: "Original" },
    { id: "preto_branco", nome: "Preto e branco" },
    { id: "vintage", nome: "Vintage" },
    { id: "vivid", nome: "Cores vivas" },
    { id: "cinematic", nome: "Cinemático" },
    { id: "retrato", nome: "Retrato" }
];

function imagemUrl(url, apiUrl) {
    if (!url) return "";
    if (url.startsWith("http")) return url;
    return `${apiUrl}${url}`;
}

function formatarPreco(valor) {
    return `${Number(valor || 0).toLocaleString("pt-PT")} Kz`;
}

function filtroImagem(estilo) {
    const filtros = {
        original: "none",
        preto_branco: "grayscale(1)",
        vintage: "sepia(.55) contrast(.9)",
        vivid: "saturate(1.8) contrast(1.08)",
        cinematic: "contrast(1.2) saturate(.75) brightness(.9)",
        retrato: "saturate(1.2) contrast(1.05)"
    };

    return filtros[estilo] || "none";
}

export default function MercadoBisno({ apiUrl, token, utilizador }) {
    const [produtos, setProdutos] = useState([]);
    const [categoria, setCategoria] = useState("Todas");
    const [pesquisa, setPesquisa] = useState("");
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState("");
    const [sucesso, setSucesso] = useState("");

    const [mostrarFormulario, setMostrarFormulario] = useState(false);
    const [produtoEditar, setProdutoEditar] = useState(null);
    const [produtoSelecionado, setProdutoSelecionado] = useState(null);

    const [fotos, setFotos] = useState([]);
    const [previews, setPreviews] = useState([]);

    const [formulario, setFormulario] = useState({
        titulo: "",
        descricao: "",
        preco: "",
        categoria: "Roupa",
        localizacao: "",
        estado_produto: "Novo",
        estilo_foto: "original"
    });

    const [comentarios, setComentarios] = useState([]);
    const [novoComentario, setNovoComentario] = useState("");

    const [mensagens, setMensagens] = useState([]);
    const [mensagemTexto, setMensagemTexto] = useState("");
    const [respostas, setRespostas] = useState({});

    const [aba, setAba] = useState("explorar");

    const headers = {
        Authorization: `Bearer ${token}`
    };

    const carregarProdutos = useCallback(async () => {
        setCarregando(true);
        setErro("");

        try {
            const parametros = new URLSearchParams();

            if (pesquisa.trim()) {
                parametros.set("pesquisa", pesquisa.trim());
            }

            if (categoria !== "Todas") {
                parametros.set("categoria", categoria);
            }

            const resposta = await fetch(
                `${apiUrl}/api/mercado/produtos?${parametros.toString()}`,
                { headers }
            );

            if (!resposta.ok) {
                throw new Error("Não foi possível carregar os produtos.");
            }

            const dados = await resposta.json();
            setProdutos(dados);
        } catch (e) {
            setErro(e.message || "Erro ao carregar o mercado.");
        } finally {
            setCarregando(false);
        }
    }, [apiUrl, token, pesquisa, categoria]);

    useEffect(() => {
        carregarProdutos();
    }, [carregarProdutos]);

    async function carregarMensagens() {
        try {
            const resposta = await fetch(
                `${apiUrl}/api/mercado/mensagens`,
                { headers }
            );

            if (resposta.ok) {
                setMensagens(await resposta.json());
            }
        } catch {
            setErro("Não foi possível carregar as mensagens.");
        }
    }

    async function abrirDetalhes(produto) {
        setProdutoSelecionado(produto);
        setComentarios([]);
        setNovoComentario("");

        try {
            const resposta = await fetch(
                `${apiUrl}/api/mercado/produtos/${produto.id}/comentarios`,
                { headers }
            );

            if (resposta.ok) {
                setComentarios(await resposta.json());
            }
        } catch {
            setErro("Não foi possível carregar os comentários.");
        }
    }

    function limparPreviews() {
        previews.forEach((url) => URL.revokeObjectURL(url));
        setPreviews([]);
        setFotos([]);
    }

    function abrirNovoProduto() {
        setProdutoEditar(null);
        limparPreviews();

        setFormulario({
            titulo: "",
            descricao: "",
            preco: "",
            categoria: "Roupa",
            localizacao: "",
            estado_produto: "Novo",
            estilo_foto: "original"
        });

        setErro("");
        setMostrarFormulario(true);
    }

    function abrirEdicao(produto) {
        setProdutoEditar(produto);
        limparPreviews();

        setFormulario({
            titulo: produto.titulo || "",
            descricao: produto.descricao || "",
            preco: produto.preco || "",
            categoria: produto.categoria || "Outros",
            localizacao: produto.localizacao || "",
            estado_produto: produto.estado_produto || "Novo",
            estilo_foto: produto.estilo_foto || "original"
        });

        setErro("");
        setMostrarFormulario(true);
    }

    function selecionarFotos(evento) {
        const selecionadas = Array.from(evento.target.files || []);

        if (selecionadas.length > 8) {
            setErro("Podes selecionar no máximo 8 fotografias.");
            evento.target.value = "";
            return;
        }

        for (const foto of selecionadas) {
            if (!["image/jpeg", "image/png", "image/webp"].includes(foto.type)) {
                setErro("Utiliza fotografias JPG, PNG ou WebP.");
                evento.target.value = "";
                return;
            }

            if (foto.size > 8 * 1024 * 1024) {
                setErro("Cada fotografia deve ter no máximo 8 MB.");
                evento.target.value = "";
                return;
            }
        }

        limparPreviews();

        setFotos(selecionadas);
        setPreviews(selecionadas.map((foto) => URL.createObjectURL(foto)));
        setErro("");
    }

    function atualizarCampo(evento) {
        const { name, value } = evento.target;

        setFormulario((anterior) => ({
            ...anterior,
            [name]: value
        }));
    }

    async function guardarProduto(evento) {
        evento.preventDefault();

        setErro("");
        setSucesso("");

        if (!formulario.titulo.trim() ||
            !formulario.preco ||
            !formulario.localizacao.trim()) {
            setErro("Preenche o título, preço e localização.");
            return;
        }

        if (!produtoEditar && fotos.length === 0) {
            setErro("Adiciona pelo menos uma fotografia.");
            return;
        }

        const dados = new FormData();

        Object.entries(formulario).forEach(([chave, valor]) => {
            dados.append(chave, valor);
        });

        fotos.forEach((foto) => {
            dados.append("fotos", foto);
        });

        try {
            const url = produtoEditar
                ? `${apiUrl}/api/mercado/produtos/${produtoEditar.id}`
                : `${apiUrl}/api/mercado/produtos`;

            const resposta = await fetch(url, {
                method: produtoEditar ? "PUT" : "POST",
                headers,
                body: dados
            });

            const resultado = await resposta.json();

            if (!resposta.ok) {
                throw new Error(resultado.detail || "Não foi possível guardar o produto.");
            }

            setMostrarFormulario(false);
            limparPreviews();

            setSucesso(
                produtoEditar
                    ? "Produto atualizado com sucesso."
                    : "Produto publicado com sucesso!"
            );

            await carregarProdutos();
        } catch (e) {
            setErro(e.message);
        }
    }

    async function eliminarProduto(produto) {
        if (!window.confirm(`Eliminar "${produto.titulo}"?`)) return;

        try {
            const resposta = await fetch(
                `${apiUrl}/api/mercado/produtos/${produto.id}`,
                {
                    method: "DELETE",
                    headers
                }
            );

            const resultado = await resposta.json();

            if (!resposta.ok) {
                throw new Error(resultado.detail || "Não foi possível eliminar.");
            }

            setSucesso("Produto eliminado.");
            setProdutoSelecionado(null);
            await carregarProdutos();
        } catch (e) {
            setErro(e.message);
        }
    }

    async function alterarEstado(produto, estado) {
        const dados = new FormData();
        dados.append("estado", estado);

        try {
            const resposta = await fetch(
                `${apiUrl}/api/mercado/produtos/${produto.id}/estado`,
                {
                    method: "PATCH",
                    headers,
                    body: dados
                }
            );

            const resultado = await resposta.json();

            if (!resposta.ok) {
                throw new Error(resultado.detail || "Não foi possível alterar o estado.");
            }

            setSucesso(`Produto marcado como ${estado.toLowerCase()}.`);
            await carregarProdutos();

            setProdutoSelecionado(null);
        } catch (e) {
            setErro(e.message);
        }
    }

    async function publicarComentario(evento) {
        evento.preventDefault();

        if (!novoComentario.trim() || !produtoSelecionado) return;

        const dados = new FormData();
        dados.append("texto", novoComentario);

        try {
            const resposta = await fetch(
                `${apiUrl}/api/mercado/produtos/${produtoSelecionado.id}/comentarios`,
                {
                    method: "POST",
                    headers,
                    body: dados
                }
            );

            const resultado = await resposta.json();

            if (!resposta.ok) {
                throw new Error(resultado.detail || "Não foi possível comentar.");
            }

            setNovoComentario("");
            await abrirDetalhes(produtoSelecionado);
        } catch (e) {
            setErro(e.message);
        }
    }

    async function contactarVendedor(produto) {
        if (!mensagemTexto.trim()) {
            setErro("Escreve uma mensagem para o vendedor.");
            return;
        }

        const dados = new FormData();
        dados.append("texto", mensagemTexto);

        try {
            const resposta = await fetch(
                `${apiUrl}/api/mercado/produtos/${produto.id}/contactar`,
                {
                    method: "POST",
                    headers,
                    body: dados
                }
            );

            const resultado = await resposta.json();

            if (!resposta.ok) {
                throw new Error(
                    resultado.detail || "N?o foi poss?vel enviar a mensagem."
                );
            }

            setMensagemTexto("");
            setProdutoSelecionado(null);
            setSucesso(
                "Mensagem enviada! A conversa est? no m?dulo Mensagens."
            );
        } catch (e) {
            setErro(e.message);
        }
    }

    async function responderMensagem(mensagem) {
        const texto = respostas[mensagem.id] || "";

        if (!texto.trim()) return;

        const dados = new FormData();
        dados.append("texto", texto);

        try {
            const resposta = await fetch(
                `${apiUrl}/api/mercado/mensagens/${mensagem.id}/responder`,
                {
                    method: "POST",
                    headers,
                    body: dados
                }
            );

            const resultado = await resposta.json();

            if (!resposta.ok) {
                throw new Error(resultado.detail || "Não foi possível responder.");
            }

            setRespostas((anterior) => ({
                ...anterior,
                [mensagem.id]: ""
            }));

            await carregarMensagens();
            setSucesso("Resposta enviada.");
        } catch (e) {
            setErro(e.message);
        }
    }

    const meusProdutos = produtos.filter(
        (produto) => produto.vendedor_id === utilizador?.id
    );

    return (
        <div className="mercado-bisno">

            <div className="mercado-topo">
                <div>
                    <span className="mercado-etiqueta">SMART BOOK MARKETPLACE</span>
                    <h1>Mercado do Bisno</h1>
                    <p>Compra, vende e descobre oportunidades.</p>
                </div>

                <button
                    className="mercado-botao-publicar"
                    onClick={abrirNovoProduto}
                >
                    ＋ Publicar produto
                </button>
            </div>

            <div className="mercado-abas">
                <button
                    className={aba === "explorar" ? "ativo" : ""}
                    onClick={() => setAba("explorar")}
                >
                    ◈ Explorar
                </button>

                <button
                    className={aba === "meus" ? "ativo" : ""}
                    onClick={() => setAba("meus")}
                >
                    ♙ Os meus produtos
                </button>

                <button
                    className={aba === "mensagens" ? "ativo" : ""}
                    onClick={() => {
                        setAba("mensagens");
                        carregarMensagens();
                    }}
                >
                    ✉ Mensagens
                </button>
            </div>

            {erro && (
                <div className="mercado-alerta erro">
                    {erro}
                    <button onClick={() => setErro("")}>×</button>
                </div>
            )}

            {sucesso && (
                <div className="mercado-alerta sucesso">
                    {sucesso}
                    <button onClick={() => setSucesso("")}>×</button>
                </div>
            )}

            {aba !== "mensagens" && (
                <div className="mercado-pesquisa">
                    <span>⌕</span>

                    <input
                        value={pesquisa}
                        onChange={(e) => setPesquisa(e.target.value)}
                        placeholder="Pesquisar roupas, telemóveis, consolas..."
                    />

                    <button onClick={carregarProdutos}>Pesquisar</button>
                </div>
            )}

            {aba === "explorar" && (
                <>
                    <div className="mercado-categorias">
                        {CATEGORIAS.map((item) => (
                            <button
                                key={item}
                                className={categoria === item ? "ativo" : ""}
                                onClick={() => setCategoria(item)}
                            >
                                {item}
                            </button>
                        ))}
                    </div>

                    <div className="mercado-seccao-titulo">
                        <div>
                            <h2>Produtos disponíveis</h2>
                            <p>Descobre o que a comunidade está a vender.</p>
                        </div>

                        <span>{produtos.length} produtos</span>
                    </div>
                </>
            )}

            {aba === "meus" && (
                <div className="mercado-seccao-titulo">
                    <div>
                        <h2>As minhas publicações</h2>
                        <p>Gere os produtos que colocaste à venda.</p>
                    </div>
                </div>
            )}

            {aba === "mensagens" && (
                <div className="mercado-seccao-titulo">
                    <div>
                        <h2>Mensagens do mercado</h2>
                        <p>Conversas entre compradores e vendedores.</p>
                    </div>
                </div>
            )}

            {false ? (
                <div className="mercado-lista-mensagens">
                    {mensagens.length === 0 ? (
                        <div className="mercado-vazio">
                            <span>✉</span>
                            <h3>Ainda não tens mensagens</h3>
                            <p>Quando contactares um vendedor ou receberes uma mensagem, aparecerá aqui.</p>
                        </div>
                    ) : (
                        mensagens.map((mensagem) => (
                            <article className="mercado-mensagem" key={mensagem.id}>
                                <div className="mercado-mensagem-cabecalho">
                                    <strong>{mensagem.outro_utilizador}</strong>
                                    <span>{mensagem.produto}</span>
                                </div>

                                <p className="mercado-mensagem-texto">
                                    {mensagem.texto}
                                </p>

                                <small>
                                    {new Date(mensagem.criado_em).toLocaleString("pt-PT")}
                                </small>

                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        responderMensagem(mensagem);
                                    }}
                                >
                                    <input
                                        value={respostas[mensagem.id] || ""}
                                        onChange={(e) =>
                                            setRespostas((anterior) => ({
                                                ...anterior,
                                                [mensagem.id]: e.target.value
                                            }))
                                        }
                                        placeholder="Escrever resposta..."
                                    />

                                    <button type="submit">Enviar</button>
                                </form>
                            </article>
                        ))
                    )}
                </div>
            ) : (
                <>
                    {carregando ? (
                        <div className="mercado-vazio">
                            A carregar produtos...
                        </div>
                    ) : (
                        <div className="mercado-grelha">
                            {(aba === "meus" ? meusProdutos : produtos).map((produto) => (
                                <article className="mercado-card" key={produto.id}>
                                    <button
                                        className="mercado-card-imagem"
                                        onClick={() => abrirDetalhes(produto)}
                                    >
                                        {produto.fotos?.[0] ? (
                                            <img
                                                src={imagemUrl(produto.fotos[0], apiUrl)}
                                                alt={produto.titulo}
                                                style={{
                                                    filter: filtroImagem(produto.estilo_foto)
                                                }}
                                            />
                                        ) : (
                                            <span>▧</span>
                                        )}

                                        {produto.estado_venda === "Vendido" && (
                                            <span className="mercado-vendido">VENDIDO</span>
                                        )}
                                    </button>

                                    <div className="mercado-card-conteudo">
                                        <span className="mercado-card-categoria">
                                            {produto.categoria}
                                        </span>

                                        <h3>{produto.titulo}</h3>

                                        <strong className="mercado-preco">
                                            {formatarPreco(produto.preco)}
                                        </strong>

                                        <p className="mercado-localizacao">
                                            ⌖ {produto.localizacao}
                                        </p>

                                        <div className="mercado-card-rodape">
                                            <span>@{produto.username}</span>

                                            <button onClick={() => abrirDetalhes(produto)}>
                                                Ver produto →
                                            </button>
                                        </div>
                                    </div>
                                </article>
                            ))}
                        </div>
                    )}

                    {!carregando &&
                        (aba === "meus" ? meusProdutos : produtos).length === 0 && (
                            <div className="mercado-vazio">
                                <span>◇</span>
                                <h3>Nenhum produto encontrado</h3>
                                <p>
                                    {aba === "meus"
                                        ? "Ainda não publicaste produtos."
                                        : "Experimenta outra pesquisa ou categoria."}
                                </p>
                            </div>
                        )}
                </>
            )}

            {mostrarFormulario && (
                <div
                    className="mercado-modal-fundo"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) {
                            setMostrarFormulario(false);
                            limparPreviews();
                        }
                    }}
                >
                    <div className="mercado-modal mercado-modal-grande">
                        <div className="mercado-modal-topo">
                            <div>
                                <span className="mercado-etiqueta">MERCADO DO BISNO</span>
                                <h2>
                                    {produtoEditar ? "Editar produto" : "Publicar produto"}
                                </h2>
                            </div>

                            <button onClick={() => {
                                setMostrarFormulario(false);
                                limparPreviews();
                            }}>
                                ×
                            </button>
                        </div>

                        <form onSubmit={guardarProduto}>
                            <label>Nome do produto *</label>
                            <input
                                name="titulo"
                                value={formulario.titulo}
                                onChange={atualizarCampo}
                                maxLength="150"
                                required
                                placeholder="Ex.: Camisola Nike original"
                            />

                            <label>Descrição</label>
                            <textarea
                                name="descricao"
                                value={formulario.descricao}
                                onChange={atualizarCampo}
                                maxLength="5000"
                                placeholder="Descreve o teu produto..."
                            />

                            <div className="mercado-form-linha">
                                <div>
                                    <label>Preço em Kz *</label>
                                    <input
                                        type="number"
                                        name="preco"
                                        value={formulario.preco}
                                        onChange={atualizarCampo}
                                        min="1"
                                        max="2000000000"
                                        required
                                    />
                                </div>

                                <div>
                                    <label>Categoria *</label>
                                    <select
                                        name="categoria"
                                        value={formulario.categoria}
                                        onChange={atualizarCampo}
                                    >
                                        {CATEGORIAS.filter((c) => c !== "Todas").map((c) => (
                                            <option key={c}>{c}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="mercado-form-linha">
                                <div>
                                    <label>Localização *</label>
                                    <input
                                        name="localizacao"
                                        value={formulario.localizacao}
                                        onChange={atualizarCampo}
                                        required
                                        placeholder="Ex.: Luanda, Talatona"
                                    />
                                </div>

                                <div>
                                    <label>Estado do produto</label>
                                    <select
                                        name="estado_produto"
                                        value={formulario.estado_produto}
                                        onChange={atualizarCampo}
                                    >
                                        <option value="Novo">Novo</option>
                                        <option value="Usado">Usado</option>
                                    </select>
                                </div>
                            </div>

                            <label>Estilo da fotografia</label>
                            <div className="mercado-estilos">
                                {ESTILOS.map((estilo) => (
                                    <button
                                        type="button"
                                        key={estilo.id}
                                        className={
                                            formulario.estilo_foto === estilo.id
                                                ? "ativo"
                                                : ""
                                        }
                                        onClick={() =>
                                            setFormulario((anterior) => ({
                                                ...anterior,
                                                estilo_foto: estilo.id
                                            }))
                                        }
                                    >
                                        {estilo.nome}
                                    </button>
                                ))}
                            </div>

                            <label>Fotografias (máximo 8)</label>
                            <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                multiple
                                onChange={selecionarFotos}
                            />

                            {produtoEditar && (
                                <p className="mercado-ajuda">
                                    Se não selecionares novas fotografias, as fotografias atuais serão mantidas.
                                </p>
                            )}

                            {previews.length > 0 && (
                                <div className="mercado-previews">
                                    {previews.map((url, index) => (
                                        <img
                                            key={url}
                                            src={url}
                                            alt={`Pré-visualização ${index + 1}`}
                                            style={{
                                                filter: filtroImagem(formulario.estilo_foto)
                                            }}
                                        />
                                    ))}
                                </div>
                            )}

                            <div className="mercado-modal-acoes">
                                <button
                                    type="button"
                                    className="mercado-botao-secundario"
                                    onClick={() => {
                                        setMostrarFormulario(false);
                                        limparPreviews();
                                    }}
                                >
                                    Cancelar
                                </button>

                                <button className="mercado-botao-publicar" type="submit">
                                    {produtoEditar ? "Guardar alterações" : "Publicar produto"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {produtoSelecionado && (
                <div className="mercado-modal-fundo">
                    <div className="mercado-modal mercado-detalhes">
                        <div className="mercado-modal-topo">
                            <div>
                                <span className="mercado-etiqueta">DETALHES DO PRODUTO</span>
                                <h2>{produtoSelecionado.titulo}</h2>
                            </div>

                            <button onClick={() => setProdutoSelecionado(null)}>
                                ×
                            </button>
                        </div>

                        <div className="mercado-detalhes-fotos">
                            {produtoSelecionado.fotos?.map((foto, index) => (
                                <img
                                    key={index}
                                    src={imagemUrl(foto, apiUrl)}
                                    alt={produtoSelecionado.titulo}
                                    style={{
                                        filter: filtroImagem(produtoSelecionado.estilo_foto)
                                    }}
                                />
                            ))}
                        </div>

                        <strong className="mercado-preco mercado-preco-grande">
                            {formatarPreco(produtoSelecionado.preco)}
                        </strong>

                        <p>{produtoSelecionado.descricao || "Sem descrição."}</p>

                        <div className="mercado-detalhes-informacoes">
                            <span>Categoria: {produtoSelecionado.categoria}</span>
                            <span>Condição: {produtoSelecionado.estado_produto}</span>
                            <span>Localização: {produtoSelecionado.localizacao}</span>
                            <span>Vendedor: @{produtoSelecionado.username}</span>
                        </div>

                        {produtoSelecionado.vendedor_id === utilizador?.id ? (
                            <div className="mercado-acoes-vendedor">
                                <button onClick={() => {
                                    setProdutoSelecionado(null);
                                    abrirEdicao(produtoSelecionado);
                                }}>
                                    Editar produto
                                </button>

                                {produtoSelecionado.estado_venda === "Disponível" ? (
                                    <button onClick={() =>
                                        alterarEstado(produtoSelecionado, "Vendido")
                                    }>
                                        Marcar como vendido
                                    </button>
                                ) : (
                                    <button onClick={() =>
                                        alterarEstado(produtoSelecionado, "Disponível")
                                    }>
                                        Voltar a disponibilizar
                                    </button>
                                )}

                                <button
                                    className="perigo"
                                    onClick={() => eliminarProduto(produtoSelecionado)}
                                >
                                    Eliminar
                                </button>
                            </div>
                        ) : (
                            produtoSelecionado.estado_venda === "Disponível" && (
                                <form
                                    className="mercado-contacto"
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        contactarVendedor(produtoSelecionado);
                                    }}
                                >
                                    <h3>Contactar vendedor</h3>
                                    <textarea
                                        value={mensagemTexto}
                                        onChange={(e) => setMensagemTexto(e.target.value)}
                                        placeholder="Olá! Tenho interesse neste produto..."
                                    />
                                    <button type="submit">
                                        ✉ Enviar mensagem
                                    </button>
                                </form>
                            )
                        )}

                        <div className="mercado-comentarios">
                            <h3>Comentários ({comentarios.length})</h3>

                            <form onSubmit={publicarComentario}>
                                <input
                                    value={novoComentario}
                                    onChange={(e) => setNovoComentario(e.target.value)}
                                    placeholder="Escreve um comentário..."
                                />
                                <button type="submit">Publicar</button>
                            </form>

                            {comentarios.map((comentario) => (
                                <div className="mercado-comentario" key={comentario.id}>
                                    <strong>{comentario.nome}</strong>
                                    <p>{comentario.texto}</p>
                                    <small>
                                        {new Date(comentario.criado_em).toLocaleString("pt-PT")}
                                    </small>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
