from sqlalchemy import text

from app.database.connection import engine


def proteger_super_admin():

    comandos = [

        """
        CREATE UNIQUE INDEX IF NOT EXISTS
        uq_users_super_administrador
        ON users (super_administrador)
        WHERE super_administrador = 1
        """,

        """
        CREATE TRIGGER IF NOT EXISTS
        proteger_super_admin_delete
        BEFORE DELETE ON users
        WHEN OLD.super_administrador = 1
        BEGIN
            SELECT RAISE(
                ABORT,
                'O Super ADM nao pode ser eliminado.'
            );
        END
        """,

        """
        CREATE TRIGGER IF NOT EXISTS
        proteger_super_admin_update
        BEFORE UPDATE ON users
        WHEN OLD.super_administrador = 1
        AND (
            NEW.super_administrador != 1
            OR NEW.administrador != 1
            OR NEW.ativo != 1
        )
        BEGIN
            SELECT RAISE(
                ABORT,
                'Nao e permitido alterar os privilegios ou suspender o Super ADM.'
            );
        END
        """,

        """
        CREATE TRIGGER IF NOT EXISTS
        validar_novo_super_admin
        BEFORE INSERT ON users
        WHEN NEW.super_administrador = 1
        AND (
            NEW.administrador != 1
            OR NEW.ativo != 1
        )
        BEGIN
            SELECT RAISE(
                ABORT,
                'Um Super ADM deve estar ativo e ser administrador.'
            );
        END
        """
    ]

    with engine.begin() as conexao:
        for comando in comandos:
            conexao.execute(text(comando))

    print("\nPROTECAO DO SUPER ADM INSTALADA.")
    print(" - Impede eliminacao.")
    print(" - Impede suspensao.")
    print(" - Impede despromocao.")
    print(" - Impede a criacao de um segundo Super ADM.")


if __name__ == "__main__":
    proteger_super_admin()
