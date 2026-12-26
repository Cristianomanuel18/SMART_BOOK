from datetime import datetime, timezone, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database.connection import obter_sessao
from app.models.user import User
from app.models.pagina import (
    Pagina,
    AssinaturaPagina,
    PagamentoPagina,
    ConfiguracaoPagina,
    AuditoriaPagina,
)
from app.security.auth import obter_token, validar_token_acesso


router = APIRouter(
    prefix="/api/adm/paginas",
    tags=["ADM - Gestão de Páginas"],
)


def agora():
    return datetime.now(timezone.utc)


def obter_administrador(token: str, db: Session):
    try:
        dados = validar_token_acesso(token)
        utilizador_id = int(dados.get("sub"))
    except Exception:
        raise HTTPException(status_code=401, detail="Sessão inválida.")

    administrador = db.query(User).filter(
        User.id == utilizador_id,
        User.ativo == True,
    ).first()

    if not administrador:
        raise HTTPException(status_code=401, detail="Administrador não encontrado.")

    if not (
        administrador.administrador
        or administrador.super_administrador
    ):
        raise HTTPException(status_code=403, detail="Acesso exclusivo ao ADM.")

    return administrador


def registar_auditoria(
    db,
    pagina_id,
    administrador_id,
    acao,
    descricao,
    resultado="sucesso",
):
    db.add(AuditoriaPagina(
        pagina_id=pagina_id,
        administrador_id=administrador_id,
        acao=acao,
        descricao=descricao,
        resultado=resultado,
    ))


def normalizar_data(data):
    if data is None:
        return None

    if data.tzinfo is None:
        return data.replace(tzinfo=timezone.utc)

    return data


class ConfiguracaoPrecos(BaseModel):
    preco_semanal: float = Field(gt=0)
    preco_mensal: float = Field(gt=0)
    banco: str | None = None
    titular: str | None = None
    iban: str | None = None
    instrucoes_pagamento: str | None = None


class RejeicaoPagamento(BaseModel):
    motivo: str = Field(min_length=5, max_length=1000)


class SuspensaoPagina(BaseModel):
    motivo: str = Field(min_length=5, max_length=1000)


