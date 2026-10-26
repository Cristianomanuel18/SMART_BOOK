from datetime import UTC, datetime

from app.database.connection import Base

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)

from sqlalchemy.orm import Mapped, mapped_column


class Story(Base):
    __tablename__ = "stories"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        index=True,
    )

    utilizador_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    media_url: Mapped[str] = mapped_column(
        String(500),
        nullable=False,
    )

    tipo: Mapped[str] = mapped_column(
        String(10),
        nullable=False,
        default="imagem",
    )

    texto: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    criado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )

    expira_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        index=True,
    )


class VisualizacaoStory(Base):
    __tablename__ = "story_visualizacoes"

    __table_args__ = (
        UniqueConstraint(
            "story_id",
            "utilizador_id",
            name="uq_story_visualizador",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    story_id: Mapped[int] = mapped_column(
        ForeignKey(
            "stories.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    utilizador_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    visto_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )