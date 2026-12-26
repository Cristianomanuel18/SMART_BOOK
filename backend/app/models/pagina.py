from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    Numeric,
    UniqueConstraint,
)

from app.database.connection import Base, engine


def agora_utc():
    return datetime.now(timezone.utc)


class Pagina(Base):
    __tablename__ = "paginas"

    id = Column(Integer, primary_key=True, index=True)

    utilizador_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )

    nome = Column(String(150), nullable=True)
    descricao = Column(Text, nullable=True)
    categoria = Column(String(100), nullable=True)

    estado = Column(
        String(30),
        nullable=False,
        default="inativa",
        index=True,
    )

    data_ativacao = Column(DateTime(timezone=True), nullable=True)
    data_expiracao = Column(DateTime(timezone=True), nullable=True)

    motivo_suspensao = Column(Text, nullable=True)

    criada_em = Column(
        DateTime(timezone=True),
        default=agora_utc,
        nullable=False,
    )

    atualizada_em = Column(
        DateTime(timezone=True),
        default=agora_utc,
        onupdate=agora_utc,
        nullable=False,
    )


class AssinaturaPagina(Base):
    __tablename__ = "assinaturas_paginas"

    id = Column(Integer, primary_key=True, index=True)

    pagina_id = Column(
        Integer,
        ForeignKey("paginas.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    plano = Column(String(20), nullable=False)

    valor = Column(Numeric(12, 2), nullable=False)

    moeda = Column(String(10), nullable=False, default="Kz")

    estado = Column(
        String(30),
        nullable=False,
        default="pendente",
        index=True,
    )

    inicio = Column(DateTime(timezone=True), nullable=True)
    fim = Column(DateTime(timezone=True), nullable=True)

    pagamento_id = Column(Integer, nullable=True)

    criada_em = Column(
        DateTime(timezone=True),
        default=agora_utc,
        nullable=False,
    )


class PagamentoPagina(Base):
    __tablename__ = "pagamentos_paginas"

    id = Column(Integer, primary_key=True, index=True)

    pagina_id = Column(
        Integer,
        ForeignKey("paginas.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    utilizador_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    plano = Column(String(20), nullable=False)

    valor_esperado = Column(Numeric(12, 2), nullable=False)
    valor_identificado = Column(Numeric(12, 2), nullable=True)

    moeda = Column(String(10), nullable=False, default="Kz")

    comprovativo_url = Column(String(500), nullable=False)

    hash_comprovativo = Column(String(128), nullable=True, index=True)

    referencia_transacao = Column(
        String(150),
        nullable=True,
        unique=True,
    )

    iban_identificado = Column(String(100), nullable=True)
    beneficiario_identificado = Column(String(200), nullable=True)

    data_transferencia = Column(DateTime(timezone=True), nullable=True)

    estado = Column(
        String(30),
        nullable=False,
        default="pendente",
        index=True,
    )

    resultado_caren = Column(Text, nullable=True)
    motivo_rejeicao = Column(Text, nullable=True)

    analisado_por_caren = Column(Boolean, default=False, nullable=False)

    confirmado_pelo_adm = Column(Boolean, default=False, nullable=False)
    confirmado_em = Column(DateTime(timezone=True), nullable=True)

    criado_em = Column(
        DateTime(timezone=True),
        default=agora_utc,
        nullable=False,
    )

    atualizado_em = Column(
        DateTime(timezone=True),
        default=agora_utc,
        onupdate=agora_utc,
        nullable=False,
    )

    __table_args__ = (
        UniqueConstraint(
            "pagina_id",
            "referencia_transacao",
            name="uq_pagina_referencia_transacao",
        ),
    )


class ConfiguracaoPagina(Base):
    __tablename__ = "configuracoes_paginas"

    id = Column(Integer, primary_key=True, index=True)

    preco_semanal = Column(
        Numeric(12, 2),
        nullable=False,
        default=5000,
    )

    preco_mensal = Column(
        Numeric(12, 2),
        nullable=False,
        default=15000,
    )

    moeda = Column(String(10), nullable=False, default="Kz")

    banco = Column(String(150), nullable=True)
    titular = Column(String(200), nullable=True)
    iban = Column(String(100), nullable=True)
    instrucoes_pagamento = Column(Text, nullable=True)

    atualizado_por = Column(Integer, nullable=True)

    atualizado_em = Column(
        DateTime(timezone=True),
        default=agora_utc,
        onupdate=agora_utc,
        nullable=False,
    )


class AuditoriaPagina(Base):
    __tablename__ = "auditoria_paginas"

    id = Column(Integer, primary_key=True, index=True)

    pagina_id = Column(
        Integer,
        ForeignKey("paginas.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    utilizador_id = Column(Integer, nullable=True, index=True)

    administrador_id = Column(Integer, nullable=True)

    acao = Column(String(100), nullable=False)

    descricao = Column(Text, nullable=True)

    resultado = Column(String(50), nullable=True)

    criado_em = Column(
        DateTime(timezone=True),
        default=agora_utc,
        nullable=False,
    )


def criar_tabelas_paginas():
    Base.metadata.create_all(
        bind=engine,
        tables=[
            Pagina.__table__,
            AssinaturaPagina.__table__,
            PagamentoPagina.__table__,
            ConfiguracaoPagina.__table__,
            AuditoriaPagina.__table__,
        ],
    )
