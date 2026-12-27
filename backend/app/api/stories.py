from datetime import UTC, datetime, timedelta
from pathlib import Path
import uuid

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
    status,
)

from sqlalchemy.orm import Session

from app.database.connection import obter_sessao
from app.models import User
from app.models.story import Story, VisualizacaoStory
from app.security.auth import (
    obter_token,
    validar_token_acesso,
)
from app import storage


router = APIRouter(
    prefix="/api/stories",
    tags=["Stories"],
)


RAIZ_PROJETO = Path(__file__).resolve().parents[3]

PASTA_STORIES = storage.PASTA_STORIES

PASTA_STORIES.mkdir(
    parents=True,
    exist_ok=True,
)

TAMANHO_MAXIMO = 20 * 1024 * 1024

TIPOS_PERMITIDOS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
}


def obter_utilizador_atual(
    token: str,
    db: Session,
) -> User:
    try:
        payload = validar_token_acesso(token)

        if not isinstance(payload, dict):
            raise ValueError("Token inválido")

        utilizador_id = int(payload["sub"])

    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sessão inválida. Inicia sessão novamente.",
        )

    utilizador = (
        db.query(User)
        .filter(
            User.id == utilizador_id,
            User.ativo.is_(True),
        )
        .first()
    )

    if utilizador is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Conta inexistente ou desativada.",
        )

    return utilizador


def preparar_story(
    story: Story,
    utilizador: User,
    visualizacoes: int = 0,
) -> dict:
    return {
        "id": story.id,
        "utilizador_id": story.utilizador_id,
        "nome_completo": utilizador.nome_completo,
        "username": utilizador.username,
        "media_url": story.media_url,
        "tipo": story.tipo,
        "texto": story.texto,
        "criado_em": story.criado_em,
        "expira_em": story.expira_em,
        "visualizacoes": visualizacoes,
    }


# =========================================================
# PUBLICAR STORY
# POST /api/stories
# =========================================================

