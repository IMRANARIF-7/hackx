"""One-command demo for Poori Dihari.

    python scripts/demo.py            # uses Claude if ANTHROPIC_API_KEY is set, else rules
    python scripts/demo.py --no-llm   # force rule-based agents
    python scripts/demo.py --db path  # custom SQLite file

Steps: reset the seed, run scenario 1 (Aslam's free afternoon), confirm the
deal from both sides, cancel it to show auto replan, then run scenario 2
(Customer D's tap). Successful runs with Claude are saved to
demo/cached_runs/ for offline mode; rule-based runs are not.
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from rich.console import Console  # noqa: E402
from rich.markup import escape  # noqa: E402
from rich.panel import Panel  # noqa: E402

from agents.engine import print_run, run_negotiation, save_cached_run  # noqa: E402
from agents.llm import llm_available, run_agent  # noqa: E402
from backend import deals as deals_mod  # noqa: E402
from backend.seed import demo_dates, reset  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Poori Dihari end-to-end demo")
    parser.add_argument("--no-llm", action="store_true", help="Force rule-based agents (no Claude calls)")
    parser.add_argument("--db", default=None, help="SQLite path (default: POORI_DB or poori_dihari.db)")
    parser.add_argument("--no-cache", action="store_true", help="Do not save runs to demo/cached_runs")
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING)
    console = Console(emoji=False)

    use_llm = not args.no_llm and llm_available()
    agent = run_agent if use_llm else (lambda *a, **k: None)
    console.print(Panel(f"Poori Dihari demo - agents: [bold]{'Claude (' + 'claude-sonnet-5-5)' if use_llm else 'rule-based fallback'}[/bold]",
                        style="magenta"))

    db = reset(path=args.db)
    today, _ = demo_dates()
    console.print(f"[dim]Seed reset: {db.count('workers')} workers, {db.count('jobs')} jobs.[/dim]")

    # --- scenario 1 -------------------------------------------------------------------
    console.rule("[bold green]Scenario 1: Aslam's agent fills the 14:00-18:00 gap")
    plan = db.worker_confirmed_total("aslam", today)
    console.print(f"Aslam has Rs {plan:.0f} confirmed today, target Rs 1800, gap Rs {1800 - plan:.0f}.")
    run1 = run_negotiation("worker", "aslam", db=db, agent=agent, use_llm=use_llm)
    print_run(db, run1)
    if (db.get_run(run1) or {}).get("status") == "done" and use_llm and not args.no_cache:
        console.print(f"[dim]cached -> {save_cached_run(db, run1, 'worker')}[/dim]")

    pending = db.list_deals(run_id=run1, status="pending")
    if not pending:
        console.print("[red]No pending deal from scenario 1; stopping.[/red]")
        return 1
    deal = pending[0]

    # --- both humans say yes --------------------------------------------------------------
    console.rule("[bold]Both humans confirm")
    deals_mod.confirm(db, deal["id"], f"worker:{deal['worker_id']}", "yes")
    booked = deals_mod.confirm(db, deal["id"], f"customer:{deal['customer_id']}", "yes")
    console.print(f"Booked deal {deal['id']} at Rs {deal['price']:.0f}. Address shared: [bold]{escape(booked['address'])}[/bold]")
    console.print(f"Other deals cancelled for that slot: {booked['cancelled'] or 'none'}")
    console.print(f"Aslam's plan: Rs {db.worker_confirmed_total('aslam', today):.0f} confirmed today.")

    # --- cancel -> auto replan ---------------------------------------------------------------
    console.rule("[bold yellow]Customer B cancels -> auto replan")
    result = deals_mod.cancel(
        db, deal["id"], f"customer:{deal['customer_id']}", "Ustad Rafiq postponed the painting",
        replan=lambda wid: run_negotiation("worker", wid, db=db, agent=agent, use_llm=use_llm),
    )
    console.print(f"Deal cancelled; Aslam is short by Rs {result['short_by']:.0f}, replan run: {result['replan_run_id']}")
    if result["replan_run_id"]:
        print_run(db, result["replan_run_id"])

    # --- scenario 2 -------------------------------------------------------------------------
    console.rule("[bold cyan]Scenario 2: Customer D posts a plumbing job")
    run2 = run_negotiation("job", "job_D", db=db, agent=agent, use_llm=use_llm)
    print_run(db, run2)
    if (db.get_run(run2) or {}).get("status") == "done" and use_llm and not args.no_cache:
        console.print(f"[dim]cached -> {save_cached_run(db, run2, 'job')}[/dim]")

    console.rule("[bold]Done")
    for rid in (run1, result["replan_run_id"], run2):
        if rid:
            run = db.get_run(rid)
            console.print(f"{rid}: {run['mode']} -> {run['status']} {escape(str(run['summary']))}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
