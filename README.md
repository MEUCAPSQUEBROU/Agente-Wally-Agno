# WallyAgente

Ambiente inicial para o desenvolvimento do **Wally**, um agente de IA construído com o framework [Agno](https://docs.agno.com). Wally é um assistente pessoal focado na **API oficial do WhatsApp Business Platform** (Meta Cloud API / On-Premises API).

## Estrutura

```
WallyAgente/
├── app/
│   ├── __init__.py
│   ├── config.py            # carrega variáveis do .env em um objeto Settings
│   └── agents/
│       ├── __init__.py
│       └── wally.py         # definição do agente Wally
├── main.py                  # CLI interativo (REPL) com o Wally
├── requirements.txt
├── .env.example
└── .gitignore
```

## Setup

```bash
# 1. ativar o venv já existente
source .venv/bin/activate

# 2. instalar dependências
pip install -r requirements.txt

# 3. copiar .env e preencher a chave do provedor escolhido
cp .env.example .env
```

No `.env`, defina no mínimo:

- `DEFAULT_MODEL_PROVIDER` — `openai`, `anthropic` ou `google`
- `DEFAULT_MODEL_ID` — ex.: `gpt-4o-mini`, `claude-sonnet-4-6`, `gemini-2.0-flash`
- A chave correspondente (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY` ou `GOOGLE_API_KEY`)

## Executar

```bash
python main.py
```

Use `/sair` (ou Ctrl+C) para encerrar o chat.

## Próximos passos sugeridos

- Adicionar ferramentas (tools) do Agno para permitir que Wally consulte a documentação da Meta em tempo real.
- Criar uma base de conhecimento (`app/knowledge/`) com trechos da documentação do WhatsApp Cloud API indexados via vector DB.
- Expor o agente via API HTTP (FastAPI) usando as variáveis `HOST`/`PORT` do `.env`.
- Adicionar testes em `tests/` cobrindo o build do agente e o parse do `.env`.
# Agente-Wally-Agno
