from datetime import UTC, datetime

from sqlalchemy import (
    Boolean, DateTime, ForeignKey, Integer, String, Text
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.connection import Base


class ProdutoMercado(Base):
    __tablename__ = "mercado_produtos"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    vendedor_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"), nullable=False, index=True
    )

    titulo: Mapped[str] = mapped_column(String(150), nullable=False)
    descricao: Mapped[str] = mapped_column(Text, default="", nullable=False)
    preco: Mapped[int] = mapped_column(Integer, nullable=False)
    categoria: Mapped[str] = mapped_column(String(60), nullable=False)
    localizacao: Mapped[str] = mapped_column(String(120), nullable=False)
    estado_produto: Mapped[str] = mapped_column(String(30), default="Novo")
    estado_venda: Mapped[str] = mapped_column(
        String(20), default="Disponível", nullable=False
    )

    estilo_foto: Mapped[str] = mapped_column(
        String(30), default="original", nullable=False
    )

    criado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )

    atualizado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
        nullable=False,
    )


class FotoProdutoMercado(Base):
    __tablename__ = "mercado_fotos"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    produto_id: Mapped[int] = mapped_column(
        ForeignKey("mercado_produtos.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    caminho: Mapped[str] = mapped_column(String(500), nullable=False)


class ComentarioMercado(Base):
    __tablename__ = "mercado_comentarios"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    produto_id: Mapped[int] = mapped_column(
        ForeignKey("mercado_produtos.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    utilizador_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"), nullable=False
    )
    texto: Mapped[str] = mapped_column(Text, nullable=False)
    criado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )


class MensagemMercado(Base):
    __tablename__ = "mercado_mensagens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    produto_id: Mapped[int] = mapped_column(
        ForeignKey("mercado_produtos.id"), nullable=False, index=True
    )
    comprador_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"), nullable=False, index=True
    )
    vendedor_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"), nullable=False, index=True
    )
    remetente_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"), nullable=False
    )
    texto: Mapped[str] = mapped_column(Text, nullable=False)
    lida: Mapped[bool] = mapped_column(Boolean, default=False)
    criado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )
