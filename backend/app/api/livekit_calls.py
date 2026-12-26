import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[2] / ".env")
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from livekit import api

from app.database.connection import obter_sessao
from app.api.messages import obter_utilizador_atual


router = APIRouter(
    prefix="/api/livekit",
    tags=["Chamadas LiveKit"]
)


def agora():
    return datetime.now(timezone.utc).isoformat()


def configuracao_livekit():
    url = os.getenv("LIVEKIT_URL")
    chave = os.getenv("LIVEKIT_API_KEY")
    segredo = os.getenv("LIVEKIT_API_SECRET")

    if not url or not chave or not segredo:
        raise HTTPException(
            status_code=503,
            detail="LiveKit ainda não está configurado no servidor."
        )

    return url, chave, segredo


def preparar_tabelas(db: Session):
    db.execute(text("""
        CREATE TABLE IF NOT EXISTS chamadas_livekit (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sala_id TEXT UNIQUE NOT NULL,
            tipo TEXT NOT NULL,
            modalidade TEXT NOT NULL DEFAULT 'video',
            referencia_id INTEGER,
            criador_id INTEGER NOT NULL,
            estado TEXT NOT NULL DEFAULT 'a_tocar',
            data_criacao TEXT NOT NULL,
            data_fim TEXT
        )
    """))

    db.execute(text("""
        CREATE TABLE IF NOT EXISTS chamadas_livekit_participantes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chamada_id INTEGER NOT NULL,
            utilizador_id INTEGER NOT NULL,
            estado TEXT NOT NULL DEFAULT 'convidado',
            entrada TEXT,
            saida TEXT,
            UNIQUE(chamada_id, utilizador_id)
        )
    """))

    colunas = db.execute(
        text("PRAGMA table_info(chamadas_livekit)")
    ).mappings().all()

    nomes_colunas = {c["name"] for c in colunas}

    if "modalidade" not in nomes_colunas:
        db.execute(
            text("""
                ALTER TABLE chamadas_livekit
                ADD COLUMN modalidade TEXT NOT NULL DEFAULT 'video'
            """)
        )

    db.commit()


def obter_id(utilizador):
    identificador = getattr(utilizador, "id", None)

    if identificador is None:
        raise HTTPException(
            status_code=401,
            detail="Utilizador não autenticado."
        )

    return int(identificador)


def gerar_token(sala_id: str, utilizador):
    _, chave, segredo = configuracao_livekit()

    utilizador_id = obter_id(utilizador)

    nome = (
        getattr(utilizador, "nome", None)
        or getattr(utilizador, "username", None)
        or f"Utilizador {utilizador_id}"
    )

    token = (
        api.AccessToken(chave, segredo)
        .with_identity(str(utilizador_id))
        .with_name(str(nome))
        .with_grants(
            api.VideoGrants(
                room_join=True,
                room=sala_id,
                can_publish=True,
                can_subscribe=True,
                can_publish_data=True
            )
        )
        .to_jwt()
    )

    return token


def verificar_participante(db, chamada_id, utilizador_id):
    resultado = db.execute(
        text("""
            SELECT id, sala_id, tipo, estado
            FROM chamadas_livekit
            WHERE id = :id
        """),
        {"id": chamada_id}
    ).mappings().first()

    if not resultado:
        raise HTTPException(404, "Chamada não encontrada.")

    participante = db.execute(
        text("""
            SELECT id, estado
            FROM chamadas_livekit_participantes
            WHERE chamada_id = :chamada_id
              AND utilizador_id = :utilizador_id
        """),
        {
            "chamada_id": chamada_id,
            "utilizador_id": utilizador_id
        }
    ).mappings().first()

    if not participante:
        raise HTTPException(
            403,
            "Não tens autorização para participar nesta chamada."
        )

    if resultado["estado"] in ("terminada", "cancelada"):
        raise HTTPException(410, "Esta chamada já terminou.")

    return resultado, participante


class EntrarChamada(BaseModel):
    chamada_id: int


class EstadoChamada(BaseModel):
    estado: str


