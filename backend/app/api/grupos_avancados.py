from __future__ import annotations

import json
import uuid

from datetime import datetime, timezone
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
from app.api.groups import obter_utilizador_atual


router = APIRouter(
    prefix="/api/grupos-avancados",
    tags=["Grupos - Ficheiros e Chamadas"],
)

PASTA_FICHEIROS = (
    Path(__file__).resolve().parents[3]
    / "media"
    / "grupos"
    / "ficheiros"
)

TAMANHO_MAXIMO = 50 * 1024 * 1024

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
    return datetime.now(timezone.utc).isoformat()


def criar_tabelas(db: Session):
    db.execute(text("""
        CREATE TABLE IF NOT EXISTS grupo_anexos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            grupo_id INTEGER NOT NULL,
            remetente_id INTEGER NOT NULL,
            nome_original TEXT NOT NULL,
            nome_guardado TEXT NOT NULL UNIQUE,
            tipo_mime TEXT NOT NULL,
            tamanho INTEGER NOT NULL,
            data_criacao TEXT NOT NULL
        )
    """))

    db.execute(text("""
        CREATE INDEX IF NOT EXISTS idx_grupo_anexos
        ON grupo_anexos(grupo_id, id)
    """))

    db.execute(text("""
        CREATE TABLE IF NOT EXISTS chamadas_grupo (
            id TEXT PRIMARY KEY,
            grupo_id INTEGER NOT NULL,
            iniciador_id INTEGER NOT NULL,
            tipo TEXT NOT NULL,
            estado TEXT NOT NULL DEFAULT 'a_tocar',
            criada_em TEXT NOT NULL,
            terminada_em TEXT
        )
    """))

    db.execute(text("""
        CREATE INDEX IF NOT EXISTS idx_chamadas_grupo_estado
        ON chamadas_grupo(grupo_id, estado)
    """))

    db.execute(text("""
        CREATE TABLE IF NOT EXISTS chamadas_grupo_participantes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chamada_id TEXT NOT NULL,
            utilizador_id INTEGER NOT NULL,
            estado TEXT NOT NULL DEFAULT 'a_tocar',
            entrou_em TEXT,
            saiu_em TEXT,
            UNIQUE(chamada_id, utilizador_id)
        )
    """))

    db.execute(text("""
        CREATE TABLE IF NOT EXISTS chamadas_grupo_eventos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chamada_id TEXT NOT NULL,
            remetente_id INTEGER NOT NULL,
            destinatario_id INTEGER,
            tipo TEXT NOT NULL,
            dados TEXT,
            criada_em TEXT NOT NULL
        )
    """))

    db.execute(text("""
        CREATE INDEX IF NOT EXISTS idx_chamadas_grupo_eventos
        ON chamadas_grupo_eventos(chamada_id, id)
    """))

    db.commit()


def garantir_membro(db: Session, grupo_id: int, utilizador_id: int):
    membro = db.execute(
        text("""
            SELECT 1
            FROM participantes_grupo
            WHERE grupo_id = :grupo
              AND utilizador_id = :utilizador
            LIMIT 1
        """),
        {
            "grupo": grupo_id,
            "utilizador": utilizador_id,
        },
    ).first()

    if not membro:
        raise HTTPException(
            status_code=403,
            detail="Não és participante deste grupo.",
        )


def obter_chamada(db: Session, chamada_id: str):
    chamada = db.execute(
        text("""
            SELECT *
            FROM chamadas_grupo
            WHERE id = :id
        """),
        {"id": chamada_id},
    ).mappings().first()

    if not chamada:
        raise HTTPException(404, "Chamada não encontrada.")

    return chamada


def garantir_participante_chamada(
    db: Session,
    chamada_id: str,
    utilizador_id: int,
):
    participante = db.execute(
        text("""
            SELECT *
            FROM chamadas_grupo_participantes
            WHERE chamada_id = :chamada
              AND utilizador_id = :utilizador
        """),
        {
            "chamada": chamada_id,
            "utilizador": utilizador_id,
        },
    ).mappings().first()

    if not participante:
        raise HTTPException(
            status_code=403,
            detail="Não participas nesta chamada.",
        )

    return participante


class EventoGrupo(BaseModel):
    tipo: str = Field(
        pattern="^(oferta|resposta|candidato|aceitar|recusar|terminar|microfone|camera)$"
    )
    dados: dict | None = None
    destinatario_id: int | None = None


