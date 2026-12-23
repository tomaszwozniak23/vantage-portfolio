from __future__ import annotations

import argparse
import http.server
import json
import socketserver
import webbrowser
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import yfinance as yf

DATA_FILE = Path("portfolio_data.json")
LIST_KEYS = ("positions", "holdings", "assets", "portfolio")
TICKER_KEYS = ("ticker", "symbol")
PRICE_KEYS = ("currentPrice", "price", "current_price", "lastPrice")


def find_key(obj: dict[str, Any], candidates: tuple[str, ...]) -> str | None:
    return next((k for k in candidates if k in obj), None)


def fetch_latest_price(ticker: str) -> float | None:
    try:
        hist = yf.Ticker(ticker).history(period="5d")
        if hist.empty or "Close" not in hist:
            return None
        closes = hist["Close"].dropna()
        if closes.empty:
            return None
        price = float(closes.iloc[-1])
        return round(price, 2) if price >= 1 else round(price, 4)
    except Exception as exc:
        print(f"  [ERR] {ticker}: {exc}")
        return None


def sync_portfolio(file_path: Path) -> None:
    if not file_path.exists():
        raise FileNotFoundError(
            f"Brak pliku {file_path}. Wyeksportuj najpierw JSON z aplikacji VANTAGE."
        )

    raw = json.loads(file_path.read_text(encoding="utf-8"))

    # Obsługa zarówno listy obiektów, jak i słownika z kluczem np. "positions"
    if isinstance(raw, list):
        items = raw
    else:
        list_key = find_key(raw, LIST_KEYS)
        if not list_key or not isinstance(raw[list_key], list):
            raise KeyError(
                f"Nie znaleziono listy pozycji w {file_path}. "
                f"Sprawdź nazwę klucza i dopisz ją do LIST_KEYS."
            )
        items = raw[list_key]

    updated_count = 0
    print(f"Synchronizacja {len(items)} pozycji z {file_path.name}...\n")

    for item in items:
        if not isinstance(item, dict):
            continue

        t_key = find_key(item, TICKER_KEYS)
        if not t_key or not item[t_key]:
            continue

        ticker = str(item[t_key]).strip().upper()
        p_key = find_key(item, PRICE_KEYS) or "currentPrice"
        old_price = item.get(p_key)

        new_price = fetch_latest_price(ticker)
        if new_price is None:
            print(f"  [SKIP] {ticker:<10} brak notowań (sprawdź suffix np. .WA / .DE)")
            continue

        item[p_key] = new_price
        updated_count += 1

        diff_str = ""
        if isinstance(old_price, (int, float)) and old_price > 0:
            pct = ((new_price - old_price) / old_price) * 100
            diff_str = f" ({pct:+.2f}%)"

        print(f"  [OK]   {ticker:<10} {str(old_price):>8} -> {new_price:<8}{diff_str}")

    if isinstance(raw, dict):
        raw["lastSyncedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    file_path.write_text(
        json.dumps(raw, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(f"\nGotowe. Zaktualizowano {updated_count}/{len(items)} pozycji.")


def serve_local(port: int) -> None:
    handler = http.server.SimpleHTTPRequestHandler
    with socketserver.TCPServer(("127.0.0.1", port), handler) as httpd:
        url = f"http://127.0.0.1:{port}"
        print(f"\nSerwer działa pod {url} (Ctrl+C aby zamknąć)")
        webbrowser.open(url)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nZamknięto serwer.")


def main() -> None:
    parser = argparse.ArgumentParser(description="VANTAGE price sync & local server")
    parser.add_argument("--file", type=Path, default=DATA_FILE, help="Ścieżka do pliku JSON")
    parser.add_argument("--serve", action="store_true", help="Uruchom lokalny podgląd po synchronizacji")
    parser.add_argument("--port", type=int, default=8000, help="Port lokalnego serwera")
    args = parser.parse_args()

    sync_portfolio(args.file)
    if args.serve:
        serve_local(args.port)


if __name__ == "__main__":
    main()