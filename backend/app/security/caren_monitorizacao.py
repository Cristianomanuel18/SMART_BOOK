import hashlib
import ipaddress
import logging
import threading
import time

from datetime import datetime, timedelta

from sqlalchemy import (
    case,
    Boolean,
    DateTime,
    Integer,
    String,
    Text,
    select,
    func,
)

from sqlalchemy.orm import Mapped, mapped_column
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from app.database.connection import Base, SessionLocal, engine


logger = logging.getLogger("caren.security")

# ============================================================
# CONFIGURACAO
# ============================================================

CAREN_JANELA_ANALISE = 5
CAREN_INTERVALO_ANALISE = 60
CAREN_LIMITE_BLOQUEIO = 30
CAREN_LIMITE_403 = 15
CAREN_DURACAO_BLOQUEIO = 900

_caren_worker_thread = None
_caren_worker_stop = threading.Event()

# Cache curta para reduzir consultas repetidas ao PostgreSQL.
_caren_bloqueios_cache = {}
_caren_bloqueios_cache_lock = threading.Lock()
CAREN_CACHE_BLOQUEIOS_SEGUNDOS = 5



# ============================================================
# INCIDENTES
# ============================================================

class CarenIncidente(Base):
    __tablename__ = "caren_incidentes"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )

    categoria: Mapped[str] = mapped_column(
        String(80), nullable=False
    )

    gravidade: Mapped[str] = mapped_column(
        String(30), nullable=False, default="baixa"
    )

    metodo: Mapped[str] = mapped_column(
        String(12), nullable=False
    )

    caminho: Mapped[str] = mapped_column(
        String(300), nullable=False
    )

    codigo_http: Mapped[int] = mapped_column(
        Integer, nullable=False
    )

    origem_hash: Mapped[str] = mapped_column(
        String(64), nullable=False, index=True
    )

    descricao: Mapped[str] = mapped_column(
        Text, nullable=False
    )

    resolvido: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )

    criado_em: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )

    resolvido_em: Mapped[datetime | None] = mapped_column(
        DateTime, nullable=True
    )


# ============================================================
# BLOQUEIOS AUTOMATICOS PERSISTENTES
# ============================================================

class CarenBloqueioAutomatico(Base):
    __tablename__ = "caren_bloqueios_automaticos"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )

    origem_hash: Mapped[str] = mapped_column(
        String(64), unique=True, index=True, nullable=False
    )

    motivo: Mapped[str] = mapped_column(
        Text, nullable=False
    )

    nivel: Mapped[str] = mapped_column(
        String(20), nullable=False
    )

    total_eventos: Mapped[int] = mapped_column(
        Integer, nullable=False
    )

    criado_em: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )

    expira_em: Mapped[datetime] = mapped_column(
        DateTime, nullable=False
    )

    ativo: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )


# ============================================================
# ESTADO DA CAREN
# ============================================================

class CarenEstadoAutomatico(Base):
    __tablename__ = "caren_estado_automatico"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True
    )

    analise_automatica: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )

    bloqueio_automatico: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )

    ultima_analise: Mapped[datetime | None] = mapped_column(
        DateTime, nullable=True
    )

    incidentes_analisados: Mapped[int] = mapped_column(
        Integer, default=0, nullable=False
    )

    ameacas_identificadas: Mapped[int] = mapped_column(
        Integer, default=0, nullable=False
    )


def criar_tabela_incidentes():
    Base.metadata.create_all(
        bind=engine,
        tables=[
            CarenIncidente.__table__,
            CarenBloqueioAutomatico.__table__,
            CarenEstadoAutomatico.__table__,
        ],
    )

    with SessionLocal() as db:
        estado = db.get(CarenEstadoAutomatico, 1)

        if estado is None:
            db.add(
                CarenEstadoAutomatico(
                    id=1,
                    analise_automatica=True,
                    bloqueio_automatico=True,
                )
            )
            db.commit()


# ============================================================
# IDENTIFICACAO DE ORIGENS
# ============================================================

def caren_hash_origem(origem: str) -> str:
    return hashlib.sha256(
        origem.encode("utf-8")
    ).hexdigest()


