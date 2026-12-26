import getpass

from sqlalchemy import select

from app.database.connection import SessionLocal
from app.models import User
from app.security.auth import gerar_hash_password


def criar_super_administrador():

    print("\n======================================")
    print("       SMART BOOK - SUPER ADM")
    print("======================================\n")

    with SessionLocal() as db:

        existente = db.scalar(
            select(User).where(User.super_administrador.is_(True))
        )

        if existente:
            print("Já existe um Super ADM.")
            print("ID:", existente.id)
            print("Username:", existente.username)
            print("Não foi criada outra conta.")
            return

        nome = input("Nome completo: ").strip()
        username = input("Username: ").strip().lower()
        email = input("Email: ").strip().lower()

        if not nome or not username or not email:
            print("ERRO: todos os campos são obrigatórios.")
            return

        if len(username) < 3 or len(username) > 30:
            print("ERRO: o username deve ter entre 3 e 30 caracteres.")
            return

        existente = db.scalar(
            select(User).where(
                (User.username == username) | (User.email == email)
            )
        )

        if existente:
            print("ERRO: este username ou email já está registado.")
            print("Não foi alterada nenhuma conta existente.")
            return

        password = getpass.getpass("Nova palavra-passe: ")
        confirmar = getpass.getpass("Confirmar palavra-passe: ")

        if password != confirmar:
            print("ERRO: as palavras-passe não coincidem.")
            return

        if len(password) < 10:
            print("ERRO: utiliza pelo menos 10 caracteres.")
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

            print("\nSUPER ADM CRIADO COM SUCESSO!")
            print("ID:", utilizador.id)
            print("Nome:", utilizador.nome_completo)
            print("Username:", utilizador.username)
            print("Email:", utilizador.email)
            print("Palavra-passe: protegida.")

        except Exception:
            db.rollback()
            raise


if __name__ == "__main__":
    criar_super_administrador()
