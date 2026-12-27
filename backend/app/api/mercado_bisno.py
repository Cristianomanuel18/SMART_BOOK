import os
import uuid
from pathlib import Path
from datetime import UTC, datetime

from fastapi import (
    APIRouter, Depends, HTTPException, UploadFile, File,
    Form, Query
)
from sqlalchemy.orm import Session
from sqlalchemy import desc, or_

from app.database.connection import obter_sessao
from app.models.user import User
from app.models.produto_mercado import (
    ProdutoMercado,
    FotoProdutoMercado,
    ComentarioMercado,
    MensagemMercado,
)
from app.security.auth import obter_token, validar_token_acesso
from app.models import Mensagem
from app.services.notifications import notificar_mensagem
from app import storage


router = APIRouter(prefix="/api/mercado", tags=["Mercado do Bisno"])

RAIZ = Path(__file__).resolve().parents[3]
PASTA_FOTOS = storage.PASTA_MERCADO
PASTA_FOTOS.mkdir(parents=True, exist_ok=True)

MAX_FOTO = 8 * 1024 * 1024
EXTENSOES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


def utilizador_atual(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    try:
        payload = validar_token_acesso(token)
        utilizador_id = int(payload["sub"])
    except Exception:
        raise HTTPException(status_code=401, detail="Sessão inválida.")

    utilizador = db.query(User).filter(
        User.id == utilizador_id,
        User.ativo == True,
    ).first()

    if not utilizador:
        raise HTTPException(status_code=401, detail="Utilizador não encontrado.")

    return utilizador


def produto_publico(produto, db):
    vendedor = db.query(User).filter(
        User.id == produto.vendedor_id
    ).first()

    fotos = db.query(FotoProdutoMercado).filter(
        FotoProdutoMercado.produto_id == produto.id
    ).all()

    return {
        "id": produto.id,
        "vendedor_id": produto.vendedor_id,
        "vendedor": vendedor.nome_completo if vendedor else "Vendedor",
        "username": vendedor.username if vendedor else "",
        "titulo": produto.titulo,
        "descricao": produto.descricao,
        "preco": produto.preco,
        "categoria": produto.categoria,
        "localizacao": produto.localizacao,
        "estado_produto": produto.estado_produto,
        "estado_venda": produto.estado_venda,
        "estilo_foto": produto.estilo_foto,
        "fotos": [f.caminho for f in fotos],
        "criado_em": produto.criado_em.isoformat(),
    }


async def guardar_fotos(fotos):
    caminhos = []

    for foto in fotos:
        if not foto or not foto.filename:
            continue

        if foto.content_type not in EXTENSOES:
            raise HTTPException(
                status_code=400,
                detail="Formato de fotografia não permitido."
            )

        conteudo = await foto.read(MAX_FOTO + 1)

        if len(conteudo) > MAX_FOTO:
            raise HTTPException(
                status_code=413,
                detail="Cada fotografia deve ter no máximo 8 MB."
            )

        # Verificação da assinatura real do ficheiro.
        valido = (
            (foto.content_type == "image/jpeg" and conteudo.startswith(b"\xff\xd8\xff"))
            or (foto.content_type == "image/png" and conteudo.startswith(b"\x89PNG\r\n\x1a\n"))
            or (foto.content_type == "image/webp" and len(conteudo) > 12 and conteudo[:4] == b"RIFF" and conteudo[8:12] == b"WEBP")
        )

        if not valido:
            raise HTTPException(
                status_code=400,
                detail="O conteúdo da fotografia não corresponde ao formato indicado."
            )

        nome = f"{uuid.uuid4().hex}{EXTENSOES[foto.content_type]}"
        destino = PASTA_FOTOS / nome

        with open(destino, "wb") as ficheiro:
            ficheiro.write(conteudo)

        caminhos.append(f"/media/mercado/{nome}")

    return caminhos


def apagar_foto(caminho):
    nome = Path(caminho).name
    ficheiro = (PASTA_FOTOS / nome).resolve()

    if ficheiro.parent == PASTA_FOTOS.resolve() and ficheiro.exists():
        ficheiro.unlink()


@router.get("/produtos")
def listar_produtos(
    pesquisa: str = Query(default="", max_length=100),
    categoria: str = Query(default="", max_length=60),
    db: Session = Depends(obter_sessao),
    utilizador: User = Depends(utilizador_atual),
):
    consulta = db.query(ProdutoMercado).filter(
        ProdutoMercado.estado_venda == "Disponível"
    )

    if pesquisa.strip():
        termo = f"%{pesquisa.strip()}%"
        consulta = consulta.filter(
            or_(
                ProdutoMercado.titulo.ilike(termo),
                ProdutoMercado.descricao.ilike(termo),
                ProdutoMercado.localizacao.ilike(termo),
            )
        )

    if categoria.strip():
        consulta = consulta.filter(
            ProdutoMercado.categoria == categoria.strip()
        )

    produtos = consulta.order_by(desc(ProdutoMercado.criado_em)).limit(100).all()

    return [produto_publico(p, db) for p in produtos]


@router.post("/produtos")
async def criar_produto(
    titulo: str = Form(...),
    descricao: str = Form(""),
    preco: int = Form(...),
    categoria: str = Form(...),
    localizacao: str = Form(...),
    estado_produto: str = Form("Novo"),
    estilo_foto: str = Form("original"),
    fotos: list[UploadFile] = File(...),
    db: Session = Depends(obter_sessao),
    utilizador: User = Depends(utilizador_atual),
):
    titulo = titulo.strip()
    categoria = categoria.strip()
    localizacao = localizacao.strip()

    if not titulo or not categoria or not localizacao:
        raise HTTPException(status_code=400, detail="Preencha os campos obrigatórios.")

    if preco <= 0 or preco > 2_000_000_000:
        raise HTTPException(status_code=400, detail="Preço inválido.")

    if estado_produto not in ("Novo", "Usado"):
        raise HTTPException(status_code=400, detail="Estado do produto inválido.")

    if estilo_foto not in (
        "original", "preto_branco", "vintage", "vivid", "cinematic", "retrato"
    ):
        raise HTTPException(status_code=400, detail="Estilo de fotografia inválido.")

    if len(fotos) < 1 or len(fotos) > 8:
        raise HTTPException(status_code=400, detail="Adicione entre 1 e 8 fotografias.")

    caminhos = await guardar_fotos(fotos)

    try:
        produto = ProdutoMercado(
            vendedor_id=utilizador.id,
            titulo=titulo,
            descricao=descricao.strip(),
            preco=preco,
            categoria=categoria,
            localizacao=localizacao,
            estado_produto=estado_produto,
            estilo_foto=estilo_foto,
        )

        db.add(produto)
        db.flush()

        for caminho in caminhos:
            db.add(FotoProdutoMercado(
                produto_id=produto.id,
                caminho=caminho,
            ))

        db.commit()
        db.refresh(produto)

        return produto_publico(produto, db)

    except Exception:
        db.rollback()
        for caminho in caminhos:
            apagar_foto(caminho)
        raise


@router.get("/produtos/{produto_id}")
def obter_produto(
    produto_id: int,
    db: Session = Depends(obter_sessao),
    utilizador: User = Depends(utilizador_atual),
):
    produto = db.query(ProdutoMercado).filter(
        ProdutoMercado.id == produto_id
    ).first()

    if not produto:
        raise HTTPException(status_code=404, detail="Produto não encontrado.")

    return produto_publico(produto, db)


@router.put("/produtos/{produto_id}")
async def editar_produto(
    produto_id: int,
    titulo: str = Form(...),
    descricao: str = Form(""),
    preco: int = Form(...),
    categoria: str = Form(...),
    localizacao: str = Form(...),
    estado_produto: str = Form("Novo"),
    estilo_foto: str = Form("original"),
    fotos: list[UploadFile] | None = File(None),
    db: Session = Depends(obter_sessao),
    utilizador: User = Depends(utilizador_atual),
):
    produto = db.query(ProdutoMercado).filter(
        ProdutoMercado.id == produto_id
    ).first()

    if not produto:
        raise HTTPException(status_code=404, detail="Produto não encontrado.")

    if produto.vendedor_id != utilizador.id:
        raise HTTPException(status_code=403, detail="Só o vendedor pode editar este produto.")

    if preco <= 0:
        raise HTTPException(status_code=400, detail="Preço inválido.")

    if estado_produto not in ("Novo", "Usado"):
        raise HTTPException(status_code=400, detail="Estado inválido.")

    if estilo_foto not in (
        "original", "preto_branco", "vintage", "vivid", "cinematic", "retrato"
    ):
        raise HTTPException(status_code=400, detail="Estilo inválido.")

    novas_fotos = []
    if fotos:
        if len(fotos) > 8:
            raise HTTPException(status_code=400, detail="Máximo de 8 fotografias.")

        novas_fotos = await guardar_fotos(fotos)

    try:
        produto.titulo = titulo.strip()
        produto.descricao = descricao.strip()
        produto.preco = preco
        produto.categoria = categoria.strip()
        produto.localizacao = localizacao.strip()
        produto.estado_produto = estado_produto
        produto.estilo_foto = estilo_foto
        produto.atualizado_em = datetime.now(UTC)

        if novas_fotos:
            antigas = db.query(FotoProdutoMercado).filter(
                FotoProdutoMercado.produto_id == produto.id
            ).all()

            for foto in antigas:
                apagar_foto(foto.caminho)
                db.delete(foto)

            for caminho in novas_fotos:
                db.add(FotoProdutoMercado(
                    produto_id=produto.id,
                    caminho=caminho,
                ))

        db.commit()
        db.refresh(produto)

        return produto_publico(produto, db)

    except Exception:
        db.rollback()
        for caminho in novas_fotos:
            apagar_foto(caminho)
        raise


@router.delete("/produtos/{produto_id}")
def eliminar_produto(
    produto_id: int,
    db: Session = Depends(obter_sessao),
    utilizador: User = Depends(utilizador_atual),
):
    produto = db.query(ProdutoMercado).filter(
        ProdutoMercado.id == produto_id
    ).first()

    if not produto:
        raise HTTPException(status_code=404, detail="Produto não encontrado.")

    if produto.vendedor_id != utilizador.id:
        raise HTTPException(status_code=403, detail="Não pode eliminar este produto.")

    fotos = db.query(FotoProdutoMercado).filter(
        FotoProdutoMercado.produto_id == produto.id
    ).all()

    for foto in fotos:
        apagar_foto(foto.caminho)
        db.delete(foto)

    db.query(ComentarioMercado).filter(
        ComentarioMercado.produto_id == produto.id
    ).delete(synchronize_session=False)

    db.query(MensagemMercado).filter(
        MensagemMercado.produto_id == produto.id
    ).delete(synchronize_session=False)

    db.delete(produto)
    db.commit()

    return {"mensagem": "Produto eliminado com sucesso."}


@router.patch("/produtos/{produto_id}/estado")
def alterar_estado_venda(
    produto_id: int,
    estado: str = Form(...),
    db: Session = Depends(obter_sessao),
    utilizador: User = Depends(utilizador_atual),
):
    produto = db.query(ProdutoMercado).filter(
        ProdutoMercado.id == produto_id
    ).first()

    if not produto:
        raise HTTPException(status_code=404, detail="Produto não encontrado.")

    if produto.vendedor_id != utilizador.id:
        raise HTTPException(status_code=403, detail="Não pode alterar este produto.")

    if estado not in ("Disponível", "Vendido"):
        raise HTTPException(status_code=400, detail="Estado inválido.")

    produto.estado_venda = estado
    db.commit()

    return {"mensagem": "Estado atualizado.", "estado": estado}


@router.get("/produtos/{produto_id}/comentarios")
def listar_comentarios(
    produto_id: int,
    db: Session = Depends(obter_sessao),
    utilizador: User = Depends(utilizador_atual),
):
    produto = db.query(ProdutoMercado).filter(
        ProdutoMercado.id == produto_id
    ).first()

    if not produto:
        raise HTTPException(status_code=404, detail="Produto não encontrado.")

    comentarios = db.query(ComentarioMercado).filter(
        ComentarioMercado.produto_id == produto_id
    ).order_by(ComentarioMercado.criado_em.asc()).all()

    resultado = []

    for comentario in comentarios:
        autor = db.query(User).filter(
            User.id == comentario.utilizador_id
        ).first()

        resultado.append({
            "id": comentario.id,
            "utilizador_id": comentario.utilizador_id,
            "nome": autor.nome_completo if autor else "Utilizador",
            "username": autor.username if autor else "",
            "texto": comentario.texto,
            "criado_em": comentario.criado_em.isoformat(),
        })

    return resultado


@router.post("/produtos/{produto_id}/comentarios")
def criar_comentario(
    produto_id: int,
    texto: str = Form(...),
    db: Session = Depends(obter_sessao),
    utilizador: User = Depends(utilizador_atual),
):
    produto = db.query(ProdutoMercado).filter(
        ProdutoMercado.id == produto_id
    ).first()

    if not produto:
        raise HTTPException(status_code=404, detail="Produto não encontrado.")

    texto = texto.strip()

    if not texto or len(texto) > 2000:
        raise HTTPException(status_code=400, detail="Comentário inválido.")

    comentario = ComentarioMercado(
        produto_id=produto_id,
        utilizador_id=utilizador.id,
        texto=texto,
    )

    db.add(comentario)
    db.commit()
    db.refresh(comentario)

    return {"mensagem": "Comentário publicado.", "id": comentario.id}




@router.post("/produtos/{produto_id}/contactar")
def contactar_vendedor_mensagens_normais(
    produto_id: int,
    texto: str = Form(...),
    db: Session = Depends(obter_sessao),
    utilizador: User = Depends(utilizador_atual),
):
    produto = (
        db.query(ProdutoMercado)
        .filter(ProdutoMercado.id == produto_id)
        .first()
    )

    if not produto:
        raise HTTPException(
            status_code=404,
            detail="Produto n?o encontrado.",
        )

    if produto.estado_venda != "Dispon?vel":
        raise HTTPException(
            status_code=400,
            detail="Este produto j? n?o est? dispon?vel.",
        )

    if utilizador.id == produto.vendedor_id:
        raise HTTPException(
            status_code=400,
            detail="N?o podes contactar a tua pr?pria conta.",
        )

    texto = texto.strip()

    if not texto or len(texto) > 4000:
        raise HTTPException(
            status_code=400,
            detail="A mensagem deve ter entre 1 e 4000 caracteres.",
        )

    vendedor = (
        db.query(User)
        .filter(User.id == produto.vendedor_id)
        .first()
    )

    if not vendedor:
        raise HTTPException(
            status_code=404,
            detail="O vendedor j? n?o est? dispon?vel.",
        )

    conteudo = (
        f"Tenho interesse no produto: {produto.titulo}"
        f"\n\n{texto}"
        f"\n\n[SB_MERCADO:{produto.id}]"
    )

    mensagem = Mensagem(
        remetente_id=utilizador.id,
        destinatario_id=vendedor.id,
        conteudo=conteudo,
        lida=False,
        data_criacao=datetime.now(UTC),
    )

    try:
        db.add(mensagem)
        db.flush()

        notificar_mensagem(
            db,
            remetente_id=utilizador.id,
            destinatario_id=vendedor.id,
            mensagem_id=mensagem.id,
            nome_remetente=utilizador.nome_completo,
        )

        db.commit()
        db.refresh(mensagem)

    except Exception:
        db.rollback()
        raise

    return {
        "mensagem": "Mensagem enviada.",
        "destinatario_id": vendedor.id,
        "conversa": "mensagens",
        "dados": {
            "id": mensagem.id,
            "remetente_id": mensagem.remetente_id,
            "destinatario_id": mensagem.destinatario_id,
            "conteudo": conteudo.split("\n\n[SB_MERCADO:", 1)[0],
            "data_criacao": mensagem.data_criacao,
        },
    }


@router.post("/produtos/{produto_id}/mensagens")
def enviar_mensagem_vendedor(
    produto_id: int,
    texto: str = Form(...),
    db: Session = Depends(obter_sessao),
    utilizador: User = Depends(utilizador_atual),
):
    produto = db.query(ProdutoMercado).filter(
        ProdutoMercado.id == produto_id
    ).first()

    if not produto:
        raise HTTPException(status_code=404, detail="Produto não encontrado.")

    if produto.estado_venda != "Disponível":
        raise HTTPException(status_code=400, detail="Este produto já foi vendido.")

    texto = texto.strip()

    if not texto or len(texto) > 4000:
        raise HTTPException(status_code=400, detail="Mensagem inválida.")

    if utilizador.id == produto.vendedor_id:
        raise HTTPException(status_code=400, detail="Não pode contactar a sua própria conta.")

    mensagem = MensagemMercado(
        produto_id=produto.id,
        comprador_id=utilizador.id,
        vendedor_id=produto.vendedor_id,
        remetente_id=utilizador.id,
        texto=texto,
    )

    db.add(mensagem)
    db.commit()

    return {"mensagem": "Mensagem enviada ao vendedor."}


@router.get("/mensagens")
def listar_mensagens_mercado(
    db: Session = Depends(obter_sessao),
    utilizador: User = Depends(utilizador_atual),
):
    mensagens = db.query(MensagemMercado).filter(
        or_(
            MensagemMercado.comprador_id == utilizador.id,
            MensagemMercado.vendedor_id == utilizador.id,
        )
    ).order_by(desc(MensagemMercado.criado_em)).limit(200).all()

    resultado = []

    for m in mensagens:
        produto = db.query(ProdutoMercado).filter(
            ProdutoMercado.id == m.produto_id
        ).first()

        outro_id = (
            m.vendedor_id if utilizador.id == m.comprador_id
            else m.comprador_id
        )

        outro = db.query(User).filter(User.id == outro_id).first()

        resultado.append({
            "id": m.id,
            "produto_id": m.produto_id,
            "produto": produto.titulo if produto else "Produto eliminado",
            "outro_utilizador_id": outro_id,
            "outro_utilizador": outro.nome_completo if outro else "Utilizador",
            "remetente_id": m.remetente_id,
            "texto": m.texto,
            "lida": m.lida,
            "criado_em": m.criado_em.isoformat(),
        })

    return resultado


@router.post("/mensagens/{mensagem_id}/responder")
def responder_mensagem_mercado(
    mensagem_id: int,
    texto: str = Form(...),
    db: Session = Depends(obter_sessao),
    utilizador: User = Depends(utilizador_atual),
):
    original = db.query(MensagemMercado).filter(
        MensagemMercado.id == mensagem_id
    ).first()

    if not original:
        raise HTTPException(status_code=404, detail="Mensagem não encontrada.")

    if utilizador.id not in (original.comprador_id, original.vendedor_id):
        raise HTTPException(status_code=403, detail="Sem autorização.")

    texto = texto.strip()

    if not texto or len(texto) > 4000:
        raise HTTPException(status_code=400, detail="Mensagem inválida.")

    resposta = MensagemMercado(
        produto_id=original.produto_id,
        comprador_id=original.comprador_id,
        vendedor_id=original.vendedor_id,
        remetente_id=utilizador.id,
        texto=texto,
    )

    original.lida = True
    db.add(resposta)
    db.commit()

    return {"mensagem": "Resposta enviada."}