def caren_ip_publico(origem: str) -> bool:
    try:
        ip = ipaddress.ip_address(origem)

        return (
            ip.is_global
            and not ip.is_private
            and not ip.is_loopback
            and not ip.is_reserved
            and not ip.is_multicast
        )

    except ValueError:
        return False


# ============================================================
# REGISTO DE INCIDENTES
# ============================================================

def registar_incidente(
    metodo: str,
    caminho: str,
    codigo: int,
    origem: str,
):
    try:
        origem_hash = caren_hash_origem(origem)
        agora = datetime.utcnow()

        limite = agora - timedelta(minutes=10)

        with SessionLocal() as db:
            repeticoes = db.scalar(
                select(func.count(CarenIncidente.id)).where(
                    CarenIncidente.origem_hash == origem_hash,
                    CarenIncidente.criado_em >= limite,
                    CarenIncidente.resolvido.is_(False),
                )
            ) or 0

            if repeticoes >= 9:
                gravidade = "critica"
            elif repeticoes >= 4:
                gravidade = "alta"
            else:
                gravidade = "baixa"

            incidente = CarenIncidente(
                categoria=(
                    "autenticacao"
                    if codigo == 401
                    else "autorizacao"
                ),
                gravidade=gravidade,
                metodo=metodo[:12],
                caminho=caminho[:300],
                codigo_http=codigo,
                origem_hash=origem_hash,
                descricao=(
                    f"Pedido recusado pela aplicação. "
                    f"Código HTTP {codigo}."
                ),
                resolvido=False,
            )

            db.add(incidente)
            db.commit()

    except Exception:
        logger.exception(
            "Não foi possível registar incidente CAREN."
        )


# ============================================================
# CONSULTA DE BLOQUEIOS
# ============================================================

def caren_origem_bloqueada(origem_hash: str) -> bool:
    agora_monotonic = time.monotonic()

    with _caren_bloqueios_cache_lock:
        entrada = _caren_bloqueios_cache.get(origem_hash)

        if entrada is not None:
            expira_cache, bloqueada = entrada
            if agora_monotonic < expira_cache:
                return bloqueada

    agora = datetime.utcnow()

    try:
        with SessionLocal() as db:
            bloqueio = db.scalar(
                select(CarenBloqueioAutomatico).where(
                    CarenBloqueioAutomatico.origem_hash == origem_hash,
                    CarenBloqueioAutomatico.ativo.is_(True),
                    CarenBloqueioAutomatico.expira_em > agora,
                )
            )
            resultado = bloqueio is not None

        with _caren_bloqueios_cache_lock:
            if len(_caren_bloqueios_cache) >= 5000:
                expiradas = [
                    chave
                    for chave, valor in _caren_bloqueios_cache.items()
                    if valor[0] <= time.monotonic()
                ]
                for chave in expiradas:
                    _caren_bloqueios_cache.pop(chave, None)

                if len(_caren_bloqueios_cache) >= 5000:
                    _caren_bloqueios_cache.clear()

            _caren_bloqueios_cache[origem_hash] = (
                time.monotonic() + CAREN_CACHE_BLOQUEIOS_SEGUNDOS,
                resultado,
            )

        return resultado

    except Exception:
        logger.exception("Erro ao consultar bloqueios CAREN.")
        return False
# ============================================================
# ANALISE AUTOMATICA E DECISAO DE BLOQUEIO
# ============================================================

