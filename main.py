from __future__ import annotations

from rich.console import Console
from rich.panel import Panel

from app.agents.wally import build_wally
from app.config import settings


def main() -> None:
    console = Console()
    console.print(
        Panel.fit(
            f"[bold cyan]{settings.app_name}[/] — Wally v{settings.app_version}\n"
            f"Provider: [yellow]{settings.default_provider}[/]  "
            f"Model: [yellow]{settings.default_model_id}[/]\n"
            "Digite sua pergunta sobre a API oficial do WhatsApp.\n"
            "Use [bold]/sair[/] ou Ctrl+C para encerrar.",
            title="WallyAgente",
            border_style="cyan",
        )
    )

    agent = build_wally()

    while True:
        try:
            user_input = console.input("[bold green]você >[/] ").strip()
        except (EOFError, KeyboardInterrupt):
            console.print("\n[dim]até mais![/]")
            break

        if not user_input:
            continue
        if user_input.lower() in {"/sair", "/exit", "/quit"}:
            console.print("[dim]até mais![/]")
            break

        agent.print_response(user_input, stream=True)


if __name__ == "__main__":
    main()
