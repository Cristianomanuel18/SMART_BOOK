from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.connection import obter_sessao
from app.models.user import User
from app.models.pagina import (
    Pagina,
    AssinaturaPagina,
    ConfiguracaoPagina,
    AuditoriaPagina,
)
from app.security.auth import obter_token, validar_token_acesso


router = APIRouter(
    prefix="/api/paginas",
    tags=["Páginas Públicas"],
)


def obter_utilizador(token: str, db: Session):
    dados = validar_token_acesso(token)

    if not dados:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sessão inválida ou expirada.",
        )

    utilizador_id = dados.get("sub")

    if not utilizador_id or not str(utilizador_id).isdigit():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Identificação de utilizador inválida.",
        )

    utilizador = db.query(User).filter(
        User.id == int(utilizador_id)
    ).first()

    if not utilizador or not utilizador.ativo:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Conta inexistente ou desativada.",
        )

    return utilizador


def obter_configuracao(db: Session):
    configuracao = db.query(ConfiguracaoPagina).first()

    if not configuracao:
        configuracao = ConfiguracaoPagina(
            preco_semanal=5000,
            preco_mensal=15000,
            moeda="Kz",
        )
        db.add(configuracao)
        db.commit()
        db.refresh(configuracao)

    return configuracao


def registar_auditoria(
    db: Session,
    pagina_id: int,
    utilizador_id: int,
    acao: str,
    descricao: str,
    resultado: str = "sucesso",
):
    registo = AuditoriaPagina(
        pagina_id=pagina_id,
        utilizador_id=utilizador_id,
        acao=acao,
        descricao=descricao,
        resultado=resultado,
    )

    db.add(registo)


@router.get("/planos")
def consultar_planos(
    db: Session = Depends(obter_sessao),
):
    configuracao = obter_configuracao(db)

    return {
        "moeda": configuracao.moeda,
        "planos": [
            {
                "codigo": "semanal",
                "nome": "Plano Semanal",
                "duracao_dias": 7,
                "preco": float(configuracao.preco_semanal),
            },
            {
                "codigo": "mensal",
                "nome": "Plano Mensal",
                "duracao_dias": 30,
                "preco": float(configuracao.preco_mensal),
            },
        ],
        "pagamento": {
            "banco": configuracao.banco,
            "titular": configuracao.titular,
            "iban": configuracao.iban,
            "instrucoes": configuracao.instrucoes_pagamento,
        },
    }


@router.post("/solicitar")
def solicitar_pagina(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    utilizador = obter_utilizador(token, db)

    pagina = db.query(Pagina).filter(
        Pagina.utilizador_id == utilizador.id
    ).first()

    if pagina:
        if pagina.estado == "ativa":
            raise HTTPException(
                status_code=409,
                detail="Esta conta já possui uma Página Pública ativa.",
            )

        return {
            "mensagem": "Já existe uma solicitação de Página para esta conta.",
            "pagina_id": pagina.id,
            "estado": pagina.estado,
        }

    pagina = Pagina(
        utilizador_id=utilizador.id,
        nome=utilizador.nome_completo,
        estado="inativa",
    )

    db.add(pagina)
    db.flush()

    registar_auditoria(
        db=db,
        pagina_id=pagina.id,
        utilizador_id=utilizador.id,
        acao="solicitacao_criada",
        descricao="Foi iniciada a solicitação de criação de uma Página Pública.",
    )

    db.commit()
    db.refresh(pagina)

    return {
        "mensagem": "Solicitação criada. Escolha um plano e envie o comprovativo.",
        "pagina_id": pagina.id,
        "estado": pagina.estado,
    }


@router.get("/minha")
def consultar_minha_pagina(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    utilizador = obter_utilizador(token, db)

    pagina = db.query(Pagina).filter(
        Pagina.utilizador_id == utilizador.id
    ).first()

    if not pagina:
        return {
            "tem_pagina": False,
            "estado": "inexistente",
            "pagina": None,
        }

    assinaturas = (
        db.query(AssinaturaPagina)
        .filter(AssinaturaPagina.pagina_id == pagina.id)
        .order_by(AssinaturaPagina.criada_em.desc())
        .all()
    )

    return {
        "tem_pagina": True,
        "pagina": {
            "id": pagina.id,
            "nome": pagina.nome,
            "descricao": pagina.descricao,
            "categoria": pagina.categoria,
            "estado": pagina.estado,
            "data_ativacao": pagina.data_ativacao,
            "data_expiracao": pagina.data_expiracao,
            "criada_em": pagina.criada_em,
        },
        "assinaturas": [
            {
                "id": assinatura.id,
                "plano": assinatura.plano,
                "valor": float(assinatura.valor),
                "moeda": assinatura.moeda,
                "estado": assinatura.estado,
                "inicio": assinatura.inicio,
                "fim": assinatura.fim,
                "criada_em": assinatura.criada_em,
            }
            for assinatura in assinaturas
        ],
    }
