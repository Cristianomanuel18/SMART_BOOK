from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database.connection import Base, engine, obter_sessao
from app.models.user import User
from app.models.pagina import (
    Pagina,
    AssinaturaPagina,
    AuditoriaPagina,
)
from app.security.auth import obter_token, validar_token_acesso


router = APIRouter(
    prefix="/api/caren/admin",
    tags=["CAREN - Administração Autónoma"],
)


# ============================================================
# AUDITORIA DAS AÇÕES DA CAREN
# ============================================================

from sqlalchemy import Column, Integer, String, Text, DateTime


class CarenAcaoAdministrativa(Base):
    __tablename__ = "caren_acoes_administrativas"

    id = Column(Integer, primary_key=True, index=True)

    super_admin_id = Column(Integer, nullable=False, index=True)

    entidade = Column(String(40), nullable=False)
    entidade_id = Column(Integer, nullable=False, index=True)

    acao = Column(String(100), nullable=False)
    motivo = Column(Text, nullable=False)

    resultado = Column(String(40), nullable=False, default="sucesso")

    criada_em = Column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )


def criar_tabela_acoes_caren():
    Base.metadata.create_all(
        bind=engine,
        tables=[CarenAcaoAdministrativa.__table__],
    )


# ============================================================
# AUTENTICAÇÃO EXCLUSIVA DO SUPER ADM
# ============================================================

def exigir_super_administrador(
    token: str,
    db: Session,
):
    try:
        payload = validar_token_acesso(token)

        if not isinstance(payload, dict):
            raise ValueError("Token inválido")

        utilizador_id = int(payload.get("sub"))

    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Sessão inválida ou expirada.",
        )

    administrador = db.get(User, utilizador_id)

    if not administrador or not administrador.ativo:
        raise HTTPException(
            status_code=403,
            detail="Conta inexistente ou inativa.",
        )

    if not administrador.super_administrador:
        raise HTTPException(
            status_code=403,
            detail="Esta operação é exclusiva do Super ADM.",
        )

    return administrador


# ============================================================
# MODELOS DOS PEDIDOS
# ============================================================

class AcaoConta(BaseModel):
    ativo: bool
    motivo: str = Field(min_length=5, max_length=1000)


class AcaoPagina(BaseModel):
    motivo: str = Field(min_length=5, max_length=1000)


# ============================================================
# REGISTAR AÇÃO
# ============================================================

def registar_acao(
    db: Session,
    administrador_id: int,
    entidade: str,
    entidade_id: int,
    acao: str,
    motivo: str,
):
    db.add(
        CarenAcaoAdministrativa(
            super_admin_id=administrador_id,
            entidade=entidade,
            entidade_id=entidade_id,
            acao=acao,
            motivo=motivo,
            resultado="sucesso",
        )
    )


def normalizar_data(data):
    if data is None:
        return None

    if data.tzinfo is None:
        return data.replace(tzinfo=timezone.utc)

    return data


# ============================================================
# CONSULTAR HISTÓRICO ADMINISTRATIVO DA CAREN
# ============================================================

