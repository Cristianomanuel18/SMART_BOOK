import os
from sqlalchemy import select
from app.database.connection import SessionLocal
from app.models.user import User
from app.security.auth import gerar_hash_password


def criar_primeiro_super_admin():
    nome = os.getenv("SMARTBOOK_ADMIN_NAME", "").strip()
    username = os.getenv("SMARTBOOK_ADMIN_USERNAME", "").strip().lower()
    email = os.getenv("SMARTBOOK_ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("SMARTBOOK_ADMIN_PASSWORD", "")

    if not all([nome, username, email, password]):
        print("SUPER ADM: variaveis de inicializacao nao configuradas.")
        return

    if len(password) < 10:
        raise RuntimeError(
            "A palavra-passe inicial do Super ADM deve ter pelo menos 10 caracteres."
        )

    with SessionLocal() as db:
        existente = db.scalar(
            select(User).where(User.super_administrador.is_(True))
        )

        if existente:
            print(
                "SUPER ADM: ja existe. "
                "Nao foi criada nenhuma outra conta."
            )
            return

        conflito = db.scalar(
            select(User).where(
                (User.email == email) |
                (User.username == username)
            )
        )

        if conflito:
            print(
                "SUPER ADM: conflito de email ou username. "
                "Nenhuma conta foi alterada."
            )
            return

        utilizador = User(
            nome_completo=nome,
            username=username,
            email=email,
            password_hash=gerar_hash_password(password),
            ativo=True,
            administrador=True,
            super_administrador=True,
            permissoes=["*"],
        )

        try:
            db.add(utilizador)
            db.commit()
            db.refresh(utilizador)

            print("========================================")
            print("PRIMEIRO SUPER ADM CRIADO COM SUCESSO")
            print("ID:", utilizador.id)
            print("Username:", utilizador.username)
            print("Email:", utilizador.email)
            print("Administrador:", utilizador.administrador)
            print("Super ADM:", utilizador.super_administrador)
            print("========================================")

        except Exception:
            db.rollback()
            raise
