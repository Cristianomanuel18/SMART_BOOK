from pathlib import Path
import re

p = Path("ModulosSociais.jsx")
codigo = p.read_text(encoding="utf-8")

# 1. Importar o Estúdio sem duplicar o import.
if 'import EstudioVideos from "./EstudioVideos";' not in codigo:
    marcador = 'import "./modulos-novos.css";'
    if marcador not in codigo:
        raise SystemExit("Não encontrei o import do CSS para inserir o Estúdio.")
    codigo = codigo.replace(
        marcador,
        marcador + '\nimport EstudioVideos from "./EstudioVideos";',
        1
    )

# 2. Criar estado para abrir e fechar o Estúdio.
if "const [mostrarEstudio, setMostrarEstudio]" not in codigo:
    marcador = 'const [mostrarPublicacao, setMostrarPublicacao] = useState(false);'
    if marcador not in codigo:
        raise SystemExit("Não encontrei o estado mostrarPublicacao.")
    codigo = codigo.replace(
        marcador,
        marcador + '\n  const [mostrarEstudio, setMostrarEstudio] = useState(false);',
        1
    )

# 3. Acrescentar o botão do Estúdio ao lado do botão antigo.
if "＋ Estúdio de criação" not in codigo:
    padrao = re.compile(
        r'(<button\s+className="sb-reels-publish-button"\s+'
        r'onClick=\{\(\) => setMostrarPublicacao\(v => !v\)\}\s*>.*?</button>)',
        re.DOTALL
    )
    correspondencia = padrao.search(codigo)
    if not correspondencia:
        raise SystemExit("Não encontrei o botão antigo de Publicar vídeo.")

    botao_estudio = '''
        <button
          type="button"
          className="sb-reels-publish-button"
          onClick={() => setMostrarEstudio(v => !v)}
        >
          ＋ Estúdio de criação
        </button>
'''
    codigo = (
        codigo[:correspondencia.end()]
        + botao_estudio
        + codigo[correspondencia.end():]
    )

# 4. Mostrar o Estúdio antes do formulário antigo.
if "{mostrarEstudio &&" not in codigo:
    marcador = '      {mostrarPublicacao && <section className="sb-reels-upload">'
    if marcador not in codigo:
        raise SystemExit("Não encontrei o início do formulário antigo.")

    bloco = '''      {mostrarEstudio && (
        <section className="sb-estudio-integrado">
          <div style={{display: "flex", justifyContent: "flex-end", marginBottom: "12px"}}>
            <button
              type="button"
              className="sb-reels-close"
              onClick={() => setMostrarEstudio(false)}
            >
              Fechar Estúdio ×
            </button>
          </div>
          <EstudioVideos />
        </section>
      )}

'''
    codigo = codigo.replace(marcador, bloco + marcador, 1)

p.write_text(codigo, encoding="utf-8")
print("Estúdio integrado na página de Vídeos.")