@router.get("/inicializar")
def inicializar(
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    criar_tabelas(db)

    return {
        "ok": True,
        "mensagem": "Módulo avançado de grupos ativo.",
    }


# ============================================================
# ANEXOS DE GRUPO
# ============================================================

@router.post("/{grupo_id}/ficheiros")
async def enviar_ficheiro_grupo(
    grupo_id: int,
    ficheiro: UploadFile = File(...),
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    criar_tabelas(db)
    garantir_membro(db, grupo_id, atual.id)

    nome = Path(ficheiro.filename or "ficheiro").name[:180]
    extensao = Path(nome).suffix.lower()
    mime = (ficheiro.content_type or "").lower()

    if extensao not in EXTENSOES_PERMITIDAS:
        raise HTTPException(415, "Extensão não permitida.")

    if mime not in TIPOS_PERMITIDOS:
        raise HTTPException(415, "Formato de ficheiro não permitido.")

    conteudo = await ficheiro.read(TAMANHO_MAXIMO + 1)

    if not conteudo:
        raise HTTPException(400, "O ficheiro está vazio.")

    if len(conteudo) > TAMANHO_MAXIMO:
        raise HTTPException(413, "O limite é 50 MB.")

    assinaturas = {
        ".jpg": (b"\xff\xd8\xff",),
        ".jpeg": (b"\xff\xd8\xff",),
        ".png": (b"\x89PNG\r\n\x1a\n",),
        ".gif": (b"GIF87a", b"GIF89a"),
        ".pdf": (b"%PDF-",),
    }

    if extensao in assinaturas:
        if not any(conteudo.startswith(s) for s in assinaturas[extensao]):
            raise HTTPException(400, "Conteúdo do ficheiro inválido.")

    if extensao == ".webp":
        if len(conteudo) < 12 or conteudo[:4] != b"RIFF" or conteudo[8:12] != b"WEBP":
            raise HTTPException(400, "Imagem WebP inválida.")

    if extensao in {".mp4", ".m4a"}:
        if len(conteudo) < 12 or conteudo[4:8] != b"ftyp":
            raise HTTPException(400, "Ficheiro multimédia inválido.")

    PASTA_FICHEIROS.mkdir(parents=True, exist_ok=True)

    nome_guardado = f"{uuid.uuid4().hex}{extensao}"
    destino = PASTA_FICHEIROS / nome_guardado

    destino.write_bytes(conteudo)

    try:
        resultado = db.execute(
            text("""
                INSERT INTO grupo_anexos (
                    grupo_id,
                    remetente_id,
                    nome_original,
                    nome_guardado,
                    tipo_mime,
                    tamanho,
                    data_criacao
                )
                VALUES (
                    :grupo,
                    :remetente,
                    :nome,
                    :guardado,
                    :mime,
                    :tamanho,
                    :data
                )
            """),
            {
                "grupo": grupo_id,
                "remetente": atual.id,
                "nome": nome,
                "guardado": nome_guardado,
                "mime": mime,
                "tamanho": len(conteudo),
                "data": agora(),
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
        "grupo_id": grupo_id,
        "nome": nome,
        "tipo": mime,
        "tamanho": len(conteudo),
        "url": f"/api/grupos-avancados/ficheiro/{anexo_id}",
    }


@router.get("/ficheiro/{anexo_id}")
def descarregar_ficheiro_grupo(
    anexo_id: int,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    criar_tabelas(db)

    anexo = db.execute(
        text("""
            SELECT *
            FROM grupo_anexos
            WHERE id = :id
        """),
        {"id": anexo_id},
    ).mappings().first()

    if not anexo:
        raise HTTPException(404, "Ficheiro não encontrado.")

    garantir_membro(db, anexo["grupo_id"], atual.id)

    caminho = PASTA_FICHEIROS / anexo["nome_guardado"]

    if not caminho.is_file():
        raise HTTPException(404, "Ficheiro indisponível.")

    return FileResponse(
        caminho,
        media_type=anexo["tipo_mime"],
        filename=anexo["nome_original"],
    )


@router.get("/{grupo_id}/ficheiros")
def listar_ficheiros_grupo(
    grupo_id: int,
    limite: int = 50,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    criar_tabelas(db)
    garantir_membro(db, grupo_id, atual.id)

    limite = max(1, min(limite, 100))

    anexos = db.execute(
        text("""
            SELECT id, grupo_id, remetente_id, nome_original,
                   tipo_mime, tamanho, data_criacao
            FROM grupo_anexos
            WHERE grupo_id = :grupo
            ORDER BY id DESC
            LIMIT :limite
        """),
        {
            "grupo": grupo_id,
            "limite": limite,
        },
    ).mappings().all()

    return [
        {
            "id": a["id"],
            "grupo_id": a["grupo_id"],
            "remetente_id": a["remetente_id"],
            "nome": a["nome_original"],
            "tipo": a["tipo_mime"],
            "tamanho": a["tamanho"],
            "data_criacao": a["data_criacao"],
            "url": f"/api/grupos-avancados/ficheiro/{a['id']}",
        }
        for a in anexos
    ]


# ============================================================
# CHAMADAS DE GRUPO
# ============================================================

@router.post("/{grupo_id}/chamadas")
def iniciar_chamada_grupo(
    grupo_id: int,
    tipo: str = Form(...),
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    criar_tabelas(db)
    garantir_membro(db, grupo_id, atual.id)

    if tipo not in ("audio", "video"):
        raise HTTPException(400, "Tipo de chamada inválido.")

    ativa = db.execute(
        text("""
            SELECT id
            FROM chamadas_grupo
            WHERE grupo_id = :grupo
              AND estado IN ('a_tocar', 'aceite')
            LIMIT 1
        """),
        {"grupo": grupo_id},
    ).first()

    if ativa:
        raise HTTPException(
            409,
            "Já existe uma chamada ativa neste grupo.",
        )

    chamada_id = str(uuid.uuid4())

    db.execute(
        text("""
            INSERT INTO chamadas_grupo (
                id, grupo_id, iniciador_id,
                tipo, estado, criada_em
            )
            VALUES (
                :id, :grupo, :iniciador,
                :tipo, 'a_tocar', :data
            )
        """),
        {
            "id": chamada_id,
            "grupo": grupo_id,
            "iniciador": atual.id,
            "tipo": tipo,
            "data": agora(),
        },
    )

    membros = db.execute(
        text("""
            SELECT utilizador_id
            FROM participantes_grupo
            WHERE grupo_id = :grupo
              AND utilizador_id != :iniciador
        """),
        {
            "grupo": grupo_id,
            "iniciador": atual.id,
        },
    ).all()

    db.execute(
        text("""
            INSERT INTO chamadas_grupo_participantes (
                chamada_id, utilizador_id, estado, entrou_em
            )
            VALUES (:chamada, :utilizador, 'aceite', :data)
        """),
        {
            "chamada": chamada_id,
            "utilizador": atual.id,
            "data": agora(),
        },
    )

    for membro in membros:
        db.execute(
            text("""
                INSERT INTO chamadas_grupo_participantes (
                    chamada_id, utilizador_id, estado
                )
                VALUES (:chamada, :utilizador, 'a_tocar')
            """),
            {
                "chamada": chamada_id,
                "utilizador": membro[0],
            },
        )

    db.commit()

    return {
        "id": chamada_id,
        "grupo_id": grupo_id,
        "tipo": tipo,
        "estado": "a_tocar",
        "participantes_convidados": len(membros),
    }


@router.get("/chamadas/pendentes")
def chamadas_grupo_pendentes(
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    criar_tabelas(db)

    chamadas = db.execute(
        text("""
            SELECT c.id, c.grupo_id, c.iniciador_id,
                   c.tipo, c.estado, c.criada_em
            FROM chamadas_grupo c
            JOIN chamadas_grupo_participantes p
              ON p.chamada_id = c.id
            WHERE p.utilizador_id = :eu
              AND p.estado = 'a_tocar'
              AND c.estado IN ('a_tocar', 'aceite')
            ORDER BY c.criada_em DESC
        """),
        {"eu": atual.id},
    ).mappings().all()

    return [dict(c) for c in chamadas]


@router.post("/chamadas/{chamada_id}/aceitar")
def aceitar_chamada_grupo(
    chamada_id: str,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    criar_tabelas(db)

    chamada = obter_chamada(db, chamada_id)
    participante = garantir_participante_chamada(
        db, chamada_id, atual.id
    )

    if chamada["estado"] not in ("a_tocar", "aceite"):
        raise HTTPException(410, "A chamada já terminou.")

    if participante["estado"] != "a_tocar":
        raise HTTPException(409, "O convite já foi respondido.")

    db.execute(
        text("""
            UPDATE chamadas_grupo_participantes
            SET estado = 'aceite', entrou_em = :data
            WHERE chamada_id = :chamada
              AND utilizador_id = :utilizador
        """),
        {
            "data": agora(),
            "chamada": chamada_id,
            "utilizador": atual.id,
        },
    )

    db.execute(
        text("""
            UPDATE chamadas_grupo
            SET estado = 'aceite'
            WHERE id = :id
        """),
        {"id": chamada_id},
    )

    db.commit()

    return {"ok": True, "estado": "aceite"}


@router.post("/chamadas/{chamada_id}/recusar")
def recusar_chamada_grupo(
    chamada_id: str,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    criar_tabelas(db)

    chamada = obter_chamada(db, chamada_id)
    garantir_participante_chamada(db, chamada_id, atual.id)

    db.execute(
        text("""
            UPDATE chamadas_grupo_participantes
            SET estado = 'recusada', saiu_em = :data
            WHERE chamada_id = :chamada
              AND utilizador_id = :utilizador
        """),
        {
            "data": agora(),
            "chamada": chamada_id,
            "utilizador": atual.id,
        },
    )

    db.commit()

    return {"ok": True, "estado": "recusada"}


@router.post("/chamadas/{chamada_id}/terminar")
def terminar_chamada_grupo(
    chamada_id: str,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    criar_tabelas(db)

    chamada = obter_chamada(db, chamada_id)
    garantir_participante_chamada(db, chamada_id, atual.id)

    db.execute(
        text("""
            UPDATE chamadas_grupo_participantes
            SET estado = 'saiu', saiu_em = :data
            WHERE chamada_id = :chamada
              AND utilizador_id = :utilizador
        """),
        {
            "data": agora(),
            "chamada": chamada_id,
            "utilizador": atual.id,
        },
    )

    restantes = db.execute(
        text("""
            SELECT COUNT(*)
            FROM chamadas_grupo_participantes
            WHERE chamada_id = :chamada
              AND estado = 'aceite'
              AND utilizador_id != :eu
        """),
        {
            "chamada": chamada_id,
            "eu": atual.id,
        },
    ).scalar_one()

    if restantes == 0:
        db.execute(
            text("""
                UPDATE chamadas_grupo
                SET estado = 'terminada', terminada_em = :data
                WHERE id = :id
            """),
            {
                "data": agora(),
                "id": chamada_id,
            },
        )

    db.commit()

    return {"ok": True}


# ============================================================
# SINALIZAÇÃO WEBRTC
# ============================================================

@router.post("/chamadas/{chamada_id}/eventos")
def enviar_evento_grupo(
    chamada_id: str,
    evento: EventoGrupo,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    criar_tabelas(db)

    chamada = obter_chamada(db, chamada_id)
    garantir_participante_chamada(db, chamada_id, atual.id)

    if chamada["estado"] not in ("a_tocar", "aceite"):
        raise HTTPException(410, "A chamada já terminou.")

    if evento.tipo in ("oferta", "resposta", "candidato"):
        if evento.destinatario_id is not None:
            garantir_participante_chamada(
                db, chamada_id, evento.destinatario_id
            )

            if evento.destinatario_id == atual.id:
                raise HTTPException(400, "Destinatário inválido.")

    db.execute(
        text("""
            INSERT INTO chamadas_grupo_eventos (
                chamada_id,
                remetente_id,
                destinatario_id,
                tipo,
                dados,
                criada_em
            )
            VALUES (
                :chamada,
                :remetente,
                :destinatario,
                :tipo,
                :dados,
                :data
            )
        """),
        {
            "chamada": chamada_id,
            "remetente": atual.id,
            "destinatario": evento.destinatario_id,
            "tipo": evento.tipo,
            "dados": json.dumps(
                evento.dados or {},
                ensure_ascii=False,
            ),
            "data": agora(),
        },
    )

    db.commit()

    return {"ok": True}


@router.get("/chamadas/{chamada_id}/eventos")
def consultar_eventos_grupo(
    chamada_id: str,
    depois_de: int = 0,
    db: Session = Depends(obter_sessao),
    atual=Depends(obter_utilizador_atual),
):
    criar_tabelas(db)

    chamada = obter_chamada(db, chamada_id)
    garantir_participante_chamada(db, chamada_id, atual.id)

    eventos = db.execute(
        text("""
            SELECT id, remetente_id, destinatario_id,
                   tipo, dados, criada_em
            FROM chamadas_grupo_eventos
            WHERE chamada_id = :chamada
              AND id > :ultimo
              AND remetente_id != :eu
              AND (
                    destinatario_id IS NULL
                    OR destinatario_id = :eu
              )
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
                "remetente_id": e["remetente_id"],
                "tipo": e["tipo"],
                "dados": json.loads(e["dados"] or "{}"),
                "criada_em": e["criada_em"],
            }
            for e in eventos
        ],
    }
