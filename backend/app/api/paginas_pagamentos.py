from pathlib import Path
from datetime import datetime, timezone
from uuid import uuid4
import hashlib

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from fastapi.responses import FileResponse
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
from app.services.paginas_caren import (analisar_comprovativo_pagina, notificar_administradores)
from app import storage

router = APIRouter(
    prefix="/api/paginas/pagamentos",
    tags=["Pagamentos de Páginas Públicas"],
)

BASE_DIR = Path(__file__).resolve().parents[2]
PASTA_COMPROVATIVOS = storage.PASTA_COMPROVATIVOS_PAGINAS

TAMANHO_MAXIMO = 8 * 1024 * 1024

TIPOS_PERMITIDOS = {
    "image/jpeg": (".jpg", b"\xff\xd8\xff"),
    "image/png": (".png", b"\x89PNG\r\n\x1a\n"),
    "image/webp": (".webp", b"RIFF"),
}


def obter_utilizador(token: str, db: Session):
    try:
        dados = validar_token_acesso(token)
        utilizador_id = int(dados.get("sub"))
    except Exception:
        raise HTTPException(status_code=401, detail="Sessão inválida.")

    utilizador = db.query(User).filter(
        User.id == utilizador_id,
        User.ativo == True
    ).first()

    if not utilizador:
        raise HTTPException(status_code=401, detail="Utilizador não encontrado.")

    return utilizador


def obter_configuracao(db: Session):
    config = db.query(ConfiguracaoPagina).first()

    if not config:
        config = ConfiguracaoPagina(
            preco_semanal=5000,
            preco_mensal=15000,
            moeda="Kz",
        )
        db.add(config)
        db.flush()

    return config


def registar_auditoria(
    db: Session,
    pagina_id: int,
    utilizador_id: int,
    acao: str,
    descricao: str,
    resultado: str = "sucesso",
):
    db.add(AuditoriaPagina(
        pagina_id=pagina_id,
        utilizador_id=utilizador_id,
        acao=acao,
        descricao=descricao,
        resultado=resultado,
    ))


def identificar_plano(plano: str, config):
    plano = plano.strip().lower()

    if plano == "semanal":
        return "semanal", float(config.preco_semanal)

    if plano == "mensal":
        return "mensal", float(config.preco_mensal)

    raise HTTPException(
        status_code=400,
        detail="Plano inválido. Escolhe semanal ou mensal."
    )



@router.get("/configuracao")
def consultar_configuracao_publica(
    db: Session = Depends(obter_sessao),
):
    config = obter_configuracao(db)

    # Garante que a configuracao inicial fica guardada.
    db.commit()
    db.refresh(config)

    return {
        "preco_semanal": float(config.preco_semanal or 5000),
        "preco_mensal": float(config.preco_mensal or 15000),
        "moeda": config.moeda or "Kz",
        "banco": config.banco or "",
        "titular": config.titular or "",
        "iban": config.iban or "",
        "instrucoes_pagamento": config.instrucoes_pagamento or "",
    }