def criar_chamada(db, utilizador, tipo, modalidade, referencia_id, participantes):
    preparar_tabelas(db)

    criador_id = obter_id(utilizador)

    if tipo not in ("privada", "grupo"):
        raise HTTPException(400, "Tipo de chamada inválido.")

    if modalidade not in ("audio", "video"):
        raise HTTPException(400, "Modalidade inválida.")

    participantes = list(dict.fromkeys(
        int(x) for x in participantes if int(x) > 0
    ))

    if criador_id not in participantes:
        participantes.insert(0, criador_id)

    if len(participantes) < 2:
        raise HTTPException(
            400,
            "Uma chamada precisa de pelo menos dois participantes."
        )

    if tipo == "privada" and len(participantes) != 2:
        raise HTTPException(
            400,
            "Uma chamada privada só pode ter dois participantes."
        )

    if tipo == "grupo":
        membros = db.execute(
            text("""
                SELECT utilizador_id
                FROM participantes_grupo
                WHERE grupo_id = :grupo_id
            """),
            {"grupo_id": referencia_id}
        ).fetchall()

        membros_ids = {int(m[0]) for m in membros}

        if not membros_ids:
            raise HTTPException(
                404,
                "Grupo não encontrado ou sem participantes."
            )

        if not set(participantes).issubset(membros_ids):
            raise HTTPException(
                403,
                "Existem participantes que não pertencem ao grupo."
            )

    sala_id = f"smartbook-{uuid.uuid4().hex}"

    resultado = db.execute(
        text("""
            INSERT INTO chamadas_livekit (
                sala_id,
                tipo,
                modalidade,
                referencia_id,
                criador_id,
                estado,
                data_criacao
            )
            VALUES (
                :sala,
                :tipo,
                :modalidade,
                :referencia,
                :criador,
                'a_tocar',
                :data
            )
        """),
        {
            "sala": sala_id,
            "tipo": tipo,
            "modalidade": modalidade,
            "referencia": referencia_id,
            "criador": criador_id,
            "data": agora()
        }
    )

    chamada_id = resultado.lastrowid

    for participante_id in participantes:
        estado = (
            "a_tocar"
            if participante_id != criador_id
            else "aceite"
        )

        db.execute(
            text("""
                INSERT INTO chamadas_livekit_participantes (
                    chamada_id,
                    utilizador_id,
                    estado,
                    entrada
                )
                VALUES (
                    :chamada,
                    :utilizador,
                    :estado,
                    :entrada
                )
            """),
            {
                "chamada": chamada_id,
                "utilizador": participante_id,
                "estado": estado,
                "entrada": agora() if participante_id == criador_id else None
            }
        )

    db.commit()

    token = gerar_token(sala_id, utilizador)

    return {
        "id": chamada_id,
        "sala_id": sala_id,
        "tipo": modalidade,
        "categoria": tipo,
        "estado": "a_tocar",
        "livekit_url": configuracao_livekit()[0],
        "token": token
    }


@router.post("/privadas/{contacto_id}")
def iniciar_chamada_privada(
    contacto_id: int,
    tipo: str = "video",
    db: Session = Depends(obter_sessao),
    utilizador=Depends(obter_utilizador_atual)
):
    utilizador_id = obter_id(utilizador)

    if contacto_id == utilizador_id:
        raise HTTPException(400, "Não podes ligar para ti próprio.")

    if tipo not in ("audio", "video"):
        raise HTTPException(400, "Escolhe audio ou video.")

    preparar_tabelas(db)

    try:
        from app.api.messages import verificar_amizade

        verificar_amizade(db, utilizador_id, contacto_id)

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            403,
            "Não foi possível confirmar a amizade entre os utilizadores."
        )

    return criar_chamada(
        db,
        utilizador,
        "privada",
        tipo,
        contacto_id,
        [utilizador_id, contacto_id]
    )


@router.post("/grupos/{grupo_id}")
def iniciar_chamada_grupo(
    grupo_id: int,
    tipo: str = "video",
    db: Session = Depends(obter_sessao),
    utilizador=Depends(obter_utilizador_atual)
):
    if tipo not in ("audio", "video"):
        raise HTTPException(400, "Escolhe audio ou video.")

    utilizador_id = obter_id(utilizador)

    preparar_tabelas(db)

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
            "utilizador": utilizador_id
        }
    ).first()

    if not membro:
        raise HTTPException(
            403,
            "Não pertences a este grupo."
        )

    membros = db.execute(
        text("""
            SELECT utilizador_id
            FROM participantes_grupo
            WHERE grupo_id = :grupo
        """),
        {"grupo": grupo_id}
    ).fetchall()

    participantes = [int(m[0]) for m in membros]

    return criar_chamada(
        db,
        utilizador,
        "grupo",
        tipo,
        grupo_id,
        participantes
    )


@router.post("/entrar")
def entrar_chamada(
    dados: EntrarChamada,
    db: Session = Depends(obter_sessao),
    utilizador=Depends(obter_utilizador_atual)
):
    preparar_tabelas(db)

    utilizador_id = obter_id(utilizador)

    chamada, participante = verificar_participante(
        db,
        dados.chamada_id,
        utilizador_id
    )

    if participante["estado"] in ("recusada", "terminada"):
        raise HTTPException(403, "Não podes entrar nesta chamada.")

    db.execute(
        text("""
            UPDATE chamadas_livekit_participantes
            SET estado = 'aceite',
                entrada = :data
            WHERE chamada_id = :chamada
              AND utilizador_id = :utilizador
        """),
        {
            "data": agora(),
            "chamada": dados.chamada_id,
            "utilizador": utilizador_id
        }
    )

    db.execute(
        text("""
            UPDATE chamadas_livekit
            SET estado = 'aceite'
            WHERE id = :id
        """),
        {"id": dados.chamada_id}
    )

    db.commit()

    detalhes = db.execute(
        text("""
            SELECT tipo, modalidade, referencia_id
            FROM chamadas_livekit
            WHERE id = :id
        """),
        {"id": dados.chamada_id}
    ).mappings().first()

    if not detalhes:
        raise HTTPException(404, "Chamada não encontrada.")

    return {
        "chamada_id": dados.chamada_id,
        "sala_id": chamada["sala_id"],
        "livekit_url": configuracao_livekit()[0],
        "token": gerar_token(chamada["sala_id"], utilizador),
        "tipo": detalhes["modalidade"],
        "categoria": detalhes["tipo"],
        "referencia_id": detalhes["referencia_id"],
        "estado": "aceite"
    }


@router.get("/pendentes")
def chamadas_pendentes(
    db: Session = Depends(obter_sessao),
    utilizador=Depends(obter_utilizador_atual)
):
    preparar_tabelas(db)

    utilizador_id = obter_id(utilizador)

    resultados = db.execute(
        text("""
            SELECT
                c.id,
                c.sala_id,
                c.modalidade AS tipo,
                c.tipo AS categoria,
                c.referencia_id,
                c.criador_id,
                c.estado,
                c.data_criacao
            FROM chamadas_livekit c
            JOIN chamadas_livekit_participantes p
              ON p.chamada_id = c.id
            WHERE p.utilizador_id = :utilizador
              AND p.estado = 'a_tocar'
              AND c.estado IN ('a_tocar', 'aceite')
            ORDER BY c.id DESC
        """),
        {"utilizador": utilizador_id}
    ).mappings().all()

    return [dict(r) for r in resultados]


@router.get("/historico")
def historico_chamadas(
    limite: int = 50,
    db: Session = Depends(obter_sessao),
    utilizador=Depends(obter_utilizador_atual)
):
    preparar_tabelas(db)

    limite = max(1, min(limite, 100))
    utilizador_id = obter_id(utilizador)

    resultados = db.execute(
        text("""
            SELECT
                c.id,
                c.sala_id,
                c.tipo,
                c.referencia_id,
                c.criador_id,
                c.estado,
                c.data_criacao,
                c.data_fim,
                p.estado AS meu_estado,
                p.entrada,
                p.saida
            FROM chamadas_livekit c
            JOIN chamadas_livekit_participantes p
              ON p.chamada_id = c.id
            WHERE p.utilizador_id = :utilizador
            ORDER BY c.id DESC
            LIMIT :limite
        """),
        {
            "utilizador": utilizador_id,
            "limite": limite
        }
    ).mappings().all()

    return [dict(r) for r in resultados]


