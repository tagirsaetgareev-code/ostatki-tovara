#!/usr/bin/env python3
"""
Собирает тестовые остатки из открытой Google Таблицы (CSV) и сохраняет data.json.
Если источник не ответил или вернул ошибку — оставляет старый data.json без изменений.
"""

import csv
import io
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SHEET_CSV_URL = (
    "https://docs.google.com/spreadsheets/d/"
    "1gl0syDs_nz_b0quyqpdgCHQDVCurBLdhG6RAAhu6mYE/export?format=csv"
)
OUTPUT_FILE = Path(__file__).parent / "data.json"


def parse_int(value: str, default: int = 0) -> int:
    try:
        cleaned = str(value or "").strip().replace(" ", "").replace(",", ".")
        return max(0, int(round(float(cleaned)))) if cleaned else default
    except ValueError:
        return default


def parse_float(value: str, default: float = 0.0) -> float:
    try:
        cleaned = str(value or "").strip().replace(" ", "").replace(",", ".")
        return max(0.0, round(float(cleaned), 2)) if cleaned else default
    except ValueError:
        return default


def fetch_csv_text(url: str) -> str:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "ostatki-tovara-updater/1.0"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        if resp.status != 200:
            raise RuntimeError(f"HTTP {resp.status}")
        return resp.read().decode("utf-8-sig")


def build_products(csv_text: str) -> list[dict]:
    reader = csv.DictReader(io.StringIO(csv_text))
    by_barcode: dict[str, dict] = {}
    wh_counter = 1

    for row in reader:
        barcode = (row.get("Баркод") or "").strip()
        name = (row.get("Название товара") or "").strip()
        if not barcode and not name:
            continue

        key = barcode or name
        if key not in by_barcode:
            by_barcode[key] = {
                "id": f"sheet-{len(by_barcode) + 1}",
                "name": name or f"Товар {barcode}",
                "barcode": barcode,
                "ozonSku": (row.get("Артикул Ozon") or "").strip(),
                "wbSku": (row.get("Артикул WB") or "").strip(),
                "ffStock": parse_int(row.get("Остаток ФФ (общий)")),
                "warehouses": [],
            }

        platform_raw = (row.get("Площадка") or "").strip().lower()
        platform = "wb" if platform_raw in ("wb", "вб", "wildberries") else "ozon"
        wh_name = (row.get("Склад") or "").strip()
        if wh_name:
            by_barcode[key]["warehouses"].append(
                {
                    "id": f"sw-{wh_counter}",
                    "platform": platform,
                    "name": wh_name,
                    "inSale": parse_int(row.get("В продаже")),
                    "inTransit": parse_int(row.get("В пути")),
                    "inAcceptance": parse_int(row.get("В приёмке")),
                    "toClient": parse_int(row.get("В пути до клиента")),
                    "fromClient": parse_int(row.get("От клиента")),
                    "dailySales": parse_float(row.get("Продаж в день")),
                }
            )
            wh_counter += 1

    return list(by_barcode.values())


def main() -> int:
    try:
        csv_text = fetch_csv_text(SHEET_CSV_URL)
        products = build_products(csv_text)
        if not products:
            raise ValueError("Таблица вернула 0 товаров")
    except Exception as exc:
        print(f"Предупреждение: не удалось обновить данные ({exc}).", file=sys.stderr)
        if OUTPUT_FILE.exists():
            print("Оставляем прежний data.json без изменений.", file=sys.stderr)
            return 0
        return 1

    payload = {
        "version": 1,
        "updatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "Google Таблица (тестовые данные)",
        "productsCount": len(products),
        "products": products,
    }

    tmp_file = OUTPUT_FILE.with_suffix(".json.tmp")
    tmp_file.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    tmp_file.replace(OUTPUT_FILE)
    print(f"OK: сохранено товаров {len(products)} в {OUTPUT_FILE.name} ({payload['updatedAt']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
