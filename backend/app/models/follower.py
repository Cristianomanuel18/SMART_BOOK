from datetime import UTC, datetime

from app.database.connection import Base

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    UniqueConstraint,
)

from sqlalchemy.orm import Mapped, mapped_column


class Seguidor(Base):
    __tablename__ = "seguidores"

    __table_args__ = (
        UniqueConstraint(
            "seguidor_id",
            "seguido_id",
            name="uq_seguidor_par",
        ),
        CheckConstraint(
            "seguidor_id <> seguido_id",
            name="ck_nao_seguir_a_si_proprio",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        index=True,
    )

    seguidor_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    seguido_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    data_criacao: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )