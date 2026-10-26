from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    status,
)

from sqlalchemy.orm import Session

from app.database.connection import obter_sessao
from app.models import User
from app.models.follower import Seguidor
from app.security.auth import (
    obter_token,
    validar_token_acesso,
)


router = APIRouter(
    prefix="/api/seguidores",
    tags=["Seguidores"],
)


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


def contar_seguidores(
    db: Session,
    utilizador_id: int,
) -> int:
    return (
        db.query(Seguidor)
        .filter(
            Seguidor.seguido_id == utilizador_id,
        )
        .count()
    )


def contar_a_seguir(
    db: Session,
    utilizador_id: int,
) -> int:
    return (
        db.query(Seguidor)
        .filter(
            Seguidor.seguidor_id == utilizador_id,
        )
        .count()
    )


def procurar_utilizador(
    db: Session,
    username: str,
) -> User:
    utilizador = (
        db.query(User)
        .filter(
            User.username == username,
            User.ativo.is_(True),
        )
        .first()
    )

    if utilizador is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Utilizador não encontrado.",
        )

    return utilizador


def preparar_utilizador(
    utilizador: User,
) -> dict:
    return {
        "id": utilizador.id,
        "nome_completo": utilizador.nome_completo,
        "username": utilizador.username,
    }


# =========================================================
# SEGUIR UM UTILIZADOR
# POST /api/seguidores/{username}
# =========================================================

@router.post("/{username}")
def seguir_utilizador(
    username: str,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    atual = obter_utilizador_atual(token, db)

    alvo = procurar_utilizador(
        db,
        username,
    )

    if atual.id == alvo.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Não podes seguir a tua própria conta.",
        )

    relacao = (
        db.query(Seguidor)
        .filter(
            Seguidor.seguidor_id == atual.id,
            Seguidor.seguido_id == alvo.id,
        )
        .first()
    )

    if relacao is None:
        try:
            db.add(
                Seguidor(
                    seguidor_id=atual.id,
                    seguido_id=alvo.id,
                )
            )

            db.commit()

        except Exception:
            db.rollback()

            # Se outro pedido simultâneo tiver criado
            # a mesma relação, confirmamos se ela existe.
            relacao = (
                db.query(Seguidor)
                .filter(
                    Seguidor.seguidor_id == atual.id,
                    Seguidor.seguido_id == alvo.id,
                )
                .first()
            )

            if relacao is None:
                raise HTTPException(
                    status_code=500,
                    detail="Não foi possível seguir este utilizador.",
                )

    return {
        "mensagem": "Já estás a seguir este utilizador.",
        "a_seguir": True,
        "seguidores": contar_seguidores(
            db,
            alvo.id,
        ),
        "a_seguir_total": contar_a_seguir(
            db,
            alvo.id,
        ),
    }


# =========================================================
# DEIXAR DE SEGUIR
# DELETE /api/seguidores/{username}
# =========================================================

@router.delete("/{username}")
def deixar_de_seguir(
    username: str,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    atual = obter_utilizador_atual(token, db)

    alvo = procurar_utilizador(
        db,
        username,
    )

    (
        db.query(Seguidor)
        .filter(
            Seguidor.seguidor_id == atual.id,
            Seguidor.seguido_id == alvo.id,
        )
        .delete(synchronize_session=False)
    )

    db.commit()

    return {
        "mensagem": "Deixaste de seguir este utilizador.",
        "a_seguir": False,
        "seguidores": contar_seguidores(
            db,
            alvo.id,
        ),
        "a_seguir_total": contar_a_seguir(
            db,
            alvo.id,
        ),
    }


# =========================================================
# ESTADO DA RELAÇÃO
# GET /api/seguidores/perfil/{username}
# =========================================================

@router.get("/perfil/{username}")
def estado_seguidores(
    username: str,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    atual = obter_utilizador_atual(token, db)

    alvo = procurar_utilizador(
        db,
        username,
    )

    relacao = (
        db.query(Seguidor)
        .filter(
            Seguidor.seguidor_id == atual.id,
            Seguidor.seguido_id == alvo.id,
        )
        .first()
    )

    return {
        "utilizador_id": alvo.id,
        "username": alvo.username,
        "a_seguir": relacao is not None,
        "seguidores": contar_seguidores(
            db,
            alvo.id,
        ),
        "a_seguir_total": contar_a_seguir(
            db,
            alvo.id,
        ),
    }


# =========================================================
# LISTAR SEGUIDORES OU PESSOAS SEGUIDAS
# GET /api/seguidores/{username}/lista
# =========================================================

@router.get("/{username}/lista")
def listar_relacoes(
    username: str,
    tipo: str = "seguidores",
    db: Session = Depends(obter_sessao),
):
    alvo = procurar_utilizador(
        db,
        username,
    )

    if tipo not in ("seguidores", "a_seguir"):
        raise HTTPException(
            status_code=400,
            detail="O tipo deve ser seguidores ou a_seguir.",
        )

    if tipo == "seguidores":
        campo = Seguidor.seguido_id
        campo_resultado = Seguidor.seguidor_id
    else:
        campo = Seguidor.seguidor_id
        campo_resultado = Seguidor.seguido_id

    ids = [
        resultado[0]
        for resultado in (
            db.query(campo_resultado)
            .filter(campo == alvo.id)
            .all()
        )
    ]

    if not ids:
        return []

    utilizadores = (
        db.query(User)
        .filter(
            User.id.in_(ids),
            User.ativo.is_(True),
        )
        .all()
    )

    return [
        preparar_utilizador(utilizador)
        for utilizador in utilizadores
    ]