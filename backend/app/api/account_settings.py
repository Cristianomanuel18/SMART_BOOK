import re
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import (
    Column, DateTime, ForeignKey, Integer, String,
    UniqueConstraint, select
)
from sqlalchemy.orm import Session

from app.database.connection import Base, engine
from app.database.connection import SessionLocal
from app.models.user import User
from app.models.profile import Profile
from app.security.auth import (
    validar_token_acesso,
    verificar_password,
    gerar_hash_password,
    obter_token,
)

router = APIRouter(prefix="/api/definicoes", tags=["Definições da Conta"])


class ContactoUtilizador(Base):
    __tablename__ = "contactos_utilizadores"

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True
    )
    telefone = Column(String(30), nullable=True)
    data_atualizacao = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False
    )


class UtilizadorBloqueado(Base):
    __tablename__ = "utilizadores_bloqueados"

    id = Column(Integer, primary_key=True, index=True)
    bloqueador_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False
    )
    bloqueado_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False
    )
    data_bloqueio = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False
    )

    __table_args__ = (
        UniqueConstraint(
            "bloqueador_id",
            "bloqueado_id",
            name="uq_bloqueio_utilizador"
        ),
    )


def criar_tabelas_definicoes():
    Base.metadata.create_all(
        bind=engine,
        tables=[
            ContactoUtilizador.__table__,
            UtilizadorBloqueado.__table__,
        ]
    )


def obter_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def utilizador_atual(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_db)
):
    payload = validar_token_acesso(token)
    utilizador_id = int(payload["sub"])

    utilizador = db.get(User, utilizador_id)

    if not utilizador or not utilizador.ativo:
        raise HTTPException(
            status_code=401,
            detail="Sessão inválida ou conta desativada."
        )

    return utilizador


class AlterarPassword(BaseModel):
    password_atual: str
    password_nova: str = Field(min_length=8, max_length=128)


class AlterarEmail(BaseModel):
    email: EmailStr
    password_atual: str


class AlterarTelefone(BaseModel):
    telefone: str = Field(min_length=6, max_length=30)


class AlterarLocalizacao(BaseModel):
    localizacao: str = Field(max_length=150)


@router.post("/password")
def alterar_password(
    dados: AlterarPassword,
    utilizador: User = Depends(utilizador_atual),
    db: Session = Depends(obter_db)
):
    if not verificar_password(
        dados.password_atual,
        utilizador.password_hash
    ):
        raise HTTPException(
            status_code=400,
            detail="A palavra-passe atual está incorreta."
        )

    if verificar_password(
        dados.password_nova,
        utilizador.password_hash
    ):
        raise HTTPException(
            status_code=400,
            detail="A nova palavra-passe deve ser diferente."
        )

    utilizador.password_hash = gerar_hash_password(
        dados.password_nova
    )

    db.commit()

    return {"mensagem": "Palavra-passe alterada com sucesso."}


@router.post("/email")
def alterar_email(
    dados: AlterarEmail,
    utilizador: User = Depends(utilizador_atual),
    db: Session = Depends(obter_db)
):
    if not verificar_password(
        dados.password_atual,
        utilizador.password_hash
    ):
        raise HTTPException(
            status_code=400,
            detail="A palavra-passe está incorreta."
        )

    email = str(dados.email).strip().lower()

    existente = db.scalar(
        select(User).where(
            User.email == email,
            User.id != utilizador.id
        )
    )

    if existente:
        raise HTTPException(
            status_code=409,
            detail="Este email já está associado a outra conta."
        )

    utilizador.email = email
    db.commit()

    return {"mensagem": "Email alterado com sucesso."}


@router.get("/contactos")
def consultar_contactos(
    utilizador: User = Depends(utilizador_atual),
    db: Session = Depends(obter_db)
):
    contacto = db.get(ContactoUtilizador, utilizador.id)
    perfil = db.get(Profile, utilizador.id)

    return {
        "email": utilizador.email,
        "telefone": contacto.telefone if contacto else "",
        "localizacao": perfil.localizacao if perfil else ""
    }