@router.post("/{chamada_id}/recusar")
def recusar_chamada(
    chamada_id: int,
    db: Session = Depends(obter_sessao),
    utilizador=Depends(obter_utilizador_atual)
):
    preparar_tabelas(db)

    utilizador_id = obter_id(utilizador)

    verificar_participante(db, chamada_id, utilizador_id)

    db.execute(
        text("""
            UPDATE chamadas_livekit_participantes
            SET estado = 'recusada',
                saida = :data
            WHERE chamada_id = :chamada
              AND utilizador_id = :utilizador
        """),
        {
            "data": agora(),
            "chamada": chamada_id,
            "utilizador": utilizador_id
        }
    )

    db.commit()

    return {"ok": True, "estado": "recusada"}




@router.post("/{chamada_id}/terminar")
async def terminar_chamada(
    chamada_id: int,
    db: Session = Depends(obter_sessao),
    utilizador=Depends(obter_utilizador_atual)
):
    from livekit import api

    preparar_tabelas(db)
    utilizador_id = obter_id(utilizador)

    chamada = db.execute(text("""
        SELECT sala_id, criador_id, estado
        FROM chamadas_livekit
        WHERE id = :id
    """), {"id": chamada_id}).mappings().first()

    if not chamada:
        raise HTTPException(status_code=404, detail="Chamada não encontrada.")

    verificar_participante(db, chamada_id, utilizador_id)

    if chamada["estado"] == "terminada":
        return {"ok": True, "estado": "terminada", "para_todos": True}

    async def apagar_sala():
        lk = None

        try:
            url, chave, segredo = configuracao_livekit()

            lk = api.LiveKitAPI(
                url=url,
                api_key=chave,
                api_secret=segredo
            )

            await lk.room.delete_room(
                api.DeleteRoomRequest(
                    room=chamada["sala_id"]
                )
            )

            print(
                f"[LIVEKIT] Sala encerrada: {chamada['sala_id']}"
            )

        except Exception as erro:
            print(
                f"[LIVEKIT] Erro ao apagar sala: {erro}"
            )

        finally:
            if lk is not None:
                try:
                    await lk.aclose()
                except Exception:
                    pass

    data = agora()

    # O criador encerra a chamada para todos.
    if int(chamada["criador_id"]) == utilizador_id:
        db.execute(text("""
            UPDATE chamadas_livekit_participantes
            SET estado = 'terminada', saida = :data
            WHERE chamada_id = :chamada
              AND estado IN ('a_tocar', 'aceite')
        """), {"data": data, "chamada": chamada_id})

        db.execute(text("""
            UPDATE chamadas_livekit
            SET estado = 'terminada', data_fim = :data
            WHERE id = :chamada
        """), {"data": data, "chamada": chamada_id})

        db.commit()
        await apagar_sala()

        return {"ok": True, "estado": "terminada", "para_todos": True}

    # Os restantes participantes apenas abandonam a chamada.
    db.execute(text("""
        UPDATE chamadas_livekit_participantes
        SET estado = 'terminada', saida = :data
        WHERE chamada_id = :chamada
          AND utilizador_id = :utilizador
    """), {
        "data": data,
        "chamada": chamada_id,
        "utilizador": utilizador_id
    })

    ativos = db.execute(text("""
        SELECT COUNT(*)
        FROM chamadas_livekit_participantes
        WHERE chamada_id = :chamada AND estado = 'aceite'
    """), {"chamada": chamada_id}).scalar() or 0

    pendentes = db.execute(text("""
        SELECT COUNT(*)
        FROM chamadas_livekit_participantes
        WHERE chamada_id = :chamada AND estado = 'a_tocar'
    """), {"chamada": chamada_id}).scalar() or 0

    if ativos == 0 and pendentes == 0:
        db.execute(text("""
            UPDATE chamadas_livekit
            SET estado = 'terminada', data_fim = :data
            WHERE id = :chamada
        """), {"data": data, "chamada": chamada_id})

        db.commit()
        await apagar_sala()

        return {"ok": True, "estado": "terminada", "para_todos": True}

    db.commit()

    return {
        "ok": True,
        "estado": "saiu",
        "para_todos": False,
        "participantes_ativos": ativos,
        "participantes_pendentes": pendentes
    }


