from sqlalchemy import inspect, text

from app.database.connection import engine


def migrar_imagem_posts():
    """
    Adiciona imagem_url à tabela posts, caso ainda não exista.
    Preserva todos os registos existentes.
    """
    with engine.begin() as conexao:
        inspector = inspect(conexao)

        if not inspector.has_table("posts"):
            raise RuntimeError(
                "A tabela posts não existe. Migração não executada."
            )

        colunas = {
            coluna["name"]
            for coluna in inspector.get_columns("posts")
        }

        if "imagem_url" not in colunas:
            conexao.execute(
                text(
                    "ALTER TABLE posts "
                    "ADD COLUMN IF NOT EXISTS imagem_url VARCHAR(500)"
                )
            )
            print("MIGRAÇÃO: coluna posts.imagem_url adicionada.")
        else:
            print("MIGRAÇÃO: posts.imagem_url já existe.")

    colunas_finais = {
        coluna["name"]
        for coluna in inspect(engine).get_columns("posts")
    }

    if "imagem_url" not in colunas_finais:
        raise RuntimeError(
            "Falha ao confirmar a coluna posts.imagem_url."
        )

    print("OK: estrutura da tabela posts validada.")
