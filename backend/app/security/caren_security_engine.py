from datetime import datetime, timedelta
from collections import defaultdict

from sqlalchemy import (
    Column,
    Integer,
    String,
    DateTime,
    Text,
    Index,
)

from app.database.connection import Base, SessionLocal, engine
from app.security.caren_monitorizacao import CarenIncidente


class CarenAvaliacaoAmeaca(Base):
    __tablename__ = "caren_avaliacoes_ameacas"

    id = Column(Integer, primary_key=True, index=True)
    origem_hash = Column(String(128), nullable=True, index=True)
    nivel = Column(String(30), nullable=False)
    total_eventos = Column(Integer, nullable=False, default=0)
    descricao = Column(Text, nullable=False)
    recomendacao = Column(Text, nullable=False)
    criado_em = Column(DateTime, default=datetime.utcnow, nullable=False)


Index(
    "idx_caren_ameacas_data",
    CarenAvaliacaoAmeaca.criado_em,
)


def criar_tabela_security_engine():
    Base.metadata.create_all(
        bind=engine,
        tables=[CarenAvaliacaoAmeaca.__table__],
    )


def classificar_ameaca(total, codigos):
    quantidade_403 = codigos.get(403, 0)
    quantidade_401 = codigos.get(401, 0)

    if total >= 30 or quantidade_403 >= 15:
        return (
            "CRITICO",
            "Concentração muito elevada de pedidos não autorizados.",
            "Investigar imediatamente a origem e considerar medidas de contenção autorizadas.",
        )

    if total >= 15 or quantidade_403 >= 8:
        return (
            "ALTO",
            "Atividade suspeita repetida detetada.",
            "Verificar os registos, a origem e os recursos acedidos.",
        )

    if total >= 8 or quantidade_401 >= 6:
        return (
            "MEDIO",
            "Possível tentativa repetida de autenticação ou acesso.",
            "Monitorizar a origem e verificar se existe comportamento abusivo.",
        )

    return (
        "BAIXO",
        "Atividade isolada ou de baixa intensidade.",
        "Manter monitorização normal.",
    )


def analisar_ameacas(janela_minutos=15):
    janela_minutos = max(1, min(int(janela_minutos), 1440))

    db = SessionLocal()

    try:
        agora = datetime.utcnow()
        inicio = agora - timedelta(minutes=janela_minutos)

        incidentes = (
            db.query(CarenIncidente)
            .filter(CarenIncidente.criado_em >= inicio)
            .all()
        )

        origens = defaultdict(list)

        for incidente in incidentes:
            origem = incidente.origem_hash or "origem_desconhecida"
            origens[origem].append(incidente)

        avaliacoes = []

        for origem, eventos in origens.items():
            codigos = defaultdict(int)

            for evento in eventos:
                if evento.codigo_http is not None:
                    codigos[int(evento.codigo_http)] += 1

            nivel, descricao, recomendacao = classificar_ameaca(
                len(eventos),
                codigos,
            )

            avaliacao = {
                "origem_hash": origem,
                "nivel": nivel,
                "total_eventos": len(eventos),
                "descricao": descricao,
                "recomendacao": recomendacao,
            }

            db.add(
                CarenAvaliacaoAmeaca(
                    origem_hash=origem,
                    nivel=nivel,
                    total_eventos=len(eventos),
                    descricao=descricao,
                    recomendacao=recomendacao,
                    criado_em=agora,
                )
            )

            avaliacoes.append(avaliacao)

        db.commit()

        prioridade = {
            "CRITICO": 4,
            "ALTO": 3,
            "MEDIO": 2,
            "BAIXO": 1,
        }

        avaliacoes.sort(
            key=lambda item: prioridade[item["nivel"]],
            reverse=True,
        )

        return {
            "motor": "CAREN SECURITY ENGINE",
            "estado": "ATIVO",
            "janela_minutos": janela_minutos,
            "total_incidentes_analisados": len(incidentes),
            "origens_analisadas": len(origens),
            "ameacas": avaliacoes,
            "analisado_em": agora.isoformat(),
        }

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


def consultar_historico_ameacas(limite=50):
    limite = max(1, min(int(limite), 200))

    db = SessionLocal()

    try:
        resultados = (
            db.query(CarenAvaliacaoAmeaca)
            .order_by(CarenAvaliacaoAmeaca.criado_em.desc())
            .limit(limite)
            .all()
        )

        return [
            {
                "id": item.id,
                "origem_hash": item.origem_hash,
                "nivel": item.nivel,
                "total_eventos": item.total_eventos,
                "descricao": item.descricao,
                "recomendacao": item.recomendacao,
                "criado_em": item.criado_em.isoformat(),
            }
            for item in resultados
        ]

    finally:
        db.close()