def caren_analisar_automaticamente():
    agora = datetime.utcnow()
    limite = agora - timedelta(
        minutes=CAREN_JANELA_ANALISE
    )

    total_analisado = 0
    ameacas = 0
    bloqueios_novos = 0

    with SessionLocal() as db:

        estado = db.get(CarenEstadoAutomatico, 1)

        if estado is None:
            return

        if not estado.analise_automatica:
            return

        incidentes = db.execute(
            select(
                CarenIncidente.origem_hash,
                func.count(CarenIncidente.id),
                func.sum(
                    case(
                        (CarenIncidente.codigo_http == 403, 1),
                        else_=0,
                    )
                ),
            )
            .where(
                CarenIncidente.criado_em >= limite,
                CarenIncidente.resolvido.is_(False),
            )
            .group_by(CarenIncidente.origem_hash)
        ).all()

        for origem_hash, total, total_403 in incidentes:

            total = int(total or 0)
            total_403 = int(total_403 or 0)

            total_analisado += total

            if total >= CAREN_LIMITE_BLOQUEIO or total_403 >= CAREN_LIMITE_403:
                ameacas += 1

                existente = db.scalar(
                    select(CarenBloqueioAutomatico).where(
                        CarenBloqueioAutomatico.origem_hash == origem_hash,
                        CarenBloqueioAutomatico.ativo.is_(True),
                        CarenBloqueioAutomatico.expira_em > agora,
                    )
                )

                if existente is None:

                    if estado.bloqueio_automatico:
                        db.add(
                            CarenBloqueioAutomatico(
                                origem_hash=origem_hash,
                                motivo=(
                                    "Limite elevado de pedidos "
                                    "recusados numa janela de "
                                    f"{CAREN_JANELA_ANALISE} minutos."
                                ),
                                nivel="CRITICO",
                                total_eventos=total,
                                criado_em=agora,
                                expira_em=(
                                    agora + timedelta(
                                        seconds=CAREN_DURACAO_BLOQUEIO
                                    )
                                ),
                                ativo=True,
                            )
                        )

                        bloqueios_novos += 1

        estado.ultima_analise = agora
        estado.incidentes_analisados = total_analisado
        estado.ameacas_identificadas = ameacas

        # Desativar bloqueios expirados.
        expirados = db.scalars(
            select(CarenBloqueioAutomatico).where(
                CarenBloqueioAutomatico.ativo.is_(True),
                CarenBloqueioAutomatico.expira_em <= agora,
            )
        ).all()

        for bloqueio in expirados:
            bloqueio.ativo = False

        db.commit()

    logger.warning(
        "CAREN: análise automática concluída. "
        "Incidentes=%s, ameaças=%s, novos bloqueios=%s",
        total_analisado,
        ameacas,
        bloqueios_novos,
    )


# ============================================================
# WORKER AUTOMATICO
# ============================================================

def caren_processar_expiracoes_paginas():
    """
    Processa as expirações das Páginas Públicas
    utilizando o worker CAREN já existente.
    """
    try:
        from app.models.pagina import criar_tabelas_paginas
        from app.services.paginas_expiracao import (
            processar_expiracoes_paginas,
        )

        # Inicializar as tabelas apenas uma vez.
        global _caren_paginas_inicializadas

        if not _caren_paginas_inicializadas:
            criar_tabelas_paginas()
            _caren_paginas_inicializadas = True

        with SessionLocal() as db:
            resultado = processar_expiracoes_paginas(db)

        total = resultado.get("processadas", 0)

        if total:
            logger.warning(
                "CAREN: %s Página(s) Pública(s) revertida(s) para Normal.",
                total,
            )

    except Exception:
        logger.exception(
            "CAREN: erro ao processar expirações das Páginas Públicas."
        )


_caren_paginas_inicializadas = False

def _caren_worker():
    while not _caren_worker_stop.is_set():

        try:
            caren_analisar_automaticamente()
            caren_processar_expiracoes_paginas()

        except Exception:
            logger.exception(
                "Erro durante a análise automática CAREN."
            )

        _caren_worker_stop.wait(
            CAREN_INTERVALO_ANALISE
        )


def iniciar_caren_automaticamente():
    global _caren_worker_thread

    criar_tabela_incidentes()

    if (
        _caren_worker_thread is not None
        and _caren_worker_thread.is_alive()
    ):
        return

    _caren_worker_stop.clear()

    _caren_worker_thread = threading.Thread(
        target=_caren_worker,
        name="CAREN-Autonomous-Security",
        daemon=True,
    )

    _caren_worker_thread.start()

    logger.warning(
        "CAREN: análise e proteção automáticas iniciadas."
    )


def parar_caren_automaticamente():
    _caren_worker_stop.set()


# ============================================================
# MIDDLEWARE DE PROTECAO
# ============================================================

