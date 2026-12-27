import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
MEDIA_ROOT = Path(os.getenv("SMARTBOOK_MEDIA_DIR", str(PROJECT_ROOT / "media"))).expanduser().resolve()

PASTA_MEDIA = MEDIA_ROOT
PASTA_IMAGENS_PERFIS = MEDIA_ROOT / "perfis"
PASTA_IMAGENS_GRUPOS = MEDIA_ROOT / "grupos"
PASTA_AUDIO_GRUPOS = PASTA_IMAGENS_GRUPOS / "audio"
PASTA_FICHEIROS_GRUPOS = PASTA_IMAGENS_GRUPOS / "ficheiros"
PASTA_VIDEOS = MEDIA_ROOT / "videos"
PASTA_AUDIO_PRIVADO = PASTA_VIDEOS / "mensagens_audio"
PASTA_STORIES = MEDIA_ROOT / "stories"
PASTA_POSTS = MEDIA_ROOT / "posts"
PASTA_IMAGENS_PUBLICACOES = PASTA_POSTS / "imagens"
PASTA_AUDIO_PUBLICACOES = PASTA_POSTS / "comentarios_audio"
PASTA_MERCADO = MEDIA_ROOT / "mercado"
PASTA_FICHEIROS_MENSAGENS = MEDIA_ROOT / "mensagens_privadas"
PASTA_COMPROVATIVOS_PAGINAS = MEDIA_ROOT / "paginas" / "comprovativos"

def garantir_pastas_media():
    for pasta in (
        PASTA_IMAGENS_PERFIS,
        PASTA_IMAGENS_GRUPOS,
        PASTA_AUDIO_GRUPOS,
        PASTA_FICHEIROS_GRUPOS,
        PASTA_VIDEOS,
        PASTA_AUDIO_PRIVADO,
        PASTA_STORIES,
        PASTA_POSTS,
        PASTA_IMAGENS_PUBLICACOES,
        PASTA_AUDIO_PUBLICACOES,
        PASTA_MERCADO,
        PASTA_FICHEIROS_MENSAGENS,
        PASTA_COMPROVATIVOS_PAGINAS,
    ):
        pasta.mkdir(parents=True, exist_ok=True)