@router.post("", status_code=status.HTTP_201_CREATED)
async def criar_story(
    ficheiro: UploadFile = File(...),
    texto: str | None = Form(None),
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    utilizador = obter_utilizador_atual(
        token,
        db,
    )

    tipo_conteudo = ficheiro.content_type or ""

    if tipo_conteudo not in TIPOS_PERMITIDOS:
        await ficheiro.close()

        raise HTTPException(
            status_code=400,
            detail="Escolhe uma imagem JPG, PNG, WebP ou um vídeo MP4/WebM.",
        )

    try:
        conteudo = await ficheiro.read(
            TAMANHO_MAXIMO + 1
        )
    finally:
        await ficheiro.close()

    if not conteudo:
        raise HTTPException(
            status_code=400,
            detail="O ficheiro está vazio.",
        )

    if len(conteudo) > TAMANHO_MAXIMO:
        raise HTTPException(
            status_code=400,
            detail="O ficheiro não pode ultrapassar 20 MB.",
        )

    extensao = TIPOS_PERMITIDOS[tipo_conteudo]

    nome_ficheiro = (
        f"{utilizador.id}_{uuid.uuid4().hex}{extensao}"
    )

    caminho = PASTA_STORIES / nome_ficheiro

    agora = datetime.now(UTC)

    story = Story(
        utilizador_id=utilizador.id,
        media_url=f"/media/stories/{nome_ficheiro}",
        tipo=(
            "video"
            if tipo_conteudo.startswith("video/")
            else "imagem"
        ),
        texto=(texto or "").strip()[:500] or None,
        criado_em=agora,
        expira_em=agora + timedelta(hours=24),
    )

    try:
        caminho.write_bytes(conteudo)

        db.add(story)

        db.commit()

        db.refresh(story)

    except Exception:
        db.rollback()

        try:
            caminho.unlink(missing_ok=True)
        except OSError:
            pass

        raise HTTPException(
            status_code=500,
            detail="Não foi possível guardar o Story.",
        )

    return preparar_story(
        story,
        utilizador,
    )


# =========================================================
# LISTAR STORIES ATIVOS
# GET /api/stories
# =========================================================

@router.get("")
def listar_stories(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    obter_utilizador_atual(
        token,
        db,
    )

    agora = datetime.now(UTC)

    stories = (
        db.query(Story)
        .filter(
            Story.expira_em > agora,
        )
        .order_by(
            Story.criado_em.desc(),
        )
        .all()
    )

    if not stories:
        return []

    ids_utilizadores = {
        story.utilizador_id
        for story in stories
    }

    utilizadores = (
        db.query(User)
        .filter(
            User.id.in_(ids_utilizadores),
            User.ativo.is_(True),
        )
        .all()
    )

    mapa_utilizadores = {
        utilizador.id: utilizador
        for utilizador in utilizadores
    }

    resultado = []

    for story in stories:
        utilizador = mapa_utilizadores.get(
            story.utilizador_id
        )

        if utilizador is None:
            continue

        total_visualizacoes = (
            db.query(VisualizacaoStory)
            .filter(
                VisualizacaoStory.story_id == story.id,
            )
            .count()
        )

        resultado.append(
            preparar_story(
                story,
                utilizador,
                total_visualizacoes,
            )
        )

    return resultado


# =========================================================
# REGISTAR VISUALIZAÇÃO
# POST /api/stories/{story_id}/visualizar
# =========================================================

@router.post("/{story_id}/visualizar")
def visualizar_story(
    story_id: int,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    utilizador = obter_utilizador_atual(
        token,
        db,
    )

    story = (
        db.query(Story)
        .filter(
            Story.id == story_id,
            Story.expira_em > datetime.now(UTC),
        )
        .first()
    )

    if story is None:
        raise HTTPException(
            status_code=404,
            detail="Story não encontrado ou expirado.",
        )

    if story.utilizador_id == utilizador.id:
        return {
            "mensagem": "Estás a visualizar o teu próprio Story."
        }

    visualizacao = (
        db.query(VisualizacaoStory)
        .filter(
            VisualizacaoStory.story_id == story.id,
            VisualizacaoStory.utilizador_id == utilizador.id,
        )
        .first()
    )

    if visualizacao is None:
        db.add(
            VisualizacaoStory(
                story_id=story.id,
                utilizador_id=utilizador.id,
            )
        )

        try:
            db.commit()
        except Exception:
            db.rollback()

            # Uma visualização já registada não precisa
            # de ser criada novamente.
            visualizacao = (
                db.query(VisualizacaoStory)
                .filter(
                    VisualizacaoStory.story_id == story.id,
                    VisualizacaoStory.utilizador_id == utilizador.id,
                )
                .first()
            )

            if visualizacao is None:
                raise HTTPException(
                    status_code=500,
                    detail="Não foi possível registar a visualização.",
                )

    return {
        "mensagem": "Visualização registada."
    }


# =========================================================
# ELIMINAR STORY PRÓPRIO
# DELETE /api/stories/{story_id}
# =========================================================

@router.delete("/{story_id}")
def apagar_story(
    story_id: int,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    utilizador = obter_utilizador_atual(
        token,
        db,
    )

    story = (
        db.query(Story)
        .filter(
            Story.id == story_id,
            Story.utilizador_id == utilizador.id,
        )
        .first()
    )

    if story is None:
        raise HTTPException(
            status_code=404,
            detail="Story não encontrado na tua conta.",
        )

    caminho = (
        PASTA_STORIES
        / Path(story.media_url).name
    )

    try:
        db.delete(story)
        db.commit()

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Não foi possível eliminar o Story.",
        )

    try:
        caminho.unlink(missing_ok=True)
    except OSError:
        pass

    return {
        "mensagem": "Story eliminado com sucesso."
    }