@router.post("/comprovativo")
async def enviar_comprovativo(
    plano: str = Form(...),
    ficheiro: UploadFile = File(...),
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    utilizador = obter_utilizador(token, db)

    pagina = db.query(Pagina).filter(
        Pagina.utilizador_id == utilizador.id
    ).first()

    if not pagina:
        raise HTTPException(
            status_code=404,
            detail="Não existe um pedido de transformação desta conta."
        )

    if pagina.estado == "suspensa":
        raise HTTPException(
            status_code=403,
            detail="Esta conta tem a transformação suspensa. Contacta a administração."
        )

    config = obter_configuracao(db)
    plano, valor = identificar_plano(plano, config)

    tipo = (ficheiro.content_type or "").lower()

    if tipo not in TIPOS_PERMITIDOS:
        raise HTTPException(
            status_code=400,
            detail="Formato inválido. Envia uma imagem JPG, PNG ou WEBP."
        )

    conteudo = await ficheiro.read(TAMANHO_MAXIMO + 1)

    if not conteudo:
        raise HTTPException(status_code=400, detail="O ficheiro está vazio.")

    if len(conteudo) > TAMANHO_MAXIMO:
        raise HTTPException(
            status_code=413,
            detail="O comprovativo não pode ultrapassar 8 MB."
        )

    extensao, assinatura = TIPOS_PERMITIDOS[tipo]

    if not conteudo.startswith(assinatura):
        raise HTTPException(
            status_code=400,
            detail="O conteúdo do ficheiro não corresponde ao formato indicado."
        )

    hash_comprovativo = hashlib.sha256(conteudo).hexdigest()

    duplicado = db.query(PagamentoPagina).filter(
        PagamentoPagina.hash_comprovativo == hash_comprovativo
    ).first()

    if duplicado:
        raise HTTPException(
            status_code=409,
            detail="Este comprovativo já foi enviado anteriormente."
        )

    PASTA_COMPROVATIVOS.mkdir(parents=True, exist_ok=True)

    nome_ficheiro = f"{uuid4().hex}{extensao}"
    caminho = PASTA_COMPROVATIVOS / nome_ficheiro

    try:
        caminho.write_bytes(conteudo)

        pagamento = PagamentoPagina(
            pagina_id=pagina.id,
            utilizador_id=utilizador.id,
            plano=plano,
            valor_esperado=valor,
            moeda="Kz",
            comprovativo_url=nome_ficheiro,
            hash_comprovativo=hash_comprovativo,
            estado="pendente_analise",
            resultado_caren="Aguardando análise automática.",
            analisado_por_caren=False,
            confirmado_pelo_adm=False,
        )

        db.add(pagamento)

        assinatura = AssinaturaPagina(
            pagina_id=pagina.id,
            plano=plano,
            valor=valor,
            moeda="Kz",
            estado="pendente",
        )

        db.add(assinatura)

        registar_auditoria(
            db,
            pagina.id,
            utilizador.id,
            "comprovativo_enviado",
            f"Comprovativo enviado para o plano {plano}, valor esperado {valor} Kz.",
            "pendente",
        )

        db.commit()
        db.refresh(pagamento)

        # Avisar o Super ADM imediatamente após receber o comprovativo.
        notificar_administradores(
            db,
            pagamento,
            (
                f"Foi recebido um novo comprovativo para análise. "
                f"O utilizador {utilizador.nome_completo} enviou "
                f"um pagamento de {valor} Kz para o plano {plano}. "
                "A CAREN vai analisar o documento."
            ),
        )
        db.commit()

        # A CAREN analisa o comprovativo após o armazenamento.
        resultado_caren = analisar_comprovativo_pagina(
            db,
            pagamento.id,
            conteudo,
        )

        db.refresh(pagamento)

        return {
            "sucesso": True,
            "mensagem": "Comprovativo recebido. A CAREN irá analisar os dados.",
            "pagamento_id": pagamento.id,
            "estado": pagamento.estado,
            "plano": plano,
            "valor_esperado": valor,
            "moeda": "Kz",
        }

    except Exception:
        db.rollback()

        if caminho.exists():
            caminho.unlink()

        raise HTTPException(
            status_code=500,
            detail="Não foi possível guardar o comprovativo."
        )


@router.get("/historico")
def consultar_historico(
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    utilizador = obter_utilizador(token, db)

    pagina = db.query(Pagina).filter(
        Pagina.utilizador_id == utilizador.id
    ).first()

    if not pagina:
        return {"pagina": None, "pagamentos": []}

    pagamentos = db.query(PagamentoPagina).filter(
        PagamentoPagina.pagina_id == pagina.id
    ).order_by(
        PagamentoPagina.criado_em.desc()
    ).all()

    return {
        "pagina": {
            "id": pagina.id,
            "estado": pagina.estado,
            "data_ativacao": pagina.data_ativacao,
            "data_expiracao": pagina.data_expiracao,
        },
        "pagamentos": [
            {
                "id": p.id,
                "plano": p.plano,
                "valor_esperado": p.valor_esperado,
                "valor_identificado": p.valor_identificado,
                "moeda": p.moeda,
                "estado": p.estado,
                "resultado_caren": p.resultado_caren,
                "motivo_rejeicao": p.motivo_rejeicao,
                "criado_em": p.criado_em,
            }
            for p in pagamentos
        ],
    }


@router.get("/comprovativo/{pagamento_id}")
def consultar_comprovativo(
    pagamento_id: int,
    token: str = Depends(obter_token),
    db: Session = Depends(obter_sessao),
):
    utilizador = obter_utilizador(token, db)

    pagamento = db.query(PagamentoPagina).filter(
        PagamentoPagina.id == pagamento_id
    ).first()

    if not pagamento:
        raise HTTPException(status_code=404, detail="Comprovativo não encontrado.")

    e_administrador = bool(
        utilizador.administrador or utilizador.super_administrador
    )

    if pagamento.utilizador_id != utilizador.id and not e_administrador:
        raise HTTPException(status_code=403, detail="Sem permissão para consultar.")

    caminho = PASTA_COMPROVATIVOS / pagamento.comprovativo_url

    if not caminho.is_file():
        raise HTTPException(status_code=404, detail="Ficheiro não encontrado.")

    return FileResponse(
        caminho,
        media_type="application/octet-stream",
        filename="comprovativo-pagamento"
    )
