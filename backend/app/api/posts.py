

from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

from fastapi import File, Form, UploadFile
from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.connection import Base

from app.database.connection import obter_sessao
from app.models.post import Post
from app.models.user import User
from app.schemas.posts import CriarPublicacao
from app.security.auth import obter_token, validar_token_acesso
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

router = APIRouter(
    prefix="/api/posts",
    tags=["PublicaÃ§Ãµes"],
)


def utilizador_da_sessao(token: str, db: Session) -> User:
    payload = validar_token_acesso(token)

    utilizador_id = int(payload["sub"])

    utilizador = (
        db.query(User)
        .filter(User.id == utilizador_id)
        .first()
    )

    if not utilizador or not utilizador.ativo:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="A conta nÃ£o existe ou estÃ¡ desativada.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return utilizador


def representar_publicacao(
    publicacao: Post,
    autor: User,
) -> dict:
    return {
        "id": publicacao.id,
        "autor_id": autor.id,
        "autor_nome": autor.nome_completo,
        "autor_username": autor.username,
        "conteudo": publicacao.conteudo,
        "data_criacao": publicacao.data_criacao,
    }


@router.get("")
def listar_publicacoes(
    limite: int = Query(default=50, ge=1, le=100),
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    utilizador_da_sessao(token, db)

    resultados = (
        db.query(Post, User)
        .join(User, Post.autor_id == User.id)
        .filter(User.ativo.is_(True))
        .order_by(
            Post.data_criacao.desc(),
            Post.id.desc(),
        )
        .limit(limite)
        .all()
    )

    return [
        representar_publicacao(publicacao, autor)
        for publicacao, autor in resultados
    ]


@router.post("", status_code=status.HTTP_201_CREATED)
def criar_publicacao(
    dados: CriarPublicacao,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    autor = utilizador_da_sessao(token, db)

    conteudo = dados.conteudo.strip()

    if not conteudo:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Escreve alguma coisa antes de publicar.",
        )

    publicacao = Post(
        autor_id=autor.id,
        conteudo=conteudo,
    )

    db.add(publicacao)
    db.commit()
    db.refresh(publicacao)

    return representar_publicacao(publicacao, autor)


@router.delete(
    "/{publicacao_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def apagar_publicacao(
    publicacao_id: int,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    autor = utilizador_da_sessao(token, db)

    publicacao = (
        db.query(Post)
        .filter(Post.id == publicacao_id)
        .first()
    )

    if not publicacao:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="PublicaÃ§Ã£o nÃ£o encontrada.",
        )

    if (
        publicacao.autor_id != autor.id
        and not autor.administrador
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="SÃ³ podes apagar as tuas prÃ³prias publicaÃ§Ãµes.",
        )

    db.delete(publicacao)
    db.commit()



# ============================================================
# COMENTÃRIOS DE PUBLICAÃ‡Ã•ES COM ÃUDIO
# ============================================================

PASTA_AUDIO_PUBLICACOES = (
    Path(__file__).resolve().parents[3]
    / "media"
    / "posts"
    / "comentarios_audio"
)

PASTA_AUDIO_PUBLICACOES.mkdir(parents=True, exist_ok=True)

LIMITE_AUDIO_PUBLICACAO = 10 * 1024 * 1024

TIPOS_AUDIO_PUBLICACAO = {
    "audio/webm",
    "audio/mp4",
    "audio/mpeg",
    "audio/ogg",
    "audio/wav",
    "audio/x-wav",
    "audio/aac",
    "audio/3gpp",
}


class PostComentarioAudio(Base):
    __tablename__ = "post_comentarios_audio"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        index=True,
    )

    publicacao_id: Mapped[int] = mapped_column(
        ForeignKey("posts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    autor_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    texto: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    audio_url: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True,
    )

    data_criacao: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
        index=True,
    )


def garantir_tabela_comentarios_audio(db):
    Base.metadata.create_all(
        bind=db.get_bind(),
        tables=[PostComentarioAudio.__table__],
    )


def representar_comentario_audio(comentario, autor):
    return {
        "id": comentario.id,
        "publicacao_id": comentario.publicacao_id,
        "autor_id": autor.id,
        "autor": autor.nome_completo,
        "username": autor.username,
        "texto": comentario.texto or "",
        "audio_url": comentario.audio_url,
        "data": comentario.data_criacao,
    }