@router.get("/historico")
def historico_acoes_caren(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = exigir_super_administrador(token, db)

    acoes = (
        db.query(CarenAcaoAdministrativa)
        .filter(
            CarenAcaoAdministrativa.super_admin_id == administrador.id
        )
        .order_by(
            CarenAcaoAdministrativa.criada_em.desc()
        )
        .limit(200)
        .all()
    )

    return {
        "total": len(acoes),
        "acoes": [
            {
                "id": a.id,
                "entidade": a.entidade,
                "entidade_id": a.entidade_id,
                "acao": a.acao,
                "motivo": a.motivo,
                "resultado": a.resultado,
                "criada_em": (
                    a.criada_em.isoformat()
                    if a.criada_em else None
                ),
            }
            for a in acoes
        ],
    }


# ============================================================
# SUSPENDER OU REATIVAR UTILIZADOR
# ============================================================

@router.patch("/utilizadores/{utilizador_id}/estado")
def alterar_estado_utilizador_caren(
    utilizador_id: int,
    dados: AcaoConta,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = exigir_super_administrador(token, db)

    utilizador = db.get(User, utilizador_id)

    if not utilizador:
        raise HTTPException(
            status_code=404,
            detail="Utilizador não encontrado.",
        )

    if utilizador.super_administrador:
        raise HTTPException(
            status_code=403,
            detail="A CAREN não pode alterar a conta Super ADM.",
        )

    if utilizador.id == administrador.id:
        raise HTTPException(
            status_code=403,
            detail="A CAREN não pode alterar a sessão do próprio Super ADM.",
        )

    if utilizador.ativo == dados.ativo:
        raise HTTPException(
            status_code=409,
            detail="A conta já se encontra nesse estado.",
        )

    estado_anterior = utilizador.ativo

    try:
        utilizador.ativo = dados.ativo

        registar_acao(
            db,
            administrador.id,
            "utilizador",
            utilizador.id,
            "conta_reativada" if dados.ativo else "conta_suspensa",
            dados.motivo,
        )

        db.commit()
        db.refresh(utilizador)

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Não foi possível concluir a alteração da conta.",
        )

    return {
        "sucesso": True,
        "utilizador_id": utilizador.id,
        "estado_anterior": estado_anterior,
        "ativo": utilizador.ativo,
        "mensagem": (
            "Conta reativada."
            if utilizador.ativo
            else "Conta suspensa."
        ),
    }


# ============================================================
# SUSPENDER PÁGINA PÚBLICA
# ============================================================

@router.post("/paginas/{pagina_id}/suspender")
def suspender_pagina_caren(
    pagina_id: int,
    dados: AcaoPagina,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = exigir_super_administrador(token, db)

    pagina = db.get(Pagina, pagina_id)

    if not pagina:
        raise HTTPException(
            status_code=404,
            detail="Página não encontrada.",
        )

    if pagina.estado == "bloqueada":
        raise HTTPException(
            status_code=409,
            detail="A Página está bloqueada.",
        )

    pagina.estado = "suspensa"
    pagina.motivo_suspensao = dados.motivo

    try:
        db.add(
            AuditoriaPagina(
                pagina_id=pagina.id,
                administrador_id=administrador.id,
                acao="pagina_suspensa_caren",
                descricao=dados.motivo,
                resultado="sucesso",
            )
        )

        registar_acao(
            db,
            administrador.id,
            "pagina",
            pagina.id,
            "pagina_suspensa",
            dados.motivo,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Não foi possível suspender a Página.",
        )

    return {
        "sucesso": True,
        "pagina_id": pagina.id,
        "estado": pagina.estado,
    }


# ============================================================
# BLOQUEAR PÁGINA PÚBLICA
# ============================================================

@router.post("/paginas/{pagina_id}/bloquear")
def bloquear_pagina_caren(
    pagina_id: int,
    dados: AcaoPagina,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = exigir_super_administrador(token, db)

    pagina = db.get(Pagina, pagina_id)

    if not pagina:
        raise HTTPException(
            status_code=404,
            detail="Página não encontrada.",
        )

    if pagina.estado == "bloqueada":
        raise HTTPException(
            status_code=409,
            detail="A Página já está bloqueada.",
        )

    pagina.estado = "bloqueada"
    pagina.motivo_suspensao = dados.motivo

    try:
        db.add(
            AuditoriaPagina(
                pagina_id=pagina.id,
                administrador_id=administrador.id,
                acao="pagina_bloqueada_caren",
                descricao=dados.motivo,
                resultado="sucesso",
            )
        )

        registar_acao(
            db,
            administrador.id,
            "pagina",
            pagina.id,
            "pagina_bloqueada",
            dados.motivo,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Não foi possível bloquear a Página.",
        )

    return {
        "sucesso": True,
        "pagina_id": pagina.id,
        "estado": pagina.estado,
    }


# ============================================================
# REATIVAR PÁGINA PÚBLICA
# ============================================================

@router.post("/paginas/{pagina_id}/reativar")
def reativar_pagina_caren(
    pagina_id: int,
    dados: AcaoPagina,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = exigir_super_administrador(token, db)

    pagina = db.get(Pagina, pagina_id)

    if not pagina:
        raise HTTPException(
            status_code=404,
            detail="Página não encontrada.",
        )

    if pagina.estado == "bloqueada":
        raise HTTPException(
            status_code=409,
            detail="Uma Página bloqueada não pode ser reativada.",
        )

    if pagina.estado == "convertida_normal":
        raise HTTPException(
            status_code=409,
            detail="A Página já foi convertida para conta Normal.",
        )

    assinatura = (
        db.query(AssinaturaPagina)
        .filter(
            AssinaturaPagina.pagina_id == pagina.id,
            AssinaturaPagina.estado == "ativa",
        )
        .order_by(AssinaturaPagina.fim.desc())
        .first()
    )

    if not assinatura or not assinatura.fim:
        raise HTTPException(
            status_code=409,
            detail="Não existe uma assinatura ativa.",
        )

    fim = normalizar_data(assinatura.fim)

    if fim <= datetime.now(timezone.utc):
        raise HTTPException(
            status_code=409,
            detail="A assinatura da Página expirou.",
        )

    pagina.estado = "ativa"
    pagina.motivo_suspensao = None

    try:
        db.add(
            AuditoriaPagina(
                pagina_id=pagina.id,
                administrador_id=administrador.id,
                acao="pagina_reativada_caren",
                descricao=dados.motivo,
                resultado="sucesso",
            )
        )

        registar_acao(
            db,
            administrador.id,
            "pagina",
            pagina.id,
            "pagina_reativada",
            dados.motivo,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Não foi possível reativar a Página.",
        )

    return {
        "sucesso": True,
        "pagina_id": pagina.id,
        "estado": pagina.estado,
    }


# ============================================================
# CONVERTER PÁGINA PARA CONTA NORMAL
# ============================================================

@router.post("/paginas/{pagina_id}/converter-normal")
def converter_pagina_normal_caren(
    pagina_id: int,
    dados: AcaoPagina,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = exigir_super_administrador(token, db)

    pagina = db.get(Pagina, pagina_id)

    if not pagina:
        raise HTTPException(
            status_code=404,
            detail="Página não encontrada.",
        )

    if pagina.estado == "convertida_normal":
        raise HTTPException(
            status_code=409,
            detail="A Página já foi convertida para conta Normal.",
        )

    pagina.estado = "convertida_normal"
    pagina.motivo_suspensao = dados.motivo

    try:
        db.add(
            AuditoriaPagina(
                pagina_id=pagina.id,
                administrador_id=administrador.id,
                acao="conta_convertida_normal_caren",
                descricao=dados.motivo,
                resultado="sucesso",
            )
        )

        registar_acao(
            db,
            administrador.id,
            "pagina",
            pagina.id,
            "pagina_convertida_normal",
            dados.motivo,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Não foi possível converter a Página.",
        )

    return {
        "sucesso": True,
        "pagina_id": pagina.id,
        "estado": pagina.estado,
    }
