import os
import json
import re
import base64
import hashlib
import logging

from datetime import datetime, timezone, timedelta
from decimal import Decimal
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError

from sqlalchemy.orm import Session

from app.models.pagina import (
    Pagina,
    AssinaturaPagina,
    PagamentoPagina,
    ConfiguracaoPagina,
    AuditoriaPagina,
)

from app.models.user import User
from app.services.notifications import criar_notificacao
from app.models.notification import Notificacao
from app.models.notification import Notificacao


logger = logging.getLogger("caren.paginas")


OPENROUTER_URL = os.getenv(
    "OPENROUTER_URL",
    "https://openrouter.ai/api/v1/chat/completions",
)

OPENROUTER_MODEL = os.getenv(
    "OPENROUTER_MODEL",
    "openai/gpt-4o-mini",
)


def agora():
    return datetime.now(timezone.utc)


def normalizar_texto(valor):
    return re.sub(
        r"\s+",
        " ",
        str(valor or "").strip().lower(),
    )


def normalizar_iban(valor):
    return re.sub(
        r"[^A-Z0-9]",
        "",
        str(valor or "").upper(),
    )


def normalizar_referencia(valor):
    return re.sub(
        r"[^A-Z0-9]",
        "",
        str(valor or "").upper(),
    )


def analisar_imagem_com_caren(conteudo):
    """
    Solicita Ã  CAREN uma extraÃ§Ã£o estruturada dos dados visÃ­veis.
    A IA nÃ£o decide sozinha a aprovaÃ§Ã£o.
    """

    chave = os.getenv("OPENROUTER_API_KEY")

    if not chave:
        raise RuntimeError(
            "OPENROUTER_API_KEY nÃ£o estÃ¡ configurada."
        )

    extensao_mime = "image/jpeg"

    if conteudo.startswith(b"\x89PNG"):
        extensao_mime = "image/png"
    elif conteudo.startswith(b"RIFF"):
        extensao_mime = "image/webp"

    imagem_base64 = base64.b64encode(conteudo).decode("ascii")

    prompt = """
Ã‰s o mÃ³dulo de leitura documental da CAREN.

Analisa a imagem de um comprovativo bancÃ¡rio.

Devolve exclusivamente JSON vÃ¡lido, sem Markdown e sem explicaÃ§Ãµes fora do JSON.

Formato obrigatÃ³rio:

{
  "documento_reconhecido": true,
  "tipo_documento": "comprovativo_transferencia",
  "transferencia_status": "sucesso",
  "valor": 5000,
  "moeda": "AOA",
  "iban_destino": "",
  "beneficiario": "",
  "referencia": "",
  "data_transferencia": "2026-12-25",
  "hora_transferencia": "",
  "banco": "",
  "sinais_alteracao": [],
  "campos_ilegiveis": [],
  "observacoes": ""
}

Regras:
- NÃ£o inventes dados que nÃ£o estejam visÃ­veis.
- Se nÃ£o conseguires ler um campo, devolve null.
- NÃ£o confundas o IBAN de origem com o IBAN de destino.
- O estado deve ser sucesso, pendente, falhado ou desconhecido.
- NÃ£o consideres uma imagem de transferÃªncia agendada como transferÃªncia concluÃ­da.
- Indica sinais visuais suspeitos, mas nÃ£o declares fraude como facto.
- O valor deve ser numÃ©rico.
- A referÃªncia deve ser copiada exatamente como aparece.
- A data deve usar AAAA-MM-DD quando for legÃ­vel.
"""

    payload = {
        "model": OPENROUTER_MODEL,
        "temperature": 0,
        "max_tokens": 1200,
        "messages": [
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": prompt,
                    },
                    {
                        "type": "image_url",
                        "image_url": {
                            "url": (
                                f"data:{extensao_mime};base64,"
                                f"{imagem_base64}"
                            )
                        },
                    },
                ],
            }
        ],
    }

    pedido = Request(
        OPENROUTER_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {chave}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://smartbook.app",
            "X-Title": "SMART BOOK CAREN",
        },
        method="POST",
    )

    try:
        with urlopen(pedido, timeout=90) as resposta:
            resultado = json.loads(
                resposta.read().decode("utf-8")
            )

    except (HTTPError, URLError, TimeoutError) as erro:
        raise RuntimeError(
            "NÃ£o foi possÃ­vel contactar o serviÃ§o de anÃ¡lise CAREN."
        ) from erro

    texto = resultado["choices"][0]["message"]["content"]

    if isinstance(texto, list):
        texto = "".join(
            item.get("text", "")
            for item in texto
            if isinstance(item, dict)
        )

    texto = str(texto).strip()

    texto = re.sub(
        r"^```(?:json)?\s*|\s*```$",
        "",
        texto,
        flags=re.IGNORECASE,
    )

    inicio = texto.find("{")
    fim = texto.rfind("}")

    if inicio < 0 or fim <= inicio:
        raise ValueError(
            "A CAREN nÃ£o devolveu um JSON vÃ¡lido."
        )

    dados = json.loads(texto[inicio:fim + 1])

    if not isinstance(dados, dict):
        raise ValueError("Resposta documental invÃ¡lida.")

    return dados


