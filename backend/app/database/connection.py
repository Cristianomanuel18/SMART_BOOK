import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker


# ============================================================
# CONFIGURAÇÃO PRINCIPAL
# ============================================================

ROOT_DIR = Path(__file__).resolve().parents[3]

load_dotenv(ROOT_DIR / ".env")

# ============================================================
# BASE DE DADOS SQLITE
# ============================================================

DATA_DIR = ROOT_DIR / "backend" / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = DATA_DIR / "smart_book.db"

# Permite definir outra localização através do ambiente.
SQLITE_DATABASE_URL = os.getenv("SMART_BOOK_DATABASE_URL")

if SQLITE_DATABASE_URL:
    DATABASE_URL = make_url(SQLITE_DATABASE_URL)

    if DATABASE_URL.get_backend_name() != "sqlite":
        raise RuntimeError(
            "SMART_BOOK_DATABASE_URL deve utilizar SQLite."
        )
else:
    DATABASE_URL = f"sqlite:///{DB_PATH.as_posix()}"


# ============================================================
# MOTOR DE LIGAÇÃO
# ============================================================

engine = create_engine(
    DATABASE_URL,
    connect_args={
        "check_same_thread": False,
        "timeout": 30,
    },
    pool_pre_ping=True,
)


# ============================================================
# CONFIGURAÇÕES SQLITE EM CADA LIGAÇÃO
# ============================================================

@event.listens_for(engine, "connect")
def configurar_sqlite(dbapi_connection, connection_record):

    cursor = dbapi_connection.cursor()

    cursor.execute("PRAGMA foreign_keys = ON")
    cursor.execute("PRAGMA busy_timeout = 30000")
    cursor.execute("PRAGMA synchronous = NORMAL")
    cursor.execute("PRAGMA journal_mode = WAL")

    cursor.close()


# ============================================================
# SESSÕES SQLALCHEMY
# ============================================================

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)


# ============================================================
# CLASSE BASE DOS MODELOS
# ============================================================

class Base(DeclarativeBase):
    pass


# ============================================================
# DEPENDÊNCIA PARA AS ROTAS FASTAPI
# ============================================================

def obter_sessao():

    sessao = SessionLocal()

    try:
        yield sessao

    except Exception:
        sessao.rollback()
        raise

    finally:
        sessao.close()


# Compatibilidade com módulos antigos.
get_db = obter_sessao
