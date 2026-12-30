from app import storage

from app.api.mensagens_avancadas import router as mensagens_avancadas_router
from app.security.caren_security_engine import criar_tabela_security_engine
import os
from pathlib import Path
from fastapi.responses import FileResponse

from app.api.admin import router as admin_router
from app.api.paginas_admin import router as paginas_admin_router
from app.api.paginas import router as paginas_router
from app.api.auth import router as auth_router
from app.api.account_settings import router as account_settings_router
from app.api.caren import router as caren_router
from app.api.caren_admin import router as caren_admin_router
from app.api.friendships import router as friendships_router
from app.api.groups import router as groups_router
from app.api.grupos_avancados import router as grupos_avancados_router
from app.api.home import router as home_router
from app.api.messages import router as messages_router
from app.api.notifications import router as notifications_router
from app.api.oportunidades import router as oportunidades_router
from app.api.posts import router as posts_router
from app.api.profile import router as profile_router
from app.api.paginas_pagamentos import router as paginas_pagamentos_router
from app.api.videos import router as videos_router
from app.api.livekit_calls import router as livekit_calls_router
from fastapi import FastAPI
from app.api.mercado_bisno import router as mercado_bisno_router
from app.models.produto_mercado import ProdutoMercado, FotoProdutoMercado, ComentarioMercado, MensagemMercado
from app.security.caren_monitorizacao import (
    CarenMonitorizacaoMiddleware,
    criar_tabela_incidentes,
)
from app.database.connection import engine

from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from app.api.followers import router as followers_router
from app.api.stories import router as stories_router

from app.models.follower import Seguidor
from app.models.story import Story, VisualizacaoStory
from app.models.block import Bloqueio

# ============================================================
# APLICAÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢O
# ============================================================

app = FastAPI(
    title="SMART BOOK API",
    description=(
        "API da rede social SMART BOOK, "
        "criada por Cristiano Manzo."
    ),
    version="0.3.0",
)

app.add_middleware(CarenMonitorizacaoMiddleware)

@app.on_event("startup")
def iniciar_monitorizacao_caren():
    from app.api.caren_admin import criar_tabela_acoes_caren
    criar_tabela_acoes_caren()
    from app.database.init_db import criar_tabelas
    criar_tabelas()
    from app.database.migracao_imagem_posts import migrar_imagem_posts
    migrar_imagem_posts()
    from app.database.migracao_super_admin import migrar
    migrar()
    from app.database.bootstrap_super_admin import criar_primeiro_super_admin
    criar_primeiro_super_admin()
    from app.models.pagina import criar_tabelas_paginas
    criar_tabelas_paginas()
    from app.security.caren_monitorizacao import (
        iniciar_caren_automaticamente,
    )

    criar_tabela_incidentes()
    criar_tabela_security_engine()

    from app.database.connection import Base, engine
    Base.metadata.create_all(bind=engine, tables=[
        ProdutoMercado.__table__,
        FotoProdutoMercado.__table__,
        ComentarioMercado.__table__,
        MensagemMercado.__table__,
        Bloqueio.__table__,
    ])
    from app.api.account_settings import criar_tabelas_definicoes
    criar_tabelas_definicoes()
    iniciar_caren_automaticamente()


@app.on_event("shutdown")
def terminar_monitorizacao_caren():
    from app.security.caren_monitorizacao import (
        parar_caren_automaticamente,
    )

    parar_caren_automaticamente()





# ============================================================
# PASTAS DE FICHEIROS
# ============================================================

RAIZ_PROJETO = Path(__file__).resolve().parents[2]

PASTA_MEDIA = storage.PASTA_MEDIA
PASTA_MERCADO = storage.PASTA_MERCADO
PASTA_MERCADO.mkdir(parents=True, exist_ok=True)
PASTA_IMAGENS_PERFIS = storage.PASTA_IMAGENS_PERFIS
PASTA_IMAGENS_GRUPOS = storage.PASTA_IMAGENS_GRUPOS
PASTA_VIDEOS = storage.PASTA_VIDEOS
PASTA_STORIES = storage.PASTA_STORIES
PASTA_POSTS = storage.PASTA_POSTS

PASTA_STORIES.mkdir(
    parents=True,
    exist_ok=True,
)

PASTA_POSTS.mkdir(
    parents=True,
    exist_ok=True,
)
PASTA_FRONTEND = RAIZ_PROJETO / "frontend" / "dist"
FICHEIRO_INDEX = PASTA_FRONTEND / "index.html"