class CarenMonitorizacaoMiddleware(BaseHTTPMiddleware):

    async def dispatch(self, request, call_next):

        caminho = request.url.path

        cliente = request.client

        origem = (
            cliente.host
            if cliente
            else "origem_desconhecida"
        )

        origem_hash = caren_hash_origem(origem)

        # Não bloquear endereços locais nem IPs privados.
        if caren_ip_publico(origem):

            if caren_origem_bloqueada(origem_hash):

                return JSONResponse(
                    status_code=429,
                    content={
                        "detail": (
                            "Acesso temporariamente bloqueado "
                            "pela proteção automática da CAREN."
                        ),
                        "codigo": "CAREN_AUTO_BLOCK",
                    },
                    headers={
                        "Retry-After": str(
                            CAREN_DURACAO_BLOQUEIO
                        )
                    },
                )

        resposta = await call_next(request)

        if (
            caminho.startswith("/api/")
            and not caminho.startswith("/api/health")
            and resposta.status_code in (401, 403)
        ):

            registar_incidente(
                metodo=request.method,
                caminho=caminho,
                codigo=resposta.status_code,
                origem=origem,
            )

        return resposta


# ============================================================
# PROTECAO DE LOGIN
# ============================================================

import time
from collections import defaultdict, deque


CAREN_LOGIN_LIMITE = 8
CAREN_LOGIN_JANELA = 300
CAREN_LOGIN_BLOQUEIO = 600

_caren_tentativas = defaultdict(deque)
_caren_bloqueios = {}
_caren_lock = threading.Lock()


def _caren_chave_login(origem: str, identificador: str) -> str:

    dados = (
        origem.strip().lower()
        + "|"
        + identificador.strip().lower()
    )

    return hashlib.sha256(
        dados.encode("utf-8")
    ).hexdigest()


def verificar_limite_login(
    origem: str,
    identificador: str,
) -> bool:

    chave = _caren_chave_login(
        origem,
        identificador,
    )

    agora = time.monotonic()

    with _caren_lock:

        bloqueio = _caren_bloqueios.get(chave)

        if bloqueio and agora < bloqueio:
            return False

        if bloqueio:
            _caren_bloqueios.pop(chave, None)
            _caren_tentativas.pop(chave, None)

        tentativas = _caren_tentativas[chave]

        while (
            tentativas
            and agora - tentativas[0] > CAREN_LOGIN_JANELA
        ):
            tentativas.popleft()

        return len(tentativas) < CAREN_LOGIN_LIMITE


def registar_falha_login(
    origem: str,
    identificador: str,
) -> bool:

    chave = _caren_chave_login(
        origem,
        identificador,
    )

    agora = time.monotonic()
    atingiu_limite = False

    with _caren_lock:

        tentativas = _caren_tentativas[chave]

        while (
            tentativas
            and agora - tentativas[0] > CAREN_LOGIN_JANELA
        ):
            tentativas.popleft()

        tentativas.append(agora)

        if len(tentativas) >= CAREN_LOGIN_LIMITE:

            _caren_bloqueios[chave] = (
                agora + CAREN_LOGIN_BLOQUEIO
            )

            atingiu_limite = True

    if atingiu_limite:

        try:
            with SessionLocal() as db:

                incidente = CarenIncidente(
                    categoria="tentativas_repetidas_login",
                    gravidade="alta",
                    metodo="POST",
                    caminho="/api/auth/login",
                    codigo_http=429,
                    origem_hash=caren_hash_origem(origem),
                    descricao=(
                        "Limite de tentativas falhadas atingido. "
                        "Foi aplicado um bloqueio temporário "
                        "à combinação de origem e identificador."
                    ),
                    resolvido=False,
                )

                db.add(incidente)
                db.commit()

        except Exception:
            logger.exception(
                "Erro ao registar bloqueio de login."
            )

    return atingiu_limite


def limpar_falhas_login(
    origem: str,
    identificador: str,
):

    chave = _caren_chave_login(
        origem,
        identificador,
    )

    with _caren_lock:
        _caren_tentativas.pop(chave, None)
        _caren_bloqueios.pop(chave, None)