@router.get("/{publicacao_id}/comentarios")
def listar_comentarios_publicacao(
    publicacao_id: int,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    utilizador_da_sessao(token, db)
    garantir_tabela_comentarios_audio(db)

    publicacao = db.query(Post).filter(
        Post.id == publicacao_id
    ).first()

    if not publicacao:
        raise HTTPException(
            status_code=404,
            detail="PublicaÃ§Ã£o nÃ£o encontrada.",
        )

    resultados = (
        db.query(PostComentarioAudio, User)
        .join(User, PostComentarioAudio.autor_id == User.id)
        .filter(
            PostComentarioAudio.publicacao_id == publicacao_id,
            User.ativo.is_(True),
        )
        .order_by(
            PostComentarioAudio.data_criacao.asc(),
            PostComentarioAudio.id.asc(),
        )
        .all()
    )

    return [
        representar_comentario_audio(comentario, autor)
        for comentario, autor in resultados
    ]


@router.post("/{publicacao_id}/comentarios", status_code=201)
async def criar_comentario_publicacao(
    publicacao_id: int,
    texto: str = Form(default="", max_length=2000),
    ficheiro_audio: UploadFile | None = File(default=None),
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    autor = utilizador_da_sessao(token, db)
    garantir_tabela_comentarios_audio(db)

    publicacao = db.query(Post).filter(
        Post.id == publicacao_id
    ).first()

    if not publicacao:
        raise HTTPException(
            status_code=404,
            detail="PublicaÃ§Ã£o nÃ£o encontrada.",
        )

    texto = texto.strip()

    if not texto and not ficheiro_audio:
        raise HTTPException(
            status_code=422,
            detail="Escreve um comentÃ¡rio ou grava um Ã¡udio.",
        )

    audio_url = None
    caminho_audio = None

    if ficheiro_audio:
        tipo = (ficheiro_audio.content_type or "").split(";")[0].lower()

        if tipo not in TIPOS_AUDIO_PUBLICACAO:
            raise HTTPException(
                status_code=415,
                detail="Formato de Ã¡udio nÃ£o permitido.",
            )

        conteudo = await ficheiro_audio.read(
            LIMITE_AUDIO_PUBLICACAO + 1
        )

        if not conteudo:
            raise HTTPException(
                status_code=400,
                detail="O ficheiro de Ã¡udio estÃ¡ vazio.",
            )

        if len(conteudo) > LIMITE_AUDIO_PUBLICACAO:
            raise HTTPException(
                status_code=413,
                detail="O Ã¡udio nÃ£o pode ultrapassar 10 MB.",
            )

        extensoes = {
            "audio/webm": ".webm",
            "audio/mp4": ".m4a",
            "audio/mpeg": ".mp3",
            "audio/ogg": ".ogg",
            "audio/wav": ".wav",
            "audio/x-wav": ".wav",
            "audio/aac": ".aac",
            "audio/3gpp": ".3gp",
        }

        extensao = extensoes.get(tipo, ".audio")
        nome = f"{uuid4().hex}{extensao}"

        caminho_audio = PASTA_AUDIO_PUBLICACOES / nome
        caminho_audio.write_bytes(conteudo)

        audio_url = f"/media/posts/comentarios_audio/{nome}"

    comentario = PostComentarioAudio(
        publicacao_id=publicacao_id,
        autor_id=autor.id,
        texto=texto or None,
        audio_url=audio_url,
    )

    try:
        db.add(comentario)
        db.commit()
        db.refresh(comentario)

        return {
            "mensagem": "ComentÃ¡rio publicado com sucesso.",
            "comentario": representar_comentario_audio(
                comentario,
                autor,
            ),
        }

    except Exception:
        db.rollback()

        if caminho_audio and caminho_audio.exists():
            caminho_audio.unlink()

        raise HTTPException(
            status_code=500,
            detail="NÃ£o foi possÃ­vel guardar o comentÃ¡rio.",
        )


# ============================================================
# PUBLICACOES COM FOTOGRAFIA
# ============================================================

from sqlalchemy import inspect
from fastapi.responses import JSONResponse

PASTA_IMAGENS_PUBLICACOES = (
    Path(__file__).resolve().parents[3]
    / "media"
    / "posts"
    / "imagens"
)

PASTA_IMAGENS_PUBLICACOES.mkdir(parents=True, exist_ok=True)

LIMITE_IMAGEM_PUBLICACAO = 10 * 1024 * 1024

TIPOS_IMAGEM_PUBLICACAO = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


def garantir_coluna_imagem_post(db):
    inspector = inspect(db.get_bind())

    if not inspector.has_table("posts"):
        return

    colunas = {
        coluna["name"]
        for coluna in inspector.get_columns("posts")
    }

    if "imagem_url" not in colunas:
        db.execute(
            text("ALTER TABLE posts ADD COLUMN imagem_url VARCHAR(500)")
        )
        db.commit()


def representar_publicacao_com_imagem(publicacao, autor):
    return {
        **representar_publicacao(publicacao, autor),
        "imagem_url": getattr(publicacao, "imagem_url", None),
    }


@router.post("/com-imagem", status_code=status.HTTP_201_CREATED)
async def criar_publicacao_com_imagem(
    conteudo: str = Form(default="", max_length=2000),
    ficheiro: UploadFile = File(...),
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    autor = utilizador_da_sessao(token, db)

    garantir_coluna_imagem_post(db)

    conteudo = conteudo.strip()

    tipo = (ficheiro.content_type or "").split(";")[0].lower()

    if tipo not in TIPOS_IMAGEM_PUBLICACAO:
        raise HTTPException(
            status_code=415,
            detail="Formato não permitido. Utiliza JPG, PNG ou WEBP.",
        )

    dados_imagem = await ficheiro.read(
        LIMITE_IMAGEM_PUBLICACAO + 1
    )

    if not dados_imagem:
        raise HTTPException(
            status_code=400,
            detail="A imagem está vazia.",
        )

    if len(dados_imagem) > LIMITE_IMAGEM_PUBLICACAO:
        raise HTTPException(
            status_code=413,
            detail="A imagem não pode ultrapassar 10 MB.",
        )

    nome = f"{uuid4().hex}{TIPOS_IMAGEM_PUBLICACAO[tipo]}"
    caminho = PASTA_IMAGENS_PUBLICACOES / nome

    caminho.write_bytes(dados_imagem)

    publicacao = Post(
        autor_id=autor.id,
        conteudo=conteudo or " ",
        imagem_url=f"/media/posts/imagens/{nome}",
    )

    try:
        db.add(publicacao)
        db.commit()
        db.refresh(publicacao)

        return representar_publicacao_com_imagem(
            publicacao,
            autor,
        )

    except Exception:
        db.rollback()

        if caminho.exists():
            caminho.unlink()

        raise HTTPException(
            status_code=500,
            detail="Não foi possível guardar a publicação.",
        )