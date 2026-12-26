from datetime import UTC, datetime, timedelta

import jwt
from app.database.connection import obter_sessao
from app.models.user import User
from app.security.auth import (
    JWT_ALGORITHM,
    JWT_SECRET_KEY,
    obter_token,
    validar_token_acesso,
    verificar_password,
)
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

router = APIRouter(prefix="/api/adm", tags=["ADM"])


def obter_db():
    db = next(obter_sessao())
    try:
        yield db
    finally:
        db.close()


class LoginADM(BaseModel):
    email: str
    password: str


class EstadoConta(BaseModel):
    ativo: bool


def exigir_admin(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_db),
):
    payload = validar_token_acesso(token)

    if payload.get("tipo") != "admin":
        raise HTTPException(
            status_code=403,
            detail="Acesso exclusivo à administração.",
        )

    try:
        user_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(
            status_code=401,
            detail="Token administrativo inválido.",
        )

    admin = db.query(User).filter(User.id == user_id).first()

    if (
        not admin
        or not admin.ativo
        or not (admin.administrador or admin.super_administrador)
    ):
        raise HTTPException(
            status_code=403,
            detail="Conta administrativa inválida ou suspensa.",
        )

    return admin


@router.post("/login")
def login_adm(
    dados: LoginADM,
    db: Session = Depends(obter_db),
):
    email = dados.email.strip().lower()

    admin = (
        db.query(User)
        .filter(User.email == email)
        .first()
    )

    if not admin:
        raise HTTPException(
            status_code=401,
            detail="Credenciais administrativas inválidas.",
        )

    if not admin.ativo:
        raise HTTPException(
            status_code=403,
            detail="Esta conta encontra-se suspensa.",
        )

    if not (admin.administrador or admin.super_administrador):
        raise HTTPException(
            status_code=403,
            detail="Esta conta não tem permissões administrativas.",
        )

    if not verificar_password(dados.password, admin.password_hash):
        raise HTTPException(
            status_code=401,
            detail="Credenciais administrativas inválidas.",
        )

    agora = datetime.now(UTC)

    token = jwt.encode(
        {
            "sub": str(admin.id),
            "username": admin.username,
            "tipo": "admin",
            "super_administrador": bool(admin.super_administrador),
            "iat": agora,
            "exp": agora + timedelta(hours=2),
        },
        JWT_SECRET_KEY,
        algorithm=JWT_ALGORITHM,
    )

    return {
        "access_token": token,
        "token_type": "bearer",
        "tipo": "admin",
        "administrador": {
            "id": admin.id,
            "nome": admin.nome_completo,
            "username": admin.username,
            "email": admin.email,
            "super_administrador": bool(admin.super_administrador),
            "permissoes": admin.permissoes or [],
        },
    }


@router.get("/estado")
def estado_adm(admin: User = Depends(exigir_admin)):
    return {
        "autenticado": True,
        "tipo": "admin",
        "id": admin.id,
        "nome": admin.nome_completo,
        "email": admin.email,
        "super_administrador": bool(admin.super_administrador),
        "permissoes": admin.permissoes or [],
    }


@router.get("/dashboard")
def dashboard(
    admin: User = Depends(exigir_admin),
    db: Session = Depends(obter_db),
):
    total = db.query(User).count()

    ativos = (
        db.query(User)
        .filter(User.ativo.is_(True))
        .count()
    )

    suspensos = (
        db.query(User)
        .filter(User.ativo.is_(False))
        .count()
    )

    administradores = (
        db.query(User)
        .filter(
            (User.administrador.is_(True))
            | (User.super_administrador.is_(True))
        )
        .count()
    )

    return {
        "total_utilizadores": total,
        "utilizadores_ativos": ativos,
        "utilizadores_suspensos": suspensos,
        "administradores": administradores,
        "administrador_atual": admin.nome_completo,
        "data_servidor": datetime.now(UTC).isoformat(),
    }


@router.get("/utilizadores")
def listar_utilizadores(
    pesquisa: str = Query(default="", max_length=100),
    limite: int = Query(default=100, ge=1, le=500),
    pagina: int = Query(default=1, ge=1),
    admin: User = Depends(exigir_admin),
    db: Session = Depends(obter_db),
):
    consulta = db.query(User)

    if pesquisa.strip():
        termo = f"%{pesquisa.strip()}%"
        consulta = consulta.filter(
            User.nome_completo.ilike(termo)
            | User.username.ilike(termo)
            | User.email.ilike(termo)
        )

    total = consulta.count()

    utilizadores = (
        consulta.order_by(User.id.desc())
        .offset((pagina - 1) * limite)
        .limit(limite)
        .all()
    )

    return {
        "total": total,
        "pagina": pagina,
        "limite": limite,
        "utilizadores": [
            {
                "id": u.id,
                "nome_completo": u.nome_completo,
                "username": u.username,
                "email": u.email,
                "ativo": u.ativo,
                "administrador": u.administrador,
                "super_administrador": bool(u.super_administrador),
                "permissoes": u.permissoes or [],
                "data_registo": (
                    u.data_registo.isoformat()
                    if u.data_registo
                    else None
                ),
            }
            for u in utilizadores
        ],
    }


@router.patch("/utilizadores/{utilizador_id}/estado")
def alterar_estado_utilizador(
    utilizador_id: int,
    dados: EstadoConta,
    admin: User = Depends(exigir_admin),
    db: Session = Depends(obter_db),
):
    utilizador = (
        db.query(User)
        .filter(User.id == utilizador_id)
        .first()
    )

    if not utilizador:
        raise HTTPException(
            status_code=404,
            detail="Utilizador não encontrado.",
        )

    if utilizador.super_administrador:
        raise HTTPException(
            status_code=403,
            detail="A conta Super ADM está protegida.",
        )

    if utilizador.id == admin.id:
        raise HTTPException(
            status_code=400,
            detail="Não podes suspender a tua própria conta.",
        )

    if utilizador.administrador and not admin.super_administrador:
        raise HTTPException(
            status_code=403,
            detail="Só o Super ADM pode alterar outra conta administrativa.",
        )

    utilizador.ativo = dados.ativo
    db.commit()
    db.refresh(utilizador)

    return {
        "sucesso": True,
        "mensagem": (
            "Conta ativada."
            if utilizador.ativo
            else "Conta suspensa."
        ),
        "utilizador_id": utilizador.id,
        "ativo": utilizador.ativo,
    }