@router.get("/pedidos")
def listar_pedidos(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    obter_administrador(token, db)

    pagamentos = db.query(PagamentoPagina).order_by(
        PagamentoPagina.criado_em.desc()
    ).all()

    resultado = []

    for pagamento in pagamentos:
        pagina = db.query(Pagina).filter(
            Pagina.id == pagamento.pagina_id
        ).first()

        utilizador = db.query(User).filter(
            User.id == pagamento.utilizador_id
        ).first()

        resultado.append({
            "pagamento_id": pagamento.id,
            "pagina_id": pagamento.pagina_id,
            "utilizador_id": pagamento.utilizador_id,
            "nome": utilizador.nome_completo if utilizador else None,
            "username": utilizador.username if utilizador else None,
            "plano": pagamento.plano,
            "valor_esperado": pagamento.valor_esperado,
            "valor_identificado": pagamento.valor_identificado,
            "moeda": pagamento.moeda,
            "estado_pagamento": pagamento.estado,
            "resultado_caren": pagamento.resultado_caren,
            "motivo_rejeicao": pagamento.motivo_rejeicao,
            "comprovativo_url": (
                f"/api/paginas/pagamentos/comprovativo/{pagamento.id}"
            ),
            "pagina_estado": pagina.estado if pagina else None,
            "criado_em": pagamento.criado_em,
        })

    return {
        "total": len(resultado),
        "pedidos": resultado,
    }


@router.get("/configuracao")
def consultar_configuracao(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    obter_administrador(token, db)

    config = db.query(ConfiguracaoPagina).first()

    if not config:
        config = ConfiguracaoPagina(
            preco_semanal=5000,
            preco_mensal=15000,
            moeda="Kz",
        )
        db.add(config)
        db.commit()
        db.refresh(config)

    return {
        "preco_semanal": config.preco_semanal,
        "preco_mensal": config.preco_mensal,
        "moeda": config.moeda,
        "banco": config.banco,
        "titular": config.titular,
        "iban": config.iban,
        "instrucoes_pagamento": config.instrucoes_pagamento,
    }


@router.put("/configuracao")
def atualizar_configuracao(
    dados: ConfiguracaoPrecos,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = obter_administrador(token, db)

    config = db.query(ConfiguracaoPagina).first()

    if not config:
        config = ConfiguracaoPagina(moeda="Kz")
        db.add(config)

    config.preco_semanal = dados.preco_semanal
    config.preco_mensal = dados.preco_mensal
    config.banco = dados.banco
    config.titular = dados.titular
    config.iban = dados.iban
    config.instrucoes_pagamento = dados.instrucoes_pagamento
    config.atualizado_por = administrador.id
    config.atualizado_em = agora()

    db.commit()

    return {
        "sucesso": True,
        "mensagem": "Configuração das Páginas atualizada.",
    }


@router.post("/pagamento/{pagamento_id}/aprovar")
def aprovar_pagamento(
    pagamento_id: int,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = obter_administrador(token, db)

    pagamento = db.query(PagamentoPagina).filter(
        PagamentoPagina.id == pagamento_id
    ).with_for_update().first()

    if not pagamento:
        raise HTTPException(status_code=404, detail="Pagamento não encontrado.")

    if pagamento.estado == "confirmado":
        raise HTTPException(status_code=409, detail="Este pagamento já foi aprovado.")

    if pagamento.estado == "rejeitado":
        raise HTTPException(status_code=409, detail="Este pagamento já foi rejeitado.")

    pagina = db.query(Pagina).filter(
        Pagina.id == pagamento.pagina_id
    ).first()

    if not pagina:
        raise HTTPException(status_code=404, detail="Página não encontrada.")

    inicio = agora()

    fim_anterior = normalizar_data(pagina.data_expiracao)

    if pagina.estado == "ativa" and fim_anterior and fim_anterior > inicio:
        inicio = fim_anterior

    if pagamento.plano == "semanal":
        fim = inicio + timedelta(days=7)
    elif pagamento.plano == "mensal":
        fim = inicio + timedelta(days=30)
    else:
        raise HTTPException(status_code=400, detail="Plano inválido.")

    pagamento.estado = "confirmado"
    pagamento.confirmado_pelo_adm = True
    pagamento.confirmado_em = agora()
    pagamento.resultado_caren = (
        "Pagamento confirmado manualmente pelo administrador."
    )

    pagina.estado = "ativa"
    pagina.data_ativacao = pagina.data_ativacao or agora()
    pagina.data_expiracao = fim
    pagina.motivo_suspensao = None

    assinatura = db.query(AssinaturaPagina).filter(
        AssinaturaPagina.pagina_id == pagina.id,
        AssinaturaPagina.plano == pagamento.plano,
        AssinaturaPagina.estado == "pendente",
    ).order_by(
        AssinaturaPagina.criada_em.desc()
    ).first()

    if assinatura:
        assinatura.estado = "ativa"
        assinatura.inicio = inicio
        assinatura.fim = fim
        assinatura.pagamento_id = pagamento.id

    registar_auditoria(
        db,
        pagina.id,
        administrador.id,
        "pagamento_aprovado",
        f"Pagamento {pagamento.id} aprovado. Conta transformada/renovada como Página Pública até {fim.isoformat()}.",
    )

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Não foi possível aprovar o pagamento."
        )

    return {
        "sucesso": True,
        "mensagem": "Pagamento aprovado. A conta está agora como Página Pública.",
        "utilizador_id": pagina.utilizador_id,
        "pagina_id": pagina.id,
        "estado": pagina.estado,
        "inicio": inicio,
        "expiracao": fim,
    }


@router.post("/pagamento/{pagamento_id}/rejeitar")
def rejeitar_pagamento(
    pagamento_id: int,
    dados: RejeicaoPagamento,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = obter_administrador(token, db)

    pagamento = db.query(PagamentoPagina).filter(
        PagamentoPagina.id == pagamento_id
    ).first()

    if not pagamento:
        raise HTTPException(status_code=404, detail="Pagamento não encontrado.")

    if pagamento.estado == "confirmado":
        raise HTTPException(
            status_code=409,
            detail="Um pagamento confirmado não pode ser rejeitado."
        )

    pagamento.estado = "rejeitado"
    pagamento.motivo_rejeicao = dados.motivo
    pagamento.resultado_caren = "Rejeitado pelo administrador."

    registar_auditoria(
        db,
        pagamento.pagina_id,
        administrador.id,
        "pagamento_rejeitado",
        dados.motivo,
        "rejeitado",
    )

    db.commit()

    return {
        "sucesso": True,
        "mensagem": "Pagamento rejeitado.",
    }


@router.post("/pagina/{pagina_id}/suspender")
def suspender_pagina(
    pagina_id: int,
    dados: SuspensaoPagina,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = obter_administrador(token, db)

    pagina = db.query(Pagina).filter(
        Pagina.id == pagina_id
    ).first()

    if not pagina:
        raise HTTPException(status_code=404, detail="Página não encontrada.")

    pagina.estado = "suspensa"
    pagina.motivo_suspensao = dados.motivo

    registar_auditoria(
        db,
        pagina.id,
        administrador.id,
        "pagina_suspensa",
        dados.motivo,
        "suspensa",
    )

    db.commit()

    return {
        "sucesso": True,
        "mensagem": "Página suspensa.",
        "pagina_id": pagina.id,
    }


@router.post("/pagina/{pagina_id}/reverter-normal")
def reverter_para_conta_normal(
    pagina_id: int,
    dados: SuspensaoPagina,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = obter_administrador(token, db)

    pagina = db.query(Pagina).filter(
        Pagina.id == pagina_id
    ).first()

    if not pagina:
        raise HTTPException(status_code=404, detail="Página não encontrada.")

    pagina.estado = "convertida_normal"
    pagina.motivo_suspensao = dados.motivo

    registar_auditoria(
        db,
        pagina.id,
        administrador.id,
        "conta_revertida_normal",
        dados.motivo,
    )

    db.commit()

    return {
        "sucesso": True,
        "mensagem": "A conta regressou ao tipo Normal. Os conteúdos e o histórico foram preservados.",
        "utilizador_id": pagina.utilizador_id,
        "pagina_id": pagina.id,
        "estado": pagina.estado,
    }


@router.get("/auditoria")
def consultar_auditoria(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    obter_administrador(token, db)

    registos = db.query(AuditoriaPagina).order_by(
        AuditoriaPagina.criado_em.desc()
    ).limit(300).all()

    return {
        "total": len(registos),
        "registos": [
            {
                "id": r.id,
                "pagina_id": r.pagina_id,
                "utilizador_id": r.utilizador_id,
                "administrador_id": r.administrador_id,
                "acao": r.acao,
                "descricao": r.descricao,
                "resultado": r.resultado,
                "criado_em": r.criado_em,
            }
            for r in registos
        ],
    }

# ============================================================
# GESTÃO COMPLETA DE PÁGINAS — PAINEL ADM
# ============================================================

from pathlib import Path


@router.get("/lista")
def listar_todas_paginas(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    obter_administrador(token, db)

    paginas = db.query(Pagina).order_by(
        Pagina.criada_em.desc()
    ).all()

    resultado = []

    for pagina in paginas:
        utilizador = db.query(User).filter(
            User.id == pagina.utilizador_id
        ).first()

        pagamentos = db.query(PagamentoPagina).filter(
            PagamentoPagina.pagina_id == pagina.id
        ).order_by(
            PagamentoPagina.criado_em.desc()
        ).all()

        assinaturas = db.query(AssinaturaPagina).filter(
            AssinaturaPagina.pagina_id == pagina.id
        ).order_by(
            AssinaturaPagina.criada_em.desc()
        ).all()

        resultado.append({
            "pagina_id": pagina.id,
            "utilizador_id": pagina.utilizador_id,
            "nome": utilizador.nome_completo if utilizador else "Utilizador eliminado",
            "username": utilizador.username if utilizador else None,
            "email": utilizador.email if utilizador else None,
            "utilizador_ativo": utilizador.ativo if utilizador else False,
            "estado": pagina.estado,
            "descricao": pagina.descricao,
            "categoria": pagina.categoria,
            "criada_em": pagina.criada_em,
            "data_ativacao": pagina.data_ativacao,
            "data_expiracao": pagina.data_expiracao,
            "motivo_suspensao": pagina.motivo_suspensao,
            "total_pagamentos": len(pagamentos),
            "pagamentos": [
                {
                    "id": p.id,
                    "plano": p.plano,
                    "valor": float(p.valor_esperado or 0),
                    "moeda": p.moeda,
                    "estado": p.estado,
                    "resultado_caren": p.resultado_caren,
                    "motivo_rejeicao": p.motivo_rejeicao,
                    "comprovativo_url": (
                        f"/api/paginas/pagamentos/comprovativo/{p.id}"
                    ),
                    "criado_em": p.criado_em,
                }
                for p in pagamentos
            ],
            "assinaturas": [
                {
                    "id": a.id,
                    "plano": a.plano,
                    "estado": a.estado,
                    "inicio": a.inicio,
                    "fim": a.fim,
                }
                for a in assinaturas
            ],
        })

    return {
        "total": len(resultado),
        "paginas": resultado,
    }


@router.post("/pagina/{pagina_id}/bloquear")
def bloquear_pagina(
    pagina_id: int,
    dados: SuspensaoPagina,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = obter_administrador(token, db)

    pagina = db.query(Pagina).filter(
        Pagina.id == pagina_id
    ).first()

    if not pagina:
        raise HTTPException(
            status_code=404,
            detail="Página não encontrada."
        )

    pagina.estado = "bloqueada"
    pagina.motivo_suspensao = dados.motivo

    registar_auditoria(
        db,
        pagina.id,
        administrador.id,
        "pagina_bloqueada",
        dados.motivo,
        "bloqueada",
    )

    db.commit()

    return {
        "sucesso": True,
        "mensagem": "Página bloqueada.",
        "pagina_id": pagina.id,
        "estado": pagina.estado,
    }


@router.post("/pagina/{pagina_id}/reativar")
def reativar_pagina(
    pagina_id: int,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = obter_administrador(token, db)

    pagina = db.query(Pagina).filter(
        Pagina.id == pagina_id
    ).first()

    if not pagina:
        raise HTTPException(
            status_code=404,
            detail="Página não encontrada."
        )

    if pagina.estado == "bloqueada":
        raise HTTPException(
            status_code=409,
            detail="Uma Página bloqueada não pode ser reativada por esta operação."
        )

    if pagina.estado == "convertida_normal":
        raise HTTPException(
            status_code=409,
            detail="Esta conta já regressou ao tipo Normal. É necessário um novo pagamento."
        )

    assinatura = db.query(AssinaturaPagina).filter(
        AssinaturaPagina.pagina_id == pagina.id,
        AssinaturaPagina.estado == "ativa",
    ).order_by(
        AssinaturaPagina.fim.desc()
    ).first()

    if not assinatura or not assinatura.fim:
        raise HTTPException(
            status_code=409,
            detail="Não existe uma assinatura ativa para esta Página."
        )

    fim = normalizar_data(assinatura.fim)

    if fim <= agora():
        raise HTTPException(
            status_code=409,
            detail="A assinatura expirou. É necessário renovar o pagamento."
        )

    pagina.estado = "ativa"
    pagina.motivo_suspensao = None

    registar_auditoria(
        db,
        pagina.id,
        administrador.id,
        "pagina_reativada",
        "Página reativada pelo administrador.",
    )

    db.commit()

    return {
        "sucesso": True,
        "mensagem": "Página reativada.",
        "pagina_id": pagina.id,
        "estado": pagina.estado,
    }


@router.delete("/pagina/{pagina_id}/eliminar")
def eliminar_pagina_permanentemente(
    pagina_id: int,
    confirmacao: str,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    administrador = obter_administrador(token, db)

    if confirmacao != "ELIMINAR PERMANENTEMENTE":
        raise HTTPException(
            status_code=400,
            detail="Confirmação inválida."
        )

    pagina = db.query(Pagina).filter(
        Pagina.id == pagina_id
    ).first()

    if not pagina:
        raise HTTPException(
            status_code=404,
            detail="Página não encontrada."
        )

    utilizador_id = pagina.utilizador_id

    pagamentos = db.query(PagamentoPagina).filter(
        PagamentoPagina.pagina_id == pagina.id
    ).all()

    # Remover os ficheiros dos comprovativos associados.
    base_dir = Path(__file__).resolve().parents[2]
    pasta_comprovativos = (
        base_dir / "media" / "paginas" / "comprovativos"
    ).resolve()

    for pagamento in pagamentos:
        caminho = pagamento.comprovativo_url

        if caminho:
            nome_ficheiro = Path(caminho).name
            ficheiro = (pasta_comprovativos / nome_ficheiro).resolve()

            if ficheiro.parent == pasta_comprovativos:
                try:
                    if ficheiro.is_file():
                        ficheiro.unlink()
                except OSError:
                    pass

    try:
        db.add(AuditoriaPagina(
            pagina_id=None,
            administrador_id=administrador.id,
            acao="pagina_eliminada_permanentemente",
            descricao=(
                f"Página {pagina_id} eliminada permanentemente. "
                f"A conta de utilizador {utilizador_id} foi preservada."
            ),
            resultado="sucesso",
        ))

        db.query(AssinaturaPagina).filter(
            AssinaturaPagina.pagina_id == pagina.id
        ).delete(synchronize_session=False)

        db.query(PagamentoPagina).filter(
            PagamentoPagina.pagina_id == pagina.id
        ).delete(synchronize_session=False)

        db.delete(pagina)
        db.commit()

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Não foi possível eliminar a Página. A operação foi revertida."
        )

    return {
        "sucesso": True,
        "mensagem": (
            "Página eliminada permanentemente. "
            "A conta do titular e os seus conteúdos não foram eliminados."
        ),
        "pagina_id": pagina_id,
        "utilizador_id": utilizador_id,
    }
