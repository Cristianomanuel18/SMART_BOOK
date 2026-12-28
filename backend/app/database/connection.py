import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker

ROOT_DIR = Path(__file__).resolve().parents[3]
load_dotenv(ROOT_DIR / ".env", override=False)

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()

if not DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL nao encontrada. Configure o PostgreSQL no ficheiro .env."
    )

DATABASE_URL = DATABASE_URL.replace(
    "postgres://", "postgresql+psycopg://", 1
).replace(
    "postgresql://", "postgresql+psycopg://", 1
)

url = make_url(DATABASE_URL)

if url.get_backend_name() != "postgresql":
    raise RuntimeError(
        "A base de dados configurada nao e PostgreSQL. "
        "O SMART BOOK foi configurado para utilizar PostgreSQL."
    )

engine = create_engine(
    url,
    pool_pre_ping=True,
    pool_recycle=900,
    pool_size=3,
    max_overflow=2,
    pool_timeout=20,
    connect_args={"connect_timeout": 10},
)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)

class Base(DeclarativeBase):
    pass

def obter_sessao():
    sessao = SessionLocal()
    try:
        yield sessao
    except Exception:
        sessao.rollback()
        raise
    finally:
        sessao.close()

get_db = obter_sessao
