import os
import uuid
from pathlib import Path

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
)

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database.connection import obter_sessao
from app.models import User, Video
from app.models.profile import Profile
from app.models.video_like import VideoLike
from app.models.video_comment import VideoComment
from app.models.video_view import VideoView
from app.security.auth import obter_token, validar_token_acesso


router = APIRouter(
    prefix="/api/videos",
    tags=["Vídeos"],
)


# ============================================================
# CONFIGURAÇÃO
# ============================================================

RAIZ_PROJETO = Path(__file__).resolve().parents[3]

PASTA_VIDEOS = Path(os.getenv("SMARTBOOK_MEDIA_DIR", str(RAIZ_PROJETO / "media"))) / "videos"

PASTA_VIDEOS.mkdir(
    parents=True,
    exist_ok=True,
)


PASTA_AUDIO_COMENTARIOS = PASTA_VIDEOS / "comentarios_audio"
PASTA_AUDIO_COMENTARIOS.mkdir(parents=True, exist_ok=True)

TIPOS_AUDIO_COMENTARIOS = {
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "application/ogg": ".ogg",
    "audio/mp4": ".m4a",
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/aac": ".aac",
}

TAMANHO_AUDIO_COMENTARIO = 10 * 1024 * 1024

TAMANHO_MAXIMO = 100 * 1024 * 1024

FORMATOS_PERMITIDOS = {
    ".mp4": {"video/mp4"},
    ".webm": {"video/webm"},
    ".mov": {"video/quicktime"},
    ".mkv": {"video/x-matroska"},
}

CHUNK_SIZE = 1024 * 1024


# ============================================================
# AUTENTICAÇÃO
# ============================================================

def obter_utilizador_atual(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    dados = validar_token_acesso(token)

    identificador = (
        dados.get("sub")
        or dados.get("utilizador_id")
        or dados.get("id")
    )

    if identificador is None:
        raise HTTPException(
            status_code=401,
            detail="Sessão inválida.",
        )

    try:
        utilizador_id = int(identificador)
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=401,
            detail="Identificação inválida.",
        )

    utilizador = db.query(User).filter(
        User.id == utilizador_id,
        User.ativo.is_(True),
    ).first()

    if not utilizador:
        raise HTTPException(
            status_code=401,
            detail="Conta inexistente ou desativada.",
        )

    return utilizador


# ============================================================
# ESTATÍSTICAS DO VÍDEO
# ============================================================

def obter_estatisticas(
    db: Session,
    video_id: int,
    utilizador_id: int,
):
    gostos = db.query(func.count(VideoLike.id)).filter(
        VideoLike.video_id == video_id
    ).scalar() or 0

    comentarios = db.query(func.count(VideoComment.id)).filter(
        VideoComment.video_id == video_id
    ).scalar() or 0

    visualizacoes = db.query(func.count(VideoView.id)).filter(
        VideoView.video_id == video_id
    ).scalar() or 0

    curtiu = db.query(VideoLike.id).filter(
        VideoLike.video_id == video_id,
        VideoLike.user_id == utilizador_id,
    ).first() is not None

    return {
        "total_gostos": gostos,
        "total_comentarios": comentarios,
        "total_visualizacoes": visualizacoes,
        "curtiu": curtiu,
    }


# ============================================================
# FORMATAR VÍDEO
# ============================================================

def formatar_video(
    video: Video,
    autor: User,
    db: Session,
    atual: User,
):
    perfil = db.query(Profile).filter(
        Profile.user_id == autor.id
    ).first()

    resultado = {
        "id": video.id,
        "titulo": video.titulo,
        "descricao": video.descricao,
        "url_video": video.url_video,
        "tipo_mime": video.tipo_mime,
        "tamanho_bytes": video.tamanho_bytes,
        "data_criacao": video.data_criacao,
        "autor": {
            "id": autor.id,
            "nome_completo": autor.nome_completo,
            "username": autor.username,
            "foto_url": perfil.foto_url if perfil else None,
        },
        "pode_apagar": (
            video.autor_id == atual.id
            or atual.administrador
        ),
    }

    resultado.update(
        obter_estatisticas(
            db,
            video.id,
            atual.id,
        )
    )

    return resultado


# ============================================================
# PUBLICAR VÍDEO
# ============================================================

@router.post("")
async def publicar_video(
    titulo: str = Form(..., max_length=200),
    descricao: str = Form(default="", max_length=5000),
    ficheiro: UploadFile = File(...),
    db: Session = Depends(obter_sessao),
    atual: User = Depends(obter_utilizador_atual),
):
    titulo = titulo.strip()

    if not titulo:
        raise HTTPException(
            status_code=400,
            detail="O título do vídeo é obrigatório.",
        )

    extensao = Path(
        ficheiro.filename or ""
    ).suffix.lower()

    if extensao not in FORMATOS_PERMITIDOS:
        raise HTTPException(
            status_code=415,
            detail="Formato não suportado. Utiliza MP4, WebM, MOV ou MKV.",
        )

    tipo_mime = (
        ficheiro.content_type or ""
    ).lower()

    if tipo_mime not in FORMATOS_PERMITIDOS[extensao]:
        raise HTTPException(
            status_code=415,
            detail="O formato declarado do vídeo não corresponde à extensão.",
        )

    nome_seguro = f"{uuid.uuid4().hex}{extensao}"

    caminho = PASTA_VIDEOS / nome_seguro

    tamanho = 0

    try:
        with caminho.open("xb") as destino:

            while True:
                bloco = await ficheiro.read(CHUNK_SIZE)

                if not bloco:
                    break

                tamanho += len(bloco)

                if tamanho > TAMANHO_MAXIMO:
                    raise HTTPException(
                        status_code=413,
                        detail="O vídeo ultrapassa o limite de 100 MB.",
                    )

                destino.write(bloco)

        if tamanho == 0:
            raise HTTPException(
                status_code=400,
                detail="O ficheiro de vídeo está vazio.",
            )

        video = Video(
            autor_id=atual.id,
            titulo=titulo,
            descricao=descricao.strip(),
            nome_ficheiro=nome_seguro,
            url_video=f"/media/videos/{nome_seguro}",
            tipo_mime=tipo_mime,
            tamanho_bytes=tamanho,
        )

        db.add(video)
        db.commit()
        db.refresh(video)

        resposta = formatar_video(
            video,
            atual,
            db,
            atual,
        )

        return {
            "mensagem": "Vídeo publicado com sucesso.",
            "video": resposta,
        }

    except HTTPException:
        db.rollback()

        if caminho.exists():
            caminho.unlink()

        raise

    except Exception:
        db.rollback()

        if caminho.exists():
            caminho.unlink()

        raise HTTPException(
            status_code=500,
            detail="Não foi possível guardar o vídeo.",
        )

    finally:
        await ficheiro.close()


# ============================================================
# LISTAR VÍDEOS
# ============================================================

@router.get("")
def listar_videos(
    limite: int = 30,
    db: Session = Depends(obter_sessao),
    atual: User = Depends(obter_utilizador_atual),
):
    limite = max(1, min(limite, 100))

    videos = (
        db.query(Video)
        .join(User, Video.autor_id == User.id)
        .filter(User.ativo.is_(True))
        .order_by(
            Video.data_criacao.desc(),
            Video.id.desc(),
        )
        .limit(limite)
        .all()
    )

    resultado = []

    for video in videos:

        autor = db.query(User).filter(
            User.id == video.autor_id,
        ).first()

        if not autor:
            continue

        resultado.append(
            formatar_video(
                video,
                autor,
                db,
                atual,
            )
        )

    return {
        "total": len(resultado),
        "videos": resultado,
    }


# ============================================================
# CONSULTAR UM VÍDEO
# ============================================================

@router.get("/{video_id}")
def consultar_video(
    video_id: int,
    db: Session = Depends(obter_sessao),
    atual: User = Depends(obter_utilizador_atual),
):
    video = db.query(Video).filter(
        Video.id == video_id,
    ).first()

    if not video:
        raise HTTPException(
            status_code=404,
            detail="Vídeo não encontrado.",
        )

    autor = db.query(User).filter(
        User.id == video.autor_id,
        User.ativo.is_(True),
    ).first()

    if not autor:
        raise HTTPException(
            status_code=404,
            detail="O autor deste vídeo não está disponível.",
        )

    return formatar_video(
        video,
        autor,
        db,
        atual,
    )


# ============================================================
# GOSTAR / RETIRAR GOSTO
# ============================================================

