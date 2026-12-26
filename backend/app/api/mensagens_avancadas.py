from __future__ import annotations

import json
import mimetypes
import re
import uuid

from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
)
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database.connection import obter_sessao
from app.api.messages import obter_utilizador_atual, verificar_amizade


router = APIRouter(
    prefix="/api/mensagens-avancadas",
    tags=["Mensagens Avançadas"],
)

BASE_DIR = Path(__file__).resolve().parents[2]
PASTA_FICHEIROS = BASE_DIR / "media" / "mensagens_privadas"

MAX_FICHEIRO = 50 * 1024 * 1024
MAX_NOME = 180
EXPIRACAO_CHAMADA_MINUTOS = 180

TIPOS_PERMITIDOS = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "video/mp4",
    "video/webm",
    "audio/mpeg",
    "audio/mp4",
    "audio/ogg",
    "audio/webm",
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "text/plain",
    "application/zip",
}

EXTENSOES_PERMITIDAS = {
    ".jpg", ".jpeg", ".png", ".webp", ".gif",
    ".mp4", ".webm", ".mp3", ".m4a", ".ogg",
    ".pdf", ".doc", ".docx", ".xls", ".xlsx",
    ".ppt", ".pptx", ".txt", ".zip",
}


def agora():
    return datetime.now(timezone.utc)


def criar_tabelas(db: Session):
    db.execute(text("""
        CREATE TABLE IF NOT EXISTS mensagem_anexos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            remetente_id INTEGER NOT NULL,
            destinatario_id INTEGER NOT NULL,
            nome_original TEXT NOT NULL,
            nome_guardado TEXT NOT NULL UNIQUE,
            tipo_mime TEXT NOT NULL,
            tamanho INTEGER NOT NULL,
            visualizacao_unica INTEGER NOT NULL DEFAULT 0,
            aberto INTEGER NOT NULL DEFAULT 0,
            data_criacao TEXT NOT NULL
        )
    """))

    db.execute(text("""
        CREATE INDEX IF NOT EXISTS idx_anexos_conversa
        ON mensagem_anexos(remetente_id, destinatario_id, data_criacao)
    """))

    db.execute(text("""
        CREATE TABLE IF NOT EXISTS preferencias_conversa (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            utilizador_id INTEGER NOT NULL,
            contacto_id INTEGER NOT NULL,
            alcunha TEXT,
            tema TEXT NOT NULL DEFAULT 'padrao',
            fundo TEXT,
            silenciada INTEGER NOT NULL DEFAULT 0,
            arquivada INTEGER NOT NULL DEFAULT 0,
            bloqueada INTEGER NOT NULL DEFAULT 0,
            atualizada_em TEXT NOT NULL,
            UNIQUE(utilizador_id, contacto_id)
        )
    """))

    db.execute(text("""
        CREATE TABLE IF NOT EXISTS chamadas (
            id TEXT PRIMARY KEY,
            iniciador_id INTEGER NOT NULL,
            destinatario_id INTEGER NOT NULL,
            tipo TEXT NOT NULL,
            estado TEXT NOT NULL DEFAULT 'a_tocar',
            criada_em TEXT NOT NULL,
            terminada_em TEXT
        )
    """))

    db.execute(text("""
        CREATE TABLE IF NOT EXISTS chamada_eventos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chamada_id TEXT NOT NULL,
            utilizador_id INTEGER NOT NULL,
            tipo TEXT NOT NULL,
            dados TEXT,
            criada_em TEXT NOT NULL
        )
    """))

    db.execute(text("""
        CREATE INDEX IF NOT EXISTS idx_chamada_eventos
        ON chamada_eventos(chamada_id, id)
    """))

    db.commit()


def garantir_tabelas(db: Session):
    criar_tabelas(db)


def validar_conversa(db: Session, atual_id: int, contacto_id: int):
    if atual_id == contacto_id:
        raise HTTPException(400, "Não podes abrir uma conversa contigo próprio.")

    verificar_amizade(db, atual_id, contacto_id)


