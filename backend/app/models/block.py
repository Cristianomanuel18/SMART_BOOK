from datetime import UTC, datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database.connection import Base


class Bloqueio(Base):
    __tablename__ = "bloqueios"
    __table_args__ = (
        UniqueConstraint("bloqueador_id", "bloqueado_id", name="uq_bloqueio_utilizadores"),
        CheckConstraint("bloqueador_id != bloqueado_id", name="ck_bloqueio_sem_auto"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    bloqueador_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    bloqueado_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    data_criacao: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