def notificar_administradores(db, pagamento, mensagem):
    """
    Envia ao Super ADM a anÃ¡lise do pagamento e a localizaÃ§Ã£o
    do comprovativo original.
    """
    administradores = db.query(User).filter(
        User.ativo.is_(True),
        User.super_administrador.is_(True),
    ).all()

    utilizador = db.query(User).filter(
        User.id == pagamento.utilizador_id
    ).first()

    pagina = db.query(Pagina).filter(
        Pagina.id == pagamento.pagina_id
    ).first()

    nome = (
        utilizador.nome_completo
        if utilizador else "Utilizador desconhecido"
    )

    username = (
        utilizador.username
        if utilizador else "desconhecido"
    )

    nome_pagina = (
        pagina.nome
        if pagina else "PÃ¡gina nÃ£o identificada"
    )

    comprovativo = (
        f"/api/paginas/pagamentos/comprovativo/{pagamento.id}"
    )

    detalhes = (
        f"{mensagem}\n\n"
        f"UTILIZADOR: {nome}\n"
        f"USERNAME: @{username}\n"
        f"PÃGINA: {nome_pagina}\n"
        f"ID DO PAGAMENTO: {pagamento.id}\n"
        f"PLANO: {pagamento.plano}\n"
        f"VALOR ESPERADO: {pagamento.valor_esperado} Kz\n"
        f"VALOR IDENTIFICADO: {pagamento.valor_identificado or 'NÃ£o identificado'} Kz\n"
        f"ESTADO: {pagamento.estado}\n"
        f"REFERÃŠNCIA: {pagamento.referencia_transacao or 'NÃ£o identificada'}\n"
        f"IBAN IDENTIFICADO: {pagamento.iban_identificado or 'NÃ£o identificado'}\n"
        f"BENEFICIÃRIO: {pagamento.beneficiario_identificado or 'NÃ£o identificado'}\n"
        f"COMPROVATIVO ORIGINAL: {comprovativo}\n"
        f"CONFIRMAÃ‡ÃƒO BANCÃRIA: "
        f"{'Confirmada pelo ADM' if pagamento.confirmado_pelo_adm else 'Ainda nÃ£o confirmada'}"
    )

    for administrador in administradores:
        db.add(
            Notificacao(
                utilizador_id=administrador.id,
                autor_id=None,
                tipo="caren_pagamento_pagina",
                titulo=f"CAREN: pagamento #{pagamento.id}",
                mensagem=detalhes,
                referencia_id=pagamento.id,
                lida=False,
            )
        )



def registar_auditoria(db, pagamento, acao, descricao, resultado):
    db.add(
        AuditoriaPagina(
            pagina_id=pagamento.pagina_id,
            utilizador_id=pagamento.utilizador_id,
            acao=acao,
            descricao=descricao,
            resultado=resultado,
        )
    )


def ativar_pagina(db, pagamento, pagina):
    inicio = agora()

    expiracao_atual = pagina.data_expiracao

    if expiracao_atual and expiracao_atual.tzinfo is None:
        expiracao_atual = expiracao_atual.replace(
            tzinfo=timezone.utc
        )

    if pagina.estado == "ativa" and expiracao_atual:
        if expiracao_atual > inicio:
            inicio = expiracao_atual

    if pagamento.plano == "semanal":
        fim = inicio + timedelta(days=7)
    elif pagamento.plano == "mensal":
        fim = inicio + timedelta(days=30)
    else:
        raise ValueError("Plano invÃ¡lido.")

    pagamento.estado = "confirmado"
    pagamento.confirmado_pelo_adm = False
    pagamento.confirmado_em = agora()

    pagamento.resultado_caren = (
        "A CAREN validou os dados visÃ­veis do comprovativo. "
        "A confirmaÃ§Ã£o da entrada efetiva dos fundos depende "
        "da verificaÃ§Ã£o bancÃ¡ria pelo ADM."
    )

    pagina.estado = "ativa"
    pagina.data_ativacao = pagina.data_ativacao or agora()
    pagina.data_expiracao = fim
    pagina.motivo_suspensao = None

    assinatura = db.query(AssinaturaPagina).filter(
        AssinaturaPagina.pagina_id == pagina.id,
        AssinaturaPagina.estado == "pendente",
        AssinaturaPagina.pagamento_id.is_(None),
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
        pagamento,
        "pagina_ativada_pela_caren",
        (
            f"CAREN validou o comprovativo {pagamento.id}. "
            f"Validade atÃ© {fim.isoformat()}. "
            "Pendente de confirmaÃ§Ã£o bancÃ¡ria real."
        ),
        "validado_documentalmente",
    )


def analisar_comprovativo_pagina(
    db: Session,
    pagamento_id: int,
    conteudo: bytes,
):
    pagamento = db.query(PagamentoPagina).filter(
        PagamentoPagina.id == pagamento_id
    ).first()

    if not pagamento:
        return {
            "sucesso": False,
            "estado": "erro",
            "mensagem": "Pagamento nÃ£o encontrado.",
        }

    if pagamento.estado != "pendente_analise":
        return {
            "sucesso": False,
            "estado": pagamento.estado,
            "mensagem": "Este pagamento nÃ£o estÃ¡ disponÃ­vel para anÃ¡lise.",
        }

    pagina = db.query(Pagina).filter(
        Pagina.id == pagamento.pagina_id
    ).first()

    config = db.query(ConfiguracaoPagina).first()

    if not pagina or not config:
        pagamento.estado = "pendente"
        pagamento.resultado_caren = (
            "NÃ£o foi possÃ­vel localizar a pÃ¡gina ou a configuraÃ§Ã£o bancÃ¡ria."
        )
        db.commit()

        return {
            "sucesso": False,
            "estado": "pendente",
            "mensagem": pagamento.resultado_caren,
        }

    try:
        dados = analisar_imagem_com_caren(conteudo)

        valor = dados.get("valor")
        referencia = dados.get("referencia")

        if valor is not None:
            valor = Decimal(str(valor))
            pagamento.valor_identificado = valor

        iban = dados.get("iban_destino")
        beneficiario = dados.get("beneficiario")

        pagamento.iban_identificado = (
            str(iban)[:100] if iban else None
        )

        pagamento.beneficiario_identificado = (
            str(beneficiario)[:200] if beneficiario else None
        )

        pagamento.referencia_transacao = (
            str(referencia).strip()[:150]
            if referencia else None
        )

        problemas = []

        if dados.get("documento_reconhecido") is not True:
            problemas.append("Documento nÃ£o reconhecido.")

        if dados.get("tipo_documento") != "comprovativo_transferencia":
            problemas.append("A imagem nÃ£o foi identificada como comprovativo.")

        if dados.get("transferencia_status") != "sucesso":
            problemas.append("A transferÃªncia nÃ£o apresenta estado de sucesso.")

        if valor is None:
            problemas.append("Valor nÃ£o identificado.")
        elif valor != Decimal(str(pagamento.valor_esperado)):
            problemas.append("O valor nÃ£o corresponde ao plano escolhido.")

        if str(dados.get("moeda") or "").upper() not in (
            "AOA", "KZ", "AKZ",
        ):
            problemas.append("Moeda nÃ£o reconhecida como Kwanza.")

        iban_configurado = normalizar_iban(config.iban)
        iban_recebido = normalizar_iban(iban)

        if not iban_configurado or not iban_recebido:
            problemas.append("IBAN nÃ£o configurado ou nÃ£o identificado.")
        elif iban_configurado != iban_recebido:
            problemas.append("O IBAN de destino nÃ£o corresponde ao ADM.")

        beneficiario_configurado = normalizar_texto(config.titular)
        beneficiario_recebido = normalizar_texto(beneficiario)

        if not beneficiario_configurado or not beneficiario_recebido:
            problemas.append("BeneficiÃ¡rio nÃ£o identificado ou nÃ£o configurado.")
        elif beneficiario_configurado != beneficiario_recebido:
            problemas.append("O beneficiÃ¡rio nÃ£o corresponde ao ADM.")

        if not referencia:
            problemas.append("ReferÃªncia de transferÃªncia nÃ£o identificada.")

        if not dados.get("data_transferencia"):
            problemas.append("Data da transferÃªncia nÃ£o identificada.")

        if dados.get("sinais_alteracao"):
            problemas.append("A imagem apresenta sinais visuais suspeitos.")

        if dados.get("campos_ilegiveis"):
            problemas.append("Existem campos importantes ilegÃ­veis.")

        # Impedir reutilizaÃ§Ã£o da referÃªncia noutra transaÃ§Ã£o.
        if referencia:
            referencia_normalizada = normalizar_referencia(referencia)

            anteriores = db.query(PagamentoPagina).filter(
                PagamentoPagina.id != pagamento.id,
                PagamentoPagina.referencia_transacao.isnot(None),
            ).all()

            for anterior in anteriores:
                if normalizar_referencia(
                    anterior.referencia_transacao
                ) == referencia_normalizada:
                    problemas.append(
                        "A referÃªncia jÃ¡ foi utilizada noutro pagamento."
                    )
                    break

        # Impedir datas futuras ou excessivamente antigas.
        if dados.get("data_transferencia"):
            try:
                data = datetime.strptime(
                    dados["data_transferencia"],
                    "%Y-%m-%d",
                ).replace(tzinfo=timezone.utc)

                if data > agora() + timedelta(days=1):
                    problemas.append("A data da transferÃªncia Ã© futura.")

                if data < agora() - timedelta(days=90):
                    problemas.append("O comprovativo tem mais de 90 dias.")

                pagamento.data_transferencia = data

            except (ValueError, TypeError):
                problemas.append("Data da transferÃªncia invÃ¡lida.")

        pagamento.analisado_por_caren = True

        pagamento.resultado_caren = json.dumps(
            {
                "analise": dados,
                "problemas": problemas,
                "confirmacao_bancaria": False,
            },
            ensure_ascii=False,
            default=str,
        )

        if problemas:
            pagamento.estado = "pendente"
            pagamento.motivo_rejeicao = "; ".join(problemas)

            registar_auditoria(
                db,
                pagamento,
                "analise_caren_pendente",
                pagamento.motivo_rejeicao,
                "revisao_administrativa",
            )

            notificar_administradores(
                db,
                pagamento,
                (
                    f"O pagamento {pagamento.id} necessita de revisÃ£o. "
                    + pagamento.motivo_rejeicao
                ),
            )

            db.commit()

            return {
                "sucesso": True,
                "estado": "pendente",
                "problemas": problemas,
                "mensagem": "O comprovativo necessita de revisÃ£o do ADM.",
            }

        pagamento.motivo_rejeicao = None

        ativar_pagina(
            db,
            pagamento,
            pagina,
        )

        notificar_administradores(
            db,
            pagamento,
            (
                f"O pagamento {pagamento.id} passou nas verificaÃ§Ãµes "
                "documentais da CAREN. A PÃ¡gina PÃºblica foi ativada. "
                "Ã‰ necessÃ¡ria a conferÃªncia da entrada dos fundos no banco."
            ),
        )

        criar_notificacao(
            db,
            utilizador_id=pagamento.utilizador_id,
            tipo="pagina_ativada",
            titulo="A tua PÃ¡gina PÃºblica foi ativada",
            mensagem=(
                "A CAREN validou os dados do comprovativo e ativou "
                "a tua PÃ¡gina PÃºblica. A confirmaÃ§Ã£o da entrada dos "
                "fundos continua sujeita Ã  verificaÃ§Ã£o bancÃ¡ria."
            ),
            autor_id=None,
            referencia_id=pagina.id,
        )

        db.commit()

        return {
            "sucesso": True,
            "estado": "confirmado",
            "pagina_estado": pagina.estado,
            "expiracao": pagina.data_expiracao,
            "mensagem": "Comprovativo validado documentalmente pela CAREN.",
            "confirmacao_bancaria": False,
        }

    except Exception as erro:
        db.rollback()

        logger.exception(
            "Erro na anÃ¡lise do pagamento %s pela CAREN.",
            pagamento_id,
        )

        pagamento = db.query(PagamentoPagina).filter(
            PagamentoPagina.id == pagamento_id
        ).first()

        if pagamento:
            pagamento.estado = "pendente"
            pagamento.analisado_por_caren = False
            pagamento.resultado_caren = (
                "A anÃ¡lise automÃ¡tica nÃ£o foi concluÃ­da. "
                "Ã‰ necessÃ¡ria revisÃ£o administrativa."
            )
            db.commit()

        return {
            "sucesso": False,
            "estado": "pendente",
            "mensagem": (
                "A anÃ¡lise automÃ¡tica falhou. O comprovativo "
                "foi preservado para revisÃ£o do ADM."
            ),
        }
