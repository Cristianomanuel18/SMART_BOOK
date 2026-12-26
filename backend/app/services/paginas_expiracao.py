from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models.pagina import (
    Pagina,
    AssinaturaPagina,
    PagamentoPagina,
    AuditoriaPagina,
)
from app.models.user import User
from app.services.notifications import criar_notificacao
from app.models.notification import Notificacao


def agora_utc():
    return datetime.now(timezone.utc)


def normalizar_data(data):
    if data is None:
        return None

    if data.tzinfo is None:
        return data.replace(tzinfo=timezone.utc)

    return data


def registar_auditoria(
    db: Session,
    pagina: Pagina,
    utilizador_id: int,
    descricao: str,
):
    db.add(AuditoriaPagina(
        pagina_id=pagina.id,
        utilizador_id=utilizador_id,
        acao="assinatura_expirada",
        descricao=descricao,
        resultado="conta_revertida_normal",
    ))



def notificar_administradores_expiracao(
    db: Session,
    pagina: Pagina,
    utilizador: User,
    descricao: str,
):
    administradores = db.query(User).filter(
        User.ativo.is_(True),
        User.super_administrador.is_(True),
    ).all()

    mensagem = (
        f"CAREN executou a conversão automática da Página Pública.\\n\\n"
        f"UTILIZADOR: {utilizador.nome_completo}\\n"
        f"USERNAME: @{utilizador.username}\\n"
        f"UTILIZADOR ID: {utilizador.id}\\n"
        f"PÁGINA ID: {pagina.id}\\n"
        f"ESTADO FINAL: {pagina.estado}\\n"
        f"DATA DE EXPIRAÇÃO: "
        f"{pagina.data_expiracao.isoformat() if pagina.data_expiracao else 'Não disponível'}\\n"
        f"CONTEÚDOS: Preservados\\n"
        f"DESCRIÇÃO: {descricao}\\n"
        f"AÇÃO: Conta convertida automaticamente para Normal."
    )

    for administrador in administradores:
        db.add(
            Notificacao(
                utilizador_id=administrador.id,
                autor_id=None,
                tipo="caren_pagina_expirada",
                titulo=f"CAREN: Página #{pagina.id} expirada",
                mensagem=mensagem,
                referencia_id=pagina.id,
                lida=False,
            )
        )


def processar_expiracoes_paginas(db: Session):
    """
    Processa assinaturas expiradas.

    Esta função deve ser chamada pelo ciclo de monitorização CAREN
    já existente. Não inicia threads nem cria outro agendador.

    Apenas reverte a conta quando:
    - A página está ativa;
    - A data de expiração já passou;
    - Não existe pagamento pendente de análise;
    - Não existe renovação aprovada que prolongue a validade.
    """

    momento = agora_utc()

    paginas = db.query(Pagina).filter(
        Pagina.estado == "ativa"
    ).all()

    resultados = []

    for pagina in paginas:
        expiracao = normalizar_data(pagina.data_expiracao)

        if not expiracao or expiracao > momento:
            continue

        pagamentos_pendentes = db.query(PagamentoPagina).filter(
            PagamentoPagina.pagina_id == pagina.id,
            PagamentoPagina.estado.in_([
                "pendente",
                "pendente_analise",
                "em_analise",
            ]),
        ).count()

        if pagamentos_pendentes > 0:
            resultados.append({
                "pagina_id": pagina.id,
                "estado": "aguardando_pagamento",
            })
            continue

        renovacao_aprovada = db.query(PagamentoPagina).filter(
            PagamentoPagina.pagina_id == pagina.id,
            PagamentoPagina.estado == "confirmado",
            PagamentoPagina.confirmado_em.isnot(None),
        ).all()

        existe_validade_futura = False

        for pagamento in renovacao_aprovada:
            assinatura = db.query(AssinaturaPagina).filter(
                AssinaturaPagina.pagamento_id == pagamento.id,
                AssinaturaPagina.estado == "ativa",
            ).first()

            if assinatura:
                fim_assinatura = normalizar_data(assinatura.fim)

                if fim_assinatura and fim_assinatura > momento:
                    existe_validade_futura = True
                    break

        if existe_validade_futura:
            continue

        utilizador = db.query(User).filter(
            User.id == pagina.utilizador_id
        ).first()

        if not utilizador:
            continue

        pagina.estado = "convertida_normal"

        descricao = (
            "A assinatura da Página Pública terminou sem renovação aprovada. "
            "A conta regressou automaticamente ao tipo Normal. "
            "Os conteúdos e o histórico foram preservados."
        )

        registar_auditoria(
            db,
            pagina,
            utilizador.id,
            descricao,
        )

        notificar_administradores_expiracao(
            db,
            pagina,
            utilizador,
            descricao,
        )

        assinaturas_ativas = db.query(AssinaturaPagina).filter(
            AssinaturaPagina.pagina_id == pagina.id,
            AssinaturaPagina.estado == "ativa",
        ).all()

        for assinatura in assinaturas_ativas:
            assinatura.estado = "expirada"

        criar_notificacao(
            db,
            utilizador_id=utilizador.id,
            tipo="pagina_assinatura_expirada",
            titulo="A tua Página Pública expirou",
            mensagem=(
                "A assinatura terminou e a tua conta regressou ao tipo Normal. "
                "Os teus conteúdos continuam guardados. "
                "Podes renovar a assinatura para voltar a ter uma Página Pública."
            ),
            autor_id=None,
            referencia_id=pagina.id,
        )

        resultados.append({
            "pagina_id": pagina.id,
            "utilizador_id": utilizador.id,
            "estado": "convertida_normal",
        })

    if resultados:
        db.commit()

    return {
        "processadas": len(resultados),
        "resultados": resultados,
    }