@router.get("/pendentes/detalhados")
def chamadas_pendentes_detalhadas(
    db: Session = Depends(obter_sessao),
    utilizador=Depends(obter_utilizador_atual)
):
    preparar_tabelas(db)
    utilizador_id = obter_id(utilizador)

    chamadas = db.execute(text("""
        SELECT
            c.id,
            c.sala_id,
            c.modalidade AS tipo,
            c.tipo AS categoria,
            c.referencia_id,
            c.criador_id,
            c.estado,
            c.data_criacao
        FROM chamadas_livekit c
        JOIN chamadas_livekit_participantes p
            ON p.chamada_id = c.id
        WHERE p.utilizador_id = :utilizador
          AND p.estado = 'a_tocar'
          AND c.estado IN ('a_tocar', 'aceite')
        ORDER BY c.id DESC
    """), {
        "utilizador": utilizador_id
    }).mappings().all()

    def colunas_tabela(nome):
        try:
            resultado = db.execute(
                text(f'PRAGMA table_info("{nome}")')
            ).mappings().all()
            return {linha["name"] for linha in resultado}
        except Exception:
            return set()

    tabelas = {
        linha["name"]
        for linha in db.execute(
            text("SELECT name FROM sqlite_master WHERE type='table'")
        ).mappings().all()
    }

    tabela_users = next(
        (t for t in ("users", "utilizadores", "usuarios") if t in tabelas),
        None
    )

    tabela_grupos = next(
        (t for t in ("grupos", "groups") if t in tabelas),
        None
    )

    users_colunas = colunas_tabela(tabela_users) if tabela_users else set()
    grupos_colunas = colunas_tabela(tabela_grupos) if tabela_grupos else set()

    def valor_utilizador(id_utilizador):
        if not tabela_users:
            return {}

        campos = ["id"]

        for campo in (
            "nome_completo", "username", "nome",
            "foto_perfil", "avatar", "fotografia"
        ):
            if campo in users_colunas:
                campos.append(campo)

        campos_sql = ", ".join(f'"{campo}"' for campo in campos)

        try:
            pessoa = db.execute(text(
                f'SELECT {campos_sql} FROM "{tabela_users}" WHERE id = :id'
            ), {"id": id_utilizador}).mappings().first()

            if not pessoa:
                return {}

            dados = dict(pessoa)

            dados["nome_completo"] = (
                dados.get("nome_completo")
                or dados.get("nome")
                or dados.get("username")
            )

            dados["foto_perfil"] = (
                dados.get("foto_perfil")
                or dados.get("avatar")
                or dados.get("fotografia")
            )

            return dados
        except Exception:
            return {}

    def valor_grupo(id_grupo):
        if not tabela_grupos:
            return None

        campos = ["id"]

        for campo in ("nome", "nome_grupo", "titulo"):
            if campo in grupos_colunas:
                campos.append(campo)

        if len(campos) == 1:
            return None

        try:
            grupo = db.execute(text(
                f'SELECT {", ".join(f"{chr(34)}{c}{chr(34)}" for c in campos)} '
                f'FROM "{tabela_grupos}" WHERE id = :id'
            ), {"id": id_grupo}).mappings().first()

            if not grupo:
                return None

            return (
                grupo.get("nome")
                or grupo.get("nome_grupo")
                or grupo.get("titulo")
            )
        except Exception:
            return None

    resultado = []

    for chamada in chamadas:
        item = dict(chamada)

        pessoa = valor_utilizador(item["criador_id"])

        item["nome_completo"] = pessoa.get("nome_completo")
        item["username"] = pessoa.get("username")
        item["foto_perfil"] = pessoa.get("foto_perfil")

        item["nome_grupo"] = (
            valor_grupo(item["referencia_id"])
            if item["categoria"] == "grupo"
            else None
        )

        resultado.append(item)

    return resultado