for pasta in (
    PASTA_IMAGENS_PERFIS,
    PASTA_IMAGENS_GRUPOS,
    PASTA_VIDEOS,
):
    pasta.mkdir(
        parents=True,
        exist_ok=True,
    )


# ============================================================
# SERVIR FOTOGRAFIAS E VÃƒÆ’Ã†â€™Ãƒâ€šÃ‚ÂDEOS
# ============================================================

storage.garantir_pastas_media()

app.mount(
    "/media/mercado",
    StaticFiles(directory=str(PASTA_MERCADO)),
    name="media_mercado",
)

app.mount(
    "/media/perfis",
    StaticFiles(directory=str(PASTA_IMAGENS_PERFIS)),
    name="imagens-perfis",
)

app.mount(
    "/media/grupos",
    StaticFiles(directory=str(PASTA_IMAGENS_GRUPOS)),
    name="imagens-grupos",
)

app.mount(
    "/media/videos",
    StaticFiles(directory=str(PASTA_VIDEOS)),
    name="videos",
)

app.mount(
    "/media/stories",
    StaticFiles(
        directory=str(PASTA_STORIES)
    ),
    name="stories",
)

app.mount(
    "/media/posts",
    StaticFiles(directory=str(PASTA_POSTS)),
    name="posts",
)


# ============================================================
# CORS ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â LIGAÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¡ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢O AO FRONTEND
# ============================================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=[
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS",
    ],
    allow_headers=[
        "Content-Type",
        "Authorization",
    ],
)


# ============================================================
# MÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œDULOS DA REDE SOCIAL
# ============================================================

app.include_router(auth_router)
app.include_router(account_settings_router)
app.include_router(posts_router)
app.include_router(friendships_router)
app.include_router(messages_router)
app.include_router(livekit_calls_router)
app.include_router(mensagens_avancadas_router)
app.include_router(notifications_router)
app.include_router(videos_router)
app.include_router(profile_router)
app.include_router(caren_router)
app.include_router(caren_admin_router)
app.include_router(home_router)
app.include_router(admin_router)
app.include_router(paginas_router)
app.include_router(paginas_pagamentos_router)
app.include_router(paginas_admin_router)
app.include_router(oportunidades_router)
app.include_router(groups_router)
app.include_router(grupos_avancados_router)
app.include_router(followers_router)
app.include_router(stories_router)
app.include_router(mercado_bisno_router)
# ============================================================
# INFORMAÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢ES DO SISTEMA
# ============================================================


@app.get("/", include_in_schema=False)
def inicio():
    if FICHEIRO_INDEX.is_file():
        return FileResponse(str(FICHEIRO_INDEX))

    return {
        "nome": "SMART BOOK",
        "criador": "Cristiano Manzo",
        "mensagem": (
            "Frontend nÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o encontrado. "
            "Verifica a compilaÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o do React."
        ),
        "estado": "online",
    }



@app.get("/health")
def verificar_estado_publico():
    return {"estado": "online"}


@app.get("/api/health")
def verificar_estado():
    return {
        "estado": "online",
    }


@app.get("/api/info")
def informacoes():
    return {
        "nome": "SMART BOOK",
        "versao": "0.3.0",
        "assistente_ia": "Caren",
        "modulos": [
            "autenticacao",
            "publicacoes",
            "amizades",
            "perfis",
            "grupos",
            "videos",
        ],
    }

# ============================================================
# FRONTEND REACT ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â SMART BOOK
# ============================================================

if PASTA_FRONTEND.is_dir():
    app.mount(
        "/",
        StaticFiles(
            directory=str(PASTA_FRONTEND),
            html=True,
        ),
        name="frontend",
    )

# ============================================================
# FRONTEND REACT ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â SMART BOOK
# ============================================================

if PASTA_FRONTEND.is_dir():
    app.mount(
        "/",
        StaticFiles(directory=str(PASTA_FRONTEND), html=True),
        name="frontend",
    )


@app.on_event("startup")
def iniciar_security_engine_caren():
    criar_tabela_security_engine()

    from app.database.connection import Base, engine
    Base.metadata.create_all(bind=engine, tables=[
        ProdutoMercado.__table__,
        FotoProdutoMercado.__table__,
        ComentarioMercado.__table__,
        MensagemMercado.__table__,
        Bloqueio.__table__,
    ])
    from app.api.account_settings import criar_tabelas_definicoes
    criar_tabelas_definicoes()
