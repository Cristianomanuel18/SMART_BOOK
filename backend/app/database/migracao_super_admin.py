from sqlalchemy import inspect, text
from app.database.connection import engine


def migrar():
    inspector = inspect(engine)

    if "users" not in inspector.get_table_names():
        raise RuntimeError("A tabela users não existe.")

    colunas = {
        coluna["name"]
        for coluna in inspector.get_columns("users")
    }

    with engine.begin() as conexao:

        if "super_administrador" not in colunas:
            conexao.execute(text("""
                ALTER TABLE users
                ADD COLUMN super_administrador
                BOOLEAN NOT NULL DEFAULT 0
            """))
            print("Coluna super_administrador criada.")

        if "permissoes" not in colunas:
            conexao.execute(text("""
                ALTER TABLE users
                ADD COLUMN permissoes
                JSON NOT NULL DEFAULT '[]'
            """))
            print("Coluna permissoes criada.")

    print("MIGRACAO CONCLUIDA COM SUCESSO.")


if __name__ == "__main__":
    migrar()
