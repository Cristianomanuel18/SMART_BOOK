from sqlalchemy import inspect, text
from app.database.connection import engine


def migrar():
    dialecto = engine.dialect.name

    if dialecto not in ("postgresql", "sqlite"):
        raise RuntimeError(f"Base de dados não suportada: {dialecto}")

    inspector = inspect(engine)

    if "users" not in inspector.get_table_names():
        raise RuntimeError("A tabela users não existe.")

    colunas = {
        coluna["name"]
        for coluna in inspector.get_columns("users")
    }

    with engine.begin() as conexao:

        if "super_administrador" not in colunas:
            if dialecto == "postgresql":
                conexao.execute(text("""
                    ALTER TABLE users
                    ADD COLUMN IF NOT EXISTS super_administrador
                    BOOLEAN NOT NULL DEFAULT FALSE
                """))
            else:
                conexao.execute(text("""
                    ALTER TABLE users
                    ADD COLUMN super_administrador
                    BOOLEAN NOT NULL DEFAULT 0
                """))

            print("Coluna super_administrador criada.")
        else:
            print("Coluna super_administrador já existe.")

        if "permissoes" not in colunas:
            if dialecto == "postgresql":
                conexao.execute(text("""
                    ALTER TABLE users
                    ADD COLUMN IF NOT EXISTS permissoes
                    JSON NOT NULL DEFAULT '[]'::json
                """))
            else:
                conexao.execute(text("""
                    ALTER TABLE users
                    ADD COLUMN permissoes
                    JSON NOT NULL DEFAULT '[]'
                """))

            print("Coluna permissoes criada.")
        else:
            print("Coluna permissoes já existe.")

    print("\nMIGRACAO CONCLUIDA COM SUCESSO.")
    print("Base de dados:", dialecto)


if __name__ == "__main__":
    migrar()