@router.put("/telefone")
def alterar_telefone(
    dados: AlterarTelefone,
    utilizador: User = Depends(utilizador_atual),
    db: Session = Depends(obter_db)
):
    telefone = dados.telefone.strip()

    if not re.fullmatch(r"[+0-9() .-]{6,30}", telefone):
        raise HTTPException(
            status_code=400,
            detail="Número de telefone inválido."
        )

    contacto = db.get(ContactoUtilizador, utilizador.id)

    if not contacto:
        contacto = ContactoUtilizador(
            user_id=utilizador.id,
            telefone=telefone
        )
        db.add(contacto)
    else:
        contacto.telefone = telefone
        contacto.data_atualizacao = datetime.now(UTC)

    db.commit()

    return {"mensagem": "Telefone atualizado com sucesso."}


@router.put("/localizacao")
def alterar_localizacao(
    dados: AlterarLocalizacao,
    utilizador: User = Depends(utilizador_atual),
    db: Session = Depends(obter_db)
):
    perfil = db.get(Profile, utilizador.id)

    if not perfil:
        perfil = Profile(user_id=utilizador.id)
        db.add(perfil)

    perfil.localizacao = dados.localizacao.strip()
    perfil.data_atualizacao = datetime.now(UTC)

    db.commit()

    return {"mensagem": "Localização atualizada com sucesso."}


@router.post("/bloquear/{utilizador_id}")
def bloquear_utilizador(
    utilizador_id: int,
    utilizador: User = Depends(utilizador_atual),
    db: Session = Depends(obter_db)
):
    if utilizador_id == utilizador.id:
        raise HTTPException(
            status_code=400,
            detail="Não podes bloquear a tua própria conta."
        )

    alvo = db.get(User, utilizador_id)

    if not alvo or not alvo.ativo:
        raise HTTPException(
            status_code=404,
            detail="Utilizador não encontrado."
        )

    existente = db.scalar(
        select(UtilizadorBloqueado).where(
            UtilizadorBloqueado.bloqueador_id == utilizador.id,
            UtilizadorBloqueado.bloqueado_id == utilizador_id
        )
    )

    if existente:
        return {"mensagem": "Este utilizador já está bloqueado."}

    db.add(
        UtilizadorBloqueado(
            bloqueador_id=utilizador.id,
            bloqueado_id=utilizador_id
        )
    )

    db.commit()

    return {"mensagem": "Utilizador bloqueado com sucesso."}


@router.get("/bloqueados")
def listar_bloqueados(
    utilizador: User = Depends(utilizador_atual),
    db: Session = Depends(obter_db)
):
    registos = db.scalars(
        select(UtilizadorBloqueado).where(
            UtilizadorBloqueado.bloqueador_id == utilizador.id
        )
    ).all()

    resultado = []

    for registo in registos:
        alvo = db.get(User, registo.bloqueado_id)

        if alvo:
            resultado.append({
                "id": alvo.id,
                "nome_completo": alvo.nome_completo,
                "username": alvo.username,
                "data_bloqueio": registo.data_bloqueio.isoformat()
            })

    return resultado


@router.delete("/bloquear/{utilizador_id}")
def desbloquear_utilizador(
    utilizador_id: int,
    utilizador: User = Depends(utilizador_atual),
    db: Session = Depends(obter_db)
):
    registo = db.scalar(
        select(UtilizadorBloqueado).where(
            UtilizadorBloqueado.bloqueador_id == utilizador.id,
            UtilizadorBloqueado.bloqueado_id == utilizador_id
        )
    )

    if not registo:
        raise HTTPException(
            status_code=404,
            detail="Este utilizador não está bloqueado."
        )

    db.delete(registo)
    db.commit()

    return {"mensagem": "Utilizador desbloqueado com sucesso."}
