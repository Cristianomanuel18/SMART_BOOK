import os
import re
from sqlalchemy import select
from app.database.connection import SessionLocal
from app.models.user import User
from app.security.auth import gerar_hash_password


def criar_primeiro_super_admin():
    nome = os.getenv("SMARTBOOK_ADMIN_NAME", "").strip()
    username = os.getenv("SMARTBOOK_ADMIN_USERNAME", "").strip().lower()
    email = os.getenv("SMARTBOOK_ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("SMARTBOOK_ADMIN_PASSWORD", "")
    password_hash = os.getenv("SMARTBOOK_ADMIN_PASSWORD_HASH", "").strip()

    if not email:
        print("SUPER ADM: email de inicializacao nao configurado.")
        return

    # Aceitar apenas hashes Argon2, nunca texto simples.
    if password_hash:
        if not password_hash.startswith("$argon2"):
            raise RuntimeError(
                "SUPER ADM: PASSWORD_HASH nao e um hash Argon2 valido."
            )
    elif password:
        if len(password) < 10:
            raise RuntimeError(
                "SUPER ADM: palavra-passe deve ter pelo menos 10 caracteres."
            )
        password_hash = gerar_hash_password(password)
    else:
        print(
            "SUPER ADM: configure SMARTBOOK_ADMIN_PASSWORD_HASH "
            "ou SMARTBOOK_ADMIN_PASSWORD."
        )
        return

    if not username:
        username = re.sub(
            r"[^a-z0-9_]",
            "",
            email.split("@")[0].lower()
        )[:30]

    if not nome:
        nome = "Super Administrador"

    if not username:
        raise RuntimeError("SUPER ADM: username invalido.")

    with SessionLocal() as db:
        existente_super = db.scalar(
            select(User).where(User.super_administrador.is_(True))
        )

        if existente_super:
            print(
                "SUPER ADM: ja existe um Super ADM. "
                "Nenhuma conta foi alterada."
            )
            return

        utilizador = db.scalar(
            select(User).where(User.email == email)
        )

        conflito_username = db.scalar(
            select(User).where(
                User.username == username,
                User.email != email
            )
        )

        if conflito_username:
            raise RuntimeError(
                "SUPER ADM: username ja pertence a outra conta."
            )

        try:
            if utilizador:
                utilizador.administrador = True
                utilizador.super_administrador = True
                utilizador.ativo = True
                utilizador.permissoes = ["*"]
                utilizador.password_hash = password_hash

                print("SUPER ADM: conta existente promovida.")
            else:
                utilizador = User(
                    nome_completo=nome,
                    username=username,
                    email=email,
                    password_hash=password_hash,
                    ativo=True,
                    administrador=True,
                    super_administrador=True,
                    permissoes=["*"],
                )
                db.add(utilizador)

                print("SUPER ADM: nova conta preparada.")

            db.commit()
            db.refresh(utilizador)

            print("========================================")
            print("SUPER ADM CONFIRMADO")
            print("ID:", utilizador.id)
            print("Email:", utilizador.email)
            print("Username:", utilizador.username)
            print("Ativo:", utilizador.ativo)
            print("Administrador:", utilizador.administrador)
            print("Super ADM:", utilizador.super_administrador)
            print("========================================")

        except Exception:
            db.rollback()
            raise