@router.post("/{video_id}/like")
def alternar_gosto(
    video_id: int,
    db: Session = Depends(obter_sessao),
    atual: User = Depends(obter_utilizador_atual),
):
    video = db.query(Video).filter(
        Video.id == video_id
    ).first()

    if not video:
        raise HTTPException(
            status_code=404,
            detail="Vídeo não encontrado.",
        )

    gosto = db.query(VideoLike).filter(
        VideoLike.video_id == video_id,
        VideoLike.user_id == atual.id,
    ).first()

    try:
        if gosto:
            db.delete(gosto)
            curtiu = False
        else:
            db.add(
                VideoLike(
                    video_id=video_id,
                    user_id=atual.id,
                )
            )
            curtiu = True

        db.commit()

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Não foi possível atualizar o gosto.",
        )

    total = db.query(func.count(VideoLike.id)).filter(
        VideoLike.video_id == video_id
    ).scalar() or 0

    return {
        "curtiu": curtiu,
        "total_gostos": total,
    }


# ============================================================
# LISTAR COMENTÁRIOS
# ============================================================

@router.get("/{video_id}/comentarios")
def listar_comentarios(
    video_id: int,
    limite: int = 100,
    db: Session = Depends(obter_sessao),
    atual: User = Depends(obter_utilizador_atual),
):
    video = db.query(Video).filter(
        Video.id == video_id
    ).first()

    if not video:
        raise HTTPException(
            status_code=404,
            detail="Vídeo não encontrado.",
        )

    limite = max(1, min(limite, 200))

    comentarios = (
        db.query(VideoComment)
        .filter(VideoComment.video_id == video_id)
        .order_by(
            VideoComment.data_criacao.asc(),
            VideoComment.id.asc(),
        )
        .limit(limite)
        .all()
    )

    resultado = []

    for comentario in comentarios:

        autor = db.query(User).filter(
            User.id == comentario.user_id,
            User.ativo.is_(True),
        ).first()

        if not autor:
            continue

        perfil = db.query(Profile).filter(
            Profile.user_id == autor.id
        ).first()

        resultado.append({
            "id": comentario.id,
            "texto": comentario.texto,
            "audio_url": comentario.audio_url,
            "data_criacao": comentario.data_criacao,
            "autor": {
                "id": autor.id,
                "nome_completo": autor.nome_completo,
                "username": autor.username,
                "foto_url": perfil.foto_url if perfil else None,
            },
            "pode_apagar": (
                comentario.user_id == atual.id
                or atual.administrador
            ),
        })

    return {
        "total": len(resultado),
        "comentarios": resultado,
    }


# ============================================================
# PUBLICAR COMENTÁRIO
# ============================================================

@router.post("/{video_id}/comentarios")
async def publicar_comentario(
    video_id: int,
    texto: str = Form(default="", max_length=2000),
    ficheiro_audio: UploadFile | None = File(default=None),
    db: Session = Depends(obter_sessao),
    atual: User = Depends(obter_utilizador_atual),
):
    video = db.query(Video).filter(
        Video.id == video_id
    ).first()

    if not video:
        raise HTTPException(
            status_code=404,
            detail="Vídeo não encontrado.",
        )

    texto = texto.strip()

    texto = (texto or "").strip()

    if not texto and not ficheiro_audio:
        raise HTTPException(
            status_code=400,
            detail="O comentário não pode estar vazio.",
        )


    audio_url = None
    destino_audio = None

    if ficheiro_audio:
        tipo = (ficheiro_audio.content_type or "").lower().split(";")[0].strip()
        extensao = TIPOS_AUDIO_COMENTARIOS.get(tipo)

        if not extensao:
            raise HTTPException(
                status_code=400,
                detail="Formato de ?udio n?o permitido.",
            )

        conteudo_audio = await ficheiro_audio.read(
            TAMANHO_AUDIO_COMENTARIO + 1
        )

        if not conteudo_audio:
            raise HTTPException(
                status_code=400,
                detail="O ?udio est? vazio.",
            )

        if len(conteudo_audio) > TAMANHO_AUDIO_COMENTARIO:
            raise HTTPException(
                status_code=413,
                detail="O ?udio n?o pode ultrapassar 10 MB.",
            )

        nome_audio = f"{uuid.uuid4().hex}{extensao}"
        destino_audio = PASTA_AUDIO_COMENTARIOS / nome_audio

        if extensao == ".webm" and not conteudo_audio.startswith(b"\x1a\x45\xdf\xa3"):
            raise HTTPException(status_code=400, detail="?udio inv?lido.")

        if extensao == ".ogg" and not conteudo_audio.startswith(b"OggS"):
            raise HTTPException(status_code=400, detail="?udio inv?lido.")

        if extensao == ".wav" and not (
            len(conteudo_audio) >= 12
            and conteudo_audio.startswith(b"RIFF")
            and conteudo_audio[8:12] == b"WAVE"
        ):
            raise HTTPException(status_code=400, detail="?udio inv?lido.")

        destino_audio.write_bytes(conteudo_audio)
        audio_url = f"/media/videos/comentarios_audio/{nome_audio}"

    comentario = VideoComment(
        video_id=video_id,
        user_id=atual.id,
        texto=texto or "Coment?rio de ?udio",
        audio_url=audio_url,
    )


    try:
        db.add(comentario)
        db.commit()
        db.refresh(comentario)

    except Exception:
        db.rollback()
        if destino_audio and destino_audio.exists():
            destino_audio.unlink(missing_ok=True)

        raise HTTPException(
            status_code=500,
            detail="Não foi possível publicar o comentário.",
        )

    perfil = db.query(Profile).filter(
        Profile.user_id == atual.id
    ).first()

    return {
        "mensagem": "Comentário publicado.",
        "comentario": {
            "id": comentario.id,
            "texto": comentario.texto,
            "audio_url": comentario.audio_url,
            "data_criacao": comentario.data_criacao,
            "autor": {
                "id": atual.id,
                "nome_completo": atual.nome_completo,
                "username": atual.username,
                "foto_url": perfil.foto_url if perfil else None,
            },
            "pode_apagar": True,
        },
    }