def obter_chamada(db: Session, chamada_id: str):
    chamada = db.execute(
        text("SELECT * FROM chamadas WHERE id = :id"),
        {"id": chamada_id},
    ).mappings().first()

    if not chamada:
        raise HTTPException(404, "Chamada não encontrada.")

    return chamada


def verificar_participante_chamada(chamada, utilizador_id: int):
    if utilizador_id not in (
        chamada["iniciador_id"],
        chamada["destinatario_id"],
    ):
        raise HTTPException(403, "Não participas nesta chamada.")


class PreferenciasConversa(BaseModel):
    alcunha: str | None = Field(default=None, max_length=60)
    tema: str = Field(default="padrao", max_length=30)
    fundo: str | None = Field(default=None, max_length=500)
    silenciada: bool = False
    arquivada: bool = False
    bloqueada: bool = False


class CriarChamada(BaseModel):
    tipo: str = Field(pattern="^(audio|video)$")


class EventoChamada(BaseModel):
    tipo: str = Field(
        pattern="^(oferta|resposta|candidato|aceitar|recusar|terminar|microfone|camera)$"
    )
    dados: dict | None = None


@router.get("/inicializar")
def inicializar(
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    garantir_tabelas(db)
    return {"ok": True, "mensagem": "Módulo de mensagens avançadas ativo."}


# ============================================================
# FICHEIROS PRIVADOS
# ============================================================

@router.post("/ficheiros/{contacto_id}")
async def enviar_ficheiro(
    contacto_id: int,
    ficheiro: UploadFile = File(...),
    visualizacao_unica: bool = Form(False),
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    garantir_tabelas(db)
    validar_conversa(db, atual.id, contacto_id)

    nome = Path(ficheiro.filename or "ficheiro").name[:MAX_NOME]
    extensao = Path(nome).suffix.lower()
    mime = (ficheiro.content_type or "").lower()

    if extensao not in EXTENSOES_PERMITIDAS:
        raise HTTPException(415, "Extensão de ficheiro não permitida.")

    if mime not in TIPOS_PERMITIDOS:
        raise HTTPException(415, "Tipo de ficheiro não permitido.")

    conteudo = await ficheiro.read(MAX_FICHEIRO + 1)

    if not conteudo:
        raise HTTPException(400, "O ficheiro está vazio.")

    if len(conteudo) > MAX_FICHEIRO:
        raise HTTPException(413, "O ficheiro ultrapassa o limite de 50 MB.")

    if extensao in {".jpg", ".jpeg"} and not conteudo.startswith(b"\xff\xd8\xff"):
        raise HTTPException(400, "Imagem JPEG inválida.")

    if extensao == ".png" and not conteudo.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(400, "Imagem PNG inválida.")

    if extensao == ".pdf" and not conteudo.startswith(b"%PDF-"):
        raise HTTPException(400, "Documento PDF inválido.")

    if extensao == ".gif" and not conteudo.startswith((b"GIF87a", b"GIF89a")):
        raise HTTPException(400, "Imagem GIF inválida.")

    if extensao in {".mp4", ".m4a"} and len(conteudo) > 12:
        if conteudo[4:8] != b"ftyp":
            raise HTTPException(400, "Ficheiro multimédia inválido.")

    PASTA_FICHEIROS.mkdir(parents=True, exist_ok=True)

    nome_guardado = f"{uuid.uuid4().hex}{extensao}"
    destino = PASTA_FICHEIROS / nome_guardado

    destino.write_bytes(conteudo)

    try:
        resultado = db.execute(
            text("""
                INSERT INTO mensagem_anexos (
                    remetente_id,
                    destinatario_id,
                    nome_original,
                    nome_guardado,
                    tipo_mime,
                    tamanho,
                    visualizacao_unica,
                    aberto,
                    data_criacao
                )
                VALUES (
                    :remetente,
                    :destinatario,
                    :nome,
                    :guardado,
                    :mime,
                    :tamanho,
                    :unica,
                    0,
                    :data
                )
            """),
            {
                "remetente": atual.id,
                "destinatario": contacto_id,
                "nome": nome,
                "guardado": nome_guardado,
                "mime": mime,
                "tamanho": len(conteudo),
                "unica": int(visualizacao_unica),
                "data": agora().isoformat(),
            },
        )

        db.commit()
        anexo_id = resultado.lastrowid

    except Exception:
        db.rollback()
        destino.unlink(missing_ok=True)
        raise

    return {
        "id": anexo_id,
        "nome": nome,
        "tipo": mime,
        "tamanho": len(conteudo),
        "visualizacao_unica": visualizacao_unica,
        "url": f"/api/mensagens-avancadas/ficheiro/{anexo_id}",
        "data_criacao": agora().isoformat(),
    }


@router.get("/ficheiro/{anexo_id}")
def abrir_ficheiro(
    anexo_id: int,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    garantir_tabelas(db)

    anexo = db.execute(
        text("SELECT * FROM mensagem_anexos WHERE id = :id"),
        {"id": anexo_id},
    ).mappings().first()

    if not anexo:
        raise HTTPException(404, "Ficheiro não encontrado.")

    if atual.id not in (anexo["remetente_id"], anexo["destinatario_id"]):
        raise HTTPException(403, "Não tens autorização para abrir este ficheiro.")

    if anexo["visualizacao_unica"] and atual.id == anexo["remetente_id"]:
        raise HTTPException(403, "O ficheiro de visualização única destina-se ao destinatário.")

    if anexo["visualizacao_unica"] and anexo["aberto"]:
        raise HTTPException(410, "Este ficheiro já foi visualizado.")

    caminho = PASTA_FICHEIROS / anexo["nome_guardado"]

    if not caminho.is_file():
        raise HTTPException(404, "O ficheiro já não está disponível.")

    if anexo["visualizacao_unica"]:
        atualizacao = db.execute(
            text("""
                UPDATE mensagem_anexos
                SET aberto = 1
                WHERE id = :id AND aberto = 0
            """),
            {"id": anexo_id},
        )

        if atualizacao.rowcount != 1:
            db.rollback()
            raise HTTPException(410, "Este ficheiro já foi visualizado.")

        db.commit()

    return FileResponse(
        path=caminho,
        media_type=anexo["tipo_mime"],
        filename=anexo["nome_original"],
        content_disposition_type="inline" if anexo["tipo_mime"].startswith("image/") else "attachment",
    )


@router.get("/ficheiros/{contacto_id}")
def listar_ficheiros(
    contacto_id: int,
    limite: int = 50,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    garantir_tabelas(db)
    validar_conversa(db, atual.id, contacto_id)

    limite = max(1, min(limite, 100))

    resultados = db.execute(
        text("""
            SELECT *
            FROM mensagem_anexos
            WHERE
                (remetente_id = :eu AND destinatario_id = :contacto)
                OR
                (remetente_id = :contacto AND destinatario_id = :eu)
            ORDER BY id DESC
            LIMIT :limite
        """),
        {
            "eu": atual.id,
            "contacto": contacto_id,
            "limite": limite,
        },
    ).mappings().all()

    return [
        {
            "id": a["id"],
            "nome": a["nome_original"],
            "tipo": a["tipo_mime"],
            "tamanho": a["tamanho"],
            "visualizacao_unica": bool(a["visualizacao_unica"]),
            "aberto": bool(a["aberto"]),
            "url": f"/api/mensagens-avancadas/ficheiro/{a['id']}",
            "remetente_id": a["remetente_id"],
            "data_criacao": a["data_criacao"],
        }
        for a in resultados
    ]


# ============================================================
# PERFIL E PREFERÊNCIAS DA CONVERSA
# ============================================================

@router.get("/preferencias/{contacto_id}")
def obter_preferencias(
    contacto_id: int,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    garantir_tabelas(db)
    validar_conversa(db, atual.id, contacto_id)

    dados = db.execute(
        text("""
            SELECT *
            FROM preferencias_conversa
            WHERE utilizador_id = :eu AND contacto_id = :contacto
        """),
        {"eu": atual.id, "contacto": contacto_id},
    ).mappings().first()

    if not dados:
        return {
            "alcunha": None,
            "tema": "padrao",
            "fundo": None,
            "silenciada": False,
            "arquivada": False,
            "bloqueada": False,
        }

    return {
        "alcunha": dados["alcunha"],
        "tema": dados["tema"],
        "fundo": dados["fundo"],
        "silenciada": bool(dados["silenciada"]),
        "arquivada": bool(dados["arquivada"]),
        "bloqueada": bool(dados["bloqueada"]),
    }


@router.put("/preferencias/{contacto_id}")
def guardar_preferencias(
    contacto_id: int,
    dados: PreferenciasConversa,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    garantir_tabelas(db)
    validar_conversa(db, atual.id, contacto_id)

    temas = {"padrao", "escuro", "claro", "azul", "rosa", "verde"}

    if dados.tema not in temas:
        raise HTTPException(400, "Tema não permitido.")

    if dados.fundo and not re.match(r"^(#[0-9a-fA-F]{6}|https://)", dados.fundo):
        raise HTTPException(400, "O fundo deve ser uma cor hexadecimal ou uma imagem HTTPS.")

    db.execute(
        text("""
            INSERT INTO preferencias_conversa (
                utilizador_id,
                contacto_id,
                alcunha,
                tema,
                fundo,
                silenciada,
                arquivada,
                bloqueada,
                atualizada_em
            )
            VALUES (
                :eu, :contacto, :alcunha, :tema, :fundo,
                :silenciada, :arquivada, :bloqueada, :data
            )
            ON CONFLICT(utilizador_id, contacto_id)
            DO UPDATE SET
                alcunha = excluded.alcunha,
                tema = excluded.tema,
                fundo = excluded.fundo,
                silenciada = excluded.silenciada,
                arquivada = excluded.arquivada,
                bloqueada = excluded.bloqueada,
                atualizada_em = excluded.atualizada_em
        """),
        {
            "eu": atual.id,
            "contacto": contacto_id,
            "alcunha": dados.alcunha,
            "tema": dados.tema,
            "fundo": dados.fundo,
            "silenciada": int(dados.silenciada),
            "arquivada": int(dados.arquivada),
            "bloqueada": int(dados.bloqueada),
            "data": agora().isoformat(),
        },
    )

    db.commit()

    return {"ok": True, "mensagem": "Preferências guardadas."}


# ============================================================
# CHAMADAS WEBRTC — SINALIZAÇÃO
# ============================================================

@router.post("/chamadas/{contacto_id}")
def iniciar_chamada(
    contacto_id: int,
    dados: CriarChamada,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    garantir_tabelas(db)
    validar_conversa(db, atual.id, contacto_id)

    bloqueio = db.execute(
        text("""
            SELECT bloqueada
            FROM preferencias_conversa
            WHERE utilizador_id = :contacto
              AND contacto_id = :eu
        """),
        {"eu": atual.id, "contacto": contacto_id},
    ).first()

    if bloqueio and bloqueio[0]:
        raise HTTPException(403, "Este utilizador não está disponível para chamadas.")

    existente = db.execute(
        text("""
            SELECT id FROM chamadas
            WHERE estado IN ('a_tocar', 'aceite')
              AND (
                (iniciador_id = :eu AND destinatario_id = :contacto)
                OR
                (iniciador_id = :contacto AND destinatario_id = :eu)
              )
        """),
        {"eu": atual.id, "contacto": contacto_id},
    ).first()

    if existente:
        raise HTTPException(409, "Já existe uma chamada ativa entre estes utilizadores.")

    chamada_id = str(uuid.uuid4())

    db.execute(
        text("""
            INSERT INTO chamadas (
                id, iniciador_id, destinatario_id,
                tipo, estado, criada_em
            )
            VALUES (
                :id, :eu, :contacto, :tipo, 'a_tocar', :data
            )
        """),
        {
            "id": chamada_id,
            "eu": atual.id,
            "contacto": contacto_id,
            "tipo": dados.tipo,
            "data": agora().isoformat(),
        },
    )

    db.commit()

    return {
        "id": chamada_id,
        "tipo": dados.tipo,
        "estado": "a_tocar",
        "destinatario_id": contacto_id,
    }


@router.get("/chamadas/pendentes")
def chamadas_pendentes(
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    garantir_tabelas(db)

    limite = (agora() - timedelta(minutes=EXPIRACAO_CHAMADA_MINUTOS)).isoformat()

    chamadas = db.execute(
        text("""
            SELECT *
            FROM chamadas
            WHERE destinatario_id = :eu
              AND estado = 'a_tocar'
              AND criada_em >= :limite
            ORDER BY criada_em DESC
        """),
        {"eu": atual.id, "limite": limite},
    ).mappings().all()

    return [dict(c) for c in chamadas]


@router.post("/chamadas/{chamada_id}/eventos")
def enviar_evento_chamada(
    chamada_id: str,
    evento: EventoChamada,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    garantir_tabelas(db)

    chamada = obter_chamada(db, chamada_id)
    verificar_participante_chamada(chamada, atual.id)

    if chamada["estado"] in ("terminada", "recusada", "expirada"):
        raise HTTPException(410, "Esta chamada já terminou.")

    if evento.tipo == "aceitar":
        if atual.id != chamada["destinatario_id"]:
            raise HTTPException(403, "Só o destinatário pode aceitar a chamada.")

        db.execute(
            text("UPDATE chamadas SET estado = 'aceite' WHERE id = :id"),
            {"id": chamada_id},
        )

    elif evento.tipo == "recusar":
        if atual.id != chamada["destinatario_id"]:
            raise HTTPException(403, "Só o destinatário pode recusar a chamada.")

        db.execute(
            text("""
                UPDATE chamadas
                SET estado = 'recusada', terminada_em = :data
                WHERE id = :id
            """),
            {"id": chamada_id, "data": agora().isoformat()},
        )

    elif evento.tipo == "terminar":
        db.execute(
            text("""
                UPDATE chamadas
                SET estado = 'terminada', terminada_em = :data
                WHERE id = :id
            """),
            {"id": chamada_id, "data": agora().isoformat()},
        )

    db.execute(
        text("""
            INSERT INTO chamada_eventos (
                chamada_id, utilizador_id, tipo, dados, criada_em
            )
            VALUES (:chamada, :utilizador, :tipo, :dados, :data)
        """),
        {
            "chamada": chamada_id,
            "utilizador": atual.id,
            "tipo": evento.tipo,
            "dados": json.dumps(evento.dados or {}, ensure_ascii=False),
            "data": agora().isoformat(),
        },
    )

    db.commit()

    return {"ok": True}


@router.get("/chamadas/{chamada_id}/eventos")
def consultar_eventos_chamada(
    chamada_id: str,
    depois_de: int = 0,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    garantir_tabelas(db)

    chamada = obter_chamada(db, chamada_id)
    verificar_participante_chamada(chamada, atual.id)

    eventos = db.execute(
        text("""
            SELECT id, utilizador_id, tipo, dados, criada_em
            FROM chamada_eventos
            WHERE chamada_id = :chamada
              AND id > :ultimo
              AND utilizador_id != :eu
            ORDER BY id ASC
            LIMIT 100
        """),
        {
            "chamada": chamada_id,
            "ultimo": max(0, depois_de),
            "eu": atual.id,
        },
    ).mappings().all()

    return {
        "estado": chamada["estado"],
        "eventos": [
            {
                "id": e["id"],
                "utilizador_id": e["utilizador_id"],
                "tipo": e["tipo"],
                "dados": json.loads(e["dados"] or "{}"),
                "criada_em": e["criada_em"],
            }
            for e in eventos
        ],
    }