# ============================================================
# APAGAR COMENTÁRIO
# ============================================================

@router.delete("/{video_id}/comentarios/{comentario_id}")
def apagar_comentario(
    video_id: int,
    comentario_id: int,
    db: Session = Depends(obter_sessao),
    atual: User = Depends(obter_utilizador_atual),
):
    comentario = db.query(VideoComment).filter(
        VideoComment.id == comentario_id,
        VideoComment.video_id == video_id,
    ).first()

    if not comentario:
        raise HTTPException(
            status_code=404,
            detail="Comentário não encontrado.",
        )

    if (
        comentario.user_id != atual.id
        and not atual.administrador
    ):
        raise HTTPException(
            status_code=403,
            detail="Não tens permissão para apagar este comentário.",
        )

    try:
        db.delete(comentario)
        db.commit()

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Não foi possível apagar o comentário.",
        )

    return {
        "mensagem": "Comentário apagado.",
        "id": comentario_id,
    }


# ============================================================
# REGISTAR VISUALIZAÇÃO
# ============================================================

@router.post("/{video_id}/visualizacao")
def registar_visualizacao(
    video_id: int,
    db: Session = Depends(obter_sessao),
    atual: User = Depends(obter_utilizador_atual),
):
    video = db.query(Video).filter(
        Video.id == video_id
    ).first()

    if not video:
        raise HTTPException(
            status_code=404,
            detail="Vídeo não encontrado.",
        )

    existente = db.query(VideoView).filter(
        VideoView.video_id == video_id,
        VideoView.user_id == atual.id,
    ).first()

    registada = False

    if not existente:
        try:
            db.add(
                VideoView(
                    video_id=video_id,
                    user_id=atual.id,
                )
            )

            db.commit()
            registada = True

        except Exception:
            db.rollback()

            existente = db.query(VideoView).filter(
                VideoView.video_id == video_id,
                VideoView.user_id == atual.id,
            ).first()

            if not existente:
                raise HTTPException(
                    status_code=500,
                    detail="Não foi possível registar a visualização.",
                )

    total = db.query(func.count(VideoView.id)).filter(
        VideoView.video_id == video_id
    ).scalar() or 0

    return {
        "registada": registada,
        "total_visualizacoes": total,
    }


# ============================================================
# APAGAR VÍDEO
# ============================================================

@router.delete("/{video_id}")
def apagar_video(
    video_id: int,
    db: Session = Depends(obter_sessao),
    atual: User = Depends(obter_utilizador_atual),
):
    video = db.query(Video).filter(
        Video.id == video_id,
    ).first()

    if not video:
        raise HTTPException(
            status_code=404,
            detail="Vídeo não encontrado.",
        )

    if (
        video.autor_id != atual.id
        and not atual.administrador
    ):
        raise HTTPException(
            status_code=403,
            detail="Não tens permissão para apagar este vídeo.",
        )

    caminho = PASTA_VIDEOS / video.nome_ficheiro

    try:
        db.delete(video)
        db.commit()

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Não foi possível apagar o registo do vídeo.",
        )

    try:
        if caminho.exists():
            caminho.unlink()

    except OSError:
        raise HTTPException(
            status_code=500,
            detail=(
                "O registo foi apagado, mas não foi possível "
                "remover o ficheiro do disco."
            ),
        )

    return {
        "mensagem": "Vídeo apagado com sucesso.",
        "id": video_id,
    }
